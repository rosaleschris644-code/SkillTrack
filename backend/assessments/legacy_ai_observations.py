"""Passive observations for direct Gemini paths, separate from coordinator state."""

import threading
import time
from enum import Enum

from django.conf import settings

from .question_generation_providers import FailureReason
from .question_generation_safeguards import OBSERVATION_MAX_AGE_SECONDS


class LegacyPath(Enum):
    MCQ_BATCH = "mcq-batch"
    TYPED_DOCUMENT = "typed-document"
    RECOMMENDATION = "recommendation"
    ESSAY = "essay"
    CONSTRUCTED_RESPONSE = "constructed-response"


class Outcome(Enum):
    VALIDATED = "validated"
    INITIALIZATION_FAILED = "initialization-failed"
    REQUEST_FAILED = "request-failed"
    INVALID_OUTPUT = "invalid-output"


class LocalObservations:
    """One expiry time and outcome per fixed path, with no payload or identity."""

    def __init__(self, clock=time.monotonic):
        self._clock = clock
        self._lock = threading.Lock()
        self._records = dict.fromkeys(LegacyPath)

    def record(self, path, outcome):
        if not isinstance(path, LegacyPath) or not isinstance(outcome, Outcome):
            raise ValueError("Invalid availability observation.")
        with self._lock:
            self._records[path] = (outcome, self._clock() + OBSERVATION_MAX_AGE_SECONDS)

    def snapshot(self):
        with self._lock:
            now = self._clock()
            return {path: record for path, record in self._records.items()
                    if record is not None and record[1] > now}


_state = LocalObservations()


def observe(path, outcome):
    _state.record(path, outcome)


def snapshot():
    return _state.snapshot()


def observe_unusable_sdk(path):
    # The existing SDK factory returns no client for both missing settings and
    # import/initialization failure. Only a configured SDK failure is evidence.
    if getattr(settings, "GEMINI_API_KEY", "") and getattr(settings, "GEMINI_MODEL", ""):
        observe(path, Outcome.INITIALIZATION_FAILED)


def observe_adapter_failure(path, failure):
    if failure.reason is FailureReason.NOT_CONFIGURED:
        return
    if failure.reason in {
        FailureReason.INVALID_JSON, FailureReason.INVALID_SCHEMA,
        FailureReason.INVALID_RESPONSE, FailureReason.RESPONSE_TOO_LARGE,
    }:
        observe(path, Outcome.INVALID_OUTPUT)
    else:
        observe(path, Outcome.REQUEST_FAILED)
