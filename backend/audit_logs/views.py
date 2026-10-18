from django.core.exceptions import ValidationError
from django.db import DatabaseError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .permissions import IsActiveAuditAdmin
from .serializers import AuditPageSerializer
from .services import list_audit_events


class AuditListView(APIView):
    permission_classes = (IsAuthenticated, IsActiveAuditAdmin)
    http_method_names = ("get", "options")

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "private, no-store"
        return response

    def handle_exception(self, exc):
        if isinstance(exc, (DatabaseError, ValidationError)):
            return Response({"code": "audit.unavailable", "detail": "Audit history is temporarily unavailable."}, status=503)
        return super().handle_exception(exc)

    def get(self, request):
        return Response(AuditPageSerializer(list_audit_events(request.user, request.query_params)).data)
