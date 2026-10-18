from rest_framework.permissions import BasePermission


class IsActiveAuditAdmin(BasePermission):
    """No superuser exception; do not change the shared IsAdminRole contract."""
    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_active and user.role == "ADMIN")
