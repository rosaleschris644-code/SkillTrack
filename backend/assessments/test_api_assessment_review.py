from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import Skill

from .models import Assessment
from .models import Choice
from .models import Question


class AssessmentReadOnlyReviewAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="review-owner",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="review-other-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin = user_model.objects.create_user(
            username="review-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="review-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="review-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.skill = Skill.objects.create(
            name="Review skill",
        )

    def make_assessment(self, *, owner=None, lifecycle=Assessment.Status.DRAFT):
        assessment = Assessment.objects.create(
            created_by=owner or self.teacher,
            title=f"{lifecycle.title()} review",
            description="Read-only description",
            instructions="Choose the best answer.",
            subject="Science",
            grade_level="Grade 8",
            status=lifecycle,
            duration_minutes=20,
            randomize_delivery_order=True,
            result_release_mode=Assessment.ResultReleaseMode.MANUAL,
        )
        question = Question.objects.create(
            assessment=assessment,
            prompt="Which answer is correct?",
            position=1,
            points=2,
            explanation="The first choice is correct.",
        )
        question.skills.add(self.skill)
        Choice.objects.create(
            question=question,
            text="Correct choice",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(
            question=question,
            text="Incorrect choice",
            position=2,
            is_correct=False,
        )
        return assessment, question

    @staticmethod
    def assessment_url(assessment):
        return reverse(
            "assessments:detail",
            kwargs={"assessment_id": assessment.pk},
        )

    @staticmethod
    def question_collection_url(assessment):
        return reverse(
            "assessments:question-list-create",
            kwargs={"assessment_id": assessment.pk},
        )

    @staticmethod
    def question_url(assessment, question):
        return reverse(
            "assessments:question-detail",
            kwargs={
                "assessment_id": assessment.pk,
                "question_id": question.pk,
            },
        )

    @staticmethod
    def choice_collection_url(assessment, question):
        return reverse(
            "assessments:choice-list-create",
            kwargs={
                "assessment_id": assessment.pk,
                "question_id": question.pk,
            },
        )

    @staticmethod
    def choice_url(assessment, question, choice):
        return reverse(
            "assessments:choice-detail",
            kwargs={
                "assessment_id": assessment.pk,
                "question_id": question.pk,
                "choice_id": choice.pk,
            },
        )

    def test_owner_can_read_answer_key_in_every_supported_state(self):
        self.client.force_authenticate(self.teacher)

        for lifecycle in (
            Assessment.Status.DRAFT,
            Assessment.Status.PUBLISHED,
            Assessment.Status.CLOSED,
            Assessment.Status.ARCHIVED,
        ):
            with self.subTest(lifecycle=lifecycle):
                assessment, _question = self.make_assessment(
                    lifecycle=lifecycle,
                )
                response = self.client.get(self.assessment_url(assessment))

                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(response.data["status"], lifecycle)
                self.assertEqual(response.data["questions"][0]["position"], 1)
                self.assertEqual(
                    response.data["questions"][0]["question_type"],
                    Question.QuestionType.MULTIPLE_CHOICE,
                )
                self.assertEqual(
                    [choice["is_correct"] for choice in response.data["questions"][0]["choices"]],
                    [True, False],
                )
                self.assertEqual(
                    response.data["questions"][0]["skills"][0]["name"],
                    self.skill.name,
                )

    def test_admin_can_read_their_owned_published_assessment(self):
        assessment, _question = self.make_assessment(
            owner=self.admin,
            lifecycle=Assessment.Status.PUBLISHED,
        )
        self.client.force_authenticate(self.admin)

        response = self.client.get(self.assessment_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["questions"][0]["choices"][0]["is_correct"])

    def test_other_teacher_cannot_read_another_owners_answer_key(self):
        assessment, _question = self.make_assessment(
            lifecycle=Assessment.Status.PUBLISHED,
        )
        self.client.force_authenticate(self.other_teacher)

        response = self.client.get(self.assessment_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_student_and_parent_cannot_read_teacher_answer_keys(self):
        assessment, _question = self.make_assessment(
            lifecycle=Assessment.Status.PUBLISHED,
        )

        for actor in (self.student, self.parent):
            with self.subTest(role=actor.role):
                self.client.force_authenticate(actor)
                response = self.client.get(self.assessment_url(assessment))
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_non_draft_assessment_question_and_choice_mutations_remain_hidden(self):
        self.client.force_authenticate(self.teacher)

        for lifecycle in (
            Assessment.Status.PUBLISHED,
            Assessment.Status.CLOSED,
            Assessment.Status.ARCHIVED,
        ):
            with self.subTest(lifecycle=lifecycle):
                assessment, question = self.make_assessment(lifecycle=lifecycle)
                choice = question.choices.first()
                mutation_responses = (
                    self.client.put(
                        self.assessment_url(assessment),
                        {"title": "Changed", "subject": "Science"},
                        format="json",
                    ),
                    self.client.patch(
                        self.assessment_url(assessment),
                        {"title": "Changed"},
                        format="json",
                    ),
                    self.client.delete(self.assessment_url(assessment)),
                    self.client.post(
                        self.question_collection_url(assessment),
                        {"prompt": "Injected", "position": 2, "points": 1},
                        format="json",
                    ),
                    self.client.patch(
                        self.question_url(assessment, question),
                        {"prompt": "Changed"},
                        format="json",
                    ),
                    self.client.delete(self.question_url(assessment, question)),
                    self.client.post(
                        self.choice_collection_url(assessment, question),
                        {"text": "Injected", "position": 3, "is_correct": False},
                        format="json",
                    ),
                    self.client.patch(
                        self.choice_url(assessment, question, choice),
                        {"text": "Changed"},
                        format="json",
                    ),
                    self.client.delete(
                        self.choice_url(assessment, question, choice),
                    ),
                )

                self.assertTrue(
                    all(
                        response.status_code == status.HTTP_404_NOT_FOUND
                        for response in mutation_responses
                    )
                )
                assessment.refresh_from_db()
                question.refresh_from_db()
                choice.refresh_from_db()
                self.assertNotEqual(assessment.title, "Changed")
                self.assertNotEqual(question.prompt, "Changed")
                self.assertNotEqual(choice.text, "Changed")

    def test_existing_draft_editing_remains_available(self):
        assessment, question = self.make_assessment()
        choice = question.choices.first()
        self.client.force_authenticate(self.teacher)

        assessment_response = self.client.patch(
            self.assessment_url(assessment),
            {"title": "Updated draft"},
            format="json",
        )
        question_response = self.client.patch(
            self.question_url(assessment, question),
            {"prompt": "Updated prompt"},
            format="json",
        )
        choice_response = self.client.patch(
            self.choice_url(assessment, question, choice),
            {"text": "Updated choice"},
            format="json",
        )

        self.assertEqual(assessment_response.status_code, status.HTTP_200_OK)
        self.assertEqual(question_response.status_code, status.HTTP_200_OK)
        self.assertEqual(choice_response.status_code, status.HTTP_200_OK)
