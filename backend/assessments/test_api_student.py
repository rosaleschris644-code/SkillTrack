import json

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import Skill

from .models import Assessment
from .models import Choice
from .models import Question
from .models import QuestionSkill
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentDraft
from .models import StudentAssessmentDraftAnswer
from .models import Submission


class StudentDeliveryAPITestCase(APITestCase):
    """Shared fixtures for the student-facing delivery endpoints."""

    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="delivery-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin_user = user_model.objects.create_user(
            username="delivery-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.parent = user_model.objects.create_user(
            username="delivery-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.student = user_model.objects.create_user(
            username="delivery-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.other_student = user_model.objects.create_user(
            username="delivery-other-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.skill = Skill.objects.create(name="Fractions")

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.student)

    def make_assessment(self, **overrides):
        values = {
            "created_by": self.teacher,
            "title": "Fractions Quiz",
            "description": "A short check of fractions.",
            "instructions": "Choose one answer per question.",
            "subject": "Mathematics",
            "status": Assessment.Status.PUBLISHED,
            "duration_minutes": None,
        }
        values.update(overrides)
        return Assessment.objects.create(**values)

    def add_question(self, assessment, position=1, points=1, skills=None):
        question = Question.objects.create(
            assessment=assessment,
            prompt=f"Question number {position}?",
            position=position,
            points=points,
            explanation="Because that is how halves work.",
        )
        Choice.objects.create(
            question=question,
            text="Right",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(
            question=question,
            text="Wrong",
            position=2,
            is_correct=False,
        )
        for skill in (self.skill,) if skills is None else skills:
            QuestionSkill.objects.create(question=question, skill=skill)
        return question

    def assign(self, assessment, student=None):
        return StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=student or self.student,
        )

    def make_assigned_assessment(self, student=None):
        assessment = self.make_assessment()
        self.add_question(assessment, position=1, points=3)
        self.add_question(assessment, position=2, points=1)
        return assessment, self.assign(assessment, student)

    def answer(self, question, correct=True):
        return {
            "question_id": question.pk,
            "choice_id": question.choices.get(is_correct=correct).pk,
        }

    def answers_for(self, assessment, correct=True):
        return [
            self.answer(question, correct=correct)
            for question in assessment.questions.all()
        ]

    def list_url(self):
        return reverse("assessments:assigned-list")

    def detail_url(self, assignment):
        return reverse(
            "assessments:assigned-detail",
            kwargs={"assignment_id": assignment.pk},
        )

    def submit_url(self, assignment):
        return reverse(
            "assessments:assigned-submit",
            kwargs={"assignment_id": assignment.pk},
        )

    def result_url(self, assignment):
        return reverse(
            "assessments:assigned-result",
            kwargs={"assignment_id": assignment.pk},
        )

    def all_requests(self, assignment):
        """Every student endpoint, as (label, callable) pairs."""
        return (
            ("list", lambda: self.client.get(self.list_url())),
            ("detail", lambda: self.client.get(self.detail_url(assignment))),
            (
                "submit",
                lambda: self.client.post(
                    self.submit_url(assignment),
                    {"answers": []},
                    format="json",
                ),
            ),
            ("result", lambda: self.client.get(self.result_url(assignment))),
        )


class StudentDeliveryPermissionTests(StudentDeliveryAPITestCase):
    def test_unauthenticated_requests_return_401(self):
        _, assignment = self.make_assigned_assessment()

        for label, request in self.all_requests(assignment):
            with self.subTest(endpoint=label):
                self.assertEqual(
                    request().status_code,
                    status.HTTP_401_UNAUTHORIZED,
                )

    def test_non_student_roles_return_403(self):
        _, assignment = self.make_assigned_assessment()

        for user in (self.teacher, self.admin_user, self.parent):
            self.authenticate(user)
            for label, request in self.all_requests(assignment):
                with self.subTest(role=user.role, endpoint=label):
                    self.assertEqual(
                        request().status_code,
                        status.HTTP_403_FORBIDDEN,
                    )

    def test_student_role_reaches_its_own_endpoints(self):
        assessment, assignment = self.make_assigned_assessment()
        self.authenticate()

        self.assertEqual(
            self.client.get(self.list_url()).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.get(self.detail_url(assignment)).status_code,
            status.HTTP_200_OK,
        )
        response = self.client.post(
            self.submit_url(assignment),
            {"answers": self.answers_for(assessment)},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)


