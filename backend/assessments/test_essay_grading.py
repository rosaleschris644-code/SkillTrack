from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import close_old_connections
from django.test import TestCase, TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import Skill

from .models import Assessment
from .models import Question
from .models import QuestionRubricCriterion
from .models import QuestionSkill
from .models import StudentAnswerRubricScore
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentAttempt
from .models import Submission
from .serializers import QuestionWriteSerializer
from .services import close_assessment
from .services import current_assessment_attempt
from .services import finalize_expired_assessment_attempt
from .services import release_assessment_results
from .services import review_pending_student_answer
from .services import save_student_assessment_draft
from .services import submit_assessment_answers
from .services import validate_assessment_structure


class EssayFixtureMixin:
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="essay-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="essay-other-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="essay-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.skill = Skill.objects.create(name="Essay writing")

    def make_essay(self, *, status_value=Assessment.Status.PUBLISHED, duration=None):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Essay assessment",
            subject="English",
            status=status_value,
            duration_minutes=duration,
        )
        question = Question.objects.create(
            assessment=assessment,
            question_type=Question.QuestionType.ESSAY,
            prompt="Explain your reasoning.",
            position=1,
            points=10,
        )
        QuestionSkill.objects.create(question=question, skill=self.skill)
        criteria = [
            QuestionRubricCriterion.objects.create(
                question=question,
                position=1,
                title="Reasoning",
                description="Uses clear supporting reasoning.",
                max_points=6,
            ),
            QuestionRubricCriterion.objects.create(
                question=question,
                position=2,
                title="Clarity",
                description="Communicates the response clearly.",
                max_points=4,
            ),
        ]
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        return assessment, assignment, question, criteria


class EssayAuthoringTests(EssayFixtureMixin, TestCase):
    def test_rubric_total_is_required_and_identity_is_stable_on_update(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Essay draft",
            subject="English",
        )
        invalid = QuestionWriteSerializer(
            data={
                "question_type": "ESSAY",
                "prompt": "Explain.",
                "position": 1,
                "points": 10,
                "skill_ids": [self.skill.pk],
                "rubric_criteria": [
                    {"title": "Reasoning", "description": "Explain.", "max_points": 9},
                ],
            },
            context={"assessment": assessment},
        )
        self.assertFalse(invalid.is_valid())
        self.assertIn("rubric_criteria", invalid.errors)

        valid = QuestionWriteSerializer(
            data={
                "question_type": "ESSAY",
                "prompt": "Explain.",
                "position": 1,
                "points": 10,
                "skill_ids": [self.skill.pk],
                "rubric_criteria": [
                    {"title": "Reasoning", "description": "Explain.", "max_points": 6},
                    {"title": "Clarity", "description": "Write clearly.", "max_points": 4},
                ],
            },
            context={"assessment": assessment},
        )
        self.assertTrue(valid.is_valid(), valid.errors)
        question = valid.save(assessment=assessment)
        criterion = question.rubric_criteria.get(position=1)

        updated = QuestionWriteSerializer(
            question,
            data={
                "prompt": question.prompt,
                "points": 10,
                "skill_ids": [self.skill.pk],
                "rubric_criteria": [
                    {
                        "id": criterion.pk,
                        "title": "Evidence",
                        "description": "Uses evidence.",
                        "max_points": 10,
                    },
                ],
            },
            partial=True,
            context={"assessment": assessment},
        )
        self.assertTrue(updated.is_valid(), updated.errors)
        updated.save()
        criterion.refresh_from_db()
        self.assertEqual(criterion.title, "Evidence")
        self.assertEqual(question.rubric_criteria.count(), 1)

    def test_publish_validation_requires_complete_rubric(self):
        assessment, _assignment, question, _criteria = self.make_essay(
            status_value=Assessment.Status.DRAFT,
        )
        self.assertTrue(validate_assessment_structure(assessment).valid)
        question.rubric_criteria.filter(position=2).delete()
        result = validate_assessment_structure(assessment)
        self.assertFalse(result.valid)
        self.assertIn("question.invalid_rubric", {error.code for error in result.errors})


