from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import connection, transaction, IntegrityError
from django.db.migrations.executor import MigrationExecutor
from django.db.models.deletion import ProtectedError
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from academics.models import AcademicYear, GradeLevel, Section, Subject, TeachingClass
from .models import Assessment, AssessmentClassAssignment, StudentAssessmentAssignment
from .services import assign_student


class ClassAssignmentProvenanceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.teacher = get_user_model().objects.create_user(username="provenance-teacher", role="TEACHER")
        cls.student = get_user_model().objects.create_user(username="provenance-student", role="STUDENT")
        cls.other_student = get_user_model().objects.create_user(username="provenance-other", role="STUDENT")
        cls.year = AcademicYear.objects.create(name="2026", starts_on=date(2026, 1, 1), ends_on=date(2026, 12, 31))
        cls.grade = GradeLevel.objects.create(name="Grade 7", position=7)
        cls.subject = Subject.objects.create(name="Math")
        cls.section = Section.objects.create(academic_year=cls.year, grade_level=cls.grade, name="Rizal")
        cls.teaching_class = TeachingClass.objects.create(section=cls.section, subject=cls.subject)
        cls.assessment = Assessment.objects.create(created_by=cls.teacher, title="Class quiz", subject="Math", status="PUBLISHED")
        cls.other_assessment = Assessment.objects.create(created_by=cls.teacher, title="Other quiz", subject="Math", status="PUBLISHED")

    def context(self, **kwargs):
        values = dict(assessment=self.assessment, teaching_class=self.teaching_class,
                      assigned_by=self.teacher, roster_reference_date=date(2026, 10, 13))
        values.update(kwargs)
        return AssessmentClassAssignment(**values)

    def recipient(self, **kwargs):
        values = dict(assessment=self.assessment, student=self.student)
        values.update(kwargs)
        return StudentAssessmentAssignment.objects.create(**values)

    def test_valid_creation_generates_complete_snapshot(self):
        item = self.context()
        item.full_clean()
        item.save()
        item.refresh_from_db()
        for prefix, source in (("academic_year", self.year), ("section", self.section),
                               ("grade_level", self.grade), ("subject", self.subject)):
            self.assertEqual(getattr(item, f"{prefix}_id_snapshot"), source.pk)
            self.assertEqual(getattr(item, f"{prefix}_name_snapshot"), source.name)
        self.assertIsNotNone(item.created_at)

    def test_required_references_and_reference_date(self):
        for field in ("assessment", "teaching_class", "assigned_by", "roster_reference_date"):
            with self.subTest(field=field), self.assertRaises(ValidationError):
                self.context(**{field: None}).save()

    def test_forged_snapshot_is_rejected(self):
        for field, value in (("section_id_snapshot", 99999), ("subject_name_snapshot", "Forged")):
            with self.subTest(field=field), self.assertRaises(ValidationError):
                self.context(**{field: value}).save()

    def test_assigner_must_be_teacher_and_owner(self):
        with self.assertRaises(ValidationError):
            self.context(assigned_by=self.student).save()
        other = get_user_model().objects.create_user(username="other-owner", role="TEACHER")
        with self.assertRaises(ValidationError):
            self.context(assigned_by=other).save()

    def test_duplicate_context_rejected(self):
        self.context().save()
        with self.assertRaises(ValidationError):
            self.context().save()

    def test_schedule_validation(self):
        now = timezone.now()
        self.context(available_from=now, due_at=now + timedelta(hours=1)).save()
        for values in (dict(available_from=now.replace(tzinfo=None)), dict(due_at=now.replace(tzinfo=None)),
                       dict(available_from="invalid"), dict(due_at="invalid"),
                       dict(available_from="2026-10-13T10:00:00"), dict(due_at="2026-10-13T11:00:00"),
                       dict(available_from=now, due_at=now), dict(available_from=now, due_at=now - timedelta(seconds=1))):
            with self.subTest(values=values), self.assertRaises(ValidationError):
                self.context(assessment=self.other_assessment, **values).save()

    def test_aware_string_schedule_is_supported(self):
        item = self.context(available_from="2026-10-13T10:00:00+08:00", due_at="2026-10-13T11:00:00+08:00")
        item.save()
        item.refresh_from_db()
        self.assertTrue(timezone.is_aware(item.available_from))

    def test_update_or_create_cannot_reassign_existing_recipient(self):
        recipient = self.recipient()
        with self.assertRaises(ValidationError):
            StudentAssessmentAssignment.objects.update_or_create(pk=recipient.pk, defaults={"student": self.other_student})
        recipient.refresh_from_db()
        self.assertEqual(recipient.student_id, self.student.pk)

    def test_snapshots_survive_live_metadata_edits(self):
        item = self.context()
        item.save()
        for source in (self.year, self.section, self.grade, self.subject):
            type(source).objects.filter(pk=source.pk).update(name="Changed")
        item.refresh_from_db()
        self.assertEqual(item.academic_year_name_snapshot, "2026")
        self.assertEqual(item.section_name_snapshot, "Rizal")
        self.assertEqual(item.grade_level_name_snapshot, "Grade 7")
        self.assertEqual(item.subject_name_snapshot, "Math")
        item.save()

    def test_every_context_field_is_immutable_on_save_and_validation(self):
        item = self.context()
        item.save()
        for field in AssessmentClassAssignment.immutable_fields:
            model_field = item._meta.get_field(field)
            attname = model_field.attname
            item.refresh_from_db()
            original = getattr(item, attname)
            if model_field.get_internal_type() == "DateTimeField":
                value = timezone.now() + timedelta(days=1)
            elif model_field.get_internal_type() == "DateField":
                value = date(2026, 10, 14)
            elif isinstance(original, str):
                value = "Changed"
            else:
                value = (original or 0) + 100
            setattr(item, attname, value)
            with self.subTest(field=field):
                with self.assertRaises(ValidationError):
                    item.clean()
                with self.assertRaises(ValidationError):
                    item.save()

    def test_context_bulk_bypasses_are_rejected(self):
        item = self.context()
        item.save()
        with self.assertRaises(ValidationError):
            AssessmentClassAssignment.objects.filter(pk=item.pk).update(due_at=timezone.now())
        with self.assertRaises(ValidationError):
            AssessmentClassAssignment.objects.bulk_update([item], ["section_name_snapshot"])
        with self.assertRaises(ValidationError):
            AssessmentClassAssignment.objects.bulk_create([self.context()])

    def test_context_references_are_protected(self):
        self.context().save()
        for source in (self.assessment, self.teaching_class, self.teacher):
            with self.subTest(model=type(source)), self.assertRaises(ProtectedError):
                source.delete()

    def test_matching_and_nullable_recipient_context(self):
        legacy = self.recipient()
        self.assertIsNone(legacy.class_assignment_id)
        item = self.context()
        item.save()
        assigned = self.recipient(student=self.other_student, class_assignment=item)
        assigned.full_clean()
        self.assertEqual(assigned.class_assignment_id, item.pk)
        with self.assertRaises(ProtectedError):
            item.delete()

    def test_mismatched_context_is_rejected_on_save_and_clean(self):
        item = self.context(assessment=self.other_assessment)
        item.save()
        recipient = StudentAssessmentAssignment(assessment=self.assessment, student=self.student, class_assignment=item)
        with self.assertRaises(ValidationError):
            recipient.full_clean()
        with self.assertRaises(ValidationError):
            recipient.save()

    def test_recipient_identity_and_null_provenance_are_immutable(self):
        item = self.context()
        item.save()
        recipient = self.recipient()
        for field, value in (("assessment_id", self.other_assessment.pk), ("student_id", self.other_student.pk),
                             ("class_assignment_id", item.pk)):
            recipient.refresh_from_db()
            setattr(recipient, field, value)
            with self.subTest(field=field):
                with self.assertRaises(ValidationError):
                    recipient.clean()
                with self.assertRaises(ValidationError):
                    recipient.save(update_fields=[field])

    def test_nonnull_provenance_cannot_change_or_be_cleared(self):
        item = self.context()
        item.save()
        other = self.context(assessment=self.other_assessment)
        other.save()
        recipient = self.recipient(class_assignment=item)
        for value in (None, other.pk):
            recipient.refresh_from_db()
            recipient.class_assignment_id = value
            with self.subTest(value=value), self.assertRaises(ValidationError):
                recipient.save()

    def test_recipient_bulk_bypasses_are_rejected(self):
        recipient = self.recipient()
        for field in StudentAssessmentAssignment.immutable_fields:
            with self.subTest(field=field), self.assertRaises(ValidationError):
                StudentAssessmentAssignment.objects.filter(pk=recipient.pk).update(**{field: None})
        with self.assertRaises(ValidationError):
            StudentAssessmentAssignment.objects.bulk_update([recipient], ["student"])
        with self.assertRaises(ValidationError):
            StudentAssessmentAssignment.objects.bulk_create([StudentAssessmentAssignment(assessment=self.assessment, student=self.other_student)])

    def test_recipient_schedule_and_timing_remain_mutable_after_close(self):
        recipient = self.recipient()
        Assessment.objects.filter(pk=self.assessment.pk).update(status="CLOSED")
        now = timezone.now()
        recipient.available_from = now
        recipient.due_at = now + timedelta(hours=2)
        recipient.save(update_fields=["available_from", "due_at"])
        StudentAssessmentAssignment.objects.filter(pk=recipient.pk).update(started_at=now, expires_at=now + timedelta(minutes=30))
        recipient.refresh_from_db()
        self.assertEqual(recipient.due_at, now + timedelta(hours=2))
        self.assertEqual(recipient.expires_at, now + timedelta(minutes=30))

    def test_existing_recipient_uniqueness_preserved(self):
        self.recipient()
        with self.assertRaises(IntegrityError), transaction.atomic():
            self.recipient()

    def test_individual_service_still_creates_unattributed_attempt(self):
        recipient = assign_student(self.assessment.pk, self.teacher, self.student.pk)
        self.assertIsNone(recipient.class_assignment_id)
        self.assertEqual(recipient.attempts.get().attempt_number, 1)

    def test_explicit_existing_pk_cannot_bypass_immutability(self):
        recipient = self.recipient()
        replacement = StudentAssessmentAssignment(pk=recipient.pk, assessment=self.other_assessment, student=self.student)
        with self.assertRaises(ValidationError):
            replacement.save()


