from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from assessments.models import Assessment
from assessments.models import Question
from assessments.models import QuestionSkill

from .models import CurriculumFramework
from .models import CurriculumSubject
from .models import GradeLevel
from .models import Skill
from .models import Subject


class SkillConfigAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin = user_model.objects.create_user(
            username="skill-config-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="skill-config-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="skill-config-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="skill-config-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin)

    def list_url(self):
        return reverse("academics:config-skill-list")

    def detail_url(self, pk):
        return reverse("academics:config-skill-detail", args=[pk])

    def preview_url(self, pk):
        return reverse("academics:config-skill-deletion-preview", args=[pk])

    def make_curriculum_subject(self, *, is_active=True):
        suffix = CurriculumSubject.objects.count() + 1
        framework = CurriculumFramework.objects.create(
            code=f"FW-{suffix}",
            name=f"Framework {suffix}",
        )
        grade = GradeLevel.objects.create(
            name=f"Grade {suffix}",
            position=suffix,
        )
        subject = Subject.objects.create(name=f"Subject {suffix}")
        return CurriculumSubject.objects.create(
            framework=framework,
            grade_level=grade,
            subject=subject,
            is_active=is_active,
        )

    def test_config_api_authorization(self):
        self.assertEqual(
            self.client.get(self.list_url()).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        for user in (self.teacher, self.student, self.parent):
            with self.subTest(role=user.role):
                self.authenticate(user)
                self.assertEqual(
                    self.client.get(self.list_url()).status_code,
                    status.HTTP_403_FORBIDDEN,
                )
        self.authenticate()
        self.assertEqual(
            self.client.get(self.list_url()).status_code,
            status.HTTP_200_OK,
        )

    def test_existing_authoring_endpoint_remains_narrow_and_active_only(self):
        offering = self.make_curriculum_subject()
        active = Skill.objects.create(name="Active Skill")
        active.curriculum_subjects.add(offering)
        Skill.objects.create(name="Inactive Skill", is_active=False)
        self.authenticate(self.teacher)

        response = self.client.get(
            reverse("academics:skill-list"),
            {"curriculum_subject": offering.pk},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [{"id": active.pk, "name": "Active Skill"}])
        self.assertEqual(set(response.data[0]), {"id", "name"})

    def test_default_list_is_active_only_and_uses_model_ordering(self):
        Skill.objects.create(name="Zulu")
        Skill.objects.create(name="Alpha")
        Skill.objects.create(name="Hidden", is_active=False)
        self.authenticate()

        response = self.client.get(self.list_url())

        self.assertEqual([row["name"] for row in response.data], ["Alpha", "Zulu"])

    def test_include_inactive_and_search_filters(self):
        Skill.objects.create(name="Linear Equations")
        Skill.objects.create(name="Nonlinear Patterns", is_active=False)
        Skill.objects.create(name="Geometry")
        self.authenticate()

        response = self.client.get(
            self.list_url(),
            {"include_inactive": "true", "search": " LINEAR "},
        )
        blank_search = self.client.get(self.list_url(), {"search": "   "})

        self.assertEqual(
            [row["name"] for row in response.data],
            ["Linear Equations", "Nonlinear Patterns"],
        )
        self.assertEqual(
            [row["name"] for row in blank_search.data],
            ["Geometry", "Linear Equations"],
        )

    def test_curriculum_subject_filter_is_exact(self):
        first = self.make_curriculum_subject()
        second = self.make_curriculum_subject()
        linked = Skill.objects.create(name="Linked")
        linked.curriculum_subjects.add(first)
        other = Skill.objects.create(name="Other")
        other.curriculum_subjects.add(second)
        self.authenticate()

        response = self.client.get(
            self.list_url(),
            {"curriculum_subject": first.pk},
        )

        self.assertEqual([row["id"] for row in response.data], [linked.pk])

    def test_invalid_curriculum_subject_filters_are_structured_400(self):
        self.authenticate()
        urls = [
            f"{self.list_url()}?curriculum_subject=",
            f"{self.list_url()}?curriculum_subject=0",
            f"{self.list_url()}?curriculum_subject=-1",
            f"{self.list_url()}?curriculum_subject=bad",
            f"{self.list_url()}?curriculum_subject=1&curriculum_subject=2",
        ]
        for url in urls:
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("curriculum_subject", response.data)

    def test_read_shape_nesting_and_inactive_link_are_preserved(self):
        offering = self.make_curriculum_subject(is_active=False)
        skill = Skill.objects.create(name="Interprets Evidence")
        skill.curriculum_subjects.add(offering)
        self.authenticate()

        response = self.client.get(self.detail_url(skill.pk))

        self.assertEqual(set(response.data), {"id", "name", "is_active", "curriculum_subjects"})
        nested = response.data["curriculum_subjects"][0]
        self.assertEqual(
            set(nested),
            {"id", "framework", "subject", "grade_level", "course_type", "track", "cluster", "is_active"},
        )
        self.assertFalse(nested["is_active"])

    def test_list_prefetch_avoids_n_plus_one_queries(self):
        first = self.make_curriculum_subject()
        second = self.make_curriculum_subject()
        for index in range(3):
            skill = Skill.objects.create(name=f"Skill {index}")
            skill.curriculum_subjects.add(first, second)
        self.authenticate()

        with CaptureQueriesContext(connection) as queries:
            response = self.client.get(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 3)
        self.assertEqual(len(queries), 2)

    def test_create_defaults_active_trims_name_and_sets_links(self):
        first = self.make_curriculum_subject()
        second = self.make_curriculum_subject(is_active=False)
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            {
                "name": "  Identifies linear equations  ",
                "curriculum_subjects": [first.pk, second.pk],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["name"], "Identifies linear equations")
        self.assertTrue(response.data["is_active"])
        skill = Skill.objects.get(pk=response.data["id"])
        self.assertEqual(
            set(skill.curriculum_subjects.values_list("pk", flat=True)),
            {first.pk, second.pk},
        )

    def test_create_allows_empty_links(self):
        self.authenticate()
        response = self.client.post(
            self.list_url(),
            {"name": "Standalone Skill", "curriculum_subjects": []},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["curriculum_subjects"], [])

    def test_invalid_create_errors_are_structured_and_persist_nothing(self):
        existing = Skill.objects.create(name="Duplicate")
        self.authenticate()
        cases = [
            ({"name": "   "}, "name"),
            ({"name": "duplicate"}, "name"),
            ({"name": "Bad link", "curriculum_subjects": [999_999]}, "curriculum_subjects"),
            ({"name": "Bad type", "curriculum_subjects": ["bad"]}, "curriculum_subjects"),
            ({"name": "Unexpected", "id": 42}, "id"),
        ]
        for payload, field in cases:
            with self.subTest(payload=payload):
                before = Skill.objects.count()
                response = self.client.post(self.list_url(), payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(field, response.data)
                self.assertEqual(Skill.objects.count(), before)
        self.assertTrue(Skill.objects.filter(pk=existing.pk).exists())

    def test_name_patch_preserves_status_and_links(self):
        offering = self.make_curriculum_subject()
        skill = Skill.objects.create(name="Original", is_active=False)
        skill.curriculum_subjects.add(offering)
        self.authenticate()

        response = self.client.patch(
            self.detail_url(skill.pk),
            {"name": "Renamed"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        skill.refresh_from_db()
        self.assertEqual(skill.name, "Renamed")
        self.assertFalse(skill.is_active)
        self.assertEqual(list(skill.curriculum_subjects.all()), [offering])

    def test_status_patch_preserves_name_and_links(self):
        offering = self.make_curriculum_subject()
        skill = Skill.objects.create(name="Skill")
        skill.curriculum_subjects.add(offering)
        self.authenticate()

        response = self.client.patch(
            self.detail_url(skill.pk),
            {"is_active": False},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        skill.refresh_from_db()
        self.assertEqual(skill.name, "Skill")
        self.assertFalse(skill.is_active)
        self.assertEqual(list(skill.curriculum_subjects.all()), [offering])

    def test_relationship_patch_replaces_and_clears_links(self):
        first = self.make_curriculum_subject()
        second = self.make_curriculum_subject()
        skill = Skill.objects.create(name="Skill")
        skill.curriculum_subjects.add(first)
        self.authenticate()

        replaced = self.client.patch(
            self.detail_url(skill.pk),
            {"curriculum_subjects": [second.pk]},
            format="json",
        )
        cleared = self.client.patch(
            self.detail_url(skill.pk),
            {"curriculum_subjects": []},
            format="json",
        )

        self.assertEqual(replaced.status_code, status.HTTP_200_OK)
        self.assertEqual([row["id"] for row in replaced.data["curriculum_subjects"]], [second.pk])
        self.assertEqual(cleared.status_code, status.HTTP_200_OK)
        self.assertEqual(cleared.data["curriculum_subjects"], [])

    def test_invalid_patch_rolls_back_scalar_and_relationship_changes(self):
        first = self.make_curriculum_subject()
        second = self.make_curriculum_subject()
        skill = Skill.objects.create(name="Original")
        skill.curriculum_subjects.add(first)
        self.authenticate()

        response = self.client.patch(
            self.detail_url(skill.pk),
            {"name": " ", "curriculum_subjects": [second.pk]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        skill.refresh_from_db()
        self.assertEqual(skill.name, "Original")
        self.assertEqual(list(skill.curriculum_subjects.all()), [first])

    def test_missing_detail_and_put(self):
        self.authenticate()
        self.assertEqual(
            self.client.get(self.detail_url(999_999)).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        skill = Skill.objects.create(name="Skill")
        self.assertEqual(
            self.client.put(self.detail_url(skill.pk), {"name": "No"}).status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )

    def test_preview_reports_active_and_exact_dependency_counts(self):
        offering = self.make_curriculum_subject()
        skill = Skill.objects.create(name="Skill")
        skill.curriculum_subjects.add(offering)
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Assessment",
            subject="Subject",
        )
        question = Question.objects.create(
            assessment=assessment,
            prompt="Question?",
            position=1,
        )
        QuestionSkill.objects.create(question=question, skill=skill)
        self.authenticate()

        response = self.client.get(self.preview_url(skill.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["requires_deactivation"])
        self.assertEqual(response.data["blocker_count"], 2)
        self.assertEqual(
            response.data["dependencies"],
            [
                {"code": "question_skill_links", "label": "question skill links", "count": 1},
                {"code": "linked_curriculum_subjects", "label": "linked curriculum subjects", "count": 1},
            ],
        )

    def test_delete_blocks_active_and_each_dependency_type(self):
        offering = self.make_curriculum_subject()
        active = Skill.objects.create(name="Active")
        linked = Skill.objects.create(name="Linked", is_active=False)
        linked.curriculum_subjects.add(offering)
        used = Skill.objects.create(name="Used", is_active=False)
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Assessment",
            subject="Subject",
        )
        question = Question.objects.create(assessment=assessment, prompt="?", position=1)
        QuestionSkill.objects.create(question=question, skill=used)
        self.authenticate()

        cases = [
            (active, "active_record"),
            (linked, "has_dependencies"),
            (used, "has_dependencies"),
        ]
        for skill, code in cases:
            with self.subTest(skill=skill.name):
                response = self.client.delete(self.detail_url(skill.pk))
                self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
                self.assertEqual(response.data["code"], code)
                self.assertTrue(Skill.objects.filter(pk=skill.pk).exists())

    def test_inactive_dependency_free_delete_succeeds_and_missing_is_404(self):
        skill = Skill.objects.create(name="Unused", is_active=False)
        self.authenticate()

        response = self.client.delete(self.detail_url(skill.pk))

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(response.content, b"")
        self.assertFalse(Skill.objects.filter(pk=skill.pk).exists())
        self.assertEqual(
            self.client.delete(self.detail_url(999_999)).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.get(self.preview_url(999_999)).status_code,
            status.HTTP_404_NOT_FOUND,
        )
