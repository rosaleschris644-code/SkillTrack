from rest_framework import serializers

from .models import Notification
from .services import presentation


class NotificationSerializer(serializers.ModelSerializer):
    title = serializers.SerializerMethodField()
    detail = serializers.SerializerMethodField()
    href = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = ("id", "kind", "occurred_at", "title", "detail", "href", "read_at")
        read_only_fields = fields

    def get_title(self, item):
        return presentation(item)[0]

    def get_detail(self, item):
        return presentation(item)[1]

    def get_href(self, item):
        return presentation(item)[2]


class NotificationPageSerializer(serializers.Serializer):
    results = NotificationSerializer(many=True, read_only=True)
    next_cursor = serializers.CharField(allow_null=True, read_only=True)
