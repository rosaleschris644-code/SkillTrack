from datetime import date

from django.urls import reverse
from rest_framework.test import APITestCase

from assessments.models import Assessment
from .models import AcademicYear, Section, TeachingClass, Skill
from .test_api_curriculum_configuration import CurriculumConfigurationAPITestsMixin


class CurriculumEffectivityTests(CurriculumConfigurationAPITestsMixin, APITestCase):
    def test_legacy_defaults_and_metadata_validation(self):
        framework = self.make_framework()
        self.assertEqual((framework.version, framework.effective_from), ("", None))
        self.authenticate()
        url = reverse("academics:config-framework-detail", args=[framework.pk])
        for payload in ({"effective_from": "2026-02-30"}, {"version": "v" * 51}):
            self.assertEqual(self.client.patch(url, payload).status_code, 400)
        response = self.client.patch(url, {"version": " 2024 ", "effective_from": "2024-06-01"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["version"], "2024")
        self.assertEqual(response.data["effective_from"], "2024-06-01")
        self.assertNotIn("is_deped_standard", response.data)
        self.assertEqual(self.client.patch(url, {"effective_from": None, "version": ""}, format="json").status_code, 200)

    def test_reuse_and_metadata_changes_preserve_historical_relationships(self):
        offering = self.make_curriculum_subject()
        skill = Skill.objects.create(name="Historical skill")
        skill.curriculum_subjects.add(offering)
        assessment = Assessment.objects.create(created_by=self.teacher, title="Historical", subject="Math",
                                               curriculum_subject=offering, status="ARCHIVED")
        classes = []
        for year in (2024, 2025):
            school_year = AcademicYear.objects.create(name=str(year), starts_on=date(year, 6, 1), ends_on=date(year + 1, 3, 31))
            section = Section.objects.create(name="A", academic_year=school_year, grade_level=offering.grade_level)
            classes.append(TeachingClass.objects.create(section=section, subject=offering.subject))
            Assessment.objects.create(created_by=self.teacher, title=str(year), subject=offering.subject.name,
                                      curriculum_subject=offering, grade_level=offering.grade_level.name)
        self.authenticate()
        url = reverse("academics:config-framework-detail", args=[offering.framework_id])
        self.assertEqual(self.client.patch(url, {"version": "Updated label", "effective_from": "2030-01-01"}).status_code, 200)
        assessment.refresh_from_db()
        offering.refresh_from_db()
        self.assertEqual(assessment.curriculum_subject_id, offering.pk)
        self.assertEqual(assessment.status, "ARCHIVED")
        self.assertTrue(offering.is_active)
        self.assertEqual(list(skill.curriculum_subjects.values_list("pk", flat=True)), [offering.pk])
        for item in classes:
            item.refresh_from_db()
            self.assertEqual(item.subject_id, offering.subject_id)
        self.assertEqual(Assessment.objects.filter(curriculum_subject=offering).count(), 3)

    def test_non_admin_cannot_change_effectivity(self):
        framework = self.make_framework()
        url = reverse("academics:config-framework-detail", args=[framework.pk])
        for actor in (self.teacher, self.student, self.parent):
            self.authenticate(actor)
            self.assertEqual(self.client.patch(url, {"version": "Changed"}).status_code, 403)
        framework.refresh_from_db()
        self.assertEqual(framework.version, "")