class ClassAssignmentProvenanceMigrationTests(TransactionTestCase):
    def test_forward_and_reverse_preserve_legacy_assignments_attempts_and_submissions(self):
        before = ("assessments", "0017_essay_rubric_grading")
        after = ("assessments", "0018_class_assignment_provenance")
        executor = MigrationExecutor(connection)
        leaves = executor.loader.graph.leaf_nodes()
        try:
            executor.migrate([before])
            apps = executor.loader.project_state([before]).apps
            User = apps.get_model("accounts", "User")
            AssessmentModel = apps.get_model("assessments", "Assessment")
            Assignment = apps.get_model("assessments", "StudentAssessmentAssignment")
            Attempt = apps.get_model("assessments", "StudentAssessmentAttempt")
            Submission = apps.get_model("assessments", "Submission")
            teacher = User.objects.create(username="migration-provenance-teacher", role="TEACHER")
            student = User.objects.create(username="migration-provenance-student", role="STUDENT")
            assessment = AssessmentModel.objects.create(created_by=teacher, title="Legacy", subject="Math", status="PUBLISHED")
            recipient = Assignment.objects.create(assessment=assessment, student=student)
            attempt = Attempt.objects.create(assignment=recipient, attempt_number=1, status="COMPLETED")
            submission = Submission.objects.create(assignment=recipient, attempt=attempt, status="SCORED", earned_points=2, total_points=3)
            executor = MigrationExecutor(connection)
            executor.migrate([after])
            apps = executor.loader.project_state([after]).apps
            self.assertIsNone(apps.get_model("assessments", "StudentAssessmentAssignment").objects.get(pk=recipient.pk).class_assignment_id)
            self.assertEqual(apps.get_model("assessments", "AssessmentClassAssignment").objects.count(), 0)
            current = apps.get_model("assessments", "Submission").objects.get(pk=submission.pk)
            self.assertEqual((current.assignment_id, current.attempt_id, current.earned_points, current.total_points), (recipient.pk, attempt.pk, 2, 3))
            executor = MigrationExecutor(connection)
            executor.migrate([before])
            apps = executor.loader.project_state([before]).apps
            self.assertTrue(apps.get_model("assessments", "StudentAssessmentAssignment").objects.filter(pk=recipient.pk).exists())
            self.assertEqual(apps.get_model("assessments", "StudentAssessmentAttempt").objects.get(pk=attempt.pk).assignment_id, recipient.pk)
            self.assertEqual(apps.get_model("assessments", "Submission").objects.get(pk=submission.pk).attempt_id, attempt.pk)
        finally:
            executor = MigrationExecutor(connection)
            executor.migrate(leaves)
