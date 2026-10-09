import json
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import CurriculumFramework
from academics.models import CurriculumSubject
from academics.models import GradeLevel
from academics.models import Skill
from academics.models import Subject

from .models import Assessment
from .models import Choice
from .models import Question
from .models import QuestionSkill
from .serializers import AssessmentWriteSerializer


class AssessmentCurriculumSubjectContractTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="contract-teacher", password="test-password", role=user_model.Role.TEACHER
        )
        cls.framework = CurriculumFramework.objects.create(code="QA-FW", name="QA Framework")
        cls.grade_a = GradeLevel.objects.create(name="QA Grade A", position=91)
        cls.grade_b = GradeLevel.objects.create(name="QA Grade B", position=92)
        cls.subject_a = Subject.objects.create(name="QA Subject A")
        cls.subject_b = Subject.objects.create(name="QA Subject B")
        cls.offering_a = CurriculumSubject.objects.create(
            framework=cls.framework, subject=cls.subject_a, grade_level=cls.grade_a
        )
        cls.offering_b = CurriculumSubject.objects.create(
            framework=cls.framework, subject=cls.subject_b, grade_level=cls.grade_b
        )

    def payload(self, **extra):
        data = {"title": "Contract assessment", "subject": "Legacy", "grade_level": "Legacy grade"}
        data.update(extra)
        return data

    def test_legacy_create_without_offering_remains_valid(self):
        serializer = AssessmentWriteSerializer(data=self.payload(subject="Legacy", grade_level=""))
        self.assertTrue(serializer.is_valid(), serializer.errors)

    def test_offering_derives_canonical_values_and_accepts_normalized_text(self):
        serializer = AssessmentWriteSerializer(data=self.payload(
            curriculum_subject=self.offering_a.pk,
            subject=" qa   subject a ", grade_level="QA GRADE A",
        ))
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data["subject"], "QA Subject A")
        self.assertEqual(serializer.validated_data["grade_level"], "QA Grade A")

    def test_mismatched_subject_and_grade_are_field_errors(self):
        serializer = AssessmentWriteSerializer(data=self.payload(
            curriculum_subject=self.offering_a.pk, subject="Other", grade_level="Other"
        ))
        self.assertFalse(serializer.is_valid())
        self.assertIn("subject", serializer.errors)
        self.assertIn("grade_level", serializer.errors)

    def test_inactive_offering_cannot_be_newly_selected(self):
        self.offering_b.is_active = False
        self.offering_b.save(update_fields=["is_active"])
        serializer = AssessmentWriteSerializer(data=self.payload(curriculum_subject=self.offering_b.pk))
        self.assertFalse(serializer.is_valid())
        self.assertIn("curriculum_subject", serializer.errors)

    def test_draft_assignment_and_update_preserve_or_canonicalize_context(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher, title="Draft", subject="Legacy", grade_level=""
        )
        serializer = AssessmentWriteSerializer(
            assessment, data={"curriculum_subject": self.offering_a.pk}, partial=True
        )
        self.assertTrue(serializer.is_valid(), serializer.errors)
        assessment = serializer.save()
        self.assertEqual(assessment.subject, "QA Subject A")
        self.assertEqual(assessment.grade_level, "QA Grade A")
        retained = AssessmentWriteSerializer(assessment, data={"title": "Renamed"}, partial=True)
        self.assertTrue(retained.is_valid(), retained.errors)
        self.assertEqual(retained.save().curriculum_subject_id, self.offering_a.pk)
        cleared = AssessmentWriteSerializer(assessment, data={"curriculum_subject": None}, partial=True)
        self.assertFalse(cleared.is_valid())
        self.assertIn("curriculum_subject", cleared.errors)

    def detail_response(self, assessment):
        self.client.force_authenticate(user=self.teacher)
        return self.client.get(
            reverse("assessments:detail", kwargs={"assessment_id": assessment.pk})
        )

    def test_detail_exposes_active_curriculum_subject_context(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Active context",
            subject=self.subject_a.name,
            grade_level=self.grade_a.name,
            curriculum_subject=self.offering_a,
        )

        response = self.detail_response(assessment)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["curriculum_subject"],
            {
                "id": self.offering_a.pk,
                "is_active": True,
                "framework": {
                    "id": self.framework.pk,
                    "code": self.framework.code,
                    "name": self.framework.name,
                },
                "grade_level": {
                    "id": self.grade_a.pk,
                    "name": self.grade_a.name,
                    "position": self.grade_a.position,
                },
                "subject": {
                    "id": self.subject_a.pk,
                    "name": self.subject_a.name,
                },
                "course_type": None,
                "track": None,
                "cluster": "",
            },
        )

    def test_detail_exposes_retained_inactive_curriculum_subject(self):
        self.offering_a.is_active = False
        self.offering_a.save(update_fields=["is_active"])
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Inactive context",
            subject=self.subject_a.name,
            grade_level=self.grade_a.name,
            curriculum_subject=self.offering_a,
        )

        response = self.detail_response(assessment)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["curriculum_subject"]["id"], self.offering_a.pk)
        self.assertFalse(response.data["curriculum_subject"]["is_active"])

    def test_detail_exposes_null_curriculum_subject_for_legacy_assessment(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Legacy context",
            subject="Legacy Subject",
            grade_level="Legacy Grade",
        )

        response = self.detail_response(assessment)

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.data["curriculum_subject"])
        self.assertEqual(response.data["subject"], "Legacy Subject")
        self.assertEqual(response.data["grade_level"], "Legacy Grade")

    def test_create_response_uses_the_detail_curriculum_context_contract(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            reverse("assessments:list-create"),
            self.payload(
                curriculum_subject=self.offering_a.pk,
                subject=self.subject_a.name,
                grade_level=self.grade_a.name,
            ),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["curriculum_subject"]["id"], self.offering_a.pk)
        self.assertTrue(response.data["curriculum_subject"]["is_active"])

    def test_questions_block_legacy_to_offering_mutation(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Questioned legacy",
            subject="Legacy",
        )
        Question.objects.create(assessment=assessment, prompt="Question", position=1, points=1)

        serializer = AssessmentWriteSerializer(
            assessment,
            data={"curriculum_subject": self.offering_a.pk},
            partial=True,
        )

        self.assertFalse(serializer.is_valid())
        self.assertIn("curriculum_subject", serializer.errors)

    def test_questions_block_active_offering_replacement(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Questioned active",
            subject=self.subject_a.name,
            grade_level=self.grade_a.name,
            curriculum_subject=self.offering_a,
        )
        Question.objects.create(assessment=assessment, prompt="Question", position=1, points=1)

        serializer = AssessmentWriteSerializer(
            assessment,
            data={"curriculum_subject": self.offering_b.pk},
            partial=True,
        )

        self.assertFalse(serializer.is_valid())
        self.assertIn("curriculum_subject", serializer.errors)

    def test_questions_block_inactive_retained_offering_replacement(self):
        self.offering_a.is_active = False
        self.offering_a.save(update_fields=["is_active"])
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Questioned inactive",
            subject=self.subject_a.name,
            grade_level=self.grade_a.name,
            curriculum_subject=self.offering_a,
        )
        Question.objects.create(assessment=assessment, prompt="Question", position=1, points=1)

        serializer = AssessmentWriteSerializer(
            assessment,
            data={"curriculum_subject": self.offering_b.pk},
            partial=True,
        )

        self.assertFalse(serializer.is_valid())
        self.assertIn("curriculum_subject", serializer.errors)

    def test_questions_still_allow_unrelated_metadata_patch(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Questioned metadata",
            subject=self.subject_a.name,
            curriculum_subject=self.offering_a,
        )
        Question.objects.create(assessment=assessment, prompt="Question", position=1, points=1)

        serializer = AssessmentWriteSerializer(
            assessment,
            data={"title": "Renamed"},
            partial=True,
        )

        self.assertTrue(serializer.is_valid(), serializer.errors)

    def question_url(self, assessment, question):
        return reverse(
            "assessments:question-detail",
            kwargs={
                "assessment_id": assessment.pk,
                "question_id": question.pk,
            },
        )

    def make_question_skill(self, *, name, offering=None, is_active=True):
        skill = Skill.objects.create(name=name, is_active=is_active)
        if offering is not None:
            skill.curriculum_subjects.add(offering)
        return skill

    def test_offering_backed_question_accepts_only_compatible_active_skills(self):
        compatible = self.make_question_skill(
            name="Compatible skill",
            offering=self.offering_a,
        )
        other = self.make_question_skill(
            name="Other offering skill",
            offering=self.offering_b,
        )
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Offering question",
            subject=self.subject_a.name,
            curriculum_subject=self.offering_a,
        )
        self.client.force_authenticate(user=self.teacher)

        accepted = self.client.post(
            reverse(
                "assessments:question-list-create",
                kwargs={"assessment_id": assessment.pk},
            ),
            {
                "prompt": "Compatible",
                "position": 1,
                "points": 1,
                "skill_ids": [compatible.pk, compatible.pk],
            },
            format="json",
        )
        rejected = self.client.post(
            reverse(
                "assessments:question-list-create",
                kwargs={"assessment_id": assessment.pk},
            ),
            {
                "prompt": "Incompatible",
                "position": 2,
                "points": 1,
                "skill_ids": [other.pk],
            },
            format="json",
        )

        self.assertEqual(accepted.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            accepted.data["skills"],
            [{"id": compatible.pk, "name": compatible.name, "is_active": True}],
        )
        self.assertEqual(rejected.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("skill_ids", rejected.data)

    def test_offering_backed_question_rejects_active_unlinked_skill(self):
        unlinked = self.make_question_skill(name="Unlinked skill")
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Unlinked question",
            subject=self.subject_a.name,
            curriculum_subject=self.offering_a,
        )
        self.client.force_authenticate(user=self.teacher)

        response = self.client.post(
            reverse(
                "assessments:question-list-create",
                kwargs={"assessment_id": assessment.pk},
            ),
            {
                "prompt": "Unlinked",
                "position": 1,
                "points": 1,
                "skill_ids": [unlinked.pk],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["skill_ids"],
            [
                "Select only skills linked to this assessment's curriculum "
                "offering, or retain skills already linked to this question."
            ],
        )

    def test_legacy_question_accepts_active_unlinked_skill(self):
        skill = self.make_question_skill(name="Legacy skill")
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Legacy question",
            subject="Legacy",
        )
        self.client.force_authenticate(user=self.teacher)

        response = self.client.post(
            reverse(
                "assessments:question-list-create",
                kwargs={"assessment_id": assessment.pk},
            ),
            {
                "prompt": "Legacy",
                "position": 1,
                "points": 1,
                "skill_ids": [skill.pk],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_update_preserves_or_removes_retained_incompatible_skill(self):
        retained = self.make_question_skill(
            name="Retained skill",
            offering=self.offering_b,
        )
        compatible = self.make_question_skill(
            name="Replacement skill",
            offering=self.offering_a,
        )
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Update question",
            subject=self.subject_a.name,
            curriculum_subject=self.offering_a,
        )
        question = Question.objects.create(
            assessment=assessment,
            prompt="Question",
            position=1,
            points=1,
        )
        question.skills.add(retained)
        self.client.force_authenticate(user=self.teacher)

        retained_response = self.client.patch(
            self.question_url(assessment, question),
            {"skill_ids": [retained.pk, retained.pk]},
            format="json",
        )
        replaced_response = self.client.patch(
            self.question_url(assessment, question),
            {"skill_ids": [compatible.pk]},
            format="json",
        )
        cleared_response = self.client.patch(
            self.question_url(assessment, question),
            {"skill_ids": []},
            format="json",
        )

        self.assertEqual(retained_response.status_code, status.HTTP_200_OK)
        self.assertEqual(replaced_response.status_code, status.HTTP_200_OK)
        self.assertEqual(cleared_response.status_code, status.HTTP_200_OK)
        self.assertEqual(question.skills.count(), 0)

    def test_update_rejects_new_incompatible_but_allows_retained_inactive_skill(self):
        retained = self.make_question_skill(
            name="Retained inactive",
            offering=self.offering_b,
            is_active=False,
        )
        incompatible = self.make_question_skill(
            name="New incompatible",
            offering=self.offering_b,
        )
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Inactive update",
            subject=self.subject_a.name,
            curriculum_subject=self.offering_a,
        )
        question = Question.objects.create(
            assessment=assessment,
            prompt="Question",
            position=1,
            points=1,
        )
        question.skills.add(retained)
        self.client.force_authenticate(user=self.teacher)

        retained_response = self.client.patch(
            self.question_url(assessment, question),
            {"skill_ids": [retained.pk]},
            format="json",
        )
        rejected_response = self.client.patch(
            self.question_url(assessment, question),
            {"skill_ids": [retained.pk, incompatible.pk]},
            format="json",
        )

        self.assertEqual(retained_response.status_code, status.HTTP_200_OK)
        self.assertEqual(rejected_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("skill_ids", rejected_response.data)


class AssessmentAuthoringAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="api-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="other-api-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin_user = user_model.objects.create_user(
            username="api-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="api-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="api-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.skill = Skill.objects.create(name="Fractions")

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.teacher)

    def make_assessment(self, *, owner=None, status_value=None, **overrides):
        values = {
            "created_by": owner or self.teacher,
            "title": "API Assessment",
            "subject": "Mathematics",
            "status": status_value or Assessment.Status.DRAFT,
            "duration_minutes": 30,
        }
        values.update(overrides)
        return Assessment.objects.create(**values)

    def make_question(self, assessment=None, **overrides):
        values = {
            "assessment": assessment or self.make_assessment(),
            "prompt": "What is 1 + 1?",
            "position": 1,
            "points": 2,
        }
        values.update(overrides)
        return Question.objects.create(**values)

    def make_choice(self, question=None, **overrides):
        values = {
            "question": question or self.make_question(),
            "text": "Two",
            "position": 1,
            "is_correct": False,
        }
        values.update(overrides)
        return Choice.objects.create(**values)

    def assessment_url(self, assessment):
        return reverse(
            "assessments:detail",
            kwargs={"assessment_id": assessment.pk},
        )

    def question_collection_url(self, assessment):
        return reverse(
            "assessments:question-list-create",
            kwargs={"assessment_id": assessment.pk},
        )

    def question_url(self, assessment, question):
        return reverse(
            "assessments:question-detail",
            kwargs={
                "assessment_id": assessment.pk,
                "question_id": question.pk,
            },
        )

    def choice_collection_url(self, assessment, question):
        return reverse(
            "assessments:choice-list-create",
            kwargs={
                "assessment_id": assessment.pk,
                "question_id": question.pk,
            },
        )

    def choice_url(self, assessment, question, choice):
        return reverse(
            "assessments:choice-detail",
            kwargs={
                "assessment_id": assessment.pk,
                "question_id": question.pk,
                "choice_id": choice.pk,
            },
        )

    def link_skill(self, question, skill=None):
        return QuestionSkill.objects.create(
            question=question,
            skill=skill or self.skill,
        )

    def make_publishable_question(self, assessment):
        question = self.make_question(assessment)
        self.make_choice(question, text="Two", position=1, is_correct=True)
        self.make_choice(question, text="Three", position=2)
        self.link_skill(question)
        return question

    def validation_url(self, assessment):
        return reverse(
            "assessments:validate",
            kwargs={"assessment_id": assessment.pk},
        )

    def publish_url(self, assessment):
        return reverse(
            "assessments:publish",
            kwargs={"assessment_id": assessment.pk},
        )

    def test_unauthenticated_assessment_list_returns_401(self):
        response = self.client.get(reverse("assessments:list-create"))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_assessment_list_returns_403(self):
        self.authenticate(self.student)

        response = self.client.get(reverse("assessments:list-create"))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_assessment_list_returns_403(self):
        self.authenticate(self.parent)

        response = self.client.get(reverse("assessments:list-create"))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_assessment_list_is_allowed(self):
        self.authenticate()

        response = self.client.get(reverse("assessments:list-create"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_administrator_assessment_list_is_allowed(self):
        self.authenticate(self.admin_user)

        response = self.client.get(reverse("assessments:list-create"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_teacher_sees_only_their_own_drafts(self):
        own = self.make_assessment(title="Own draft")
        self.make_assessment(owner=self.other_teacher, title="Other draft")
        self.make_assessment(
            title="Own published",
            status_value=Assessment.Status.PUBLISHED,
        )
        self.authenticate()

        response = self.client.get(reverse("assessments:list-create"))

        self.assertEqual([item["id"] for item in response.data], [own.pk])

    def test_administrator_sees_only_their_own_drafts(self):
        own = self.make_assessment(owner=self.admin_user, title="Admin draft")
        self.make_assessment(title="Teacher draft")
        self.authenticate(self.admin_user)

        response = self.client.get(reverse("assessments:list-create"))

        self.assertEqual([item["id"] for item in response.data], [own.pk])

    def test_another_users_draft_detail_returns_404(self):
        assessment = self.make_assessment(owner=self.other_teacher)
        self.authenticate()

        response = self.client.get(self.assessment_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_owned_non_draft_detail_returns_404(self):
        assessment = self.make_assessment(
            status_value=Assessment.Status.FOR_REVIEW
        )
        self.authenticate()

        response = self.client.get(self.assessment_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_client_cannot_choose_another_creator(self):
        self.authenticate()

        response = self.client.post(
            reverse("assessments:list-create"),
            {
                "title": "Trusted owner",
                "subject": "Science",
                "created_by": self.other_teacher.pk,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["created_by"], self.teacher.pk)

    def test_client_cannot_choose_a_status(self):
        self.authenticate()

        response = self.client.post(
            reverse("assessments:list-create"),
            {
                "title": "Forced draft",
                "subject": "Science",
                "status": Assessment.Status.PUBLISHED,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["status"], Assessment.Status.DRAFT)

    def test_created_assessment_is_owned_by_requester(self):
        self.authenticate(self.admin_user)

        response = self.client.post(
            reverse("assessments:list-create"),
            {"title": "Admin draft", "subject": "English"},
            format="json",
        )

        assessment = Assessment.objects.get(pk=response.data["id"])
        self.assertEqual(assessment.created_by, self.admin_user)

    def test_created_assessment_is_always_draft(self):
        self.authenticate()

        response = self.client.post(
            reverse("assessments:list-create"),
            {"title": "Draft", "subject": "English"},
            format="json",
        )

        assessment = Assessment.objects.get(pk=response.data["id"])
        self.assertEqual(assessment.status, Assessment.Status.DRAFT)

    def test_teacher_can_create_a_draft(self):
        self.authenticate()

        response = self.client.post(
            reverse("assessments:list-create"),
            {
                "title": "New assessment",
                "description": "Description",
                "instructions": "Instructions",
                "subject": "Mathematics",
                "grade_level": "Grade 7",
                "duration_minutes": 45,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(Assessment.objects.filter(pk=response.data["id"]).exists())

    def test_teacher_can_retrieve_their_draft(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.get(self.assessment_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["id"], assessment.pk)

    def test_teacher_can_update_allowed_draft_fields_with_put(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.put(
            self.assessment_url(assessment),
            {
                "title": "Updated",
                "description": "Updated description",
                "instructions": "Updated instructions",
                "subject": "Science",
                "grade_level": "Grade 8",
                "duration_minutes": 60,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        assessment.refresh_from_db()
        self.assertEqual(assessment.title, "Updated")
        self.assertEqual(assessment.duration_minutes, 60)

    def test_teacher_can_partially_update_allowed_draft_fields(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.patch(
            self.assessment_url(assessment),
            {"grade_level": "Grade 9"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        assessment.refresh_from_db()
        self.assertEqual(assessment.grade_level, "Grade 9")

    def test_teacher_can_delete_their_draft(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.delete(self.assessment_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Assessment.objects.filter(pk=assessment.pk).exists())

    def test_deleting_a_draft_cascades_to_questions_and_choices(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        choice = self.make_choice(question)
        self.authenticate()

        response = self.client.delete(self.assessment_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Question.objects.filter(pk=question.pk).exists())
        self.assertFalse(Choice.objects.filter(pk=choice.pk).exists())

    def test_duration_below_minimum_is_rejected(self):
        self.authenticate()

        response = self.client.post(
            reverse("assessments:list-create"),
            {"title": "Invalid", "subject": "Math", "duration_minutes": 0},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"duration_minutes"})

    def test_duration_above_maximum_is_rejected(self):
        self.authenticate()

        response = self.client.post(
            reverse("assessments:list-create"),
            {
                "title": "Invalid",
                "subject": "Math",
                "duration_minutes": 601,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"duration_minutes"})

    def test_blank_title_is_rejected(self):
        self.authenticate()

        response = self.client.post(
            reverse("assessments:list-create"),
            {"title": "   ", "subject": "Math"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"title"})

    def test_blank_subject_is_rejected(self):
        self.authenticate()

        response = self.client.post(
            reverse("assessments:list-create"),
            {"title": "Title", "subject": "   "},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"subject"})

    def test_put_enforces_required_writable_fields(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.put(
            self.assessment_url(assessment),
            {"description": "Missing required fields"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"title", "subject"})

    def test_assessment_create_does_not_accept_nested_questions(self):
        self.authenticate()

        response = self.client.post(
            reverse("assessments:list-create"),
            {
                "title": "No nested writes",
                "subject": "Math",
                "questions": [
                    {"prompt": "Injected", "position": 1, "points": 1}
                ],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Question.objects.count(), 0)

    def test_assessment_update_ignores_read_only_fields(self):
        assessment = self.make_assessment()
        original_creator = assessment.created_by
        self.authenticate()

        response = self.client.patch(
            self.assessment_url(assessment),
            {
                "created_by": self.other_teacher.pk,
                "status": Assessment.Status.PUBLISHED,
                "total_points": 999,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        assessment.refresh_from_db()
        self.assertEqual(assessment.created_by, original_creator)
        self.assertEqual(assessment.status, Assessment.Status.DRAFT)

    def test_owner_can_create_a_question_under_their_draft(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.post(
            self.question_collection_url(assessment),
            {"prompt": "Question", "position": 1, "points": 4},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(assessment.questions.count(), 1)

    def test_question_receives_its_assessment_from_the_url(self):
        assessment = self.make_assessment()
        other = self.make_assessment(title="Other")
        self.authenticate()

        response = self.client.post(
            self.question_collection_url(assessment),
            {
                "prompt": "Trusted parent",
                "position": 1,
                "assessment": other.pk,
            },
            format="json",
        )

        question = Question.objects.get(pk=response.data["id"])
        self.assertEqual(question.assessment, assessment)

    def test_duplicate_question_position_returns_safe_400(self):
        assessment = self.make_assessment()
        self.make_question(assessment)
        self.authenticate()

        response = self.client.post(
            self.question_collection_url(assessment),
            {"prompt": "Duplicate", "position": 1},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"position"})

    def test_invalid_question_position_is_rejected(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.post(
            self.question_collection_url(assessment),
            {"prompt": "Invalid", "position": 0},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"position"})

    def test_question_points_below_minimum_are_rejected(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.post(
            self.question_collection_url(assessment),
            {"prompt": "Invalid", "position": 1, "points": 0},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"points"})

    def test_question_points_above_maximum_are_rejected(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.post(
            self.question_collection_url(assessment),
            {"prompt": "Invalid", "position": 1, "points": 101},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"points"})

    def test_question_from_another_assessment_returns_404(self):
        assessment = self.make_assessment()
        other = self.make_assessment(title="Other")
        question = self.make_question(other)
        self.authenticate()

        response = self.client.get(self.question_url(assessment, question))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_owner_can_update_their_question(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.authenticate()

        response = self.client.patch(
            self.question_url(assessment, question),
            {"prompt": "Updated prompt"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        question.refresh_from_db()
        self.assertEqual(question.prompt, "Updated prompt")

    def test_owner_can_delete_their_question(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.authenticate()

        response = self.client.delete(self.question_url(assessment, question))

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Question.objects.filter(pk=question.pk).exists())

    def test_blank_question_prompt_is_rejected(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.post(
            self.question_collection_url(assessment),
            {"prompt": "  ", "position": 1},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"prompt"})

    def test_question_write_does_not_accept_nested_choices(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.post(
            self.question_collection_url(assessment),
            {
                "prompt": "No nested writes",
                "position": 1,
                "choices": [{"text": "Injected", "position": 1}],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Choice.objects.count(), 0)

    def test_owner_can_create_a_choice_under_their_question(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.authenticate()

        response = self.client.post(
            self.choice_collection_url(assessment, question),
            {"text": "Choice", "position": 1, "is_correct": True},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(question.choices.count(), 1)

    def test_choice_receives_its_question_from_the_url(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        other_question = self.make_question(assessment, position=2)
        self.authenticate()

        response = self.client.post(
            self.choice_collection_url(assessment, question),
            {
                "text": "Trusted parent",
                "position": 1,
                "question": other_question.pk,
            },
            format="json",
        )

        choice = Choice.objects.get(pk=response.data["id"])
        self.assertEqual(choice.question, question)

    def test_duplicate_choice_position_returns_safe_400(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.make_choice(question)
        self.authenticate()

        response = self.client.post(
            self.choice_collection_url(assessment, question),
            {"text": "Duplicate", "position": 1},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"position"})

    def test_second_correct_choice_returns_safe_400(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.make_choice(question, is_correct=True)
        self.authenticate()

        response = self.client.post(
            self.choice_collection_url(assessment, question),
            {"text": "Also correct", "position": 2, "is_correct": True},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"is_correct"})

    def test_choice_from_another_question_returns_404(self):
        assessment = self.make_assessment()
        first = self.make_question(assessment, position=1)
        second = self.make_question(assessment, position=2)
        choice = self.make_choice(second)
        self.authenticate()

        response = self.client.get(self.choice_url(assessment, first, choice))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_invalid_choice_position_is_rejected(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.authenticate()

        response = self.client.post(
            self.choice_collection_url(assessment, question),
            {"text": "Invalid", "position": 0},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"position"})

    def test_blank_choice_text_is_rejected(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.authenticate()

        response = self.client.post(
            self.choice_collection_url(assessment, question),
            {"text": "  ", "position": 1},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"text"})

    def test_owner_can_update_their_choice(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        choice = self.make_choice(question)
        self.authenticate()

        response = self.client.patch(
            self.choice_url(assessment, question, choice),
            {"text": "Updated choice"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        choice.refresh_from_db()
        self.assertEqual(choice.text, "Updated choice")

    def test_owner_can_delete_their_choice(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        choice = self.make_choice(question)
        self.authenticate()

        response = self.client.delete(
            self.choice_url(assessment, question, choice)
        )

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Choice.objects.filter(pk=choice.pk).exists())

    def test_assessment_detail_returns_ordered_nested_questions(self):
        assessment = self.make_assessment()
        self.make_question(assessment, prompt="Second", position=2)
        self.make_question(assessment, prompt="First", position=1)
        self.authenticate()

        response = self.client.get(self.assessment_url(assessment))

        self.assertEqual(
            [question["position"] for question in response.data["questions"]],
            [1, 2],
        )

    def test_assessment_detail_returns_ordered_nested_choices(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.make_choice(question, text="Second", position=2)
        self.make_choice(question, text="First", position=1)
        self.authenticate()

        response = self.client.get(self.assessment_url(assessment))

        choices = response.data["questions"][0]["choices"]
        self.assertEqual([choice["position"] for choice in choices], [1, 2])

    def test_nested_data_is_read_only_through_assessment_endpoint(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment, prompt="Original")
        self.authenticate()

        response = self.client.patch(
            self.assessment_url(assessment),
            {
                "questions": [
                    {
                        "id": question.pk,
                        "prompt": "Injected",
                        "position": 1,
                        "points": 99,
                    }
                ]
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        question.refresh_from_db()
        self.assertEqual(question.prompt, "Original")

    def test_assessment_detail_total_points_is_correct(self):
        assessment = self.make_assessment()
        self.make_question(assessment, position=1, points=2)
        self.make_question(assessment, position=2, points=3)
        self.authenticate()

        response = self.client.get(self.assessment_url(assessment))

        self.assertEqual(response.data["total_points"], 5)

    def test_assessment_list_question_count_is_correct(self):
        assessment = self.make_assessment()
        self.make_question(assessment, position=1)
        self.make_question(assessment, position=2)
        self.authenticate()

        response = self.client.get(reverse("assessments:list-create"))

        self.assertEqual(response.data[0]["question_count"], 2)

    def test_assessment_list_total_points_is_correct(self):
        assessment = self.make_assessment()
        self.make_question(assessment, position=1, points=4)
        self.make_question(assessment, position=2, points=6)
        self.authenticate()

        response = self.client.get(reverse("assessments:list-create"))

        self.assertEqual(response.data[0]["total_points"], 10)

    def test_owner_can_validate_their_draft(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.post(self.validation_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_valid_structure_returns_valid_true(self):
        assessment = self.make_assessment()
        self.make_publishable_question(assessment)
        self.authenticate()

        response = self.client.post(self.validation_url(assessment))

        self.assertEqual(response.data, {"valid": True, "errors": []})

    def test_question_without_a_skill_is_reported_by_validation(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.make_choice(question, text="Two", position=1, is_correct=True)
        self.make_choice(question, text="Three", position=2)
        self.authenticate()

        response = self.client.post(self.validation_url(assessment))

        self.assertFalse(response.data["valid"])
        self.assertIn(
            "question.missing_skill",
            [error["code"] for error in response.data["errors"]],
        )

    def test_invalid_structure_returns_safe_errors(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.post(self.validation_url(assessment))

        self.assertFalse(response.data["valid"])
        self.assertEqual(
            response.data["errors"][0]["code"],
            "assessment.no_questions",
        )
        self.assertNotIn("sql", json.dumps(response.data).lower())

    def test_validation_endpoint_does_not_change_status(self):
        assessment = self.make_assessment()
        self.authenticate()

        self.client.post(self.validation_url(assessment))

        assessment.refresh_from_db()
        self.assertEqual(assessment.status, Assessment.Status.DRAFT)

    def test_another_user_cannot_validate_assessment(self):
        assessment = self.make_assessment(owner=self.other_teacher)
        self.authenticate()

        response = self.client.post(self.validation_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_non_draft_validation_returns_404(self):
        assessment = self.make_assessment(
            status_value=Assessment.Status.PUBLISHED
        )
        self.authenticate()

        response = self.client.post(self.validation_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_student_cannot_use_validation_endpoint(self):
        assessment = self.make_assessment()
        self.authenticate(self.student)

        response = self.client.post(self.validation_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_cannot_use_validation_endpoint(self):
        assessment = self.make_assessment()
        self.authenticate(self.parent)

        response = self.client.post(self.validation_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_database_integrity_errors_are_returned_as_safe_400(self):
        assessment = self.make_assessment()
        self.authenticate()

        with patch(
            "assessments.serializers.QuestionWriteSerializer.save",
            side_effect=IntegrityError("raw secret database detail"),
        ):
            response = self.client.post(
                self.question_collection_url(assessment),
                {"prompt": "Race", "position": 1},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        body = json.dumps(response.data).lower()
        self.assertNotIn("raw secret", body)
        self.assertNotIn("integrityerror", body)

    def test_authoring_responses_do_not_expose_sensitive_fields(self):
        assessment = self.make_assessment()
        self.authenticate()

        responses = [
            self.client.get(reverse("assessments:list-create")),
            self.client.get(self.assessment_url(assessment)),
            self.client.post(self.validation_url(assessment)),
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
                ):
                    self.assertNotIn(forbidden, body)

    def test_no_cross_owner_child_is_accessible_by_guessed_ids(self):
        other_assessment = self.make_assessment(owner=self.other_teacher)
        question = self.make_question(other_assessment)
        choice = self.make_choice(question)
        self.authenticate()

        question_response = self.client.get(
            self.question_url(other_assessment, question)
        )
        choice_response = self.client.get(
            self.choice_url(other_assessment, question, choice)
        )

        self.assertEqual(
            question_response.status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(choice_response.status_code, status.HTTP_404_NOT_FOUND)

    def test_non_draft_nested_routes_return_404(self):
        assessment = self.make_assessment(
            status_value=Assessment.Status.APPROVED
        )
        question = self.make_question(assessment)
        self.authenticate()

        response = self.client.get(self.question_url(assessment, question))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_choice_cannot_be_reached_through_wrong_assessment(self):
        assessment = self.make_assessment()
        other = self.make_assessment(title="Other")
        question = self.make_question(other)
        choice = self.make_choice(question)
        self.authenticate()

        response = self.client.get(self.choice_url(assessment, question, choice))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_validation_route_rejects_get(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.get(self.validation_url(assessment))

        self.assertEqual(
            response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )

    def test_administrator_cannot_read_another_owners_draft(self):
        assessment = self.make_assessment()
        self.authenticate(self.admin_user)

        response = self.client.get(self.assessment_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_deleting_one_draft_does_not_affect_another_owner(self):
        own = self.make_assessment()
        other = self.make_assessment(owner=self.other_teacher)
        self.authenticate()

        response = self.client.delete(self.assessment_url(own))

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertTrue(Assessment.objects.filter(pk=other.pk).exists())

    def test_owner_can_publish_a_valid_draft(self):
        assessment = self.make_assessment()
        self.make_publishable_question(assessment)
        self.authenticate()

        response = self.client.post(self.publish_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, {"valid": True, "errors": []})
        assessment.refresh_from_db()
        self.assertEqual(assessment.status, Assessment.Status.PUBLISHED)

    def test_publishing_an_invalid_draft_returns_400_with_the_report(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.post(self.publish_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response.data["valid"])
        self.assertEqual(
            response.data["errors"][0]["code"],
            "assessment.no_questions",
        )
        assessment.refresh_from_db()
        self.assertEqual(assessment.status, Assessment.Status.DRAFT)

    def test_publishing_without_a_question_skill_returns_400(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.make_choice(question, text="Two", position=1, is_correct=True)
        self.make_choice(question, text="Three", position=2)
        self.authenticate()

        response = self.client.post(self.publish_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn(
            "question.missing_skill",
            [error["code"] for error in response.data["errors"]],
        )
        assessment.refresh_from_db()
        self.assertEqual(assessment.status, Assessment.Status.DRAFT)

    def test_another_user_cannot_publish_assessment(self):
        assessment = self.make_assessment(owner=self.other_teacher)
        self.make_publishable_question(assessment)
        self.authenticate()

        response = self.client.post(self.publish_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        assessment.refresh_from_db()
        self.assertEqual(assessment.status, Assessment.Status.DRAFT)

    def test_non_draft_publish_returns_404(self):
        assessment = self.make_assessment(
            status_value=Assessment.Status.PUBLISHED
        )
        self.authenticate()

        response = self.client.post(self.publish_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_student_cannot_use_publish_endpoint(self):
        assessment = self.make_assessment()
        self.authenticate(self.student)

        response = self.client.post(self.publish_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_cannot_use_publish_endpoint(self):
        assessment = self.make_assessment()
        self.authenticate(self.parent)

        response = self.client.post(self.publish_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_unauthenticated_publish_returns_401(self):
        assessment = self.make_assessment()

        response = self.client.post(self.publish_url(assessment))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_publish_route_rejects_get(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.get(self.publish_url(assessment))

        self.assertEqual(
            response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )

    def test_publishing_twice_returns_404_the_second_time(self):
        assessment = self.make_assessment()
        self.make_publishable_question(assessment)
        self.authenticate()

        first = self.client.post(self.publish_url(assessment))
        second = self.client.post(self.publish_url(assessment))

        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(second.status_code, status.HTTP_404_NOT_FOUND)

    def test_published_assessment_is_readable_but_no_longer_editable(self):
        assessment = self.make_assessment()
        self.make_publishable_question(assessment)
        self.authenticate()

        self.client.post(self.publish_url(assessment))
        read_response = self.client.get(self.assessment_url(assessment))
        update_response = self.client.patch(
            self.assessment_url(assessment),
            {"title": "Changed after publish"},
            format="json",
        )

        self.assertEqual(read_response.status_code, status.HTTP_200_OK)
        self.assertEqual(read_response.data["status"], Assessment.Status.PUBLISHED)
        self.assertEqual(update_response.status_code, status.HTTP_404_NOT_FOUND)

    def test_publish_response_does_not_expose_sensitive_fields(self):
        assessment = self.make_assessment()
        self.make_publishable_question(assessment)
        self.authenticate()

        response = self.client.post(self.publish_url(assessment))

        body = json.dumps(response.data).lower()
        for forbidden in ("password", "token", "cookie", "email", "username"):
            self.assertNotIn(forbidden, body)

    def test_question_detail_exposes_linked_skills(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.link_skill(question)
        self.authenticate()

        response = self.client.get(self.question_url(assessment, question))

        self.assertEqual(
            response.data["skills"],
            [{"id": self.skill.pk, "name": "Fractions", "is_active": True}],
        )

    def test_question_detail_exposes_retained_inactive_skill_state(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.link_skill(question)
        Skill.objects.filter(pk=self.skill.pk).update(is_active=False)
        self.authenticate()

        response = self.client.get(self.question_url(assessment, question))

        self.assertEqual(
            response.data["skills"],
            [{"id": self.skill.pk, "name": "Fractions", "is_active": False}],
        )

    def test_assessment_detail_exposes_nested_question_skills(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.link_skill(question)
        self.authenticate()

        response = self.client.get(self.assessment_url(assessment))

        self.assertEqual(
            response.data["questions"][0]["skills"],
            [{"id": self.skill.pk, "name": "Fractions", "is_active": True}],
        )

    def test_question_without_skills_exposes_an_empty_list(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.authenticate()

        response = self.client.get(self.question_url(assessment, question))

        self.assertEqual(response.data["skills"], [])

    def test_creating_a_question_links_provided_skill_ids(self):
        assessment = self.make_assessment()
        other_skill = Skill.objects.create(name="Decimals")
        self.authenticate()

        response = self.client.post(
            self.question_collection_url(assessment),
            {
                "prompt": "Tagged question",
                "position": 1,
                "points": 2,
                "skill_ids": [self.skill.pk, other_skill.pk],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        question = Question.objects.get(pk=response.data["id"])
        self.assertEqual(
            sorted(question.skills.values_list("pk", flat=True)),
            sorted([self.skill.pk, other_skill.pk]),
        )
        self.assertEqual(
            QuestionSkill.objects.filter(question=question).count(),
            2,
        )

    def test_updating_a_question_replaces_its_skill_links(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.link_skill(question)
        replacement = Skill.objects.create(name="Decimals")
        self.authenticate()

        response = self.client.patch(
            self.question_url(assessment, question),
            {"skill_ids": [replacement.pk]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            list(question.skills.values_list("pk", flat=True)),
            [replacement.pk],
        )

    def test_patch_without_skill_ids_keeps_existing_links(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.link_skill(question)
        self.authenticate()

        response = self.client.patch(
            self.question_url(assessment, question),
            {"prompt": "Renamed prompt"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        question.refresh_from_db()
        self.assertEqual(question.prompt, "Renamed prompt")
        self.assertEqual(
            list(question.skills.values_list("pk", flat=True)),
            [self.skill.pk],
        )

    def test_empty_skill_ids_clears_existing_links(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.link_skill(question)
        self.authenticate()

        response = self.client.patch(
            self.question_url(assessment, question),
            {"skill_ids": []},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(question.skills.count(), 0)

    def test_unknown_skill_id_is_rejected_with_400(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.post(
            self.question_collection_url(assessment),
            {
                "prompt": "Bad skill",
                "position": 1,
                "points": 2,
                "skill_ids": [999_999],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("skill_ids", response.data)
        self.assertFalse(Question.objects.filter(prompt="Bad skill").exists())

    def test_non_integer_skill_id_is_rejected_with_400(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.post(
            self.question_collection_url(assessment),
            {
                "prompt": "Bad skill",
                "position": 1,
                "points": 2,
                "skill_ids": ["not-an-id"],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("skill_ids", response.data)

    def test_unrelated_inactive_skill_is_rejected_on_create(self):
        assessment = self.make_assessment()
        inactive = Skill.objects.create(name="Retired skill", is_active=False)
        self.authenticate()

        response = self.client.post(
            self.question_collection_url(assessment),
            {
                "prompt": "Inactive skill",
                "position": 1,
                "points": 2,
                "skill_ids": [inactive.pk],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["skill_ids"],
            [
                "Select only active skills or retain skills already linked to this question."
            ],
        )

    def test_unrelated_inactive_skill_is_rejected_when_added_on_update(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.link_skill(question)
        inactive = Skill.objects.create(name="Retired skill", is_active=False)
        self.authenticate()

        response = self.client.patch(
            self.question_url(assessment, question),
            {"skill_ids": [self.skill.pk, inactive.pk]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["skill_ids"],
            [
                "Select only active skills or retain skills already linked to this question."
            ],
        )

    def test_linked_inactive_skill_can_be_retained_on_update(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.link_skill(question)
        Skill.objects.filter(pk=self.skill.pk).update(is_active=False)
        self.authenticate()

        response = self.client.patch(
            self.question_url(assessment, question),
            {"skill_ids": [self.skill.pk]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        question.refresh_from_db()
        self.assertEqual(
            list(question.skills.values_list("pk", flat=True)),
            [self.skill.pk],
        )

    def test_duplicate_skill_ids_are_linked_once(self):
        assessment = self.make_assessment()
        self.authenticate()

        response = self.client.post(
            self.question_collection_url(assessment),
            {
                "prompt": "Repeated skill",
                "position": 1,
                "points": 2,
                "skill_ids": [self.skill.pk, self.skill.pk],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        question = Question.objects.get(pk=response.data["id"])
        self.assertEqual(
            QuestionSkill.objects.filter(question=question).count(),
            1,
        )

    def test_skill_ids_is_write_only(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        self.link_skill(question)
        self.authenticate()

        response = self.client.get(self.question_url(assessment, question))

        self.assertNotIn("skill_ids", response.data)
