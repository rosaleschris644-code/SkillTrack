from rest_framework import serializers

from .models import AuditRecord


class AuditRecordSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditRecord
        fields = ("id", "event_id", "actor_id", "actor_role", "action", "target_type", "target_id",
                  "recorded_at", "result", "context")
        read_only_fields = fields


class AuditPageSerializer(serializers.Serializer):
    results = AuditRecordSerializer(many=True, read_only=True)
    next_cursor = serializers.CharField(allow_null=True, read_only=True)
