from concurrent.futures import ThreadPoolExecutor

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import close_old_connections
from django.test import TestCase
from django.test import TransactionTestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import Skill

from .models import AcceptedAnswerAlternative
from .models import AcceptedAnswerGroup
from .models import Assessment
from .models import Question
from .models import QuestionSkill
from .models import StudentAssessmentAssignment
from .models import Submission
from .serializers import QuestionWriteSerializer
from .services import grant_assessment_retake
from .services import normalize_text_answer
from .services import release_assessment_results
from .services import review_pending_student_answer
from .services import submit_assessment_answers


class ConstructedResponseScoringTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="constructed-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="constructed-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.skill = Skill.objects.create(name="Constructed responses")

    def make_question(self, assessment, question_type, groups, *, position=1):
        question = Question.objects.create(
            assessment=assessment,
            question_type=question_type,
            prompt="Respond carefully.",
            position=position,
            points=3,
        )
        QuestionSkill.objects.create(question=question, skill=self.skill)
        for group_position, alternatives in enumerate(groups, start=1):
            group = AcceptedAnswerGroup.objects.create(
                question=question,
                position=group_position,
            )
            AcceptedAnswerAlternative.objects.bulk_create(
                AcceptedAnswerAlternative(group=group, text=text)
                for text in alternatives
            )
        return question

    def assignment(self, question_type, groups):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Constructed response",
            subject="English",
            status=Assessment.Status.PUBLISHED,
        )
        question = self.make_question(assessment, question_type, groups)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        return assessment, assignment, question

    def test_normalization_is_limited_and_exact(self):
        self.assertEqual(normalize_text_answer("  CAFÉ   Noir  "), "café noir")
        self.assertNotEqual(normalize_text_answer("café"), normalize_text_answer("cafe"))
        self.assertNotEqual(normalize_text_answer("answer."), normalize_text_answer("answer"))

    def test_short_answer_exact_blank_and_nonexact_states(self):
        for response, expected_status, expected_points in (
            ("  PHOTOSYNTHESIS ", Submission.Status.SCORED, 3),
            ("", Submission.Status.SCORED, 0),
            ("photosynthesis!", Submission.Status.SUBMITTED, None),
        ):
            with self.subTest(response=response):
                _assessment, assignment, question = self.assignment(
                    Question.QuestionType.SHORT_ANSWER,
                    [["Photosynthesis", "photo synthesis"]],
                )
                submission = submit_assessment_answers(
                    assignment.pk,
                    self.student,
                    [{"question_id": question.pk, "text_response": response}],
                )
                answer = submission.answers.get()
                self.assertEqual(submission.status, expected_status)
                self.assertEqual(answer.points_awarded, expected_points)

    def test_missing_short_answer_is_final_zero(self):
        _assessment, assignment, _question = self.assignment(
            Question.QuestionType.SHORT_ANSWER,
            [["Expected"]],
        )
        submission = submit_assessment_answers(assignment.pk, self.student, [])
        self.assertEqual(submission.status, Submission.Status.SCORED)
        self.assertEqual(submission.answers.get().text_response, "")
        self.assertEqual(submission.earned_points, 0)

    def test_enumeration_is_order_independent_and_one_to_one(self):
        cases = (
            (["Canberra", "Wellington"], Submission.Status.SCORED, 3),
            (["Wellington", "Canberra"], Submission.Status.SCORED, 3),
            (["Canberra"], Submission.Status.SCORED, 0),
            (["Canberra", "Canberra"], Submission.Status.SUBMITTED, 0),
            (["Canberra", "unknown"], Submission.Status.SUBMITTED, 0),
            (["Canberra", "Wellington", ""], Submission.Status.SCORED, 0),
        )
        for responses, expected_status, expected_points in cases:
            with self.subTest(responses=responses):
                _assessment, assignment, question = self.assignment(
                    Question.QuestionType.ENUMERATION,
                    [["Canberra"], ["Wellington", "Te Whanganui-a-Tara"]],
                )
                submission = submit_assessment_answers(
                    assignment.pk,
                    self.student,
                    [{
                        "question_id": question.pk,
                        "enumeration_response": responses,
                    }],
                )
                self.assertEqual(submission.status, expected_status)
                self.assertEqual(submission.earned_points, expected_points)

    def test_duplicate_response_cannot_satisfy_overlapping_historical_groups(self):
        _assessment, assignment, question = self.assignment(
            Question.QuestionType.ENUMERATION,
            [["same"], ["same"]],
        )

        submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{
                "question_id": question.pk,
                "enumeration_response": ["same", " SAME "],
            }],
        )

        self.assertEqual(submission.status, Submission.Status.SUBMITTED)
        self.assertEqual(submission.earned_points, 0)

    def test_enumeration_authoring_rejects_overlapping_groups(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Enumeration authoring",
            subject="English",
        )
        serializer = QuestionWriteSerializer(
            data={
                "question_type": Question.QuestionType.ENUMERATION,
                "prompt": "List both items.",
                "position": 1,
                "points": 2,
                "accepted_answer_groups": [
                    {"alternatives": ["Alpha", "First"]},
                    {"alternatives": [" alpha ", "Second"]},
                ],
            },
            context={"assessment": assessment},
        )

        self.assertFalse(serializer.is_valid())
        self.assertIn("accepted_answer_groups", serializer.errors)

    def test_pending_submission_blocks_retake(self):
        assessment, assignment, question = self.assignment(
            Question.QuestionType.SHORT_ANSWER,
            [["Expected"]],
        )
        submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "text_response": "Review me"}],
        )
        with self.assertRaises(ValidationError) as captured:
            grant_assessment_retake(assessment.pk, self.teacher, assignment.pk)
        self.assertEqual(captured.exception.code, "assignment.retake_invalid_transition")


class ConstructedResponseReviewAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="review-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="review-other-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="review-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.skill = Skill.objects.create(name="Review skill")

    def make_pending(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Review assessment",
            subject="English",
            status=Assessment.Status.PUBLISHED,
        )
        question = Question.objects.create(
            assessment=assessment,
            question_type=Question.QuestionType.SHORT_ANSWER,
            prompt="Name the process.",
            position=1,
            points=4,
        )
        QuestionSkill.objects.create(question=question, skill=self.skill)
        group = AcceptedAnswerGroup.objects.create(question=question, position=1)
        AcceptedAnswerAlternative.objects.create(group=group, text="Expected")
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "text_response": "Needs judgment"}],
        )
        return assessment, assignment, submission, submission.answers.get()

    def review_url(self, assessment, submission, answer):
        return reverse(
            "assessments:teacher-answer-review",
            kwargs={
                "assessment_id": assessment.pk,
                "submission_id": submission.pk,
                "answer_id": answer.pk,
            },
        )

    def test_teacher_accepts_pending_answer_and_retry_is_idempotent(self):
        assessment, assignment, submission, answer = self.make_pending()
        self.client.force_authenticate(self.teacher)
        url = self.review_url(assessment, submission, answer)
        first = self.client.patch(url, {"decision": "accept"}, format="json")
        second = self.client.patch(url, {"decision": "accept"}, format="json")
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        submission.refresh_from_db()
        answer.refresh_from_db()
        self.assertEqual(submission.status, Submission.Status.SCORED)
        self.assertEqual(submission.earned_points, 4)
        self.assertEqual(answer.reviewed_by, self.teacher)
        self.assertIsNotNone(answer.reviewed_at)
        self.assertTrue(answer.is_correct)
        self.assertTrue(first.data["is_official"])

        self.client.force_authenticate(self.student)
        result = self.client.get(
            reverse(
                "assessments:assigned-result",
                kwargs={"assignment_id": assignment.pk},
            )
        )
        self.assertEqual(result.status_code, status.HTTP_200_OK)

    def test_teacher_pending_detail_exposes_response_and_key_only_to_owner(self):
        assessment, _assignment, submission, answer = self.make_pending()
        url = reverse(
            "assessments:teacher-submission-result-detail",
            kwargs={
                "assessment_id": assessment.pk,
                "submission_id": submission.pk,
            },
        )

        self.client.force_authenticate(self.teacher)
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["grading_pending"])
        self.assertIsNone(response.data["percentage"])
        self.assertEqual(response.data["skill_breakdown"], [])
        self.assertEqual(len(response.data["pending_answers"]), 1)
        pending = response.data["pending_answers"][0]
        self.assertEqual(pending["id"], answer.pk)
        self.assertEqual(pending["text_response"], "Needs judgment")
        self.assertEqual(
            pending["accepted_answer_groups"][0]["alternatives"][0]["text"],
            "Expected",
        )

        self.client.force_authenticate(self.other_teacher)
        self.assertEqual(self.client.get(url).status_code, status.HTTP_404_NOT_FOUND)

    def test_teacher_rejects_pending_answer_and_conflicting_retry_fails(self):
        assessment, _assignment, submission, answer = self.make_pending()
        self.client.force_authenticate(self.teacher)
        url = self.review_url(assessment, submission, answer)
        response = self.client.patch(url, {"decision": "reject"}, format="json")
        conflict = self.client.patch(url, {"decision": "accept"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(conflict.status_code, status.HTTP_409_CONFLICT)
        submission.refresh_from_db()
        self.assertEqual(submission.earned_points, 0)

    def test_nonowner_cannot_review_and_pending_student_result_is_withheld(self):
        assessment, assignment, submission, answer = self.make_pending()
        self.client.force_authenticate(self.other_teacher)
        response = self.client.patch(
            self.review_url(assessment, submission, answer),
            {"decision": "accept"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

        self.client.force_authenticate(self.student)
        result = self.client.get(
            reverse(
                "assessments:assigned-result",
                kwargs={"assignment_id": assignment.pk},
            )
        )
        self.assertEqual(result.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(result.data["code"], "result.grading_pending")
        self.assertNotIn("earned_points", result.data)

        listed = self.client.get(reverse("assessments:assigned-list"))
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertTrue(listed.data[0]["is_submitted"])
        self.assertFalse(listed.data[0]["result_available"])

    def test_student_delivery_never_exposes_accepted_answers(self):
        assessment, assignment, _submission, _answer = self.make_pending()
        self.client.force_authenticate(self.student)
        response = self.client.get(
            reverse(
                "assessments:assigned-detail",
                kwargs={"assignment_id": assignment.pk},
            )
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertNotIn("accepted_answer_groups", response.data["questions"][0])
        self.assertNotIn("Expected", str(response.data))

    def test_pending_submission_is_not_presented_as_retake_eligible(self):
        assessment, _assignment, _submission, _answer = self.make_pending()
        self.client.force_authenticate(self.teacher)

        response = self.client.get(
            reverse(
                "assessments:assignment-list-create",
                kwargs={"assessment_id": assessment.pk},
            )
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertFalse(response.data[0]["can_grant_retake"])

    def test_pending_grading_blocks_release_and_archive(self):
        assessment, _assignment, _submission, _answer = self.make_pending()
        assessment.status = Assessment.Status.CLOSED
        assessment.result_release_mode = Assessment.ResultReleaseMode.MANUAL
        assessment.save(update_fields=("status", "result_release_mode"))
        self.client.force_authenticate(self.teacher)

        release = self.client.post(
            reverse(
                "assessments:release-results",
                kwargs={"assessment_id": assessment.pk},
            ),
            {},
            format="json",
        )
        assessment.result_release_mode = Assessment.ResultReleaseMode.IMMEDIATE
        assessment.save(update_fields=("result_release_mode",))
        archive = self.client.post(
            reverse(
                "assessments:archive",
                kwargs={"assessment_id": assessment.pk},
            ),
            {},
            format="json",
        )

        self.assertEqual(release.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(
            release.data["code"],
            "assessment.result_release_invalid_transition",
        )
        self.assertEqual(archive.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(archive.data["code"], "assessment.invalid_transition")
        assessment.refresh_from_db()
        self.assertIsNone(assessment.results_released_at)
        self.assertEqual(assessment.status, Assessment.Status.CLOSED)

    def test_closed_allows_review_but_archived_blocks_pending_mutation(self):
        assessment, _assignment, submission, answer = self.make_pending()
        Assessment.objects.filter(pk=assessment.pk).update(
            status=Assessment.Status.CLOSED,
        )
        self.client.force_authenticate(self.teacher)
        url = self.review_url(assessment, submission, answer)

        reviewed = self.client.patch(url, {"decision": "accept"}, format="json")
        self.assertEqual(reviewed.status_code, status.HTTP_200_OK)

        archived_assessment, _assignment, archived_submission, archived_answer = (
            self.make_pending()
        )
        Assessment.objects.filter(pk=archived_assessment.pk).update(
            status=Assessment.Status.ARCHIVED,
        )
        blocked = self.client.patch(
            self.review_url(
                archived_assessment,
                archived_submission,
                archived_answer,
            ),
            {"decision": "accept"},
            format="json",
        )

        self.assertEqual(blocked.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(blocked.data["code"], "grading.invalid_transition")
        archived_answer.refresh_from_db()
        self.assertIsNone(archived_answer.is_correct)


class ConstructedResponseLifecycleConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        user_model = get_user_model()
        self.teacher = user_model.objects.create_user(
            username="grading-race-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        self.student = user_model.objects.create_user(
            username="grading-race-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        self.assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Concurrent grading",
            subject="English",
            status=Assessment.Status.CLOSED,
            result_release_mode=Assessment.ResultReleaseMode.MANUAL,
        )
        question = Question.objects.create(
            assessment=self.assessment,
            question_type=Question.QuestionType.SHORT_ANSWER,
            prompt="Respond.",
            position=1,
            points=2,
        )
        group = AcceptedAnswerGroup.objects.create(question=question, position=1)
        AcceptedAnswerAlternative.objects.create(group=group, text="Expected")
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=self.assessment,
            student=self.student,
        )
        # Submission access is PUBLISHED-only; close after creating the
        # pending response so this test exercises the supported review phase.
        self.assessment.status = Assessment.Status.PUBLISHED
        self.assessment.save(update_fields=("status",))
        self.submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "text_response": "Review me"}],
        )
        self.answer = self.submission.answers.get()
        self.assessment.status = Assessment.Status.CLOSED
        self.assessment.save(update_fields=("status",))

    @staticmethod
    def _run(operation):
        close_old_connections()
        try:
            return operation()
        except ValidationError as exc:
            return exc.code
        finally:
            close_old_connections()

    def test_concurrent_review_and_release_never_release_pending_grading(self):
        def review():
            actor = get_user_model().objects.get(pk=self.teacher.pk)
            review_pending_student_answer(
                self.assessment.pk,
                self.submission.pk,
                self.answer.pk,
                actor,
                accepted=True,
            )
            return "reviewed"

        def release():
            actor = get_user_model().objects.get(pk=self.teacher.pk)
            release_assessment_results(self.assessment.pk, actor)
            return "released"

        with ThreadPoolExecutor(max_workers=2) as executor:
            outcomes = [
                future.result(timeout=10)
                for future in (
                    executor.submit(self._run, review),
                    executor.submit(self._run, release),
                )
            ]

        self.submission.refresh_from_db()
        self.assessment.refresh_from_db()
        self.assertEqual(self.submission.status, Submission.Status.SCORED)
        self.assertIn("reviewed", outcomes)
        self.assertTrue(
            "released" in outcomes
            or "assessment.result_release_invalid_transition" in outcomes
        )
        if self.assessment.results_released_at is not None:
            self.assertEqual(self.submission.status, Submission.Status.SCORED)
