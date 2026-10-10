from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.db import close_old_connections
from django.db import connection
from django.db import transaction
from django.test import TestCase
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Assessment
from .models import Choice
from .models import Question
from .models import ResultRecommendation
from .models import StudentAssessmentAssignment
from .models import Submission
from .services import ASSESSMENT_RESULTS_UNRELEASED_CODE
from .services import ASSESSMENT_RESULTS_UNRELEASED_MESSAGE
from .services import RESULT_NOT_RELEASED_CODE
from .services import RESULT_NOT_RELEASED_MESSAGE
from .services import RESULT_RELEASE_INVALID_TRANSITION_CODE
from .services import RESULT_RELEASE_INVALID_TRANSITION_MESSAGE
from .services import archive_assessment
from .services import close_assessment
from .services import release_assessment_results


def make_user(username, role):
    return get_user_model().objects.create_user(
        username=username,
        password="test-password",
        role=role,
    )


def make_assessment(owner, *, status_value=Assessment.Status.DRAFT, **values):
    return Assessment.objects.create(
        created_by=owner,
        title=values.pop("title", "Result release assessment"),
        subject=values.pop("subject", "Science"),
        status=status_value,
        **values,
    )


def add_question(assessment):
    question = Question.objects.create(
        assessment=assessment,
        prompt="Which answer is correct?",
        position=1,
        points=2,
    )
    correct = Choice.objects.create(
        question=question,
        text="Correct",
        position=1,
        is_correct=True,
    )
    Choice.objects.create(
        question=question,
        text="Incorrect",
        position=2,
        is_correct=False,
    )
    return question, correct


class ResultReleaseModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.teacher = make_user(
            "release-model-teacher",
            get_user_model().Role.TEACHER,
        )

    def test_default_is_immediate_with_no_timestamp(self):
        assessment = make_assessment(self.teacher)

        self.assertEqual(
            assessment.result_release_mode,
            Assessment.ResultReleaseMode.IMMEDIATE,
        )
        self.assertIsNone(assessment.results_released_at)

    def test_immediate_timestamp_is_rejected_by_model_and_database(self):
        assessment = make_assessment(
            self.teacher,
            status_value=Assessment.Status.CLOSED,
        )
        assessment.results_released_at = timezone.now()
        with self.assertRaises(ValidationError):
            assessment.full_clean()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Assessment.objects.filter(pk=assessment.pk).update(
                    results_released_at=timezone.now(),
                )

    def test_manual_timestamp_requires_closed_or_archived(self):
        for source_status in (
            Assessment.Status.DRAFT,
            Assessment.Status.PUBLISHED,
        ):
            with self.subTest(source_status=source_status):
                assessment = make_assessment(
                    self.teacher,
                    status_value=source_status,
                    result_release_mode=Assessment.ResultReleaseMode.MANUAL,
                )
                assessment.results_released_at = timezone.now()
                with self.assertRaises(ValidationError):
                    assessment.full_clean()

                with self.assertRaises(IntegrityError):
                    with transaction.atomic():
                        Assessment.objects.filter(pk=assessment.pk).update(
                            results_released_at=timezone.now(),
                        )

    def test_manual_timestamp_is_valid_for_closed_and_archived(self):
        for source_status in (
            Assessment.Status.CLOSED,
            Assessment.Status.ARCHIVED,
        ):
            with self.subTest(source_status=source_status):
                assessment = make_assessment(
                    self.teacher,
                    status_value=source_status,
                    result_release_mode=Assessment.ResultReleaseMode.MANUAL,
                    results_released_at=timezone.now(),
                )
                assessment.full_clean()


class ResultReleaseConfigurationAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.teacher = make_user(
            "release-config-teacher",
            get_user_model().Role.TEACHER,
        )

    def setUp(self):
        self.client.force_authenticate(self.teacher)

    def create(self, **extra):
        payload = {
            "title": "Configured result release",
            "subject": "Science",
            **extra,
        }
        return self.client.post(
            reverse("assessments:list-create"),
            payload,
            format="json",
        )

    def test_create_defaults_to_immediate(self):
        response = self.create()

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            response.data["result_release_mode"],
            Assessment.ResultReleaseMode.IMMEDIATE,
        )
        self.assertIsNone(response.data["results_released_at"])

    def test_draft_create_and_update_accept_manual(self):
        created = self.create(
            result_release_mode=Assessment.ResultReleaseMode.MANUAL,
        )
        updated = self.client.patch(
            reverse(
                "assessments:detail",
                kwargs={"assessment_id": created.data["id"]},
            ),
            {"result_release_mode": Assessment.ResultReleaseMode.IMMEDIATE},
            format="json",
        )

        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            created.data["result_release_mode"],
            Assessment.ResultReleaseMode.MANUAL,
        )
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(
            updated.data["result_release_mode"],
            Assessment.ResultReleaseMode.IMMEDIATE,
        )

    def test_invalid_mode_is_rejected_and_timestamp_is_read_only(self):
        invalid = self.create(result_release_mode="LATER")
        supplied_timestamp = self.create(
            results_released_at="2026-10-02T09:00:00Z",
        )

        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("result_release_mode", invalid.data)
        self.assertEqual(supplied_timestamp.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(supplied_timestamp.data["results_released_at"])

    def test_post_publish_mode_change_uses_existing_safe_draft_gate(self):
        assessment = make_assessment(
            self.teacher,
            status_value=Assessment.Status.PUBLISHED,
        )

        response = self.client.patch(
            reverse(
                "assessments:detail",
                kwargs={"assessment_id": assessment.pk},
            ),
            {"result_release_mode": Assessment.ResultReleaseMode.MANUAL},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        assessment.refresh_from_db()
        self.assertEqual(
            assessment.result_release_mode,
            Assessment.ResultReleaseMode.IMMEDIATE,
        )


class ResultReleaseServiceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = make_user("release-service-teacher", user_model.Role.TEACHER)
        cls.other_teacher = make_user(
            "release-service-other",
            user_model.Role.TEACHER,
        )
        cls.student = make_user("release-service-student", user_model.Role.STUDENT)

    def test_closed_manual_release_and_retry_are_idempotent(self):
        assessment = make_assessment(
            self.teacher,
            status_value=Assessment.Status.CLOSED,
            result_release_mode=Assessment.ResultReleaseMode.MANUAL,
        )

        released = release_assessment_results(assessment.pk, self.teacher)
        released_at = released.results_released_at
        updated_at = released.updated_at
        retried = release_assessment_results(assessment.pk, self.teacher)

        self.assertIsNotNone(released_at)
        self.assertEqual(retried.results_released_at, released_at)
        self.assertEqual(retried.updated_at, updated_at)

    def test_released_then_archived_retry_is_safe_without_a_write(self):
        assessment = make_assessment(
            self.teacher,
            status_value=Assessment.Status.CLOSED,
            result_release_mode=Assessment.ResultReleaseMode.MANUAL,
        )
        released = release_assessment_results(assessment.pk, self.teacher)
        archive_assessment(assessment.pk, self.teacher)
        assessment.refresh_from_db()
        archived_updated_at = assessment.updated_at

        retried = release_assessment_results(assessment.pk, self.teacher)

        self.assertEqual(retried.status, Assessment.Status.ARCHIVED)
        self.assertEqual(
            retried.results_released_at,
            released.results_released_at,
        )
        self.assertEqual(retried.updated_at, archived_updated_at)

    def test_invalid_release_sources_use_exact_error(self):
        cases = (
            (Assessment.Status.DRAFT, Assessment.ResultReleaseMode.MANUAL),
            (Assessment.Status.PUBLISHED, Assessment.ResultReleaseMode.MANUAL),
            (Assessment.Status.CLOSED, Assessment.ResultReleaseMode.IMMEDIATE),
            (Assessment.Status.ARCHIVED, Assessment.ResultReleaseMode.MANUAL),
        )
        for source_status, mode in cases:
            with self.subTest(source_status=source_status, mode=mode):
                assessment = make_assessment(
                    self.teacher,
                    status_value=source_status,
                    result_release_mode=mode,
                )
                with self.assertRaisesMessage(
                    ValidationError,
                    RESULT_RELEASE_INVALID_TRANSITION_MESSAGE,
                ) as captured:
                    release_assessment_results(assessment.pk, self.teacher)
                self.assertEqual(
                    captured.exception.code,
                    RESULT_RELEASE_INVALID_TRANSITION_CODE,
                )

    def test_archive_guards_only_manual_unreleased_submitted_results(self):
        blocked = make_assessment(
            self.teacher,
            status_value=Assessment.Status.CLOSED,
            result_release_mode=Assessment.ResultReleaseMode.MANUAL,
        )
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=blocked,
            student=self.student,
        )
        Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=1,
            total_points=1,
        )
        with self.assertRaisesMessage(
            ValidationError,
            ASSESSMENT_RESULTS_UNRELEASED_MESSAGE,
        ) as captured:
            archive_assessment(blocked.pk, self.teacher)
        self.assertEqual(captured.exception.code, ASSESSMENT_RESULTS_UNRELEASED_CODE)

        empty = make_assessment(
            self.teacher,
            status_value=Assessment.Status.CLOSED,
            result_release_mode=Assessment.ResultReleaseMode.MANUAL,
        )
        released = make_assessment(
            self.teacher,
            status_value=Assessment.Status.CLOSED,
            result_release_mode=Assessment.ResultReleaseMode.MANUAL,
        )
        release_assessment_results(released.pk, self.teacher)
        immediate = make_assessment(
            self.teacher,
            status_value=Assessment.Status.CLOSED,
        )

        self.assertEqual(
            archive_assessment(empty.pk, self.teacher).status,
            Assessment.Status.ARCHIVED,
        )
        self.assertEqual(
            archive_assessment(released.pk, self.teacher).status,
            Assessment.Status.ARCHIVED,
        )
        self.assertEqual(
            archive_assessment(immediate.pk, self.teacher).status,
            Assessment.Status.ARCHIVED,
        )


class ResultReleaseAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = make_user("release-api-teacher", user_model.Role.TEACHER)
        cls.other_teacher = make_user("release-api-other", user_model.Role.TEACHER)
        cls.admin = make_user("release-api-admin", user_model.Role.ADMIN)
        cls.student = make_user("release-api-student", user_model.Role.STUDENT)
        cls.parent = make_user("release-api-parent", user_model.Role.PARENT)

    def url(self, assessment):
        return reverse(
            "assessments:release-results",
            kwargs={"assessment_id": assessment.pk},
        )

    def test_owner_teacher_and_admin_release_with_exact_response(self):
        for actor in (self.teacher, self.admin):
            with self.subTest(role=actor.role):
                assessment = make_assessment(
                    actor,
                    status_value=Assessment.Status.CLOSED,
                    result_release_mode=Assessment.ResultReleaseMode.MANUAL,
                )
                self.client.force_authenticate(actor)

                response = self.client.post(self.url(assessment), {}, format="json")

                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(
                    set(response.data),
                    {
                        "id",
                        "status",
                        "result_release_mode",
                        "results_released_at",
                    },
                )
                self.assertEqual(response.data["id"], assessment.pk)
                self.assertEqual(response.data["status"], Assessment.Status.CLOSED)
                self.assertEqual(
                    response.data["result_release_mode"],
                    Assessment.ResultReleaseMode.MANUAL,
                )
                self.assertIsNotNone(response.data["results_released_at"])

    def test_invalid_transition_and_archive_guard_use_exact_contracts(self):
        invalid = make_assessment(
            self.teacher,
            status_value=Assessment.Status.PUBLISHED,
            result_release_mode=Assessment.ResultReleaseMode.MANUAL,
        )
        blocked = make_assessment(
            self.teacher,
            status_value=Assessment.Status.CLOSED,
            result_release_mode=Assessment.ResultReleaseMode.MANUAL,
        )
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=blocked,
            student=self.student,
        )
        Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=0,
            total_points=0,
        )
        self.client.force_authenticate(self.teacher)

        release_response = self.client.post(self.url(invalid), {}, format="json")
        archive_response = self.client.post(
            reverse(
                "assessments:archive",
                kwargs={"assessment_id": blocked.pk},
            ),
            {},
            format="json",
        )

        self.assertEqual(release_response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(
            release_response.data,
            {
                "code": RESULT_RELEASE_INVALID_TRANSITION_CODE,
                "detail": RESULT_RELEASE_INVALID_TRANSITION_MESSAGE,
            },
        )
        self.assertEqual(archive_response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(
            archive_response.data,
            {
                "code": ASSESSMENT_RESULTS_UNRELEASED_CODE,
                "detail": ASSESSMENT_RESULTS_UNRELEASED_MESSAGE,
            },
        )

    def test_missing_cross_owner_roles_and_body_are_safe(self):
        owned = make_assessment(
            self.teacher,
            status_value=Assessment.Status.CLOSED,
            result_release_mode=Assessment.ResultReleaseMode.MANUAL,
        )
        other = make_assessment(
            self.other_teacher,
            status_value=Assessment.Status.CLOSED,
            result_release_mode=Assessment.ResultReleaseMode.MANUAL,
        )
        self.client.force_authenticate(self.teacher)
        self.assertEqual(
            self.client.post(self.url(other), {}, format="json").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        missing = reverse(
            "assessments:release-results",
            kwargs={"assessment_id": 999_999},
        )
        self.assertEqual(
            self.client.post(missing, {}, format="json").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        extra = self.client.post(
            self.url(owned),
            {"unexpected": True},
            format="json",
        )
        self.assertEqual(extra.status_code, status.HTTP_400_BAD_REQUEST)

        for actor in (self.student, self.parent):
            with self.subTest(role=actor.role):
                self.client.force_authenticate(actor)
                self.assertEqual(
                    self.client.post(self.url(owned), {}, format="json").status_code,
                    status.HTTP_403_FORBIDDEN,
                )
        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.post(self.url(owned), {}, format="json").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )


class StudentResultReleaseAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = make_user("release-student-teacher", user_model.Role.TEACHER)
        cls.student = make_user("release-student-user", user_model.Role.STUDENT)

    def make_assignment(self, mode):
        assessment = make_assessment(
            self.teacher,
            status_value=Assessment.Status.PUBLISHED,
            result_release_mode=mode,
        )
        question, correct = add_question(assessment)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        return assessment, assignment, question, correct

    def submit(self, assignment, question, choice):
        return self.client.post(
            reverse(
                "assessments:assigned-submit",
                kwargs={"assignment_id": assignment.pk},
            ),
            {"answers": [{"question_id": question.pk, "choice_id": choice.pk}]},
            format="json",
        )

    def result_url(self, assignment):
        return reverse(
            "assessments:assigned-result",
            kwargs={"assignment_id": assignment.pk},
        )

    def test_manual_submission_returns_safe_receipt_and_withholds_result(self):
        assessment, assignment, question, correct = self.make_assignment(
            Assessment.ResultReleaseMode.MANUAL,
        )
        self.client.force_authenticate(self.student)

        submitted = self.submit(assignment, question, correct)
        result = self.client.get(self.result_url(assignment))
        listed = self.client.get(reverse("assessments:assigned-list"))

        self.assertEqual(submitted.status_code, status.HTTP_200_OK)
        self.assertEqual(
            set(submitted.data),
            {"assignment_id", "submitted_at", "result_available", "grading_pending"},
        )
        self.assertEqual(submitted.data["assignment_id"], assignment.pk)
        self.assertFalse(submitted.data["result_available"])
        self.assertFalse(submitted.data["grading_pending"])
        for forbidden in (
            "earned_points",
            "total_points",
            "percentage",
            "skill_breakdown",
            "is_correct",
            "recommendation",
        ):
            self.assertNotIn(forbidden, submitted.data)
        submission = Submission.objects.get(assignment=assignment)
        self.assertEqual(submission.status, Submission.Status.SCORED)
        self.assertEqual(submission.earned_points, 2)
        self.assertEqual(
            result.data,
            {"code": RESULT_NOT_RELEASED_CODE, "detail": RESULT_NOT_RELEASED_MESSAGE},
        )
        self.assertEqual(result.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(listed.data[0]["is_submitted"])
        self.assertFalse(listed.data[0]["result_available"])
        self.assertIsNotNone(listed.data[0]["submitted_at"])

        close_assessment(assessment.pk, self.teacher)
        release_assessment_results(assessment.pk, self.teacher)
        released_result = self.client.get(self.result_url(assignment))
        released_list = self.client.get(reverse("assessments:assigned-list"))
        self.assertEqual(released_result.status_code, status.HTTP_200_OK)
        self.assertEqual(released_result.data["earned_points"], 2)
        self.assertTrue(released_list.data[0]["result_available"])

    def test_immediate_submission_response_remains_the_scored_result(self):
        _assessment, assignment, question, correct = self.make_assignment(
            Assessment.ResultReleaseMode.IMMEDIATE,
        )
        self.client.force_authenticate(self.student)

        submitted = self.submit(assignment, question, correct)
        result = self.client.get(self.result_url(assignment))
        listed = self.client.get(reverse("assessments:assigned-list"))

        self.assertEqual(submitted.status_code, status.HTTP_200_OK)
        self.assertEqual(submitted.data["earned_points"], 2)
        self.assertEqual(submitted.data["percentage"], 100)
        self.assertEqual(result.data, submitted.data)
        self.assertTrue(listed.data[0]["result_available"])

    def test_teacher_result_remains_visible_while_manual_result_is_withheld(self):
        assessment, assignment, question, correct = self.make_assignment(
            Assessment.ResultReleaseMode.MANUAL,
        )
        self.client.force_authenticate(self.student)
        self.submit(assignment, question, correct)
        self.client.force_authenticate(self.teacher)

        result_list = self.client.get(
            reverse(
                "assessments:teacher-result-list",
                kwargs={"assessment_id": assessment.pk},
            )
        )
        detail = self.client.get(
            reverse(
                "assessments:teacher-result-detail",
                kwargs={
                    "assessment_id": assessment.pk,
                    "assignment_id": assignment.pk,
                },
            )
        )

        self.assertEqual(result_list.status_code, status.HTTP_200_OK)
        self.assertEqual(result_list.data[0]["earned_points"], 2)
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data["earned_points"], 2)

    def test_approved_recommendation_is_hidden_until_release(self):
        assessment, assignment, question, correct = self.make_assignment(
            Assessment.ResultReleaseMode.MANUAL,
        )
        self.client.force_authenticate(self.student)
        self.submit(assignment, question, correct)
        submission = Submission.objects.get(assignment=assignment)
        content = {
            "summary": "Keep practising.",
            "strengths": [],
            "focus_areas": [],
            "recommended_actions": [],
        }
        ResultRecommendation.objects.create(
            submission=submission,
            status=ResultRecommendation.Status.APPROVED,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=content,
            final_content=content,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        recommendation_url = reverse(
            "assessments:assigned-recommendation",
            kwargs={"assignment_id": assignment.pk},
        )

        hidden = self.client.get(recommendation_url)
        close_assessment(assessment.pk, self.teacher)
        release_assessment_results(assessment.pk, self.teacher)
        visible = self.client.get(recommendation_url)

        self.assertEqual(hidden.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(visible.status_code, status.HTTP_200_OK)
        self.assertEqual(visible.data["content"], content)


class ResultReleaseConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        self.teacher = make_user(
            "release-race-teacher",
            get_user_model().Role.TEACHER,
        )
        self.assessment = make_assessment(
            self.teacher,
            status_value=Assessment.Status.CLOSED,
            result_release_mode=Assessment.ResultReleaseMode.MANUAL,
        )

    def test_concurrent_releases_converge_on_one_timestamp(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)

        def release_in_thread():
            close_old_connections()
            try:
                actor = get_user_model().objects.get(pk=self.teacher.pk)
                barrier.wait()
                released = release_assessment_results(self.assessment.pk, actor)
                return released.results_released_at
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            timestamps = list(executor.map(lambda _: release_in_thread(), range(2)))

        self.assessment.refresh_from_db()
        self.assertIsNotNone(self.assessment.results_released_at)
        self.assertEqual(timestamps[0], timestamps[1])
        self.assertEqual(timestamps[0], self.assessment.results_released_at)
