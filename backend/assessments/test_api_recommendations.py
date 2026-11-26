import importlib
import json
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from django.db.migrations.operations.models import CreateModel
from django.db.models.deletion import ProtectedError
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import Skill

from .models import Assessment
from .models import Choice
from .models import Question
from .models import QuestionSkill
from .models import ResultRecommendation
from .models import StudentAnswer
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentAttempt
from .models import Submission
from .services import archive_assessment, compute_skill_breakdown

SAMPLE_CONTENT = {
    "summary": "Solid performance overall.",
    "strengths": ["Addition"],
    "focus_areas": ["Subtraction"],
    "recommended_actions": ["Practice subtraction word problems."],
}

EDITED_CONTENT = {
    "summary": "Teacher-revised summary of a solid result.",
    "strengths": ["Addition", "Careful checking"],
    "focus_areas": ["Subtraction"],
    "recommended_actions": ["Try five extra subtraction problems tonight."],
}

# Every generate() call in these tests is patched to this fixed result, so
# API/lifecycle behavior is tested independently of provider behavior
# (covered separately in test_recommendations_provider.py). No test in this
# file makes a live Gemini or network call.
MOCK_GENERATION_RESULT = (SAMPLE_CONTENT, ResultRecommendation.Source.RULE_BASED)


class ResultRecommendationModelTests(TestCase):
    """Model and migration-level lifecycle tests (Phase 12: Model and lifecycle)."""

    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="model-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="model-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.assessment = Assessment.objects.create(
            created_by=cls.teacher,
            title="Model Lifecycle Assessment",
            subject="Mathematics",
            status=Assessment.Status.PUBLISHED,
        )
        question = Question.objects.create(
            assessment=cls.assessment, prompt="Q", position=1, points=1,
        )
        correct = Choice.objects.create(
            question=question, text="Right", position=1, is_correct=True,
        )
        Choice.objects.create(question=question, text="Wrong", position=2, is_correct=False)
        skill = Skill.objects.create(name="Addition")
        QuestionSkill.objects.create(question=question, skill=skill)
        cls.assignment = StudentAssessmentAssignment.objects.create(
            assessment=cls.assessment, student=cls.student,
        )
        cls.submission = Submission.objects.create(
            assignment=cls.assignment,
            status=Submission.Status.SCORED,
            earned_points=1,
            total_points=1,
        )
        StudentAnswer.objects.create(
            submission=cls.submission,
            question=question,
            selected_choice=correct,
            is_correct=True,
            points_awarded=1,
        )

    def test_valid_pending_state(self):
        recommendation = ResultRecommendation(
            submission=self.submission,
            status=ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=SAMPLE_CONTENT,
        )
        recommendation.full_clean()
        recommendation.save()
        self.assertIsNone(recommendation.final_content)
        self.assertIsNone(recommendation.reviewed_by_id)
        self.assertIsNone(recommendation.reviewed_at)

    def test_valid_approved_state(self):
        recommendation = ResultRecommendation(
            submission=self.submission,
            status=ResultRecommendation.Status.APPROVED,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=SAMPLE_CONTENT,
            final_content=SAMPLE_CONTENT,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        recommendation.full_clean()
        recommendation.save()

    def test_valid_rejected_state(self):
        recommendation = ResultRecommendation(
            submission=self.submission,
            status=ResultRecommendation.Status.REJECTED,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=SAMPLE_CONTENT,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        recommendation.full_clean()
        recommendation.save()

    def test_pending_with_reviewer_is_invalid(self):
        recommendation = ResultRecommendation(
            submission=self.submission,
            status=ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=SAMPLE_CONTENT,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        with self.assertRaises(DjangoValidationError):
            recommendation.full_clean()

    def test_approved_missing_final_content_is_invalid(self):
        recommendation = ResultRecommendation(
            submission=self.submission,
            status=ResultRecommendation.Status.APPROVED,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=SAMPLE_CONTENT,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        with self.assertRaises(DjangoValidationError):
            recommendation.full_clean()

    def test_approved_missing_reviewer_is_invalid(self):
        recommendation = ResultRecommendation(
            submission=self.submission,
            status=ResultRecommendation.Status.APPROVED,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=SAMPLE_CONTENT,
            final_content=SAMPLE_CONTENT,
            reviewed_at=timezone.now(),
        )
        with self.assertRaises(DjangoValidationError):
            recommendation.full_clean()

    def test_rejected_with_final_content_is_invalid(self):
        recommendation = ResultRecommendation(
            submission=self.submission,
            status=ResultRecommendation.Status.REJECTED,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=SAMPLE_CONTENT,
            final_content=SAMPLE_CONTENT,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        with self.assertRaises(DjangoValidationError):
            recommendation.full_clean()

    def test_only_one_recommendation_per_submission(self):
        ResultRecommendation.objects.create(
            submission=self.submission,
            status=ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=SAMPLE_CONTENT,
        )
        with self.assertRaises(IntegrityError):
            ResultRecommendation.objects.create(
                submission=self.submission,
                status=ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
                source=ResultRecommendation.Source.RULE_BASED,
                generated_content=SAMPLE_CONTENT,
            )

    def test_submission_is_protected_while_recommendation_exists(self):
        ResultRecommendation.objects.create(
            submission=self.submission,
            status=ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=SAMPLE_CONTENT,
        )
        with self.assertRaises(ProtectedError):
            self.submission.delete()

    def test_reviewer_is_protected_while_referenced(self):
        ResultRecommendation.objects.create(
            submission=self.submission,
            status=ResultRecommendation.Status.APPROVED,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=SAMPLE_CONTENT,
            final_content=SAMPLE_CONTENT,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        with self.assertRaises(ProtectedError):
            self.teacher.delete()

    def test_migration_contains_only_the_approved_model(self):
        module = importlib.import_module(
            "assessments.migrations.0005_resultrecommendation",
        )
        migration = module.Migration
        self.assertEqual(len(migration.operations), 1)
        operation = migration.operations[0]
        self.assertIsInstance(operation, CreateModel)
        self.assertEqual(operation.name, "ResultRecommendation")
        self.assertIn(
            ("assessments", "0004_submission_studentanswer"),
            migration.dependencies,
        )


class TeacherRecommendationAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="rec-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="other-rec-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin_user = user_model.objects.create_user(
            username="rec-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="rec-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.other_student = user_model.objects.create_user(
            username="rec-other-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="rec-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.teacher)

    def make_assessment(self, *, owner=None, **overrides):
        values = {
            "created_by": owner or self.teacher,
            "title": "Recommendation API Assessment",
            "subject": "Mathematics",
            "status": Assessment.Status.PUBLISHED,
            "duration_minutes": 30,
        }
        values.update(overrides)
        return Assessment.objects.create(**values)

    def add_question(self, assessment, *, points=1, skill_name="Addition"):
        question = Question.objects.create(
            assessment=assessment,
            prompt="What is 1 + 1?",
            position=assessment.questions.count() + 1,
            points=points,
        )
        correct = Choice.objects.create(
            question=question, text="Two", position=1, is_correct=True,
        )
        Choice.objects.create(
            question=question, text="Three", position=2, is_correct=False,
        )
        skill, _ = Skill.objects.get_or_create(name=skill_name)
        QuestionSkill.objects.create(question=question, skill=skill)
        return question, correct

    def submit(self, assessment, student, *, correct=True):
        question, correct_choice = self.add_question(assessment)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment, student=student,
        )
        submission = Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=question.points if correct else 0,
            total_points=question.points,
        )
        StudentAnswer.objects.create(
            submission=submission,
            question=question,
            selected_choice=correct_choice,
            is_correct=correct,
            points_awarded=question.points if correct else 0,
        )
        return assignment, submission

    def generate_url(self, assessment_id, assignment_id):
        return reverse(
            "assessments:recommendation-generate",
            kwargs={"assessment_id": assessment_id, "assignment_id": assignment_id},
        )

    def detail_url(self, assessment_id, assignment_id):
        return reverse(
            "assessments:recommendation-detail",
            kwargs={"assessment_id": assessment_id, "assignment_id": assignment_id},
        )

    def submission_detail_url(self, assessment_id, submission_id):
        return reverse(
            "assessments:submission-recommendation-detail",
            kwargs={"assessment_id": assessment_id, "submission_id": submission_id},
        )

    def submission_generate_url(self, assessment_id, submission_id):
        return reverse(
            "assessments:submission-recommendation-generate",
            kwargs={"assessment_id": assessment_id, "submission_id": submission_id},
        )

    def pending_recommendation(self, submission):
        return ResultRecommendation.objects.create(
            submission=submission,
            status=ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=SAMPLE_CONTENT,
        )

    def generate(self, assessment_id, assignment_id):
        with patch(
            "assessments.recommendations.generate_recommendation_content",
            return_value=MOCK_GENERATION_RESULT,
        ):
            return self.client.post(self.generate_url(assessment_id, assignment_id))

    # --- unauthenticated / role denial ---

    def test_unauthenticated_generate_is_rejected(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        response = self.generate(assessment.pk, assignment.pk)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_unauthenticated_detail_is_rejected(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        response = self.client.get(self.detail_url(assessment.pk, assignment.pk))
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_and_parent_are_forbidden(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        for user in (self.student, self.parent):
            self.authenticate(user)
            self.assertEqual(
                self.generate(assessment.pk, assignment.pk).status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(
                self.client.get(self.detail_url(assessment.pk, assignment.pk)).status_code,
                status.HTTP_403_FORBIDDEN,
            )

    # --- generate ---

    def test_teacher_generates_pending_recommendation(self):
        assessment = self.make_assessment()
        assignment, submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)

        response = self.generate(assessment.pk, assignment.pk)

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["status"], "PENDING_TEACHER_REVIEW")
        self.assertEqual(response.data["source"], "RULE_BASED")
        self.assertEqual(response.data["generated_content"], SAMPLE_CONTENT)
        self.assertIsNone(response.data["final_content"])
        self.assertFalse(response.data["is_teacher_revised"])
        self.assertIsNone(response.data["reviewed_at"])
        self.assertTrue(
            ResultRecommendation.objects.filter(submission=submission).exists(),
        )

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True,
                       AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"topic":["GEMINI","GROQ"]}')
    def test_topic_pilot_recommendation_stays_legacy_and_pending(self):
        assessment = self.make_assessment()
        assignment, submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        with patch("assessments.recommendations.generate_with_gemini", return_value=SAMPLE_CONTENT) as legacy, patch(
            "assessments.question_generation.QuestionProviderAdapter.generate",
        ) as backup:
            response = self.client.post(self.generate_url(assessment.pk, assignment.pk))
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual((response.data["source"], response.data["status"]),
                         ("GEMINI", "PENDING_TEACHER_REVIEW"))
        self.assertEqual(ResultRecommendation.objects.get(submission=submission).generated_content, SAMPLE_CONTENT)
        legacy.assert_called_once()
        backup.assert_not_called()

    def test_admin_generates_for_own_assessment(self):
        assessment = self.make_assessment(owner=self.admin_user)
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.admin_user)

        response = self.generate(assessment.pk, assignment.pk)

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_admin_has_no_global_access(self):
        assessment = self.make_assessment(owner=self.teacher)
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.admin_user)

        response = self.generate(assessment.pk, assignment.pk)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_cross_owner_generate_is_generic_404(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.other_teacher)

        response = self.generate(assessment.pk, assignment.pk)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_archived_assessment_recommendation_mutations_are_read_only(self):
        assessment = self.make_assessment(status=Assessment.Status.ARCHIVED)
        assignment, submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)

        archived_error = {"code": "assessment.archived", "detail": "Archived assessments are read-only."}
        generate_urls = (
            self.generate_url(assessment.pk, assignment.pk),
            self.submission_generate_url(assessment.pk, submission.pk),
        )
        with patch("assessments.recommendations.generate_recommendation_content") as generator:
            for url in generate_urls:
                with self.subTest(url=url):
                    generated = self.client.post(url)
                    self.assertEqual(generated.status_code, status.HTTP_409_CONFLICT)
                    self.assertEqual(generated.data, archived_error)
            generator.assert_not_called()
        rows = ResultRecommendation.objects.filter(submission=submission)
        self.assertFalse(rows.exists())
        recommendation = self.pending_recommendation(submission)
        before = rows.values().get()

        for url in (self.detail_url(assessment.pk, assignment.pk),
                    self.submission_detail_url(assessment.pk, submission.pk)):
            for payload in ({"action": "approve"}, {"action": "approve", "content": EDITED_CONTENT},
                            {"action": "reject"}):
                with self.subTest(url=url, payload=payload):
                    response = self.client.patch(url, payload, format="json")
                    self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
                    self.assertEqual(response.data, archived_error)
                    self.assertEqual(rows.values().get(), before)
            detail = self.client.get(url)
            self.assertEqual(detail.status_code, status.HTTP_200_OK)
            self.assertEqual(detail.data["id"], recommendation.pk)
            self.assertEqual(detail.data["status"], "PENDING_TEACHER_REVIEW")
            self.assertEqual(detail.data["generated_content"], SAMPLE_CONTENT)
        result = self.client.get(reverse(
            "assessments:teacher-submission-result-detail",
            kwargs={"assessment_id": assessment.pk, "submission_id": submission.pk},
        ))
        self.assertEqual(result.status_code, status.HTTP_200_OK)
        self.assertEqual(result.data["id"], submission.pk)

    def test_archive_after_generation_begins_prevents_recommendation_persistence(self):
        assessment = self.make_assessment(status=Assessment.Status.CLOSED)
        assignment, submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)

        def archive_during_generation(eligible_submission):
            self.assertEqual(eligible_submission.pk, submission.pk)
            archive_assessment(assessment.pk, self.teacher)
            return MOCK_GENERATION_RESULT

        with patch("assessments.recommendations.generate_recommendation_content",
                   side_effect=archive_during_generation) as generator:
            response = self.client.post(self.generate_url(assessment.pk, assignment.pk))
        generator.assert_called_once()
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data, {"code": "assessment.archived", "detail": "Archived assessments are read-only."})
        assessment.refresh_from_db()
        self.assertEqual(assessment.status, Assessment.Status.ARCHIVED)
        self.assertFalse(ResultRecommendation.objects.filter(submission=submission).exists())

    def test_missing_assessment_generate_is_404(self):
        self.authenticate(self.teacher)
        response = self.generate(999999, 1)
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_mismatched_assignment_generate_is_404(self):
        owned_assessment = self.make_assessment()
        other_assessment = self.make_assessment(
            owner=self.teacher, title="Different assessment",
        )
        other_assignment, _submission = self.submit(other_assessment, self.student)
        self.authenticate(self.teacher)

        response = self.generate(owned_assessment.pk, other_assignment.pk)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_unsubmitted_assignment_generate_is_404(self):
        assessment = self.make_assessment()
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment, student=self.student,
        )
        self.authenticate(self.teacher)

        response = self.generate(assessment.pk, assignment.pk)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(ResultRecommendation.objects.exists())

    def test_repeated_generation_creates_no_duplicate(self):
        assessment = self.make_assessment()
        assignment, submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)

        first = self.generate(assessment.pk, assignment.pk)
        second = self.generate(assessment.pk, assignment.pk)

        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(second.data["code"], "recommendation.already_exists")
        self.assertEqual(
            ResultRecommendation.objects.filter(submission=submission).count(), 1,
        )

    # --- detail GET ---

    def test_teacher_get_detail_returns_expected_fields(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        self.generate(assessment.pk, assignment.pk)

        response = self.client.get(self.detail_url(assessment.pk, assignment.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            set(response.data.keys()),
            {
                "id",
                "status",
                "source",
                "generated_content",
                "final_content",
                "is_teacher_revised",
                "reviewed_at",
                "created_at",
                "updated_at",
            },
        )

    def test_cross_owner_detail_is_generic_404(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        self.generate(assessment.pk, assignment.pk)

        self.authenticate(self.other_teacher)
        response = self.client.get(self.detail_url(assessment.pk, assignment.pk))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_detail_before_generation_is_404(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)

        response = self.client.get(self.detail_url(assessment.pk, assignment.pk))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    # --- approve / edit-approve / reject ---

    def test_closed_owner_can_generate_and_review_without_changing_result(self):
        for payload, expected_status, expected_content in (
            ({"action": "approve"}, "APPROVED", SAMPLE_CONTENT),
            ({"action": "approve", "content": EDITED_CONTENT}, "APPROVED", EDITED_CONTENT),
            ({"action": "reject"}, "REJECTED", None),
        ):
            with self.subTest(payload=payload):
                assessment = self.make_assessment(status=Assessment.Status.CLOSED)
                assignment, submission = self.submit(assessment, self.student)
                submissions = Submission.objects.filter(pk=submission.pk)
                answers = StudentAnswer.objects.filter(submission=submission).order_by("pk")
                score_before = submissions.values().get()
                answers_before = list(answers.values())
                skills_before = compute_skill_breakdown(submission)
                self.assertTrue(skills_before)
                self.authenticate(self.teacher)
                url = self.detail_url(assessment.pk, assignment.pk)
                self.assertEqual(self.client.get(url).status_code, status.HTTP_404_NOT_FOUND)
                generated = self.generate(assessment.pk, assignment.pk)
                self.assertEqual(generated.status_code, status.HTTP_201_CREATED)
                self.assertEqual(generated.data["status"], "PENDING_TEACHER_REVIEW")
                self.assertIsNone(generated.data["final_content"])
                self.assertEqual(self.client.get(url).data["status"], "PENDING_TEACHER_REVIEW")
                reviewed = self.client.patch(url, payload, format="json")
                self.assertEqual(reviewed.status_code, status.HTTP_200_OK)
                self.assertEqual(reviewed.data["status"], expected_status)
                self.assertEqual(reviewed.data["final_content"], expected_content)
                recommendation = ResultRecommendation.objects.get(submission=submission)
                self.assertEqual(recommendation.status, expected_status)
                self.assertEqual(recommendation.final_content, expected_content)
                self.assertEqual(recommendation.generated_content, SAMPLE_CONTENT)
                self.assertEqual(recommendation.reviewed_by_id, self.teacher.pk)
                self.assertEqual(submissions.values().get(), score_before)
                self.assertEqual(list(answers.values()), answers_before)
                submission.refresh_from_db()
                self.assertEqual(compute_skill_breakdown(submission), skills_before)

    def test_pending_review_patch_denies_nonowners_and_other_roles_on_both_routes(self):
        assessment = self.make_assessment(status=Assessment.Status.CLOSED)
        assignment, submission = self.submit(assessment, self.student)
        self.pending_recommendation(submission)
        rows = ResultRecommendation.objects.filter(submission=submission)
        before = rows.values().get()
        for url in (self.detail_url(assessment.pk, assignment.pk),
                    self.submission_detail_url(assessment.pk, submission.pk)):
            for actor, expected in (
                (self.other_teacher, status.HTTP_404_NOT_FOUND),
                (self.admin_user, status.HTTP_404_NOT_FOUND),
                (self.student, status.HTTP_403_FORBIDDEN),
                (self.parent, status.HTTP_403_FORBIDDEN),
                (None, status.HTTP_401_UNAUTHORIZED),
            ):
                self.client.force_authenticate(user=actor)
                for payload in ({"action": "approve", "content": EDITED_CONTENT}, {"action": "reject"},
                                {"action": "regenerate"}):
                    with self.subTest(url=url, actor=actor, action=payload["action"]):
                        response = self.client.patch(url, payload, format="json")
                        self.assertEqual(response.status_code, expected)
                        self.assertEqual(set(response.data), {"detail"})
                        self.assertEqual(rows.values().get(), before)

    def test_regeneration_replaces_only_pending_content_on_both_routes(self):
        self.authenticate()
        for use_submission in (False, True):
            with self.subTest(use_submission=use_submission):
                assessment = self.make_assessment(status=Assessment.Status.CLOSED)
                assignment, submission = self.submit(assessment, self.student)
                original = self.pending_recommendation(submission)
                before = Submission.objects.values().get(pk=submission.pk)
                answers = list(submission.answers.values())
                skills = compute_skill_breakdown(submission)
                url = (self.submission_detail_url(assessment.pk, submission.pk) if use_submission
                       else self.detail_url(assessment.pk, assignment.pk))
                with patch("assessments.recommendations.generate_recommendation_content",
                           return_value=(EDITED_CONTENT, ResultRecommendation.Source.GEMINI)) as generate:
                    response = self.client.patch(url, {"action": "regenerate"}, format="json")
                generate.assert_called_once_with(submission)
                self.assertEqual(response.status_code, 200, response.data)
                self.assertEqual(response.data["id"], original.pk)
                self.assertEqual(response.data["status"], "PENDING_TEACHER_REVIEW")
                self.assertEqual(response.data["source"], "GEMINI")
                self.assertEqual(response.data["generated_content"], EDITED_CONTENT)
                self.assertIsNone(response.data["final_content"])
                self.assertIsNone(response.data["reviewed_at"])
                self.assertEqual(ResultRecommendation.objects.filter(submission=submission).count(), 1)
                self.assertEqual(Submission.objects.values().get(pk=submission.pk), before)
                self.assertEqual(list(submission.answers.values()), answers)
                self.assertEqual(compute_skill_breakdown(submission), skills)

    def test_regeneration_keeps_draft_on_invalid_content(self):
        assessment = self.make_assessment()
        _, submission = self.submit(assessment, self.student)
        original = self.pending_recommendation(submission)
        before = ResultRecommendation.objects.values().get(pk=original.pk)
        self.authenticate()
        url = self.submission_detail_url(assessment.pk, submission.pk)
        with patch("assessments.recommendations.generate_recommendation_content",
                   return_value=({"summary": "unsafe or incomplete draft"}, ResultRecommendation.Source.GEMINI)):
            response = self.client.patch(url, {"action": "regenerate"}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["code"], "recommendation.regeneration_failed")
        self.assertEqual(ResultRecommendation.objects.values().get(pk=original.pk), before)

    def test_regeneration_never_overwrites_a_review_or_another_regeneration(self):
        self.authenticate()
        for winner in ("approve", "reject", "regenerate", "archive"):
            with self.subTest(winner=winner):
                assessment = self.make_assessment(status=Assessment.Status.CLOSED)
                assignment, submission = self.submit(assessment, self.student)
                original = self.pending_recommendation(submission)
                url = self.detail_url(assessment.pk, assignment.pk)

                def generate_after_intervening_change(_submission):
                    if winner == "archive":
                        archive_assessment(assessment.pk, self.teacher)
                    else:
                        with patch("assessments.recommendations.generate_recommendation_content",
                                   return_value=(EDITED_CONTENT, ResultRecommendation.Source.RULE_BASED)):
                            review = self.client.patch(url, {"action": winner}, format="json")
                        self.assertEqual(review.status_code, 200)
                    winning_row.update(ResultRecommendation.objects.values().get(pk=original.pk))
                    return ({**SAMPLE_CONTENT, "summary": "Late replacement"}, ResultRecommendation.Source.GEMINI)

                winning_row = {}
                with patch("assessments.recommendations.generate_recommendation_content",
                           side_effect=generate_after_intervening_change):
                    response = self.client.patch(url, {"action": "regenerate"}, format="json")
                self.assertEqual(response.status_code, 409, response.data)
                self.assertEqual(response.data["code"], {
                    "archive": "assessment.archived",
                    "regenerate": "recommendation.changed",
                }.get(winner, "recommendation.invalid_transition"))
                self.assertEqual(ResultRecommendation.objects.values().get(pk=original.pk), winning_row)
                if winner != "regenerate":
                    with patch("assessments.recommendations.generate_recommendation_content") as generator:
                        blocked = self.client.patch(url, {"action": "regenerate"}, format="json")
                    self.assertEqual(blocked.status_code, 409)
                    generator.assert_not_called()

    def test_submission_specific_approve_without_edits_supports_nullable_attempt(self):
        assessment = self.make_assessment()
        _assignment, submission = self.submit(assessment, self.student)
        recommendation = self.pending_recommendation(submission)
        submitted_at = submission.submitted_at
        self.assertIsNone(submission.attempt_id)
        self.authenticate(self.teacher)

        response = self.client.patch(
            self.submission_detail_url(assessment.pk, submission.pk),
            {"action": "approve"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], "APPROVED")
        self.assertEqual(response.data["final_content"], SAMPLE_CONTENT)
        self.assertFalse(response.data["is_teacher_revised"])
        recommendation.refresh_from_db()
        submission.refresh_from_db()
        self.assertEqual(recommendation.generated_content, SAMPLE_CONTENT)
        self.assertEqual(recommendation.final_content, SAMPLE_CONTENT)
        self.assertEqual(recommendation.reviewed_by_id, self.teacher.pk)
        self.assertIsNotNone(recommendation.reviewed_at)
        self.assertEqual(submission.submitted_at, submitted_at)
        self.assertEqual((submission.earned_points, submission.total_points), (1, 1))

    def test_submission_specific_edit_and_approve_preserves_result_data(self):
        assessment = self.make_assessment()
        assignment, submission = self.submit(assessment, self.student)
        attempt = StudentAssessmentAttempt.objects.create(
            assignment=assignment,
            attempt_number=1,
            status=StudentAssessmentAttempt.Status.COMPLETED,
        )
        submission.attempt = attempt
        submission.save(update_fields=["attempt"])
        recommendation = self.pending_recommendation(submission)
        answer = StudentAnswer.objects.get(submission=submission)
        original_answer = (
            answer.question_id,
            answer.selected_choice_id,
            answer.is_correct,
            answer.points_awarded,
        )
        self.authenticate(self.teacher)

        response = self.client.patch(
            self.submission_detail_url(assessment.pk, submission.pk),
            {"action": "approve", "content": EDITED_CONTENT},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["final_content"], EDITED_CONTENT)
        self.assertTrue(response.data["is_teacher_revised"])
        recommendation.refresh_from_db()
        submission.refresh_from_db()
        answer.refresh_from_db()
        self.assertEqual(recommendation.generated_content, SAMPLE_CONTENT)
        self.assertEqual(recommendation.final_content, EDITED_CONTENT)
        self.assertEqual(recommendation.reviewed_by_id, self.teacher.pk)
        self.assertEqual((submission.earned_points, submission.total_points), (1, 1))
        self.assertEqual(
            (
                answer.question_id,
                answer.selected_choice_id,
                answer.is_correct,
                answer.points_awarded,
            ),
            original_answer,
        )

    def test_submission_specific_repeated_approval_is_conflict(self):
        assessment = self.make_assessment()
        _assignment, submission = self.submit(assessment, self.student)
        self.pending_recommendation(submission)
        self.authenticate(self.teacher)
        url = self.submission_detail_url(assessment.pk, submission.pk)

        first = self.client.patch(url, {"action": "approve"}, format="json")
        second = self.client.patch(url, {"action": "approve"}, format="json")

        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(second.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(
            second.data,
            {
                "code": "recommendation.invalid_transition",
                "detail": "This recommendation has already been reviewed.",
            },
        )

    def test_submission_specific_rejection_remains_terminal(self):
        assessment = self.make_assessment()
        _assignment, submission = self.submit(assessment, self.student)
        recommendation = self.pending_recommendation(submission)
        self.authenticate(self.teacher)
        url = self.submission_detail_url(assessment.pk, submission.pk)

        rejected = self.client.patch(url, {"action": "reject"}, format="json")
        repeated = self.client.patch(url, {"action": "approve"}, format="json")

        self.assertEqual(rejected.status_code, status.HTTP_200_OK)
        self.assertEqual(rejected.data["status"], "REJECTED")
        self.assertIsNone(rejected.data["final_content"])
        self.assertEqual(repeated.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(repeated.data["code"], "recommendation.invalid_transition")
        recommendation.refresh_from_db()
        self.assertEqual(recommendation.status, ResultRecommendation.Status.REJECTED)
        self.assertEqual(recommendation.generated_content, SAMPLE_CONTENT)
        self.assertIsNone(recommendation.final_content)
        self.assertEqual(recommendation.reviewed_by_id, self.teacher.pk)
        self.assertIsNotNone(recommendation.reviewed_at)

    def test_approve_without_edits(self):
        assessment = self.make_assessment()
        assignment, submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        self.generate(assessment.pk, assignment.pk)

        response = self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "approve"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], "APPROVED")
        self.assertEqual(response.data["final_content"], SAMPLE_CONTENT)
        self.assertFalse(response.data["is_teacher_revised"])
        self.assertIsNotNone(response.data["reviewed_at"])

        recommendation = ResultRecommendation.objects.get(submission=submission)
        self.assertEqual(recommendation.reviewed_by_id, self.teacher.pk)

    def test_edit_and_approve(self):
        assessment = self.make_assessment()
        assignment, submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        self.generate(assessment.pk, assignment.pk)

        response = self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "approve", "content": EDITED_CONTENT},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], "APPROVED")
        self.assertEqual(response.data["final_content"], EDITED_CONTENT)
        self.assertEqual(response.data["generated_content"], SAMPLE_CONTENT)
        self.assertTrue(response.data["is_teacher_revised"])

        recommendation = ResultRecommendation.objects.get(submission=submission)
        self.assertEqual(recommendation.generated_content, SAMPLE_CONTENT)

    def test_reject(self):
        assessment = self.make_assessment()
        assignment, submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        self.generate(assessment.pk, assignment.pk)

        response = self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "reject"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], "REJECTED")
        self.assertIsNone(response.data["final_content"])

        recommendation = ResultRecommendation.objects.get(submission=submission)
        self.assertEqual(recommendation.reviewed_by_id, self.teacher.pk)
        self.assertIsNotNone(recommendation.reviewed_at)

    def test_approve_after_approve_is_conflict(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        self.generate(assessment.pk, assignment.pk)
        self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "approve"},
            format="json",
        )

        response = self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "approve"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["code"], "recommendation.invalid_transition")

    def test_reject_after_reject_is_conflict(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        self.generate(assessment.pk, assignment.pk)
        self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "reject"},
            format="json",
        )

        response = self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "reject"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["code"], "recommendation.invalid_transition")

    def test_approve_after_reject_is_conflict_and_final_content_stays_null(self):
        assessment = self.make_assessment()
        assignment, submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        self.generate(assessment.pk, assignment.pk)
        self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "reject"},
            format="json",
        )

        response = self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "approve"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        recommendation = ResultRecommendation.objects.get(submission=submission)
        self.assertEqual(recommendation.status, ResultRecommendation.Status.REJECTED)
        self.assertIsNone(recommendation.final_content)

    def test_invalid_content_is_rejected_and_stays_pending(self):
        assessment = self.make_assessment()
        assignment, submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        self.generate(assessment.pk, assignment.pk)

        response = self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {
                "action": "approve",
                "content": {
                    "summary": "",
                    "strengths": [],
                    "focus_areas": [],
                    "recommended_actions": [],
                },
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "recommendation.invalid_content")
        recommendation = ResultRecommendation.objects.get(submission=submission)
        self.assertEqual(
            recommendation.status, ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
        )

    def test_unknown_action_is_rejected(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        self.generate(assessment.pk, assignment.pk)

        response = self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "delete"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_unknown_top_level_field_is_rejected(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        self.generate(assessment.pk, assignment.pk)

        response = self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "approve", "status": "APPROVED"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_client_supplied_reviewer_field_is_rejected(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        self.generate(assessment.pk, assignment.pk)

        response = self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "approve", "reviewed_by": self.teacher.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_content_supplied_with_reject_is_rejected(self):
        assessment = self.make_assessment()
        assignment, submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        self.generate(assessment.pk, assignment.pk)

        response = self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "reject", "content": SAMPLE_CONTENT},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        recommendation = ResultRecommendation.objects.get(submission=submission)
        self.assertEqual(
            recommendation.status, ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
        )

    def test_no_unsafe_error_payload_leaks_raw_exception(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)
        self.generate(assessment.pk, assignment.pk)
        self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "approve"},
            format="json",
        )

        response = self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "reject"},
            format="json",
        )
        body = json.dumps(response.data)
        self.assertNotIn("Traceback", body)
        self.assertNotIn("django.core.exceptions", body)

    def test_score_and_skill_breakdown_unchanged_through_recommendation_workflow(self):
        assessment = self.make_assessment()
        assignment, submission = self.submit(assessment, self.student)
        before_earned = submission.earned_points
        before_total = submission.total_points
        self.authenticate(self.teacher)

        self.generate(assessment.pk, assignment.pk)
        self.client.patch(
            self.detail_url(assessment.pk, assignment.pk),
            {"action": "approve", "content": EDITED_CONTENT},
            format="json",
        )

        submission.refresh_from_db()
        self.assertEqual(submission.earned_points, before_earned)
        self.assertEqual(submission.total_points, before_total)
        answer = StudentAnswer.objects.get(submission=submission)
        self.assertTrue(answer.is_correct)
        self.assertEqual(answer.points_awarded, before_earned)


class StudentRecommendationAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="student-rec-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="student-rec-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.other_student = user_model.objects.create_user(
            username="student-rec-other-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.student)

    def make_assessment(self, **overrides):
        values = {
            "created_by": self.teacher,
            "title": "Student Recommendation Assessment",
            "subject": "Mathematics",
            "status": Assessment.Status.PUBLISHED,
            "duration_minutes": 30,
        }
        values.update(overrides)
        return Assessment.objects.create(**values)

    def submit(self, assessment, student):
        question = Question.objects.create(
            assessment=assessment, prompt="Q", position=1, points=1,
        )
        correct = Choice.objects.create(
            question=question, text="Right", position=1, is_correct=True,
        )
        Choice.objects.create(question=question, text="Wrong", position=2, is_correct=False)
        skill, _ = Skill.objects.get_or_create(name="Addition")
        QuestionSkill.objects.create(question=question, skill=skill)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment, student=student,
        )
        submission = Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=1,
            total_points=1,
        )
        StudentAnswer.objects.create(
            submission=submission,
            question=question,
            selected_choice=correct,
            is_correct=True,
            points_awarded=1,
        )
        return assignment, submission

    def generate_and_review(self, assessment, assignment, *, action, content=None):
        self.client.force_authenticate(user=self.teacher)
        with patch(
            "assessments.recommendations.generate_recommendation_content",
            return_value=(SAMPLE_CONTENT, ResultRecommendation.Source.RULE_BASED),
        ):
            self.client.post(
                reverse(
                    "assessments:recommendation-generate",
                    kwargs={
                        "assessment_id": assessment.pk,
                        "assignment_id": assignment.pk,
                    },
                ),
            )
        body = {"action": action}
        if content is not None:
            body["content"] = content
        self.client.patch(
            reverse(
                "assessments:recommendation-detail",
                kwargs={
                    "assessment_id": assessment.pk,
                    "assignment_id": assignment.pk,
                },
            ),
            body,
            format="json",
        )

    def student_url(self, assignment_id):
        return reverse(
            "assessments:assigned-recommendation",
            kwargs={"assignment_id": assignment_id},
        )

    def test_student_sees_own_approved_final_content(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.generate_and_review(assessment, assignment, action="approve")
        self.authenticate(self.student)

        response = self.client.get(self.student_url(assignment.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(set(response.data.keys()), {"content", "is_teacher_revised"})
        self.assertEqual(response.data["content"], SAMPLE_CONTENT)
        self.assertFalse(response.data["is_teacher_revised"])

    def test_student_keeps_approved_recommendation_after_archive(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.generate_and_review(assessment, assignment, action="approve")
        assessment.status = Assessment.Status.ARCHIVED
        assessment.save(update_fields=["status", "updated_at"])
        self.authenticate(self.student)

        response = self.client.get(self.student_url(assignment.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["content"], SAMPLE_CONTENT)

    def test_student_sees_teacher_edited_approved_content(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.generate_and_review(
            assessment, assignment, action="approve", content=EDITED_CONTENT,
        )
        self.authenticate(self.student)

        response = self.client.get(self.student_url(assignment.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["content"], EDITED_CONTENT)
        self.assertTrue(response.data["is_teacher_revised"])

    def test_student_cannot_see_pending_recommendation(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.client.force_authenticate(user=self.teacher)
        with patch(
            "assessments.recommendations.generate_recommendation_content",
            return_value=(SAMPLE_CONTENT, ResultRecommendation.Source.RULE_BASED),
        ):
            self.client.post(
                reverse(
                    "assessments:recommendation-generate",
                    kwargs={
                        "assessment_id": assessment.pk,
                        "assignment_id": assignment.pk,
                    },
                ),
            )
        self.authenticate(self.student)

        response = self.client.get(self.student_url(assignment.pk))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_student_cannot_see_rejected_recommendation(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.generate_and_review(assessment, assignment, action="reject")
        self.authenticate(self.student)

        response = self.client.get(self.student_url(assignment.pk))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_unrelated_student_cannot_access(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.generate_and_review(assessment, assignment, action="approve")
        self.authenticate(self.other_student)

        response = self.client.get(self.student_url(assignment.pk))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_generated_content_is_never_returned_to_student(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.generate_and_review(
            assessment, assignment, action="approve", content=EDITED_CONTENT,
        )
        self.authenticate(self.student)

        response = self.client.get(self.student_url(assignment.pk))

        self.assertNotIn("generated_content", response.data)
        self.assertNotIn("status", response.data)
        self.assertNotIn("source", response.data)

    def test_safe_no_recommendation_behavior(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.student)

        response = self.client.get(self.student_url(assignment.pk))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_unauthenticated_is_rejected(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        response = self.client.get(self.student_url(assignment.pk))
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
