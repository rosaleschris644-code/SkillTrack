from rest_framework.exceptions import ValidationError
from rest_framework.parsers import JSONParser
from rest_framework.permissions import BasePermission, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import NotificationPageSerializer, NotificationSerializer
from .services import ROLES, list_notifications, mark_read


class ActiveNotificationRecipient(BasePermission):
    def has_permission(self, request, view):
        return request.user.is_active and request.user.role in ROLES


class NotificationAPIView(APIView):
    permission_classes = (IsAuthenticated, ActiveNotificationRecipient)

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


class NotificationListView(NotificationAPIView):
    http_method_names = ("get", "options")

    def get(self, request):
        return Response(NotificationPageSerializer(list_notifications(request.user, request.query_params)).data)


class NotificationReadView(NotificationAPIView):
    http_method_names = ("post", "options")
    parser_classes = (JSONParser,)

    def post(self, request, notification_id):
        # DRF treats an absent body as {}; require an explicit JSON object.
        if not request.body or type(request.data) is not dict or request.data:
            raise ValidationError({"detail": "Send an empty JSON object."})
        if request.query_params:
            raise ValidationError({"detail": "This action does not accept query parameters."})
        if not 1 <= notification_id <= 9007199254740991:
            from django.http import Http404
            raise Http404
        return Response(NotificationSerializer(mark_read(request.user, notification_id)).data)
