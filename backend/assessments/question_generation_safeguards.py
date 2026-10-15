"""Area 15C process-local safeguards; no distributed quota guarantees.

State resets on process restart. Provider cooldowns expire by monotonic clock.
Teacher budget timestamps are pruned on admission (default 6 / 60s),
with at most 1,024 pseudonymous Teacher keys; live entries are never evicted to
admit another Teacher. In-flight operations have no queue and are released by
finally, not a TTL that could admit a duplicate while work is still running.
Only fixed, saturating operational counters survive for the process lifetime.
No prompts, documents, drafts, credentials, or learner identities are stored.
"""

import hashlib
import hmac
import math
import secrets
import threading
import time
from collections import deque
from contextlib import contextmanager

from django.conf import settings

from .question_generation_providers import FailureReason, Provider, bounded_number


RATE_CODE = "ai_draft.rate_limited"
RATE_DETAIL = "Too many question generation requests."
DUPLICATE_CODE = "ai_draft.generation_in_progress"
DUPLICATE_DETAIL = "Question generation is already in progress for this assessment. Please wait."
MAX_TEACHERS = 1024
MAX_IN_FLIGHT = 128
MAX_COUNTER = (1 << 63) - 1
COOLDOWN_FAILURES = frozenset({
    FailureReason.RATE_LIMITED, FailureReason.UNAVAILABLE,
    FailureReason.TIMEOUT, FailureReason.NETWORK,
})
REQUEST_COUNTERS = frozenset({
    "throttled_requests", "duplicate_rejections",
    "topic_template_fallbacks", "document_generation_failures",
})


def enabled():
    return getattr(settings, "AI_QUESTION_MULTI_PROVIDER_ENABLED", False)


class GenerationRequestRejected(Exception):
    def __init__(self, *, duplicate=False, retry_after=1):
        self.status = 409 if duplicate else 429
        self.payload = {
            "code": DUPLICATE_CODE if duplicate else RATE_CODE,
            "detail": DUPLICATE_DETAIL if duplicate else RATE_DETAIL,
        }
        self.retry_after = None if duplicate else retry_after
        if self.retry_after is not None:
            self.payload["retry_after"] = self.retry_after
        super().__init__("Question generation request cannot be admitted.")


class LocalSafeguards:
    def __init__(self, clock=None):
        self._clock = clock or time.monotonic
        self._lock = threading.Lock()
        self._salt = secrets.token_bytes(32)
        self._cooldowns = {}
        self._teachers = {}
        self._in_flight = set()
        self._counters = dict.fromkeys(REQUEST_COUNTERS, 0)
        for provider in Provider:
            for event in ("attempts", "validated_successes", "cooldown_skips"):
                self._counters[f"{provider.value}.{event}"] = 0
            for reason in FailureReason:
                self._counters[f"{provider.value}.failure.{reason.value}"] = 0

    def _increment(self, key):
        # KeyError on unexpected labels prevents accidental unbounded labels.
        self._counters[key] = min(MAX_COUNTER, self._counters[key] + 1)

    def record(self, event, provider=None):
        with self._lock:
            self._increment(f"{provider.value}.{event}" if provider else event)

    def snapshot(self):
        """Internal operational inspection only; no public endpoint/identities."""
        with self._lock:
            return dict(self._counters)

    def provider_available(self, provider):
        with self._lock:
            if self._cooldowns.get(provider, 0) > self._clock():
                self._increment(f"{provider.value}.cooldown_skips")
                return False
            self._cooldowns.pop(provider, None)
            return True

    def provider_failed(self, provider, reason, cooldown_seconds):
        with self._lock:
            self._increment(f"{provider.value}.failure.{reason.value}")
            if reason in COOLDOWN_FAILURES and cooldown_seconds > 0:
                self._cooldowns[provider] = max(
                    self._cooldowns.get(provider, 0), self._clock() + cooldown_seconds,
                )
        # Success never clears a concurrent failure's newer cooldown.

    def enter(self, teacher_id, assessment_id, operation, *, limit, window):
        if (type(teacher_id) is not int or teacher_id <= 0
                or type(assessment_id) is not int or assessment_id <= 0
                or operation not in ("topic", "document")):
            raise ValueError("Invalid generation admission context.")
        teacher = hmac.new(self._salt, str(teacher_id).encode(), hashlib.sha256).digest()
        key = (teacher, assessment_id, operation)
        with self._lock:
            now = self._clock()
            if key in self._in_flight:
                self._increment("duplicate_rejections")
                raise GenerationRequestRejected(duplicate=True)
            for identity, timestamps in list(self._teachers.items()):
                while timestamps and timestamps[0] <= now - window:
                    timestamps.popleft()
                if not timestamps:
                    del self._teachers[identity]
            history = self._teachers.get(teacher)
            if (history is not None and len(history) >= limit):
                self._increment("throttled_requests")
                raise GenerationRequestRejected(
                    retry_after=max(1, math.ceil(history[0] + window - now)),
                )
            if (history is None and len(self._teachers) >= MAX_TEACHERS
                    or len(self._in_flight) >= MAX_IN_FLIGHT):
                self._increment("throttled_requests")
                raise GenerationRequestRejected(retry_after=math.ceil(window))
            if history is None:
                history = self._teachers[teacher] = deque()
            history.append(now)
            self._in_flight.add(key)
        return key

    def leave(self, key):
        with self._lock:
            self._in_flight.remove(key)


_state = LocalSafeguards()


def record(event, provider=None):
    if enabled():
        _state.record(event, provider)


def provider_available(provider):
    return not enabled() or _state.provider_available(provider)


def provider_failed(provider, reason):
    if enabled():
        seconds = bounded_number(
            getattr(settings, "AI_QUESTION_PROVIDER_COOLDOWN_SECONDS", 60),
            minimum=0, maximum=3600,
        )
        _state.provider_failed(provider, reason, seconds)


@contextmanager
def generation_request_guard(teacher_id, assessment_id, operation):
    if not enabled():
        yield
        return
    limit = getattr(settings, "AI_QUESTION_REQUESTS_PER_WINDOW", 6)
    if type(limit) is not int or not 1 <= limit <= 1000:
        raise ValueError("Invalid question generation request limit.")
    window = bounded_number(
        getattr(settings, "AI_QUESTION_REQUEST_WINDOW_SECONDS", 60),
        minimum=1, maximum=3600,
    )
    key = _state.enter(teacher_id, assessment_id, operation, limit=limit, window=window)
    try:
        yield
    finally:
        _state.leave(key)
