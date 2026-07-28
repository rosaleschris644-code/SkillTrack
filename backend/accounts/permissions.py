from rest_framework.permissions import BasePermission

from .models import User


class RolePermission(BasePermission):
    allowed_roles = ()

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.role in self.allowed_roles
        )


class IsAdminRole(RolePermission):
    allowed_roles = (User.Role.ADMIN,)

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and (user.is_superuser or user.role in self.allowed_roles)
        )


class IsTeacherRole(RolePermission):
    allowed_roles = (User.Role.TEACHER,)


class IsStudentRole(RolePermission):
    allowed_roles = (User.Role.STUDENT,)


class IsParentRole(RolePermission):
    allowed_roles = (User.Role.PARENT,)


class IsTeacherOrAdmin(RolePermission):
    allowed_roles = (User.Role.TEACHER, User.Role.ADMIN)
