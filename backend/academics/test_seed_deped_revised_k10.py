from io import StringIO

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

from .curriculum_catalogs import deped_revised_k10 as catalog
from .models import CurriculumFramework
from .models import CurriculumSubject
from .models import GradeLevel
from .models import Skill
from .models import Subject


def run_seed_command(*, dry_run=False):
    out = StringIO()
    call_command(
        "seed_deped_revised_k10",
        dry_run=dry_run,
        stdout=out,
    )
    return out.getvalue()


EXPECTED_FRAMEWORK_COUNT = 1
EXPECTED_GRADE_LEVEL_COUNT = 11
EXPECTED_SUBJECT_COUNT = 48
EXPECTED_OFFERING_COUNT = 153


class SeedDepedRevisedK10FirstRunTests(TestCase):
    def test_first_run_creates_the_expected_catalog(self):
        output = run_seed_command()

        self.assertEqual(
            CurriculumFramework.objects.filter(
                code=catalog.FRAMEWORK_CODE,
            ).count(),
            EXPECTED_FRAMEWORK_COUNT,
        )
        self.assertEqual(GradeLevel.objects.count(), EXPECTED_GRADE_LEVEL_COUNT)
        self.assertEqual(Subject.objects.count(), EXPECTED_SUBJECT_COUNT)
        self.assertEqual(
            CurriculumSubject.objects.count(),
            EXPECTED_OFFERING_COUNT,
        )
        self.assertIn(
            "Frameworks: 1 created, 0 reused",
            output,
        )
        self.assertIn(
            f"Grade levels: {EXPECTED_GRADE_LEVEL_COUNT} created, 0 reused",
            output,
        )
        self.assertIn(
            f"Subjects: {EXPECTED_SUBJECT_COUNT} created, 0 reused",
            output,
        )
        self.assertIn(
            f"Curriculum offerings: {EXPECTED_OFFERING_COUNT} created, 0 reused",
            output,
        )

    def test_framework_matches_reviewed_identity(self):
        run_seed_command()

        framework = CurriculumFramework.objects.get(code=catalog.FRAMEWORK_CODE)

        self.assertEqual(framework.name, catalog.FRAMEWORK_NAME)
        self.assertTrue(framework.is_deped_standard)
        self.assertTrue(framework.is_active)

    def test_no_grade_11_or_grade_12_created(self):
        run_seed_command()

        self.assertFalse(GradeLevel.objects.filter(name="Grade 11").exists())
        self.assertFalse(GradeLevel.objects.filter(name="Grade 12").exists())

    def test_mapeh_hierarchy_persisted(self):
        run_seed_command()

        mapeh = Subject.objects.get(name="MAPEH")
        music_and_arts = Subject.objects.get(name="Music and Arts")
        pe_and_health = Subject.objects.get(name="Physical Education and Health")

        self.assertIsNone(mapeh.parent_subject_id)
        self.assertEqual(music_and_arts.parent_subject_id, mapeh.pk)
        self.assertEqual(pe_and_health.parent_subject_id, mapeh.pk)

    def test_epp_and_tle_hierarchy_persisted(self):
        run_seed_command()

        epp = Subject.objects.get(
            name="Edukasyong Pantahanan at Pangkabuhayan (EPP)",
        )
        tle = Subject.objects.get(name="Technology and Livelihood Education (TLE)")

        self.assertIsNone(epp.parent_subject_id)
        self.assertIsNone(tle.parent_subject_id)
        self.assertEqual(
            Subject.objects.get(name="EPP – Agri-Fishery Arts").parent_subject_id,
            epp.pk,
        )
        self.assertEqual(
            Subject.objects.get(
                name="TLE – Computer Programming",
            ).parent_subject_id,
            tle.pk,
        )

    def test_grade_9_and_10_receive_complete_tle_specialization_set(self):
        run_seed_command()

        framework = CurriculumFramework.objects.get(code=catalog.FRAMEWORK_CODE)
        specializations = {
            name
            for members in catalog.TLE_SPECIALIZATION_CATEGORIES.values()
            for name in members
        }
        self.assertEqual(len(specializations), 23)

        for grade_name in ("Grade 9", "Grade 10"):
            with self.subTest(grade=grade_name):
                grade = GradeLevel.objects.get(name=grade_name)
                offered_names = set(
                    CurriculumSubject.objects.filter(
                        framework=framework, grade_level=grade,
                    ).values_list("subject__name", flat=True)
                )
                self.assertTrue(specializations.issubset(offered_names))

    def test_kindergarten_through_grade_10_receive_exact_offering_set(self):
        run_seed_command()

        framework = CurriculumFramework.objects.get(code=catalog.FRAMEWORK_CODE)

        for grade_name, expected_names in catalog.CURRICULUM_OFFERINGS.items():
            with self.subTest(grade=grade_name):
                grade = GradeLevel.objects.get(name=grade_name)
                actual_names = set(
                    CurriculumSubject.objects.filter(
                        framework=framework, grade_level=grade,
                    ).values_list("subject__name", flat=True)
                )
                self.assertEqual(actual_names, set(expected_names))

    def test_no_deletion_or_deactivation_of_created_records(self):
        run_seed_command()

        self.assertFalse(
            CurriculumFramework.objects.filter(is_active=False).exists()
        )
        self.assertFalse(GradeLevel.objects.filter(is_active=False).exists())
        self.assertFalse(Subject.objects.filter(is_active=False).exists())
        self.assertFalse(
            CurriculumSubject.objects.filter(is_active=False).exists()
        )


