"""Teacher-only availability projection. Reads neither AI services nor academic records."""

import math
import time
from dataclasses import dataclass
from enum import Enum

from django.conf import settings
from django.utils import timezone
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsTeacherRole
from assessments import legacy_ai_observations as legacy
from assessments import question_generation_safeguards as safeguards
from assessments.question_generation import provider_configuration
from assessments.question_generation_providers import GenerationLimits, Provider


MAX_VALIDITY_SECONDS = 120
SDK_PATHS = {legacy.LegacyPath.MCQ_BATCH, legacy.LegacyPath.RECOMMENDATION, legacy.LegacyPath.ESSAY}


class Evidence(Enum):
    BLOCKED = "blocked"
    UNOBSERVED = "unobserved"
    AMBIGUOUS = "ambiguous"
    FAILED = "failed"
    VALIDATED = "validated"


@dataclass(frozen=True)
class Observation:
    evidence: Evidence
    expires_at: float | None = None


def _coordinator_observation(row, now):
    status = row["status"]
    if status == "TEMPORARILY_PAUSED":
        # The diagnostics round the remaining cooldown up. Subtract one
        # second to bound it from below without changing that admin contract.
        return Observation(Evidence.BLOCKED, now + row["cooldown_remaining_seconds"] - 1)
    age = row["observation_age_seconds"]
    if status in ("RECENT_SUCCESS", "RECENT_FAILURE") and age is not None:
        evidence = Evidence.VALIDATED if status == "RECENT_SUCCESS" else Evidence.FAILED
        # Diagnostic ages are rounded down. Leave room for the fraction.
        return Observation(evidence, now + safeguards.OBSERVATION_MAX_AGE_SECONDS - age - 1)
    return Observation(Evidence.UNOBSERVED)


def _legacy_route(path, observations):
    if path in SDK_PATHS:
        values = (getattr(settings, "GEMINI_API_KEY", ""), getattr(settings, "GEMINI_MODEL", ""))
        if any(not isinstance(value, str) or value and value != value.strip() for value in values):
            return (Observation(Evidence.AMBIGUOUS),)
        configured = all(values)
    else:
        try:
            configured = provider_configuration(Provider.GEMINI).configured
            if path is legacy.LegacyPath.CONSTRUCTED_RESPONSE:
                _configured_limits()
        except ValueError:
            return (Observation(Evidence.AMBIGUOUS),)
    if not configured:
        return (Observation(Evidence.BLOCKED),)
    record = observations.get(path)
    if record is None:
        return (Observation(Evidence.UNOBSERVED),)
    outcome, expiry = record
    evidence = Evidence.VALIDATED if outcome is legacy.Outcome.VALIDATED else Evidence.FAILED
    return (Observation(evidence, expiry),)


def _configured_limits():
    return GenerationLimits(
        overall_seconds=getattr(settings, "AI_QUESTION_GENERATION_DEADLINE_SECONDS", 20),
        max_output_tokens=getattr(settings, "AI_QUESTION_MAX_OUTPUT_TOKENS", 4096),
        max_response_bytes=getattr(settings, "AI_QUESTION_MAX_RESPONSE_BYTES", 131_072),
    )


def _coordinator_route(providers, snapshot, now):
    try:
        _configured_limits()
        configured = tuple(provider for provider in providers if provider_configuration(provider).configured)
    except ValueError:
        return (Observation(Evidence.AMBIGUOUS),)
    # A missing optional backup does not invalidate a route with a configured
    # provider. Active cooldowns are evidence of impairment.
    return tuple(_coordinator_observation(snapshot[p], now) for p in configured) or (Observation(Evidence.BLOCKED),)


def availability_snapshot(teacher_id):
    """Aggregate applicable routes. Evidence is worker-local and may be shared
    across flows using the same coordinator provider or legacy MCQ helper.
    """
    now = time.monotonic()
    rollout = safeguards.rollout_eligibility()
    if getattr(settings, "AI_QUESTION_MULTI_PROVIDER_ENABLED", False) is True and not rollout:
        return "UNKNOWN", MAX_VALIDITY_SECONDS
    if "topic" in rollout and not safeguards.topic_pilot_enabled(teacher_id):
        rollout = {flow: providers for flow, providers in rollout.items() if flow != "topic"}
    legacy_evidence = legacy.snapshot()
    coordinator_evidence = safeguards.diagnostic_snapshot() if rollout else {}
    routes = []
    for flow, path in (
        ("topic", legacy.LegacyPath.MCQ_BATCH),
        ("document", legacy.LegacyPath.MCQ_BATCH),
        ("typed-document", legacy.LegacyPath.TYPED_DOCUMENT),
        ("recommendation", legacy.LegacyPath.RECOMMENDATION),
        ("essay-suggestion", legacy.LegacyPath.ESSAY),
    ):
        providers = rollout.get(flow)
        routes.append(_coordinator_route(providers, coordinator_evidence, now) if providers
                      else _legacy_route(path, legacy_evidence))
    if safeguards.constructed_response_external_enabled():
        routes.append(_legacy_route(legacy.LegacyPath.CONSTRUCTED_RESPONSE, legacy_evidence))

    all_evidence = [record for route in routes for record in route]
    states = {record.evidence for record in all_evidence}
    if states == {Evidence.BLOCKED}:
        status = "OFFLINE"
    elif states & {Evidence.FAILED, Evidence.BLOCKED}:
        status = "LIMITED"
    elif Evidence.AMBIGUOUS not in states and Evidence.VALIDATED in states:
        status = "ONLINE"
    else:
        status = "UNKNOWN"
    deadline = min((record.expires_at for record in all_evidence if record.expires_at is not None),
                   default=now + MAX_VALIDITY_SECONDS)
    validity = min(MAX_VALIDITY_SECONDS, math.floor(deadline - time.monotonic()))
    return (status, validity) if validity > 0 else ("UNKNOWN", 1)


class AiAvailabilitySerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=("ONLINE", "LIMITED", "OFFLINE", "UNKNOWN"), read_only=True)
    checked_at = serializers.DateTimeField(read_only=True)
    valid_for_seconds = serializers.IntegerField(min_value=1, max_value=MAX_VALIDITY_SECONDS, read_only=True)


class AiAvailabilityView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherRole)
    http_method_names = ["get", "options"]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response

    def get(self, request):
        checked_at = timezone.now()
        status, validity = availability_snapshot(request.user.pk)
        return Response(AiAvailabilitySerializer({
            "status": status, "checked_at": checked_at, "valid_for_seconds": validity,
        }).data)
