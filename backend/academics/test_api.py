from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import CurriculumFramework
from .models import CurriculumSubject
from .models import GradeLevel
from .models import Skill
from .models import Subject


class SkillListAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="skills-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin_user = user_model.objects.create_user(
            username="skills-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="skills-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="skills-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.teacher)

    def url(self):
        return reverse("academics:skill-list")

    def make_curriculum_subject(self, **overrides):
        framework = overrides.pop("framework", None) or CurriculumFramework.objects.create(
            code="TEST-FW", name="Test Framework"
        )
        subject = overrides.pop("subject", None) or Subject.objects.create(
            name="Test Subject"
        )
        grade_level = overrides.pop("grade_level", None) or GradeLevel.objects.create(
            name="Test Grade", position=1
        )
        values = {
            "framework": framework,
            "subject": subject,
            "grade_level": grade_level,
        }
        values.update(overrides)
        return CurriculumSubject.objects.create(**values)

    def test_unauthenticated_request_returns_401(self):
        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_is_forbidden(self):
        self.authenticate(self.student)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_is_forbidden(self):
        self.authenticate(self.parent)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_can_list_skills(self):
        Skill.objects.create(name="Fractions")
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)

    def test_administrator_can_list_skills(self):
        Skill.objects.create(name="Fractions")
        self.authenticate(self.admin_user)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_only_active_skills_are_returned(self):
        Skill.objects.create(name="Fractions")
        Skill.objects.create(name="Retired skill", is_active=False)
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            [skill["name"] for skill in response.data],
            ["Fractions"],
        )

    def test_skills_are_ordered_by_name(self):
        Skill.objects.create(name="Rounding")
        Skill.objects.create(name="Algebra")
        Skill.objects.create(name="Fractions")
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            [skill["name"] for skill in response.data],
            ["Algebra", "Fractions", "Rounding"],
        )

    def test_only_id_and_name_are_exposed(self):
        Skill.objects.create(name="Fractions")
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(set(response.data[0]), {"id", "name"})

    def test_endpoint_is_read_only(self):
        self.authenticate()

        response = self.client.post(self.url(), {"name": "Injected"})

        self.assertEqual(
            response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertFalse(Skill.objects.filter(name="Injected").exists())

    def test_omitted_curriculum_subject_returns_unchanged_active_listing(self):
        Skill.objects.create(name="Rounding")
        Skill.objects.create(name="Algebra")
        Skill.objects.create(name="Retired skill", is_active=False)
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [skill["name"] for skill in response.data],
            ["Algebra", "Rounding"],
        )

    def test_valid_curriculum_subject_returns_only_linked_active_skills(self):
        curriculum_subject = self.make_curriculum_subject()
        linked = Skill.objects.create(name="Fractions")
        linked.curriculum_subjects.add(curriculum_subject)
        Skill.objects.create(name="Unlinked skill")
        self.authenticate()

        response = self.client.get(
            self.url(), {"curriculum_subject": curriculum_subject.id}
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [skill["name"] for skill in response.data],
            ["Fractions"],
        )

    def test_skill_linked_only_to_another_offering_is_excluded(self):
        selected = self.make_curriculum_subject()
        other = self.make_curriculum_subject(
            framework=CurriculumFramework.objects.create(
                code="OTHER-FW", name="Other Framework"
            ),
            subject=Subject.objects.create(name="Other Subject"),
            grade_level=GradeLevel.objects.create(name="Other Grade", position=2),
        )
        Skill.objects.create(name="Fractions").curriculum_subjects.add(selected)
        other_skill = Skill.objects.create(name="Geometry")
        other_skill.curriculum_subjects.add(other)
        self.authenticate()

        response = self.client.get(
            self.url(), {"curriculum_subject": selected.id}
        )

        self.assertEqual(
            [skill["name"] for skill in response.data],
            ["Fractions"],
        )

    def test_skill_linked_to_zero_offerings_is_excluded_when_filtering(self):
        curriculum_subject = self.make_curriculum_subject()
        Skill.objects.create(name="Unlinked skill")
        self.authenticate()

        response = self.client.get(
            self.url(), {"curriculum_subject": curriculum_subject.id}
        )

        self.assertEqual(response.data, [])

    def test_inactive_linked_skill_is_excluded(self):
        curriculum_subject = self.make_curriculum_subject()
        inactive_skill = Skill.objects.create(
            name="Retired skill", is_active=False
        )
        inactive_skill.curriculum_subjects.add(curriculum_subject)
        self.authenticate()

        response = self.client.get(
            self.url(), {"curriculum_subject": curriculum_subject.id}
        )

        self.assertEqual(response.data, [])

    def test_skill_shared_across_offerings_appears_once(self):
        selected = self.make_curriculum_subject()
        other = self.make_curriculum_subject(
            framework=CurriculumFramework.objects.create(
                code="OTHER-FW2", name="Other Framework 2"
            ),
            subject=Subject.objects.create(name="Other Subject 2"),
            grade_level=GradeLevel.objects.create(
                name="Other Grade 2", position=3
            ),
        )
        shared = Skill.objects.create(name="Fractions")
        shared.curriculum_subjects.add(selected, other)
        self.authenticate()

        response = self.client.get(
            self.url(), {"curriculum_subject": selected.id}
        )

        self.assertEqual(
            [skill["name"] for skill in response.data],
            ["Fractions"],
        )

    def test_inactive_curriculum_subject_still_returns_compatible_active_skills(
        self,
    ):
        curriculum_subject = self.make_curriculum_subject(is_active=False)
        linked = Skill.objects.create(name="Fractions")
        linked.curriculum_subjects.add(curriculum_subject)
        self.authenticate()

        response = self.client.get(
            self.url(), {"curriculum_subject": curriculum_subject.id}
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [skill["name"] for skill in response.data],
            ["Fractions"],
        )

    def test_nonexistent_curriculum_subject_id_returns_empty_success(self):
        Skill.objects.create(name="Fractions")
        self.authenticate()

        response = self.client.get(self.url(), {"curriculum_subject": 999999})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    def test_zero_curriculum_subject_is_rejected(self):
        self.authenticate()

        response = self.client.get(self.url(), {"curriculum_subject": 0})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("curriculum_subject", response.data)

    def test_negative_curriculum_subject_is_rejected(self):
        self.authenticate()

        response = self.client.get(self.url(), {"curriculum_subject": -1})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("curriculum_subject", response.data)

    def test_decimal_curriculum_subject_is_rejected(self):
        self.authenticate()

        response = self.client.get(self.url(), {"curriculum_subject": "1.5"})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("curriculum_subject", response.data)

    def test_non_numeric_curriculum_subject_is_rejected(self):
        self.authenticate()

        response = self.client.get(self.url(), {"curriculum_subject": "abc"})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("curriculum_subject", response.data)

    def test_empty_curriculum_subject_value_is_rejected(self):
        self.authenticate()

        response = self.client.get(self.url(), {"curriculum_subject": ""})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("curriculum_subject", response.data)
