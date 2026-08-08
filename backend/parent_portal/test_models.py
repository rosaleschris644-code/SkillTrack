from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.test import TestCase
from django.utils import timezone

from academics.models import Skill
from assessments.models import Assessment
from assessments.models import Choice
from assessments.models import Question
from assessments.models import QuestionSkill
from assessments.models import StudentAssessmentAssignment
from assessments.models import Submission

from .models import ParentReportRequest
from .models import ParentStudentLink


class ParentStudentLinkModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.parent = user_model.objects.create_user(
            username="link-parent", password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.student = user_model.objects.create_user(
            username="link-student", password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.teacher = user_model.objects.create_user(
            username="link-teacher", password="test-password",
            role=user_model.Role.TEACHER,
        )

    def test_valid_link_is_created(self):
        link = ParentStudentLink(parent=self.parent, student=self.student)
        link.full_clean()
        link.save()
        self.assertFalse(link.is_verified)

    def test_invalid_parent_role_is_rejected(self):
        link = ParentStudentLink(parent=self.teacher, student=self.student)
        with self.assertRaises(ValidationError):
            link.full_clean()

    def test_invalid_student_role_is_rejected(self):
        link = ParentStudentLink(parent=self.parent, student=self.teacher)
        with self.assertRaises(ValidationError):
            link.full_clean()

    def test_duplicate_link_is_rejected(self):
        ParentStudentLink.objects.create(parent=self.parent, student=self.student)
        with self.assertRaises(IntegrityError):
            ParentStudentLink.objects.create(
                parent=self.parent, student=self.student,
            )


class ParentReportRequestModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="prr-teacher", password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.parent = user_model.objects.create_user(
            username="prr-parent", password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.student = user_model.objects.create_user(
            username="prr-student", password="test-password",
            role=user_model.Role.STUDENT,
        )
        assessment = Assessment.objects.create(
            created_by=cls.teacher,
            title="Model Test Assessment",
            subject="Mathematics",
            status=Assessment.Status.PUBLISHED,
        )
        question = Question.objects.create(
            assessment=assessment, prompt="1+1?", position=1, points=1,
        )
        Choice.objects.create(
            question=question, text="2", position=1, is_correct=True,
        )
        skill, _ = Skill.objects.get_or_create(name="Addition")
        QuestionSkill.objects.create(question=question, skill=skill)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment, student=cls.student,
        )
        cls.submission = Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=1,
            total_points=1,
        )

    def test_new_request_starts_pending_with_no_reviewer(self):
        report_request = ParentReportRequest(
            parent=self.parent, submission=self.submission,
        )
        report_request.full_clean()
        report_request.save()
        self.assertEqual(report_request.status, ParentReportRequest.Status.PENDING)
        self.assertIsNone(report_request.reviewed_by)
        self.assertIsNone(report_request.reviewed_at)

    def test_pending_with_reviewer_is_rejected(self):
        report_request = ParentReportRequest(
            parent=self.parent,
            submission=self.submission,
            status=ParentReportRequest.Status.PENDING,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        with self.assertRaises(ValidationError):
            report_request.full_clean()

    def test_approved_without_reviewer_is_rejected(self):
        report_request = ParentReportRequest(
            parent=self.parent,
            submission=self.submission,
            status=ParentReportRequest.Status.APPROVED,
        )
        with self.assertRaises(ValidationError):
            report_request.full_clean()

    def test_invalid_parent_role_is_rejected(self):
        report_request = ParentReportRequest(
            parent=self.teacher, submission=self.submission,
        )
        with self.assertRaises(ValidationError):
            report_request.full_clean()

    def test_duplicate_request_for_same_parent_and_submission_is_rejected(self):
        ParentReportRequest.objects.create(
            parent=self.parent, submission=self.submission,
        )
        with self.assertRaises(IntegrityError):
            ParentReportRequest.objects.create(
                parent=self.parent, submission=self.submission,
            )

    def test_database_constraint_blocks_lifecycle_violation_bypassing_clean(self):
        with self.assertRaises(Exception):
            ParentReportRequest.objects.create(
                parent=self.parent,
                submission=self.submission,
                status=ParentReportRequest.Status.APPROVED,
            )
