from django.contrib import admin
from django.contrib.auth import get_user_model
from django.test import RequestFactory
from django.test import TestCase

from .admin import AssessmentAdmin
from .admin import ChoiceInline
from .admin import QuestionAdmin
from .admin import QuestionInline
from .models import Assessment
from .models import Choice
from .models import Question


class AssessmentAdminTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin_user = user_model.objects.create_user(
            username="admin-choice",
            password="test-password",
            role=user_model.Role.ADMIN,
            is_staff=True,
        )
        cls.teacher = user_model.objects.create_user(
            username="teacher-choice",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="student-choice",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="parent-choice",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def test_all_models_are_registered(self):
        self.assertIn(Assessment, admin.site._registry)
        self.assertIn(Question, admin.site._registry)
        self.assertIn(Choice, admin.site._registry)

    def test_assessment_creator_choices_are_role_limited(self):
        model_admin = admin.site._registry[Assessment]
        request = RequestFactory().get("/admin/assessments/assessment/add/")
        request.user = self.admin_user
        field = Assessment._meta.get_field("created_by")

        form_field = model_admin.formfield_for_foreignkey(field, request)

        self.assertQuerySetEqual(
            form_field.queryset,
            [self.admin_user, self.teacher],
            transform=lambda user: user,
            ordered=False,
        )

    def test_assessment_timestamps_are_read_only(self):
        model_admin = admin.site._registry[Assessment]

        self.assertEqual(
            set(model_admin.readonly_fields),
            {"created_at", "updated_at"},
        )

    def test_question_and_choice_inlines_are_configured(self):
        assessment_admin = admin.site._registry[Assessment]
        question_admin = admin.site._registry[Question]

        self.assertIsInstance(assessment_admin, AssessmentAdmin)
        self.assertIsInstance(question_admin, QuestionAdmin)
        self.assertIn(QuestionInline, assessment_admin.inlines)
        self.assertIn(ChoiceInline, question_admin.inlines)