class SeedDepedRevisedK10IdempotencyTests(TestCase):
    def test_second_run_is_idempotent(self):
        run_seed_command()
        second_output = run_seed_command()

        self.assertEqual(
            CurriculumFramework.objects.filter(
                code=catalog.FRAMEWORK_CODE,
            ).count(),
            EXPECTED_FRAMEWORK_COUNT,
        )
        self.assertEqual(GradeLevel.objects.count(), EXPECTED_GRADE_LEVEL_COUNT)
        self.assertEqual(Subject.objects.count(), EXPECTED_SUBJECT_COUNT)
        self.assertEqual(
            CurriculumSubject.objects.count(),
            EXPECTED_OFFERING_COUNT,
        )
        self.assertIn("Frameworks: 0 created, 1 reused", second_output)
        self.assertIn(
            f"Grade levels: 0 created, {EXPECTED_GRADE_LEVEL_COUNT} reused",
            second_output,
        )
        self.assertIn(
            f"Subjects: 0 created, {EXPECTED_SUBJECT_COUNT} reused",
            second_output,
        )
        self.assertIn(
            f"Curriculum offerings: 0 created, {EXPECTED_OFFERING_COUNT} reused",
            second_output,
        )

    def test_third_run_still_creates_nothing_new(self):
        run_seed_command()
        run_seed_command()
        run_seed_command()

        self.assertEqual(GradeLevel.objects.count(), EXPECTED_GRADE_LEVEL_COUNT)
        self.assertEqual(Subject.objects.count(), EXPECTED_SUBJECT_COUNT)
        self.assertEqual(
            CurriculumSubject.objects.count(),
            EXPECTED_OFFERING_COUNT,
        )


class SeedDepedRevisedK10DryRunTests(TestCase):
    def test_dry_run_on_empty_database_writes_nothing(self):
        output = run_seed_command(dry_run=True)

        self.assertEqual(CurriculumFramework.objects.count(), 0)
        self.assertEqual(GradeLevel.objects.count(), 0)
        self.assertEqual(Subject.objects.count(), 0)
        self.assertEqual(CurriculumSubject.objects.count(), 0)
        self.assertIn("DRY RUN", output)
        self.assertIn(
            f"Grade levels: {EXPECTED_GRADE_LEVEL_COUNT} created, 0 reused",
            output,
        )

    def test_dry_run_after_real_run_reports_full_reuse_and_writes_nothing(self):
        run_seed_command()
        output = run_seed_command(dry_run=True)

        self.assertEqual(GradeLevel.objects.count(), EXPECTED_GRADE_LEVEL_COUNT)
        self.assertEqual(Subject.objects.count(), EXPECTED_SUBJECT_COUNT)
        self.assertEqual(
            CurriculumSubject.objects.count(),
            EXPECTED_OFFERING_COUNT,
        )
        self.assertIn("DRY RUN", output)
        self.assertIn(
            f"Subjects: 0 created, {EXPECTED_SUBJECT_COUNT} reused",
            output,
        )


