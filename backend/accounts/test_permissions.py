from types import SimpleNamespace

from django.contrib.auth.models import AnonymousUser
from django.test import SimpleTestCase

from .models import User
from .permissions import IsAdminRole
from .permissions import IsParentRole
from .permissions import IsStudentRole
from .permissions import IsTeacherOrAdmin
from .permissions import IsTeacherRole


class RolePermissionTests(SimpleTestCase):
    permission_roles = {
        IsAdminRole: {User.Role.ADMIN},
        IsTeacherRole: {User.Role.TEACHER},
        IsStudentRole: {User.Role.STUDENT},
        IsParentRole: {User.Role.PARENT},
        IsTeacherOrAdmin: {User.Role.TEACHER, User.Role.ADMIN},
    }

    def request_for_role(self, role, *, is_superuser=False):
        return SimpleNamespace(
            user=User(
                username=f"{role.lower()}-user",
                role=role,
                is_superuser=is_superuser,
            )
        )

    def test_permissions_accept_and_reject_the_expected_roles(self):
        for permission_class, accepted_roles in self.permission_roles.items():
            for role in User.Role.values:
                with self.subTest(
                    permission=permission_class.__name__,
                    role=role,
                ):
                    permission = permission_class()
                    is_allowed = permission.has_permission(
                        self.request_for_role(role),
                        view=None,
                    )

                    self.assertEqual(is_allowed, role in accepted_roles)

    def test_all_role_permissions_reject_unauthenticated_users(self):
        request = SimpleNamespace(user=AnonymousUser())

        for permission_class in self.permission_roles:
            with self.subTest(permission=permission_class.__name__):
                self.assertFalse(
                    permission_class().has_permission(request, view=None)
                )

    def test_admin_permission_accepts_django_superusers(self):
        request = self.request_for_role(
            User.Role.STUDENT,
            is_superuser=True,
        )

        self.assertTrue(
            IsAdminRole().has_permission(request, view=None)
        )

    def test_non_admin_permissions_still_use_the_superusers_role(self):
        request = self.request_for_role(
            User.Role.STUDENT,
            is_superuser=True,
        )

        self.assertFalse(
            IsTeacherOrAdmin().has_permission(request, view=None)
        )
        self.assertTrue(
            IsStudentRole().has_permission(request, view=None)
        )