class EssaySubmissionAndReviewTests(EssayFixtureMixin, APITestCase):
    def review_url(self, assessment, submission, answer):
        return reverse(
            "assessments:teacher-answer-review",
            kwargs={
                "assessment_id": assessment.pk,
                "submission_id": submission.pk,
                "answer_id": answer.pk,
            },
        )

    def test_blank_is_zero_and_nonblank_waits_for_teacher(self):
        _assessment, assignment, question, _criteria = self.make_essay()
        blank = submit_assessment_answers(assignment.pk, self.student, [])
        self.assertEqual(blank.status, Submission.Status.SCORED)
        self.assertEqual(blank.earned_points, 0)

        _assessment, assignment, question, _criteria = self.make_essay()
        pending = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "text_response": "My explanation."}],
        )
        self.assertEqual(pending.status, Submission.Status.SUBMITTED)
        self.assertIsNone(pending.answers.get().points_awarded)

    def test_essay_draft_round_trip_and_timeout_finalization(self):
        assessment, assignment, question, _criteria = self.make_essay(duration=10)
        attempt = current_assessment_attempt(assignment)
        started = timezone.now()
        attempt.status = StudentAssessmentAttempt.Status.ACTIVE
        attempt.started_at = started
        attempt.expires_at = started + timedelta(minutes=10)
        attempt.save(update_fields=("status", "started_at", "expires_at"))
        assignment.started_at = attempt.started_at
        assignment.expires_at = attempt.expires_at
        assignment.save(update_fields=("started_at", "expires_at"))
        snapshot = save_student_assessment_draft(
            assignment.pk,
            self.student,
            revision=0,
            answers=[{"question_id": question.pk, "text_response": "Saved essay"}],
        )
        self.assertEqual(snapshot.answers[0].text_response, "Saved essay")

        started = timezone.now() - timedelta(minutes=20)
        attempt.started_at = started
        attempt.expires_at = started + timedelta(minutes=10)
        attempt.save(update_fields=("started_at", "expires_at"))
        assignment.started_at = attempt.started_at
        assignment.expires_at = attempt.expires_at
        assignment.save(update_fields=("started_at", "expires_at"))

        submission = finalize_expired_assessment_attempt(assignment.pk, self.student)
        self.assertEqual(submission.status, Submission.Status.SUBMITTED)
        self.assertEqual(submission.answers.get().text_response, "Saved essay")

    def test_owner_finalizes_partial_credit_with_feedback_and_exact_retry(self):
        assessment, assignment, question, criteria = self.make_essay()
        submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "text_response": "Essay response"}],
        )
        answer = submission.answers.get()
        payload = {
            "rubric_scores": [
                {"criterion_id": criteria[0].pk, "points_awarded": 5},
                {"criterion_id": criteria[1].pk, "points_awarded": 3},
            ],
            "feedback": "Strong reasoning; improve clarity.",
        }
        self.client.force_authenticate(self.teacher)
        first = self.client.patch(
            self.review_url(assessment, submission, answer), payload, format="json"
        )
        retry = self.client.patch(
            self.review_url(assessment, submission, answer), payload, format="json"
        )
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(retry.status_code, status.HTTP_200_OK)
        submission.refresh_from_db()
        answer.refresh_from_db()
        self.assertEqual((submission.status, submission.earned_points), ("SCORED", 8))
        self.assertEqual(answer.teacher_feedback, payload["feedback"])
        self.assertEqual(
            list(answer.rubric_scores.values_list("points_awarded", flat=True)),
            [5, 3],
        )
        self.assertEqual(StudentAnswerRubricScore.objects.count(), 2)

    def test_incomplete_scores_cross_owner_and_archived_are_rejected(self):
        assessment, assignment, question, criteria = self.make_essay()
        submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "text_response": "Essay response"}],
        )
        answer = submission.answers.get()
        url = self.review_url(assessment, submission, answer)
        payload = {
            "rubric_scores": [
                {"criterion_id": criteria[0].pk, "points_awarded": 2},
            ],
        }
        self.client.force_authenticate(self.other_teacher)
        self.assertEqual(
            self.client.patch(url, payload, format="json").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.client.force_authenticate(self.teacher)
        self.assertEqual(
            self.client.patch(url, payload, format="json").status_code,
            status.HTTP_409_CONFLICT,
        )
        Assessment.objects.filter(pk=assessment.pk).update(status="ARCHIVED")
        complete = {
            "rubric_scores": [
                {"criterion_id": criteria[0].pk, "points_awarded": 2},
                {"criterion_id": criteria[1].pk, "points_awarded": 2},
            ],
        }
        self.assertEqual(
            self.client.patch(url, complete, format="json").status_code,
            status.HTTP_409_CONFLICT,
        )
        self.assertFalse(StudentAnswerRubricScore.objects.exists())

    def test_malformed_rubric_ids_are_rejected_without_server_error(self):
        assessment, assignment, question, criteria = self.make_essay()
        submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "text_response": "Essay response"}],
        )
        answer = submission.answers.get()
        self.client.force_authenticate(self.teacher)

        for malformed_id in ([], {"invalid": "id"}):
            with self.subTest(malformed_id=malformed_id):
                response = self.client.patch(
                    self.review_url(assessment, submission, answer),
                    {
                        "rubric_scores": [
                            {"criterion_id": malformed_id, "points_awarded": 4},
                            {"criterion_id": criteria[1].pk, "points_awarded": 2},
                        ],
                    },
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)

        submission.refresh_from_db()
        self.assertEqual(submission.status, Submission.Status.SUBMITTED)
        self.assertFalse(
            StudentAnswerRubricScore.objects.filter(answer=answer).exists()
        )

    def test_owner_can_finalize_essay_while_assessment_is_closed(self):
        assessment, assignment, question, criteria = self.make_essay()
        submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "text_response": "Essay response"}],
        )
        answer = submission.answers.get()
        Assessment.objects.filter(pk=assessment.pk).update(
            status=Assessment.Status.CLOSED
        )
        self.client.force_authenticate(self.teacher)

        response = self.client.patch(
            self.review_url(assessment, submission, answer),
            {
                "rubric_scores": [
                    {"criterion_id": criteria[0].pk, "points_awarded": 4},
                    {"criterion_id": criteria[1].pk, "points_awarded": 2},
                ],
                "feedback": "Reviewed after closing.",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        submission.refresh_from_db()
        self.assertEqual((submission.status, submission.earned_points), ("SCORED", 6))

    def test_finalized_essay_rubric_readback_is_teacher_endpoint_only(self):
        assessment, assignment, question, criteria = self.make_essay()
        submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "text_response": "Essay response"}],
        )
        answer = submission.answers.get()
        self.client.force_authenticate(self.teacher)
        review = self.client.patch(
            self.review_url(assessment, submission, answer),
            {
                "rubric_scores": [
                    {"criterion_id": criteria[0].pk, "points_awarded": 5},
                    {"criterion_id": criteria[1].pk, "points_awarded": 3},
                ],
                "feedback": "Good explanation, improve clarity.",
            },
            format="json",
        )
        self.assertEqual(review.status_code, status.HTTP_200_OK)

        detail_url = reverse(
            "assessments:teacher-submission-result-detail",
            kwargs={
                "assessment_id": assessment.pk,
                "submission_id": submission.pk,
            },
        )
        detail = self.client.get(detail_url)
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(len(detail.data["graded_essays"]), 1)
        essay = detail.data["graded_essays"][0]
        self.assertEqual(essay["id"], answer.pk)
        self.assertEqual(essay["question_id"], question.pk)
        self.assertEqual(essay["text_response"], "Essay response")
        self.assertEqual(essay["points_awarded"], 8)
        self.assertEqual(essay["teacher_feedback"], "Good explanation, improve clarity.")
        self.assertIsNotNone(essay["reviewed_at"])
        self.assertEqual(
            [row["points_awarded"] for row in essay["rubric_scores"]],
            [5, 3],
        )
        self.assertEqual(
            [row["max_points"] for row in essay["rubric_scores"]],
            [6, 4],
        )

        self.client.force_authenticate(self.other_teacher)
        self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_404_NOT_FOUND)
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_403_FORBIDDEN)

    def test_released_student_result_exposes_only_finalized_essay_grading(self):
        assessment, assignment, question, criteria = self.make_essay()
        assessment.result_release_mode = Assessment.ResultReleaseMode.MANUAL
        assessment.save(update_fields=("result_release_mode",))
        submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "text_response": "Essay response"}],
        )
        answer = submission.answers.get()
        self.client.force_authenticate(self.teacher)
        reviewed = self.client.patch(
            self.review_url(assessment, submission, answer),
            {
                "rubric_scores": [
                    {"criterion_id": criteria[0].pk, "points_awarded": 5},
                    {"criterion_id": criteria[1].pk, "points_awarded": 3},
                ],
                "feedback": "Good explanation; add one more example.",
            },
            format="json",
        )
        self.assertEqual(reviewed.status_code, status.HTTP_200_OK)

        result_url = reverse(
            "assessments:assigned-result",
            kwargs={"assignment_id": assignment.pk},
        )
        self.client.force_authenticate(self.student)
        withheld = self.client.get(result_url)
        self.assertEqual(withheld.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(withheld.data["code"], "result.not_released")
        self.assertNotIn("graded_essays", withheld.data)

        close_assessment(assessment.pk, self.teacher)
        release_assessment_results(assessment.pk, self.teacher)
        released = self.client.get(result_url)
        self.assertEqual(released.status_code, status.HTTP_200_OK)
        self.assertEqual(released.data["id"], submission.pk)
        self.assertEqual(len(released.data["graded_essays"]), 1)
        essay = released.data["graded_essays"][0]
        self.assertEqual(
            set(essay),
            {
                "id", "question_id", "question_prompt", "question_points",
                "text_response", "points_awarded", "teacher_feedback",
                "reviewed_at", "rubric_scores",
            },
        )
        self.assertEqual(essay["question_prompt"], "Explain your reasoning.")
        self.assertEqual(essay["points_awarded"], 8)
        self.assertEqual(essay["question_points"], 10)
        self.assertEqual(
            [
                (row["title"], row["points_awarded"], row["max_points"])
                for row in essay["rubric_scores"]
            ],
            [("Reasoning", 5, 6), ("Clarity", 3, 4)],
        )
        self.assertEqual(
            essay["teacher_feedback"],
            "Good explanation; add one more example.",
        )
        self.assertNotIn("suggestion", str(released.data).lower())
        self.assertNotIn("justification", str(released.data).lower())

        other_student = get_user_model().objects.create_user(
            username="essay-other-student",
            role=get_user_model().Role.STUDENT,
        )
        self.client.force_authenticate(other_student)
        self.assertEqual(
            self.client.get(result_url).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_student_pending_result_does_not_expose_rubric(self):
        assessment, assignment, question, _criteria = self.make_essay()
        submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "text_response": "Essay response"}],
        )
        self.client.force_authenticate(self.student)
        detail = self.client.get(
            reverse("assessments:assigned-detail", kwargs={"assignment_id": assignment.pk})
        )
        result = self.client.get(
            reverse("assessments:assigned-result", kwargs={"assignment_id": assignment.pk})
        )
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertNotIn("rubric", str(detail.data).lower())
        self.assertEqual(result.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(result.data["code"], "result.grading_pending")


class EssayGradingConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        user_model = get_user_model()
        self.teacher = user_model.objects.create_user(
            username="essay-race-teacher",
            role=user_model.Role.TEACHER,
        )
        self.student = user_model.objects.create_user(
            username="essay-race-student",
            role=user_model.Role.STUDENT,
        )
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Essay race",
            subject="English",
            status=Assessment.Status.PUBLISHED,
        )
        question = Question.objects.create(
            assessment=assessment,
            question_type="ESSAY",
            prompt="Explain.",
            position=1,
            points=2,
        )
        self.criterion = QuestionRubricCriterion.objects.create(
            question=question,
            position=1,
            title="Quality",
            description="Response quality.",
            max_points=2,
        )
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        self.submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "text_response": "Response"}],
        )
        self.answer = self.submission.answers.get()
        self.assessment_id = assessment.pk

    def grade(self):
        close_old_connections()
        try:
            actor = get_user_model().objects.get(pk=self.teacher.pk)
            return review_pending_student_answer(
                self.assessment_id,
                self.submission.pk,
                self.answer.pk,
                actor,
                rubric_scores=[
                    {"criterion_id": self.criterion.pk, "points_awarded": 1},
                ],
                feedback="Reviewed",
            ).pk
        finally:
            close_old_connections()

    def test_duplicate_concurrent_finalization_is_idempotent(self):
        with ThreadPoolExecutor(max_workers=2) as executor:
            outcomes = [future.result(timeout=10) for future in (
                executor.submit(self.grade),
                executor.submit(self.grade),
            )]
        self.assertEqual(outcomes, [self.submission.pk, self.submission.pk])
        self.assertEqual(StudentAnswerRubricScore.objects.count(), 1)
