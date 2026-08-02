import json
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Assessment
from .models import Choice
from .models import Question
from .models import StudentAssessmentAssignment
from .models import Submission


class TeacherAssignmentAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="assign-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="other-assign-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin_user = user_model.objects.create_user(
            username="assign-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="assign-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.inactive_student = user_model.objects.create_user(
            username="assign-inactive-student",
            password="test-password",
            role=user_model.Role.STUDENT,
            is_active=False,
        )
        cls.parent = user_model.objects.create_user(
            username="assign-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.teacher)

    def make_assessment(self, *, owner=None, status_value=None, **overrides):
        values = {
            "created_by": owner or self.teacher,
            "title": "Assignment API Assessment",
            "subject": "Mathematics",
            "status": status_value or Assessment.Status.PUBLISHED,
            "duration_minutes": 30,
        }
        values.update(overrides)
        return Assessment.objects.create(**values)

    def add_question(self, assessment):
        question = Question.objects.create(
            assessment=assessment,
            prompt="What is 1 + 1?",
            position=1,
            points=1,
        )
        Choice.objects.create(
            question=question, text="Two", position=1, is_correct=True,
        )
        Choice.objects.create(
            question=question, text="Three", position=2, is_correct=False,
        )
        return question

    def assignable_url(self):
        return reverse("assessments:assignable-list")

    def list_url(self, assessment_id):
        return reverse(
            "assessments:assignment-list-create",
            kwargs={"assessment_id": assessment_id},
        )

    def detail_url(self, assessment_id, assignment_id):
        return reverse(
            "assessments:assignment-detail",
            kwargs={
                "assessment_id": assessment_id,
                "assignment_id": assignment_id,
            },
        )

    def test_teacher_can_list_own_assignments(self):
        assessment = self.make_assessment()
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        self.authenticate(self.teacher)

        response = self.client.get(self.list_url(assessment.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["id"], assignment.pk)
        self.assertEqual(response.data[0]["student_id"], self.student.pk)
        self.assertFalse(response.data[0]["is_submitted"])

    def test_other_teacher_cannot_list_assignments(self):
        assessment = self.make_assessment()
        self.authenticate(self.other_teacher)

        response = self.client.get(self.list_url(assessment.pk))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_student_and_parent_are_forbidden(self):
        assessment = self.make_assessment()
        for user in (self.student, self.parent):
            self.authenticate(user)
            response = self.client.get(self.list_url(assessment.pk))
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_can_assign_a_student(self):
        assessment = self.make_assessment()
        self.authenticate(self.teacher)

        response = self.client.post(
            self.list_url(assessment.pk),
            {"student_id": self.student.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["student_id"], self.student.pk)
        self.assertTrue(
            StudentAssessmentAssignment.objects.filter(
                assessment=assessment,
                student=self.student,
            ).exists()
        )

    def test_admin_can_assign_a_student(self):
        assessment = self.make_assessment(owner=self.admin_user)
        self.authenticate(self.admin_user)

        response = self.client.post(
            self.list_url(assessment.pk),
            {"student_id": self.student.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_other_teacher_cannot_assign_to_assessment_they_do_not_own(self):
        assessment = self.make_assessment()
        self.authenticate(self.other_teacher)

        response = self.client.post(
            self.list_url(assessment.pk),
            {"student_id": self.student.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(
            StudentAssessmentAssignment.objects.filter(
                assessment=assessment,
            ).exists()
        )

    def test_cannot_assign_to_a_draft_assessment(self):
        assessment = self.make_assessment(status_value=Assessment.Status.DRAFT)
        self.authenticate(self.teacher)

        response = self.client.post(
            self.list_url(assessment.pk),
            {"student_id": self.student.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "assessment.not_published")
        self.assertEqual(
            response.data["detail"],
            "Only published assessments can be assigned.",
        )

    def test_cannot_assign_an_inactive_student(self):
        assessment = self.make_assessment()
        self.authenticate(self.teacher)

        response = self.client.post(
            self.list_url(assessment.pk),
            {"student_id": self.inactive_student.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "student.ineligible")
        self.assertEqual(response.data["detail"], "Select an active student.")

    def test_cannot_assign_a_non_student_role(self):
        assessment = self.make_assessment()
        self.authenticate(self.teacher)

        response = self.client.post(
            self.list_url(assessment.pk),
            {"student_id": self.parent.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "student.ineligible")

    def test_nonexistent_student_id_is_ineligible_and_not_leaked(self):
        assessment = self.make_assessment()
        self.authenticate(self.teacher)
        nonexistent_id = 999999

        response = self.client.post(
            self.list_url(assessment.pk),
            {"student_id": nonexistent_id},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "student.ineligible")
        self.assertEqual(response.data["detail"], "Select an active student.")
        body = json.dumps(response.data)
        self.assertNotIn(str(nonexistent_id), body)

    def test_missing_student_id_is_a_bad_request(self):
        assessment = self.make_assessment()
        self.authenticate(self.teacher)

        response = self.client.post(
            self.list_url(assessment.pk),
            {},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_malformed_student_id_is_a_bad_request(self):
        assessment = self.make_assessment()
        self.authenticate(self.teacher)

        response = self.client.post(
            self.list_url(assessment.pk),
            {"student_id": "not-an-id"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_unknown_assessment_list_is_not_found(self):
        self.authenticate(self.teacher)

        response = self.client.get(self.list_url(999999))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_unknown_assessment_assign_is_not_found(self):
        self.authenticate(self.teacher)

        response = self.client.post(
            self.list_url(999999),
            {"student_id": self.student.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(StudentAssessmentAssignment.objects.exists())

    def test_unexpected_validation_error_falls_back_to_assignment_invalid(self):
        assessment = self.make_assessment()
        self.authenticate(self.teacher)

        with patch(
            "assessments.models.StudentAssessmentAssignment.full_clean",
            side_effect=ValidationError(
                "Some unrelated internal invariant failed.",
                code="unexpected.internal_error",
            ),
        ):
            response = self.client.post(
                self.list_url(assessment.pk),
                {"student_id": self.student.pk},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "assignment.invalid")
        self.assertEqual(
            response.data["detail"],
            "The assignment request could not be completed.",
        )
        body = json.dumps(response.data)
        self.assertNotIn("unrelated internal invariant", body)
        self.assertFalse(
            StudentAssessmentAssignment.objects.filter(
                assessment=assessment,
                student=self.student,
            ).exists()
        )

    def test_duplicate_assignment_is_a_conflict(self):
        assessment = self.make_assessment()
        StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        self.authenticate(self.teacher)

        response = self.client.post(
            self.list_url(assessment.pk),
            {"student_id": self.student.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["code"], "assignment.already_exists")
        self.assertEqual(
            response.data["detail"],
            "This student is already assigned to this assessment.",
        )

    def test_teacher_can_unassign_a_student_without_a_submission(self):
        assessment = self.make_assessment()
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        self.authenticate(self.teacher)

        response = self.client.delete(
            self.detail_url(assessment.pk, assignment.pk)
        )

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(
            StudentAssessmentAssignment.objects.filter(pk=assignment.pk).exists()
        )

    def test_cannot_unassign_a_student_who_already_submitted(self):
        assessment = self.make_assessment()
        self.add_question(assessment)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=1,
            total_points=1,
        )
        self.authenticate(self.teacher)

        response = self.client.delete(
            self.detail_url(assessment.pk, assignment.pk)
        )

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["code"], "assignment.has_submission")
        self.assertEqual(
            response.data["detail"],
            "This assignment cannot be removed because the student has "
            "already submitted the assessment.",
        )
        self.assertTrue(
            StudentAssessmentAssignment.objects.filter(pk=assignment.pk).exists()
        )

    def test_other_teacher_cannot_unassign(self):
        assessment = self.make_assessment()
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        self.authenticate(self.other_teacher)

        response = self.client.delete(
            self.detail_url(assessment.pk, assignment.pk)
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(
            StudentAssessmentAssignment.objects.filter(pk=assignment.pk).exists()
        )

    def test_unassign_unknown_assignment_is_not_found(self):
        assessment = self.make_assessment()
        self.authenticate(self.teacher)

        response = self.client.delete(self.detail_url(assessment.pk, 999999))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class AssignableAssessmentAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="assignable-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="other-assignable-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin_user = user_model.objects.create_user(
            username="assignable-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="assignable-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.other_student = user_model.objects.create_user(
            username="assignable-other-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="assignable-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.teacher)

    def url(self):
        return reverse("assessments:assignable-list")

    def make_assessment(self, *, owner=None, status_value=None, **overrides):
        values = {
            "created_by": owner or self.teacher,
            "title": "Assignable Assessment",
            "subject": "Mathematics",
            "status": status_value or Assessment.Status.PUBLISHED,
            "duration_minutes": 30,
        }
        values.update(overrides)
        return Assessment.objects.create(**values)

    def test_returns_only_the_actors_published_assessments(self):
        published = self.make_assessment()
        self.make_assessment(status_value=Assessment.Status.DRAFT)
        self.make_assessment(owner=self.other_teacher)
        self.authenticate(self.teacher)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        ids = [item["id"] for item in response.data]
        self.assertEqual(ids, [published.pk])

    def test_own_draft_assessment_is_excluded(self):
        self.make_assessment(status_value=Assessment.Status.DRAFT)
        self.authenticate(self.teacher)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    def test_another_creators_published_assessment_is_excluded(self):
        self.make_assessment(owner=self.other_teacher)
        self.authenticate(self.teacher)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    def test_assigned_student_count_is_accurate(self):
        assessment = self.make_assessment()
        StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.other_student,
        )
        self.authenticate(self.teacher)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        item = next(row for row in response.data if row["id"] == assessment.pk)
        self.assertEqual(item["assigned_student_count"], 2)
        self.assertEqual(
            set(item.keys()),
            {"id", "title", "subject", "assigned_student_count"},
        )

    def test_admin_is_owner_scoped_like_a_teacher(self):
        own_assessment = self.make_assessment(owner=self.admin_user)
        self.make_assessment(owner=self.teacher)
        self.authenticate(self.admin_user)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        ids = [item["id"] for item in response.data]
        self.assertEqual(ids, [own_assessment.pk])

    def test_student_and_parent_are_forbidden(self):
        self.make_assessment()
        for user in (self.student, self.parent):
            self.authenticate(user)
            response = self.client.get(self.url())
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_unauthenticated_is_rejected(self):
        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