class StudentAssignedListAPITests(StudentDeliveryAPITestCase):
    def test_list_returns_only_the_requesting_students_assignments(self):
        _, mine = self.make_assigned_assessment()
        _, theirs = self.make_assigned_assessment(student=self.other_student)
        self.authenticate()

        response = self.client.get(self.list_url())

        self.assertEqual(
            [item["id"] for item in response.data],
            [mine.pk],
        )
        self.assertNotIn(theirs.pk, [item["id"] for item in response.data])

    def test_list_reports_not_submitted_before_submitting(self):
        assessment, _ = self.make_assigned_assessment()
        self.authenticate()

        response = self.client.get(self.list_url())

        self.assertEqual(response.data[0]["is_submitted"], False)
        self.assertEqual(response.data[0]["assessment_id"], assessment.pk)
        self.assertEqual(
            response.data[0]["assessment_title"],
            assessment.title,
        )

    def test_draft_does_not_make_assignment_appear_submitted(self):
        assessment, assignment = self.make_assigned_assessment()
        question = assessment.questions.first()
        draft = StudentAssessmentDraft.objects.create(assignment=assignment)
        StudentAssessmentDraftAnswer.objects.create(
            draft=draft,
            question=question,
            selected_choice=question.choices.first(),
        )
        self.authenticate()

        response = self.client.get(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data[0]["is_submitted"])
        self.assertFalse(Submission.objects.exists())

    def test_list_reports_submitted_after_submitting(self):
        assessment, assignment = self.make_assigned_assessment()
        self.authenticate()
        self.client.post(
            self.submit_url(assignment),
            {"answers": self.answers_for(assessment)},
            format="json",
        )

        response = self.client.get(self.list_url())

        self.assertEqual(response.data[0]["is_submitted"], True)


class StudentAssignmentDetailAPITests(StudentDeliveryAPITestCase):
    def test_detail_returns_the_assessment_questions_and_choices(self):
        assessment, assignment = self.make_assigned_assessment()
        self.authenticate()

        response = self.client.get(self.detail_url(assignment))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["id"], assessment.pk)
        self.assertEqual(response.data["total_points"], 4)
        self.assertEqual(len(response.data["questions"]), 2)
        self.assertEqual(len(response.data["questions"][0]["choices"]), 2)

    def test_detail_never_exposes_the_answer_key(self):
        _, assignment = self.make_assigned_assessment()
        self.authenticate()

        response = self.client.get(self.detail_url(assignment))

        body = json.dumps(response.data)
        for forbidden in ("is_correct", "explanation", "skills"):
            with self.subTest(field=forbidden):
                self.assertNotIn(forbidden, body)

    def test_detail_for_another_students_assignment_returns_404(self):
        _, theirs = self.make_assigned_assessment(student=self.other_student)
        self.authenticate()

        response = self.client.get(self.detail_url(theirs))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_detail_remains_viewable_after_submitting(self):
        assessment, assignment = self.make_assigned_assessment()
        self.authenticate()
        self.client.post(
            self.submit_url(assignment),
            {"answers": self.answers_for(assessment)},
            format="json",
        )

        response = self.client.get(self.detail_url(assignment))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertNotIn("is_correct", json.dumps(response.data))


