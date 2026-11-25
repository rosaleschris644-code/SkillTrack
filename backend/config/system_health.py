"""Admin-only passive diagnostics, not a public readiness or AI probe."""

from django.conf import settings
from django.db import DatabaseError, connection
from django.utils import timezone
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole
from assessments import question_generation_safeguards as safeguards
from assessments.question_generation_providers import Provider
from assessments.question_generation_providers import ACTIVE_PROVIDERS
from assessments.question_generation import provider_configuration


PROVIDER_STATUSES = (
    "NOT_CONFIGURED", "CONFIGURED_UNKNOWN", "RECENT_SUCCESS", "RECENT_FAILURE",
    "TEMPORARILY_PAUSED", "UNKNOWN",
)


class ProviderDiagnosticSerializer(serializers.Serializer):
    provider = serializers.ChoiceField(choices=tuple(Provider), read_only=True)
    status = serializers.ChoiceField(choices=PROVIDER_STATUSES, read_only=True)
    observation_age_seconds = serializers.IntegerField(allow_null=True, read_only=True)
    cooldown_remaining_seconds = serializers.IntegerField(read_only=True)


class QuestionGenerationDiagnosticSerializer(serializers.Serializer):
    mode = serializers.ChoiceField(choices=("MULTI_PROVIDER", "GEMINI_ONLY"), read_only=True)
    scope = serializers.ChoiceField(choices=("WORKER_LOCAL",), read_only=True)
    providers = ProviderDiagnosticSerializer(many=True, read_only=True)
    eligible_flows = serializers.DictField(
        child=serializers.ListField(child=serializers.ChoiceField(choices=tuple(Provider))),
        read_only=True,
    )


class SystemHealthSerializer(serializers.Serializer):
    checked_at = serializers.DateTimeField(read_only=True)
    application = serializers.ChoiceField(choices=("RESPONDING",), read_only=True)
    database = serializers.ChoiceField(choices=("AVAILABLE", "UNAVAILABLE"), read_only=True)
    question_generation = QuestionGenerationDiagnosticSerializer(read_only=True)


def provider_diagnostics():
    rollout = safeguards.rollout_eligibility()
    multi = bool(rollout)
    eligible = {provider for providers in rollout.values() for provider in providers}
    evidence = safeguards.diagnostic_snapshot() if multi else {}
    rows = []
    for provider in ACTIVE_PROVIDERS:
        row = {"provider": provider.value, "status": "UNKNOWN",
               "observation_age_seconds": None, "cooldown_remaining_seconds": 0}
        if multi and provider not in eligible:
            rows.append(row)
            continue
        try:
            config = provider_configuration(provider)
        except ValueError:
            pass  # Invalid configuration: never serialize its values or error.
        else:
            if not config.configured:
                row["status"] = "NOT_CONFIGURED"
            elif multi:
                row.update(evidence[provider])
            elif provider is Provider.GEMINI:
                row["status"] = "CONFIGURED_UNKNOWN"
        rows.append(row)
    data = {"mode": "MULTI_PROVIDER" if multi else "GEMINI_ONLY",
            "scope": "WORKER_LOCAL", "providers": rows}
    if multi:
        data["eligible_flows"] = {flow: [provider.value for provider in providers]
                                  for flow, providers in rollout.items()}
    return data


class SystemHealthView(APIView):
    permission_classes = (IsAuthenticated, IsAdminRole)
    http_method_names = ["get", "options"]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response

    def get(self, request):
        # Authentication can fail before this view during a DB outage. Never
        # bypass authentication, and never expose raw connectivity diagnostics.
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                available = cursor.fetchone() == (1,)
        except DatabaseError:
            available = False
        generation = provider_diagnostics()
        data = {"checked_at": timezone.now(), "application": "RESPONDING",
                "database": "AVAILABLE" if available else "UNAVAILABLE",
                "question_generation": generation}
        return Response(SystemHealthSerializer(data).data)
