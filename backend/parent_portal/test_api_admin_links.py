from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from django.contrib.auth import get_user_model
from django.db import close_old_connections
from django.db import connection
from django.test import TransactionTestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import ParentStudentLink
from .models import ParentReportRequest
from .services import ParentStudentLinkError
from .services import create_parent_student_link
from .services import set_parent_student_link_verified
from .test_api_parent import ParentPortalAPITestsMixin


class AdminParentStudentLinkAPITests(ParentPortalAPITestsMixin, APITestCase):
    def list_url(self):
        return reverse("parent_portal:admin-link-list-create")

    def verification_url(self, link_id):
        return reverse(
            "parent_portal:admin-link-verification", kwargs={"link_id": link_id},
        )

    def authenticate_admin(self):
        self.client.force_authenticate(user=self.admin_user)

    def test_admin_creates_unverified_link_with_only_safe_identity_fields(self):
        self.authenticate_admin()
        response = self.client.post(self.list_url(), {
            "parent_id": self.parent.id, "student_id": self.student.id,
        })

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertFalse(response.data["is_verified"])
        self.assertEqual(
            set(response.data),
            {"id", "parent", "student", "is_verified", "created_at", "updated_at"},
        )
        self.assertEqual(
            set(response.data["parent"]),
            {"id", "username", "first_name", "last_name", "email", "is_active"},
        )
        self.assertEqual(set(response.data["student"]), set(response.data["parent"]))
        self.assertNotIn("password", str(response.data))
        self.assertNotIn("token", str(response.data))

    def test_list_has_deterministic_order_verified_filter_and_inactive_history(self):
        first = self.link(verified=False)
        second = self.link(
            parent=self.other_parent, student=self.other_student, verified=True,
        )
        self.other_parent.is_active = False
        self.other_parent.save(update_fields=("is_active",))
        self.authenticate_admin()

        response = self.client.get(self.list_url())
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([row["id"] for row in response.data], [second.id, first.id])
        self.assertFalse(response.data[0]["parent"]["is_active"])
        verified = self.client.get(self.list_url(), {"verified": "true"})
        self.assertEqual([row["id"] for row in verified.data], [second.id])
        unverified = self.client.get(self.list_url(), {"verified": "false"})
        self.assertEqual([row["id"] for row in unverified.data], [first.id])
        invalid = self.client.get(self.list_url(), {"verified": "yes"})
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("verified", invalid.data)

    def test_invalid_parent_and_student_roles_are_field_errors(self):
        self.authenticate_admin()
        for parent in (self.teacher, self.admin_user):
            with self.subTest(parent=parent.role):
                response = self.client.post(self.list_url(), {
                    "parent_id": parent.id, "student_id": self.student.id,
                })
                self.assertEqual(response.status_code, 400)
                self.assertIn("parent_id", response.data)
        for student in (self.parent, self.teacher):
            with self.subTest(student=student.role):
                response = self.client.post(self.list_url(), {
                    "parent_id": self.parent.id, "student_id": student.id,
                })
                self.assertEqual(response.status_code, 400)
                self.assertIn("student_id", response.data)
        self.assertFalse(ParentStudentLink.objects.exists())

    def test_missing_and_inactive_accounts_are_field_errors(self):
        self.authenticate_admin()
        self.parent.is_active = False
        self.parent.save(update_fields=("is_active",))
        response = self.client.post(self.list_url(), {
            "parent_id": self.parent.id, "student_id": self.student.id,
        })
        self.assertEqual(response.status_code, 400)
        self.assertIn("parent_id", response.data)
        self.parent.is_active = True
        self.parent.save(update_fields=("is_active",))
        self.student.is_active = False
        self.student.save(update_fields=("is_active",))
        response = self.client.post(self.list_url(), {
            "parent_id": self.parent.id, "student_id": self.student.id,
        })
        self.assertEqual(response.status_code, 400)
        self.assertIn("student_id", response.data)
        self.assertEqual(
            self.client.post(self.list_url(), {
                "parent_id": 999999, "student_id": self.student.id,
            }).status_code,
            400,
        )
        self.assertFalse(ParentStudentLink.objects.exists())

    def test_duplicate_returns_safe_conflict(self):
        self.link(verified=False)
        self.authenticate_admin()
        response = self.client.post(self.list_url(), {
            "parent_id": self.parent.id, "student_id": self.student.id,
        })
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data, {
            "code": "parent_student_link.already_exists",
            "detail": "This parent and learner are already linked.",
        })
        self.assertEqual(ParentStudentLink.objects.count(), 1)

    def test_unknown_fields_are_rejected_and_delete_is_unavailable(self):
        self.authenticate_admin()
        response = self.client.post(self.list_url(), {
            "parent_id": self.parent.id,
            "student_id": self.student.id,
            "is_verified": True,
        })
        self.assertEqual(response.status_code, 400)
        self.assertFalse(ParentStudentLink.objects.exists())
        self.assertEqual(self.client.delete(self.list_url()).status_code, 405)
        self.assertEqual(self.client.delete(self.verification_url(1)).status_code, 405)

    def test_verify_unverify_and_idempotent_update(self):
        link = self.link(verified=False)
        self.authenticate_admin()
        url = self.verification_url(link.id)
        verified = self.client.patch(url, {"is_verified": True})
        self.assertEqual(verified.status_code, 200)
        self.assertTrue(verified.data["is_verified"])
        timestamp = verified.data["updated_at"]
        repeat = self.client.patch(url, {"is_verified": True})
        self.assertEqual(repeat.status_code, 200)
        self.assertEqual(repeat.data["updated_at"], timestamp)
        unverified = self.client.patch(url, {"is_verified": False})
        self.assertEqual(unverified.status_code, 200)
        self.assertFalse(unverified.data["is_verified"])
        link.refresh_from_db()
        self.assertEqual((link.parent_id, link.student_id), (self.parent.id, self.student.id))
        self.assertEqual(self.client.patch(self.verification_url(999999), {
            "is_verified": True,
        }).status_code, 404)

    def test_verification_service_locks_the_link_row(self):
        link = self.link(verified=False)
        with CaptureQueriesContext(connection) as queries:
            set_parent_student_link_verified(link.id, True)
        self.assertTrue(any(
            "FOR UPDATE" in query["sql"]
            and "parent_portal_parentstudentlink" in query["sql"]
            for query in queries
        ))

    def test_verification_requires_active_accounts_but_unverify_does_not(self):
        link = self.link(verified=False)
        self.authenticate_admin()
        self.parent.is_active = False
        self.parent.save(update_fields=("is_active",))
        response = self.client.patch(self.verification_url(link.id), {
            "is_verified": True,
        })
        self.assertEqual(response.status_code, 400)
        self.assertIn("parent_id", response.data)
        self.parent.is_active = True
        self.parent.save(update_fields=("is_active",))
        self.student.is_active = False
        self.student.save(update_fields=("is_active",))
        response = self.client.patch(self.verification_url(link.id), {
            "is_verified": True,
        })
        self.assertEqual(response.status_code, 400)
        self.assertIn("student_id", response.data)
        link.is_verified = True
        link.save(update_fields=("is_verified",))
        response = self.client.patch(self.verification_url(link.id), {
            "is_verified": False,
        })
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["is_verified"])

    def test_permissions_on_list_create_and_verification(self):
        link = self.link(verified=False)
        for user in (self.teacher, self.student, self.parent):
            with self.subTest(role=user.role):
                self.client.force_authenticate(user=user)
                self.assertEqual(self.client.get(self.list_url()).status_code, 403)
                self.assertEqual(self.client.post(self.list_url(), {
                    "parent_id": self.parent.id, "student_id": self.student.id,
                }).status_code, 403)
                self.assertEqual(self.client.patch(self.verification_url(link.id), {
                    "is_verified": True,
                }).status_code, 403)
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(self.list_url()).status_code, 401)
        self.assertEqual(self.client.post(self.list_url(), {}).status_code, 401)
        self.assertEqual(self.client.patch(self.verification_url(link.id), {}).status_code, 401)

    def test_admin_verification_controls_existing_parent_access(self):
        link = self.link(verified=False)
        assessment = self.make_assessment()
        self.submit(assessment, self.student)
        self.client.force_authenticate(user=self.parent)
        self.assertEqual(self.client.get(reverse("parent_portal:linked-student-list")).data, [])
        self.assertEqual(self.client.get(reverse("parent_portal:reportable-result-list")).data, [])

        self.authenticate_admin()
        self.client.patch(self.verification_url(link.id), {"is_verified": True})
        self.client.force_authenticate(user=self.parent)
        self.assertEqual(len(self.client.get(reverse("parent_portal:linked-student-list")).data), 1)
        self.assertEqual(len(self.client.get(reverse("parent_portal:reportable-result-list")).data), 1)

        self.authenticate_admin()
        self.client.patch(self.verification_url(link.id), {"is_verified": False})
        self.client.force_authenticate(user=self.parent)
        self.assertEqual(self.client.get(reverse("parent_portal:linked-student-list")).data, [])
        self.assertEqual(self.client.get(reverse("parent_portal:reportable-result-list")).data, [])

    def test_unverification_revokes_existing_approved_report_access(self):
        link = self.link(verified=True)
        assessment = self.make_assessment()
        _, submission = self.submit(assessment, self.student)
        report_request = ParentReportRequest.objects.create(
            parent=self.parent,
            submission=submission,
            status=ParentReportRequest.Status.APPROVED,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        list_url = reverse("parent_portal:request-list-create")
        detail_url = reverse(
            "parent_portal:request-detail", kwargs={"request_id": report_request.id},
        )
        self.client.force_authenticate(user=self.parent)
        self.assertEqual(len(self.client.get(list_url).data), 1)
        self.assertEqual(self.client.get(detail_url).status_code, 200)

        self.authenticate_admin()
        self.assertEqual(self.client.patch(
            self.verification_url(link.id), {"is_verified": False},
        ).status_code, 200)
        self.client.force_authenticate(user=self.parent)
        self.assertEqual(self.client.get(list_url).data, [])
        self.assertEqual(self.client.get(detail_url).status_code, 404)


class ParentStudentLinkConcurrentCreateTests(TransactionTestCase):
    def test_concurrent_duplicate_creation_has_one_winner(self):
        user_model = get_user_model()
        parent = user_model.objects.create_user(
            username="race-parent", role=user_model.Role.PARENT,
        )
        student = user_model.objects.create_user(
            username="race-student", role=user_model.Role.STUDENT,
        )
        barrier = Barrier(3)

        def create():
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                try:
                    return ("created", create_parent_student_link(parent.id, student.id).id)
                except ParentStudentLinkError as exc:
                    return ("error", exc.code)
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            attempts = [executor.submit(create) for _ in range(2)]
            barrier.wait(timeout=10)
            outcomes = [attempt.result(timeout=15) for attempt in attempts]

        self.assertEqual(sum(kind == "created" for kind, _ in outcomes), 1)
        self.assertIn(("error", "already_exists"), outcomes)
        self.assertEqual(ParentStudentLink.objects.count(), 1)
        self.assertFalse(ParentStudentLink.objects.get().is_verified)