class StudentSubmitAPITests(StudentDeliveryAPITestCase):
    def test_valid_answers_return_score_and_skill_breakdown(self):
        assessment, assignment = self.make_assigned_assessment()
        first, second = assessment.questions.all()
        self.authenticate()

        response = self.client.post(
            self.submit_url(assignment),
            {
                "answers": [
                    self.answer(first, correct=True),
                    self.answer(second, correct=False),
                ]
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["earned_points"], 3)
        self.assertEqual(response.data["total_points"], 4)
        self.assertEqual(response.data["percentage"], 75)
        self.assertEqual(response.data["status"], Submission.Status.SCORED)
        self.assertEqual(
            response.data["skill_breakdown"],
            [
                {
                    "skill_id": self.skill.pk,
                    "skill_name": "Fractions",
                    "earned": 3,
                    "possible": 4,
                    "percentage": 75,
                    "level": "Developing",
                }
            ],
        )

    def test_malformed_body_returns_400_and_creates_nothing(self):
        assessment, assignment = self.make_assigned_assessment()
        question = assessment.questions.first()
        self.authenticate()

        bodies = (
            {},
            {"answers": []},
            {"answers": "not-a-list"},
            {"answers": [{"question_id": question.pk}]},
            {"answers": [{"question_id": "x", "choice_id": "y"}]},
            [{"question_id": question.pk, "choice_id": 1}],
        )
        for body in bodies:
            with self.subTest(body=body):
                response = self.client.post(
                    self.submit_url(assignment),
                    body,
                    format="json",
                )
                self.assertEqual(
                    response.status_code,
                    status.HTTP_400_BAD_REQUEST,
                )
        self.assertEqual(Submission.objects.count(), 0)

    def test_incomplete_answers_surface_the_missing_question_ids(self):
        assessment, assignment = self.make_assigned_assessment()
        first, second = assessment.questions.all()
        self.authenticate()

        response = self.client.post(
            self.submit_url(assignment),
            {"answers": [self.answer(first)]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "answers.missing_questions")
        self.assertEqual(response.data["question_ids"], [second.pk])
        self.assertEqual(Submission.objects.count(), 0)

    def test_choice_from_another_question_returns_400(self):
        assessment, assignment = self.make_assigned_assessment()
        first, second = assessment.questions.all()
        self.authenticate()

        response = self.client.post(
            self.submit_url(assignment),
            {
                "answers": [
                    {
                        "question_id": first.pk,
                        "choice_id": second.choices.first().pk,
                    },
                    self.answer(second),
                ]
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["code"],
            "answers.choice_question_mismatch",
        )
        self.assertEqual(Submission.objects.count(), 0)

    def test_resubmitting_returns_409_and_keeps_one_submission(self):
        assessment, assignment = self.make_assigned_assessment()
        payload = {"answers": self.answers_for(assessment)}
        self.authenticate()
        self.client.post(self.submit_url(assignment), payload, format="json")

        response = self.client.post(
            self.submit_url(assignment),
            payload,
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["code"], "submission.already_submitted")
        self.assertEqual(Submission.objects.count(), 1)

    def test_submitting_another_students_assignment_returns_404(self):
        assessment = self.make_assessment()
        self.add_question(assessment, position=1, points=3)
        theirs = self.assign(assessment, self.other_student)
        self.authenticate()

        response = self.client.post(
            self.submit_url(theirs),
            {"answers": self.answers_for(assessment)},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(Submission.objects.count(), 0)


class StudentResultAPITests(StudentDeliveryAPITestCase):
    def test_result_before_submitting_returns_404_with_a_reason(self):
        _, assignment = self.make_assigned_assessment()
        self.authenticate()

        response = self.client.get(self.result_url(assignment))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(response.data["code"], "submission.not_found")

    def test_draft_answers_are_not_treated_as_a_final_result(self):
        assessment, assignment = self.make_assigned_assessment()
        question = assessment.questions.first()
        draft = StudentAssessmentDraft.objects.create(
            assignment=assignment,
            revision=2,
        )
        StudentAssessmentDraftAnswer.objects.create(
            draft=draft,
            question=question,
            selected_choice=question.choices.first(),
        )
        self.authenticate()

        response = self.client.get(self.result_url(assignment))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            response.data,
            {
                "code": "submission.not_found",
                "detail": "This assessment has not been submitted yet.",
            },
        )
        body = json.dumps(response.data)
        for draft_field in ("draft", "revision", "selected_choice"):
            with self.subTest(draft_field=draft_field):
                self.assertNotIn(draft_field, body)
        self.assertFalse(Submission.objects.exists())

    def test_result_after_submitting_matches_the_submit_response(self):
        assessment, assignment = self.make_assigned_assessment()
        first, second = assessment.questions.all()
        self.authenticate()
        submitted = self.client.post(
            self.submit_url(assignment),
            {
                "answers": [
                    self.answer(first, correct=True),
                    self.answer(second, correct=False),
                ]
            },
            format="json",
        )

        response = self.client.get(self.result_url(assignment))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["earned_points"], 3)
        self.assertEqual(response.data["percentage"], 75)
        self.assertEqual(response.data, submitted.data)

    def test_draft_does_not_change_the_final_result_contract(self):
        assessment, assignment = self.make_assigned_assessment()
        first, second = assessment.questions.all()
        draft = StudentAssessmentDraft.objects.create(assignment=assignment)
        StudentAssessmentDraftAnswer.objects.create(
            draft=draft,
            question=first,
            selected_choice=first.choices.get(is_correct=False),
        )
        self.authenticate()

        submitted = self.client.post(
            self.submit_url(assignment),
            {
                "answers": [
                    self.answer(first, correct=True),
                    self.answer(second, correct=False),
                ]
            },
            format="json",
        )
        self.assertEqual(submitted.status_code, status.HTTP_200_OK)
        response = self.client.get(self.result_url(assignment))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, submitted.data)
        self.assertNotIn("draft", response.data)
        self.assertNotIn("revision", response.data)
        self.assertNotIn("selected_choice", response.data)
        self.assertFalse(
            StudentAssessmentDraft.objects.filter(assignment=assignment).exists(),
        )
        self.assertFalse(StudentAssessmentDraftAnswer.objects.exists())

    def test_result_for_another_students_assignment_returns_404(self):
        assessment = self.make_assessment()
        self.add_question(assessment, position=1, points=3)
        theirs = self.assign(assessment, self.other_student)
        self.client.force_authenticate(user=self.other_student)
        self.client.post(
            self.submit_url(theirs),
            {"answers": self.answers_for(assessment)},
            format="json",
        )
        self.authenticate()

        response = self.client.get(self.result_url(theirs))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        # The generic 404, not the "not submitted yet" one: ownership must
        # not be distinguishable from a stale assignment id.
        self.assertNotIn("code", response.data)


class StudentDeliveryDisclosureTests(StudentDeliveryAPITestCase):
    def test_responses_do_not_expose_sensitive_fields(self):
        assessment, assignment = self.make_assigned_assessment()
        self.authenticate()
        submitted = self.client.post(
            self.submit_url(assignment),
            {"answers": self.answers_for(assessment)},
            format="json",
        )

        responses = [
            self.client.get(self.list_url()),
            self.client.get(self.detail_url(assignment)),
            submitted,
            self.client.get(self.result_url(assignment)),
        ]

        for response in responses:
            with self.subTest(response=response.data):
                body = json.dumps(response.data).lower()
                for forbidden in (
                    "password",
                    "token",
                    "refresh",
                    "cookie",
                    "email",
                    "username",
                    "student_id",
                ):
                    self.assertNotIn(forbidden, body)
