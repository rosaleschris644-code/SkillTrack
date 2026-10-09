from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import Skill

from .models import Assessment
from .models import Choice
from .models import Question
from .models import QuestionSkill
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentAttempt
from .models import StudentAssessmentDraft
from .models import StudentAssessmentDraftAnswer
from .services import finalize_expired_assessment_attempt
from .services import validate_assessment_structure
from .test_api_student import StudentDeliveryAPITestCase


class TrueFalseAuthoringTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="true-false-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="true-false-other-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="true-false-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.skill = Skill.objects.create(name="True / False skill")

    def setUp(self):
        self.assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="True / False assessment",
            subject="Science",
            duration_minutes=15,
        )
        self.client.force_authenticate(self.teacher)

    def questions_url(self):
        return reverse(
            "assessments:question-list-create",
            kwargs={"assessment_id": self.assessment.pk},
        )

    def question_url(self, question):
        return reverse(
            "assessments:question-detail",
            kwargs={
                "assessment_id": self.assessment.pk,
                "question_id": question.pk,
            },
        )

    def choice_url(self, question, choice):
        return reverse(
            "assessments:choice-detail",
            kwargs={
                "assessment_id": self.assessment.pk,
                "question_id": question.pk,
                "choice_id": choice.pk,
            },
        )

    def create_true_false(self):
        return self.client.post(
            self.questions_url(),
            {
                "question_type": Question.QuestionType.TRUE_FALSE,
                "prompt": "Water freezes at zero degrees Celsius.",
                "position": 1,
                "points": 2,
                "skill_ids": [self.skill.pk],
            },
            format="json",
        )

    def test_existing_create_contract_defaults_to_multiple_choice(self):
        response = self.client.post(
            self.questions_url(),
            {
                "prompt": "Legacy multiple-choice question",
                "position": 1,
                "points": 1,
                "skill_ids": [self.skill.pk],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["question_type"], Question.QuestionType.MULTIPLE_CHOICE)
        self.assertEqual(
            Question.objects.get(pk=response.data["id"]).question_type,
            Question.QuestionType.MULTIPLE_CHOICE,
        )

    def test_true_false_creation_is_atomic_and_uses_fixed_choices(self):
        response = self.create_true_false()

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["question_type"], Question.QuestionType.TRUE_FALSE)
        self.assertEqual(
            [
                (choice["position"], choice["text"], choice["is_correct"])
                for choice in response.data["choices"]
            ],
            [(1, "True", False), (2, "False", False)],
        )

    def test_true_false_type_and_fixed_choices_cannot_be_mutated(self):
        created = self.create_true_false()
        question = Question.objects.get(pk=created.data["id"])
        true_choice, false_choice = question.choices.all()

        type_change = self.client.patch(
            self.question_url(question),
            {"question_type": Question.QuestionType.MULTIPLE_CHOICE},
            format="json",
        )
        add = self.client.post(
            reverse(
                "assessments:choice-list-create",
                kwargs={
                    "assessment_id": self.assessment.pk,
                    "question_id": question.pk,
                },
            ),
            {"text": "Maybe", "position": 3, "is_correct": False},
            format="json",
        )
        rename = self.client.patch(
            self.choice_url(question, true_choice),
            {"text": "Yes"},
            format="json",
        )
        remove = self.client.delete(self.choice_url(question, false_choice))

        self.assertEqual(type_change.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(add.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(rename.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(remove.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            list(question.choices.values_list("position", "text")),
            [(1, "True"), (2, "False")],
        )

    def test_teacher_can_select_correct_answer_and_publish(self):
        created = self.create_true_false()
        question = Question.objects.get(pk=created.data["id"])
        true_choice = question.choices.get(position=1)

        corrected = self.client.patch(
            self.choice_url(question, true_choice),
            {"is_correct": True},
            format="json",
        )
        published = self.client.post(
            reverse(
                "assessments:publish",
                kwargs={"assessment_id": self.assessment.pk},
            )
        )

        self.assertEqual(corrected.status_code, status.HTTP_200_OK)
        self.assertEqual(published.status_code, status.HTTP_200_OK)
        self.assessment.refresh_from_db()
        self.assertEqual(self.assessment.status, Assessment.Status.PUBLISHED)

    def test_publish_rejects_a_malformed_true_false_pair(self):
        question = Question.objects.create(
            assessment=self.assessment,
            question_type=Question.QuestionType.TRUE_FALSE,
            prompt="Malformed fixed choices",
            position=1,
        )
        question.skills.add(self.skill)
        Choice.objects.create(
            question=question,
            text="Yes",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(question=question, text="No", position=2)

        validation = validate_assessment_structure(self.assessment)

        self.assertFalse(validation.valid)
        self.assertIn(
            "question.invalid_true_false_choices",
            {error.code for error in validation.errors},
        )

    def test_question_authoring_remains_owner_and_role_scoped(self):
        self.client.force_authenticate(self.other_teacher)
        other_response = self.create_true_false()
        self.client.force_authenticate(self.student)
        student_response = self.create_true_false()

        self.assertEqual(other_response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(student_response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Question.objects.exists())


class TrueFalseStudentDeliveryTests(StudentDeliveryAPITestCase):
    def make_true_false_delivery(self, *, randomized=True, duration_minutes=None):
        assessment = self.make_assessment(
            randomize_delivery_order=randomized,
            duration_minutes=duration_minutes,
        )
        question = Question.objects.create(
            assessment=assessment,
            question_type=Question.QuestionType.TRUE_FALSE,
            prompt="The Earth orbits the Sun.",
            position=1,
            points=3,
        )
        true_choice = Choice.objects.create(
            question=question,
            text="True",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(
            question=question,
            text="False",
            position=2,
            is_correct=False,
        )
        QuestionSkill.objects.create(question=question, skill=self.skill)
        return assessment, self.assign(assessment), question, true_choice

    def test_student_delivery_is_private_and_never_shuffles_true_false_choices(self):
        _assessment, assignment, question, _choice = self.make_true_false_delivery()
        self.authenticate()

        first = self.client.get(self.detail_url(assignment))
        repeated = self.client.get(self.detail_url(assignment))

        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(first.data, repeated.data)
        delivered = first.data["questions"][0]
        self.assertEqual(delivered["question_type"], Question.QuestionType.TRUE_FALSE)
        self.assertEqual(
            [(choice["position"], choice["text"]) for choice in delivered["choices"]],
            [(1, "True"), (2, "False")],
        )
        self.assertTrue(
            all("is_correct" not in choice for choice in delivered["choices"])
        )
        self.assertEqual(delivered["id"], question.pk)

    def test_true_false_draft_and_manual_submission_use_stable_ids(self):
        _assessment, assignment, question, true_choice = self.make_true_false_delivery()
        self.authenticate()
        draft_url = reverse(
            "assessments:assigned-draft",
            kwargs={"assignment_id": assignment.pk},
        )
        answer = {"question_id": question.pk, "choice_id": true_choice.pk}

        saved = self.client.put(
            draft_url,
            {"revision": 0, "answers": [answer]},
            format="json",
        )
        submitted = self.client.post(
            self.submit_url(assignment),
            {"answers": [answer]},
            format="json",
        )

        self.assertEqual(saved.status_code, status.HTTP_200_OK)
        self.assertEqual(saved.data["answers"], [answer])
        self.assertEqual(submitted.status_code, status.HTTP_200_OK)
        self.assertEqual(submitted.data["earned_points"], 3)
        self.assertEqual(submitted.data["total_points"], 3)

    def test_timeout_finalization_scores_saved_true_false_answer(self):
        _assessment, assignment, question, true_choice = self.make_true_false_delivery(
            duration_minutes=10
        )
        started_at = timezone.now() - timedelta(minutes=11)
        expires_at = started_at + timedelta(minutes=10)
        assignment.started_at = started_at
        assignment.expires_at = expires_at
        assignment.save(update_fields=("started_at", "expires_at"))
        attempt = StudentAssessmentAttempt.objects.create(
            assignment=assignment,
            attempt_number=1,
            status=StudentAssessmentAttempt.Status.ACTIVE,
            started_at=started_at,
            expires_at=expires_at,
        )
        draft = StudentAssessmentDraft.objects.create(
            assignment=assignment,
            attempt=attempt,
            revision=1,
        )
        StudentAssessmentDraftAnswer.objects.create(
            draft=draft,
            question=question,
            selected_choice=true_choice,
        )

        submission = finalize_expired_assessment_attempt(
            assignment.pk,
            self.student,
        )

        self.assertEqual(submission.earned_points, 3)
        self.assertEqual(submission.total_points, 3)
        self.assertFalse(StudentAssessmentDraft.objects.filter(pk=draft.pk).exists())
