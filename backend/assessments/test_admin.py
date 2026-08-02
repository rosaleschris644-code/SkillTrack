from django.contrib import admin
from django.contrib.auth import get_user_model
from django.test import RequestFactory
from django.test import TestCase

from .admin import AssessmentAdmin
from .admin import ChoiceInline
from .admin import QuestionAdmin
from .admin import QuestionInline
from .admin import StudentAssessmentAssignmentAdmin
from .admin import StudentAssessmentAssignmentAdminForm
from .models import Assessment
from .models import Choice
from .models import Question
from .models import StudentAssessmentAssignment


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


class StudentAssessmentAssignmentAdminTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.user_model = user_model
        cls.teacher = user_model.objects.create_user(
            username="assignment-admin-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="assignment-admin-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="assignment-admin-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.published = Assessment.objects.create(
            created_by=cls.teacher,
            title="Published Geometry Check",
            subject="Mathematics",
            status=Assessment.Status.PUBLISHED,
        )
        cls.draft = Assessment.objects.create(
            created_by=cls.teacher,
            title="Draft Geometry Check",
            subject="Mathematics",
            status=Assessment.Status.DRAFT,
        )

    def form(self, **kwargs):
        return StudentAssessmentAssignmentAdminForm(**kwargs)

    def make_assignment(self):
        return StudentAssessmentAssignment.objects.create(
            assessment=self.published,
            student=self.student,
        )

    def test_assignment_model_is_registered(self):
        model_admin = admin.site._registry[StudentAssessmentAssignment]

        self.assertIsInstance(model_admin, StudentAssessmentAssignmentAdmin)
        self.assertEqual(
            model_admin.list_display,
            ("student", "assessment", "assigned_at"),
        )

    def test_assigned_at_is_read_only(self):
        model_admin = admin.site._registry[StudentAssessmentAssignment]

        self.assertIn("assigned_at", model_admin.readonly_fields)

    def test_assessment_choices_are_limited_to_published(self):
        queryset = self.form().fields["assessment"].queryset

        self.assertIn(self.published, queryset)
        self.assertNotIn(self.draft, queryset)

    def test_student_choices_are_limited_to_active_students(self):
        inactive_student = self.user_model.objects.create_user(
            username="assignment-admin-inactive",
            password="test-password",
            role=self.user_model.Role.STUDENT,
            is_active=False,
        )

        queryset = self.form().fields["student"].queryset

        self.assertIn(self.student, queryset)
        self.assertNotIn(inactive_student, queryset)
        self.assertNotIn(self.teacher, queryset)
        self.assertNotIn(self.parent, queryset)

    def test_change_form_retains_a_since_unpublished_assessment(self):
        assignment = self.make_assignment()
        Assessment.objects.filter(pk=self.published.pk).update(
            status=Assessment.Status.CLOSED,
        )

        queryset = self.form(instance=assignment).fields["assessment"].queryset

        self.assertIn(self.published, queryset)

    def test_change_form_retains_a_since_inactive_student(self):
        assignment = self.make_assignment()
        self.user_model.objects.filter(pk=self.student.pk).update(
            is_active=False,
        )

        queryset = self.form(instance=assignment).fields["student"].queryset

        self.assertIn(self.student, queryset)

    def test_add_form_still_excludes_unrelated_ineligible_references(self):
        assignment = self.make_assignment()
        other_draft = Assessment.objects.create(
            created_by=self.teacher,
            title="Unrelated Draft",
            subject="Science",
            status=Assessment.Status.DRAFT,
        )

        form = self.form(instance=assignment)

        # Retain-on-edit widens the queryset only by this row's own value.
        self.assertNotIn(other_draft, form.fields["assessment"].queryset)
        self.assertNotIn(self.parent, form.fields["student"].queryset)