class SeedDepedRevisedK10ConflictTests(TestCase):
    def test_conflicting_framework_identity_fails_and_rolls_back(self):
        CurriculumFramework.objects.create(
            code=catalog.FRAMEWORK_CODE,
            name="Some Other Curriculum Name",
            is_deped_standard=True,
            is_active=True,
        )

        with self.assertRaises(CommandError):
            run_seed_command()

        self.assertEqual(GradeLevel.objects.count(), 0)
        self.assertEqual(Subject.objects.count(), 0)
        self.assertEqual(CurriculumSubject.objects.count(), 0)

    def test_conflicting_framework_deped_standard_flag_fails(self):
        CurriculumFramework.objects.create(
            code=catalog.FRAMEWORK_CODE,
            name=catalog.FRAMEWORK_NAME,
            is_deped_standard=False,
            is_active=True,
        )

        with self.assertRaises(CommandError):
            run_seed_command()

        self.assertEqual(GradeLevel.objects.count(), 0)

    def test_conflicting_grade_position_fails_and_rolls_back_entire_command(self):
        GradeLevel.objects.create(name="Grade 1", position=999, is_active=True)

        with self.assertRaises(CommandError):
            run_seed_command()

        # The framework would have been created earlier in the same
        # transaction; a later conflict must roll it back too.
        self.assertFalse(
            CurriculumFramework.objects.filter(
                code=catalog.FRAMEWORK_CODE,
            ).exists()
        )
        self.assertEqual(GradeLevel.objects.count(), 1)
        self.assertEqual(Subject.objects.count(), 0)

    def test_conflicting_subject_parent_fails_and_rolls_back_entire_command(self):
        Subject.objects.create(name="Music and Arts", is_active=True)

        with self.assertRaises(CommandError):
            run_seed_command()

        self.assertFalse(
            CurriculumFramework.objects.filter(
                code=catalog.FRAMEWORK_CODE,
            ).exists()
        )
        self.assertEqual(GradeLevel.objects.count(), 0)
        self.assertEqual(Subject.objects.count(), 1)
        self.assertEqual(CurriculumSubject.objects.count(), 0)


class SeedDepedRevisedK10ReuseTests(TestCase):
    def test_preexisting_compatible_framework_is_reused(self):
        pre_existing = CurriculumFramework.objects.create(
            code=catalog.FRAMEWORK_CODE,
            name=catalog.FRAMEWORK_NAME,
            is_deped_standard=True,
            is_active=True,
        )

        output = run_seed_command()

        self.assertEqual(
            CurriculumFramework.objects.filter(
                code=catalog.FRAMEWORK_CODE,
            ).count(),
            1,
        )
        self.assertIn("Frameworks: 0 created, 1 reused", output)
        pre_existing.refresh_from_db()
        self.assertTrue(pre_existing.is_active)

    def test_preexisting_compatible_grade_level_is_reused(self):
        GradeLevel.objects.create(name="Grade 1", position=2, is_active=True)

        output = run_seed_command()

        self.assertEqual(GradeLevel.objects.filter(name="Grade 1").count(), 1)
        self.assertIn(
            f"Grade levels: {EXPECTED_GRADE_LEVEL_COUNT - 1} created, 1 reused",
            output,
        )

    def test_preexisting_compatible_subject_is_reused(self):
        Subject.objects.create(name="Mathematics", is_active=True)

        output = run_seed_command()

        self.assertEqual(Subject.objects.filter(name="Mathematics").count(), 1)
        self.assertIn(
            f"Subjects: {EXPECTED_SUBJECT_COUNT - 1} created, 1 reused",
            output,
        )


class SeedDepedRevisedK10SchoolSpecificIsolationTests(TestCase):
    def test_unrelated_subject_and_framework_remain_unchanged(self):
        school_subject = Subject.objects.create(
            name="Robotics Club", is_active=True,
        )
        school_framework = CurriculumFramework.objects.create(
            code="SCHOOL_SPECIFIC",
            name="School-Specific Offerings",
            is_deped_standard=False,
            is_active=True,
        )

        run_seed_command()

        school_subject.refresh_from_db()
        school_framework.refresh_from_db()
        self.assertEqual(school_subject.name, "Robotics Club")
        self.assertIsNone(school_subject.parent_subject_id)
        self.assertTrue(school_subject.is_active)
        self.assertEqual(school_framework.name, "School-Specific Offerings")
        self.assertFalse(school_framework.is_deped_standard)
        self.assertTrue(school_framework.is_active)

    def test_existing_assessment_rows_remain_unchanged(self):
        from django.contrib.auth import get_user_model

        from assessments.models import Assessment

        user_model = get_user_model()
        teacher = user_model.objects.create_user(
            username="seed-catalog-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        assessment = Assessment.objects.create(
            created_by=teacher,
            title="Existing Mathematics Quiz",
            subject="Mathematics",
            grade_level="Grade 5",
        )

        run_seed_command()

        assessment.refresh_from_db()
        self.assertEqual(assessment.subject, "Mathematics")
        self.assertEqual(assessment.grade_level, "Grade 5")
        self.assertIsNone(assessment.curriculum_subject_id)

    def test_existing_skill_rows_and_m2m_remain_unchanged(self):
        skill = Skill.objects.create(name="Addition", is_active=True)

        run_seed_command()

        skill.refresh_from_db()
        self.assertEqual(skill.name, "Addition")
        self.assertTrue(skill.is_active)
        self.assertEqual(skill.curriculum_subjects.count(), 0)
