from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import close_old_connections
from django.db import connection
from django.http import Http404
from django.test import TestCase
from django.test import TransactionTestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Assessment
from .models import Choice
from .models import Question
from .models import ResultRecommendation
from .models import StudentAnswer
from .models import StudentAssessmentAssignment
from .models import Submission
from .services import ASSESSMENT_INVALID_TRANSITION_CODE
from .services import ASSESSMENT_INVALID_TRANSITION_MESSAGE
from .services import ASSESSMENT_ARCHIVE_INVALID_TRANSITION_MESSAGE
from .services import ASSESSMENT_ARCHIVED_CODE
from .services import ASSESSMENT_ARCHIVED_MESSAGE
from .services import ASSESSMENT_NOT_PUBLISHED_CODE
from .services import ASSESSMENT_NOT_PUBLISHED_MESSAGE
from .services import close_assessment
from .services import archive_assessment


def create_user(username, role):
    return get_user_model().objects.create_user(
        username=username,
        password="test-password",
        role=role,
    )


def create_assessment(owner, status_value=Assessment.Status.PUBLISHED, **values):
    return Assessment.objects.create(
        created_by=owner,
        title=values.pop("title", "Lifecycle assessment"),
        subject=values.pop("subject", "Mathematics"),
        status=status_value,
        **values,
    )


class AssessmentCloseServiceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = create_user("close-service-teacher", user_model.Role.TEACHER)
        cls.other_teacher = create_user(
            "close-service-other", user_model.Role.TEACHER
        )
        cls.student = create_user("close-service-student", user_model.Role.STUDENT)

    def test_published_assessment_closes_and_retry_is_idempotent(self):
        assessment = create_assessment(self.teacher)

        closed = close_assessment(assessment.pk, self.teacher)
        first_updated_at = closed.updated_at
        closed_again = close_assessment(assessment.pk, self.teacher)

        self.assertEqual(closed.status, Assessment.Status.CLOSED)
        self.assertEqual(closed_again.status, Assessment.Status.CLOSED)
        self.assertEqual(closed_again.updated_at, first_updated_at)

    def test_invalid_source_statuses_use_one_fixed_transition_error(self):
        invalid_statuses = (
            Assessment.Status.DRAFT,
            Assessment.Status.FOR_REVIEW,
            Assessment.Status.APPROVED,
            Assessment.Status.ARCHIVED,
        )
        for source_status in invalid_statuses:
            with self.subTest(source_status=source_status):
                assessment = create_assessment(self.teacher, source_status)
                with self.assertRaisesMessage(
                    ValidationError,
                    ASSESSMENT_INVALID_TRANSITION_MESSAGE,
                ) as captured:
                    close_assessment(assessment.pk, self.teacher)
                self.assertEqual(captured.exception.code, ASSESSMENT_INVALID_TRANSITION_CODE)
                assessment.refresh_from_db()
                self.assertEqual(assessment.status, source_status)

    def test_cross_owner_and_missing_assessments_are_not_disclosed(self):
        assessment = create_assessment(self.other_teacher)
        with self.assertRaises(Http404):
            close_assessment(assessment.pk, self.teacher)
        with self.assertRaises(Http404):
            close_assessment(999_999, self.teacher)

    def test_close_preserves_assignment_submission_and_recommendation(self):
        assessment = create_assessment(self.teacher)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        submission = Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=1,
            total_points=1,
        )
        recommendation = ResultRecommendation.objects.create(
            submission=submission,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content={
                "summary": "Keep practicing.",
                "strengths": [],
                "focus_areas": [],
                "recommended_actions": [],
            },
        )

        close_assessment(assessment.pk, self.teacher)

        self.assertTrue(
            StudentAssessmentAssignment.objects.filter(pk=assignment.pk).exists()
        )
        self.assertTrue(Submission.objects.filter(pk=submission.pk).exists())
        self.assertTrue(
            ResultRecommendation.objects.filter(pk=recommendation.pk).exists()
        )


class AssessmentArchiveServiceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = create_user("archive-service-teacher", user_model.Role.TEACHER)
        cls.student = create_user("archive-service-student", user_model.Role.STUDENT)

    def test_closed_assessment_archives_idempotently_and_preserves_history(self):
        assessment = create_assessment(self.teacher, Assessment.Status.CLOSED)
        assignment = StudentAssessmentAssignment.objects.create(assessment=assessment, student=self.student)
        submission = Submission.objects.create(assignment=assignment, status=Submission.Status.SCORED, earned_points=1, total_points=1)
        recommendation = ResultRecommendation.objects.create(submission=submission, status=ResultRecommendation.Status.PENDING_TEACHER_REVIEW, source=ResultRecommendation.Source.RULE_BASED, generated_content={"summary": "Keep practicing.", "strengths": [], "focus_areas": [], "recommended_actions": []})

        archived = archive_assessment(assessment.pk, self.teacher)
        updated_at = archived.updated_at
        archived_again = archive_assessment(assessment.pk, self.teacher)

        self.assertEqual(archived.status, Assessment.Status.ARCHIVED)
        self.assertEqual(archived_again.updated_at, updated_at)
        self.assertTrue(StudentAssessmentAssignment.objects.filter(pk=assignment.pk).exists())
        self.assertTrue(Submission.objects.filter(pk=submission.pk).exists())
        self.assertTrue(ResultRecommendation.objects.filter(pk=recommendation.pk).exists())

    def test_only_closed_assessments_can_archive(self):
        for source_status in (Assessment.Status.DRAFT, Assessment.Status.FOR_REVIEW, Assessment.Status.APPROVED, Assessment.Status.PUBLISHED):
            with self.subTest(source_status=source_status):
                assessment = create_assessment(self.teacher, source_status)
                with self.assertRaisesMessage(ValidationError, ASSESSMENT_ARCHIVE_INVALID_TRANSITION_MESSAGE) as captured:
                    archive_assessment(assessment.pk, self.teacher)
                self.assertEqual(captured.exception.code, ASSESSMENT_INVALID_TRANSITION_CODE)


class AssessmentLifecycleAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = create_user("close-api-teacher", user_model.Role.TEACHER)
        cls.other_teacher = create_user("close-api-other", user_model.Role.TEACHER)
        cls.admin_user = create_user("close-api-admin", user_model.Role.ADMIN)
        cls.student = create_user("close-api-student", user_model.Role.STUDENT)
        cls.parent = create_user("close-api-parent", user_model.Role.PARENT)

    def close_url(self, assessment):
        return reverse("assessments:close", kwargs={"assessment_id": assessment.pk})

    def archive_url(self, assessment):
        return reverse("assessments:archive", kwargs={"assessment_id": assessment.pk})

    def test_teacher_and_admin_can_archive_their_own_closed_assessment(self):
        for actor in (self.teacher, self.admin_user):
            with self.subTest(role=actor.role):
                assessment = create_assessment(actor, Assessment.Status.CLOSED)
                self.client.force_authenticate(actor)
                response = self.client.post(self.archive_url(assessment), {}, format="json")
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(response.data, {"id": assessment.pk, "status": Assessment.Status.ARCHIVED})

    def test_archive_retry_and_invalid_sources_use_the_exact_contract(self):
        assessment = create_assessment(self.teacher, Assessment.Status.CLOSED)
        self.client.force_authenticate(self.teacher)
        self.assertEqual(self.client.post(self.archive_url(assessment), {}, format="json").status_code, status.HTTP_200_OK)
        assessment.refresh_from_db()
        updated_at = assessment.updated_at
        retry = self.client.post(self.archive_url(assessment), {}, format="json")
        assessment.refresh_from_db()
        self.assertEqual(retry.data, {"id": assessment.pk, "status": Assessment.Status.ARCHIVED})
        self.assertEqual(assessment.updated_at, updated_at)
        for source_status in (Assessment.Status.DRAFT, Assessment.Status.FOR_REVIEW, Assessment.Status.APPROVED, Assessment.Status.PUBLISHED):
            with self.subTest(source_status=source_status):
                target = create_assessment(self.teacher, source_status)
                response = self.client.post(self.archive_url(target), {}, format="json")
                self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
                self.assertEqual(response.data, {"code": ASSESSMENT_INVALID_TRANSITION_CODE, "detail": ASSESSMENT_ARCHIVE_INVALID_TRANSITION_MESSAGE})

    def test_archive_missing_cross_owner_and_role_denial_are_safe(self):
        target = create_assessment(self.other_teacher, Assessment.Status.CLOSED)
        self.client.force_authenticate(self.teacher)
        self.assertEqual(self.client.post(self.archive_url(target), {}, format="json").status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.post(reverse("assessments:archive", kwargs={"assessment_id": 999_999}), {}, format="json").status_code, status.HTTP_404_NOT_FOUND)
        owned = create_assessment(self.teacher, Assessment.Status.CLOSED)
        for actor in (self.student, self.parent):
            with self.subTest(role=actor.role):
                self.client.force_authenticate(actor)
                self.assertEqual(self.client.post(self.archive_url(owned), {}, format="json").status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.post(self.archive_url(owned), {}, format="json").status_code, status.HTTP_401_UNAUTHORIZED)

    def test_teacher_and_admin_can_close_their_own_published_assessment(self):
        for actor in (self.teacher, self.admin_user):
            with self.subTest(role=actor.role):
                assessment = create_assessment(actor)
                self.client.force_authenticate(actor)
                response = self.client.post(self.close_url(assessment), {}, format="json")
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(
                    response.data,
                    {"id": assessment.pk, "status": Assessment.Status.CLOSED},
                )

    def test_close_is_idempotent_without_rewriting_updated_at(self):
        assessment = create_assessment(self.teacher)
        self.client.force_authenticate(self.teacher)
        first = self.client.post(self.close_url(assessment), {}, format="json")
        assessment.refresh_from_db()
        first_updated_at = assessment.updated_at

        second = self.client.post(self.close_url(assessment), {}, format="json")
        assessment.refresh_from_db()

        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(assessment.updated_at, first_updated_at)

    def test_invalid_transitions_return_exact_safe_conflict(self):
        for source_status in (
            Assessment.Status.DRAFT,
            Assessment.Status.FOR_REVIEW,
            Assessment.Status.APPROVED,
            Assessment.Status.ARCHIVED,
        ):
            with self.subTest(source_status=source_status):
                assessment = create_assessment(self.teacher, source_status)
                self.client.force_authenticate(self.teacher)
                response = self.client.post(self.close_url(assessment), {}, format="json")
                self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
                self.assertEqual(
                    response.data,
                    {
                        "code": ASSESSMENT_INVALID_TRANSITION_CODE,
                        "detail": ASSESSMENT_INVALID_TRANSITION_MESSAGE,
                    },
                )

    def test_cross_owner_and_missing_targets_return_404(self):
        assessment = create_assessment(self.other_teacher)
        self.client.force_authenticate(self.teacher)
        self.assertEqual(
            self.client.post(self.close_url(assessment), {}, format="json").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post(
                reverse("assessments:close", kwargs={"assessment_id": 999_999}),
                {},
                format="json",
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_student_parent_and_anonymous_access_is_denied(self):
        assessment = create_assessment(self.teacher)
        for actor in (self.student, self.parent):
            with self.subTest(role=actor.role):
                self.client.force_authenticate(actor)
                self.assertEqual(
                    self.client.post(self.close_url(assessment), {}, format="json").status_code,
                    status.HTTP_403_FORBIDDEN,
                )
        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.post(self.close_url(assessment), {}, format="json").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    def test_managed_list_contains_only_owned_draft_published_closed_and_archived(self):
        draft = create_assessment(self.teacher, Assessment.Status.DRAFT, title="Draft")
        published = create_assessment(self.teacher, title="Published")
        closed = create_assessment(self.teacher, Assessment.Status.CLOSED, title="Closed")
        archived = create_assessment(self.teacher, Assessment.Status.ARCHIVED, title="Archived")
        create_assessment(self.teacher, Assessment.Status.APPROVED, title="Approved")
        create_assessment(self.other_teacher, title="Someone else's")
        self.client.force_authenticate(self.teacher)

        response = self.client.get(reverse("assessments:managed-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {item["id"] for item in response.data},
            {draft.pk, published.pk, closed.pk, archived.pk},
        )
        self.assertEqual(
            {item["status"] for item in response.data},
            {Assessment.Status.DRAFT, Assessment.Status.PUBLISHED, Assessment.Status.CLOSED, Assessment.Status.ARCHIVED},
        )

    def test_managed_list_uses_teacher_admin_permissions(self):
        managed_url = reverse("assessments:managed-list")
        for actor in (self.teacher, self.admin_user):
            with self.subTest(role=actor.role):
                self.client.force_authenticate(actor)
                self.assertEqual(
                    self.client.get(managed_url).status_code,
                    status.HTTP_200_OK,
                )
        for actor in (self.student, self.parent):
            with self.subTest(role=actor.role):
                self.client.force_authenticate(actor)
                self.assertEqual(
                    self.client.get(managed_url).status_code,
                    status.HTTP_403_FORBIDDEN,
                )
        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.get(managed_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    def test_student_list_and_detail_expose_safe_lifecycle_status(self):
        assessment = create_assessment(self.teacher, Assessment.Status.CLOSED)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        self.client.force_authenticate(self.student)

        listed = self.client.get(reverse("assessments:assigned-list"))
        detailed = self.client.get(
            reverse("assessments:assigned-detail", kwargs={"assignment_id": assignment.pk})
        )

        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(listed.data[0]["assessment_status"], Assessment.Status.CLOSED)
        self.assertEqual(detailed.status_code, status.HTTP_200_OK)
        self.assertEqual(detailed.data["status"], Assessment.Status.CLOSED)
        response_text = str(detailed.data)
        for forbidden in ("is_correct", "explanation", "skills"):
            with self.subTest(forbidden=forbidden):
                self.assertNotIn(forbidden, response_text)

    def test_closed_assessment_rejects_new_assignment_and_submission(self):
        assessment = create_assessment(self.teacher)
        existing_assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        other_student = create_user(
            "close-api-other-student",
            get_user_model().Role.STUDENT,
        )
        close_assessment(assessment.pk, self.teacher)

        self.client.force_authenticate(self.teacher)
        assign_response = self.client.post(
            reverse(
                "assessments:assignment-list-create",
                kwargs={"assessment_id": assessment.pk},
            ),
            {"student_id": other_student.pk},
            format="json",
        )
        self.assertEqual(assign_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(assign_response.data["code"], "assessment.not_published")

        self.client.force_authenticate(self.student)
        submit_response = self.client.post(
            reverse(
                "assessments:assigned-submit",
                kwargs={"assignment_id": existing_assignment.pk},
            ),
            {"answers": [{"question_id": 1, "choice_id": 1}]},
            format="json",
        )
        self.assertEqual(submit_response.status_code, status.HTTP_404_NOT_FOUND)

    def test_closed_assessment_rejects_unassignment_and_preserves_the_row(self):
        assessment = create_assessment(self.teacher)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        close_assessment(assessment.pk, self.teacher)
        self.client.force_authenticate(self.teacher)

        response = self.client.delete(
            reverse(
                "assessments:assignment-detail",
                kwargs={
                    "assessment_id": assessment.pk,
                    "assignment_id": assignment.pk,
                },
            )
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data,
            {
                "code": ASSESSMENT_NOT_PUBLISHED_CODE,
                "detail": ASSESSMENT_NOT_PUBLISHED_MESSAGE,
            },
        )
        self.assertTrue(
            StudentAssessmentAssignment.objects.filter(pk=assignment.pk).exists()
        )

    def test_submitted_closed_assessment_result_remains_available(self):
        assessment = create_assessment(self.teacher)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        submission = Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=0,
            total_points=1,
        )
        close_assessment(assessment.pk, self.teacher)
        self.client.force_authenticate(self.student)

        response = self.client.get(
            reverse(
                "assessments:assigned-result",
                kwargs={"assignment_id": assignment.pk},
            )
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["id"], submission.pk)

    def test_archived_assessment_preserves_rows_blocks_mutations_and_keeps_results(self):
        assessment = create_assessment(self.teacher, Assessment.Status.CLOSED)
        question = Question.objects.create(assessment=assessment, prompt="Question", position=1, points=3)
        choice = Choice.objects.create(question=question, text="Correct", position=1, is_correct=True)
        assignment = StudentAssessmentAssignment.objects.create(assessment=assessment, student=self.student)
        unsubmitted_student = create_user("archive-unsubmitted-student", get_user_model().Role.STUDENT)
        unsubmitted_assignment = StudentAssessmentAssignment.objects.create(assessment=assessment, student=unsubmitted_student)
        submission = Submission.objects.create(assignment=assignment, status=Submission.Status.SCORED, earned_points=3, total_points=3)
        answer = StudentAnswer.objects.create(submission=submission, question=question, selected_choice=choice, is_correct=True, points_awarded=3)
        archive_assessment(assessment.pk, self.teacher)
        self.assertTrue(StudentAssessmentAssignment.objects.filter(pk=assignment.pk).exists())
        self.assertTrue(Submission.objects.filter(pk=submission.pk, earned_points=3, total_points=3).exists())
        self.assertTrue(StudentAnswer.objects.filter(pk=answer.pk).exists())

        self.client.force_authenticate(self.teacher)
        other_student = create_user("archive-other-student", get_user_model().Role.STUDENT)
        self.assertEqual(self.client.post(reverse("assessments:assignment-list-create", kwargs={"assessment_id": assessment.pk}), {"student_id": other_student.pk}, format="json").status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.client.delete(reverse("assessments:assignment-detail", kwargs={"assessment_id": assessment.pk, "assignment_id": assignment.pk})).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.client.get(reverse("assessments:teacher-result-detail", kwargs={"assessment_id": assessment.pk, "assignment_id": assignment.pk})).status_code, status.HTTP_200_OK)
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(reverse("assessments:assigned-result", kwargs={"assignment_id": assignment.pk})).status_code, status.HTTP_200_OK)
        detail = self.client.get(reverse("assessments:assigned-detail", kwargs={"assignment_id": assignment.pk}))
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertNotIn("is_correct", str(detail.data))
        self.client.force_authenticate(unsubmitted_student)
        self.assertEqual(self.client.post(reverse("assessments:assigned-submit", kwargs={"assignment_id": unsubmitted_assignment.pk}), {"answers": [{"question_id": question.pk, "choice_id": choice.pk}]}, format="json").status_code, status.HTTP_404_NOT_FOUND)


class AssessmentCloseConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        user_model = get_user_model()
        self.teacher = create_user("close-race-teacher", user_model.Role.TEACHER)
        self.assessment = create_assessment(self.teacher)

    def test_concurrent_close_requests_are_both_idempotent(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)

        def close_in_thread():
            close_old_connections()
            try:
                actor = get_user_model().objects.get(pk=self.teacher.pk)
                barrier.wait()
                closed = close_assessment(self.assessment.pk, actor)
                return closed.status, closed.updated_at
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            outcomes = list(executor.map(lambda _: close_in_thread(), range(2)))

        self.assessment.refresh_from_db()
        self.assertEqual(self.assessment.status, Assessment.Status.CLOSED)
        self.assertEqual(outcomes, [(Assessment.Status.CLOSED, self.assessment.updated_at)] * 2)


class AssessmentArchiveConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        user_model = get_user_model()
        self.teacher = create_user("archive-race-teacher", user_model.Role.TEACHER)
        self.assessment = create_assessment(self.teacher, Assessment.Status.CLOSED)

    def test_concurrent_archive_requests_are_both_idempotent(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)

        def archive_in_thread():
            close_old_connections()
            try:
                actor = get_user_model().objects.get(pk=self.teacher.pk)
                barrier.wait()
                archived = archive_assessment(self.assessment.pk, actor)
                return archived.status, archived.updated_at
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            outcomes = list(executor.map(lambda _: archive_in_thread(), range(2)))
        self.assessment.refresh_from_db()
        self.assertEqual(self.assessment.status, Assessment.Status.ARCHIVED)
        self.assertEqual(outcomes, [(Assessment.Status.ARCHIVED, self.assessment.updated_at)] * 2)
