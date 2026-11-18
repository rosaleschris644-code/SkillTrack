from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from threading import Barrier, Event
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import connection, close_old_connections
from django.http import Http404
from django.test import TestCase, TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from academics.models import AcademicYear, CurriculumFramework, CurriculumSubject, GradeLevel
from academics.models import Section, Subject, TeachingClass, TeacherClassAssignment, StudentEnrollment
from academics.services import update_student_enrollment, update_teacher_class_assignment
from .models import Assessment, AssessmentClassAssignment, StudentAssessmentAssignment, StudentAssessmentAttempt
from .services import assign_assessment_classes, assign_student, ClassAssignmentError, _class_assignment_roster_rows


class ClassAssignmentFixtures:
    today = date(2026, 10, 13)

    def make_data(self):
        User = get_user_model()
        self.teacher = User.objects.create_user(username="bulk-teacher", role="TEACHER")
        self.other_teacher = User.objects.create_user(username="bulk-other", role="TEACHER")
        self.student = User.objects.create_user(username="bulk-student", role="STUDENT")
        self.year = AcademicYear.objects.create(name="2026", starts_on=date(2026, 1, 1), ends_on=date(2026, 12, 31), is_active=True)
        self.grade = GradeLevel.objects.create(name="Grade 7", position=7)
        self.subject = Subject.objects.create(name="Math")
        framework = CurriculumFramework.objects.create(code="BULK", name="Curriculum")
        self.offering = CurriculumSubject.objects.create(framework=framework, subject=self.subject, grade_level=self.grade)
        self.assessment = Assessment.objects.create(created_by=self.teacher, title="Bulk quiz", subject="Math", status="PUBLISHED", curriculum_subject=self.offering)
        self.item = self.make_class("Rizal")
        self.enrollment = StudentEnrollment.objects.create(student=self.student, section=self.item.section, start_date=self.year.starts_on)

    def make_class(self, name, teacher=None):
        section = Section.objects.create(academic_year=self.year, grade_level=self.grade, name=name)
        item = TeachingClass.objects.create(section=section, subject=self.subject)
        TeacherClassAssignment.objects.create(teaching_class=item, teacher=teacher or self.teacher, role="PRIMARY", start_date=self.year.starts_on)
        return item

    def request(self, *items):
        return [{"teaching_class_id": item.pk} for item in items or (self.item,)]

    def assert_no_assignments(self):
        self.assertEqual(AssessmentClassAssignment.objects.count(), 0)
        self.assertEqual(StudentAssessmentAssignment.objects.count(), 0)
        self.assertEqual(StudentAssessmentAttempt.objects.count(), 0)


class ClassAssignmentServiceTests(ClassAssignmentFixtures, TestCase):
    def setUp(self):
        self.make_data()
        clock = patch("assessments.services.timezone.localdate", return_value=self.today)
        clock.start()
        self.addCleanup(clock.stop)

    def test_single_class_complete_provenance_and_attempt(self):
        result = assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
        self.assertEqual(result["student_assignments_created"], 1)
        self.assertEqual(result["class_assignments_created"], 1)
        self.assertEqual(result["roster_reference_date"], self.today)
        recipient = StudentAssessmentAssignment.objects.get()
        self.assertEqual(recipient.student_id, self.student.pk)
        self.assertEqual(recipient.class_assignment.teaching_class_id, self.item.pk)
        self.assertEqual(recipient.class_assignment.section_name_snapshot, "Rizal")
        self.assertEqual(recipient.class_assignment.assigned_by_id, self.teacher.pk)
        self.assertEqual(recipient.attempts.get().attempt_number, 1)

    def test_multiple_classes_have_distinct_schedules(self):
        item = self.make_class("Bonifacio")
        student = get_user_model().objects.create_user(username="second-student", role="STUDENT")
        StudentEnrollment.objects.create(student=student, section=item.section, start_date=self.year.starts_on)
        now = timezone.now()
        classes = self.request(self.item, item)
        classes[1].update(available_from=now, due_at=now + timedelta(days=1), allow_late_submissions=True)
        result = assign_assessment_classes(self.assessment.pk, self.teacher, classes)
        self.assertEqual(result["student_assignments_created"], 2)
        self.assertEqual(result["class_assignments_created"], 2)
        recipient = StudentAssessmentAssignment.objects.get(student=student)
        self.assertEqual(recipient.due_at, now + timedelta(days=1))
        self.assertTrue(recipient.allow_late_submissions)
        self.assertTrue(recipient.class_assignment.allow_late_submissions)
        self.assertFalse(StudentAssessmentAssignment.objects.get(student=self.student).allow_late_submissions)
        self.assertIsNone(StudentAssessmentAssignment.objects.get(student=self.student).due_at)
        self.assertEqual(StudentAssessmentAttempt.objects.count(), 2)

    def test_roster_filters_dates_accounts_and_other_sections_without_pagination(self):
        for index in range(30):
            student = get_user_model().objects.create_user(username=f"roster-{index}", role="STUDENT")
            StudentEnrollment.objects.create(student=student, section=self.item.section, start_date=self.year.starts_on)
        for name, start, end in (("future", self.today + timedelta(days=1), None), ("ended", self.year.starts_on, self.today - timedelta(days=1))):
            student = get_user_model().objects.create_user(username=name, role="STUDENT")
            StudentEnrollment.objects.create(student=student, section=self.item.section, start_date=start, end_date=end)
        inactive = get_user_model().objects.create_user(username="inactive-learner", role="STUDENT")
        StudentEnrollment.objects.create(student=inactive, section=self.item.section, start_date=self.year.starts_on)
        get_user_model().objects.filter(pk=inactive.pk).update(is_active=False)
        wrong_role = get_user_model().objects.create_user(username="changed-role", role="STUDENT")
        StudentEnrollment.objects.create(student=wrong_role, section=self.item.section, start_date=self.year.starts_on)
        get_user_model().objects.filter(pk=wrong_role.pk).update(role="PARENT")
        result = assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
        self.assertEqual(result["student_assignments_created"], 31)
        self.assertFalse(StudentAssessmentAssignment.objects.filter(student__username__in=["future", "ended", "inactive-learner", "changed-role"]).exists())

    def test_co_teacher_is_currently_authorized(self):
        TeacherClassAssignment.objects.create(teaching_class=self.item, teacher=self.other_teacher, role="CO_TEACHER", start_date=self.year.starts_on)
        self.assessment.created_by = self.other_teacher
        self.assessment.save(update_fields=["created_by"])
        self.assertEqual(assign_assessment_classes(self.assessment.pk, self.other_teacher, self.request())["student_assignments_created"], 1)

    def test_inactive_and_non_teacher_actors_are_denied(self):
        with self.assertRaises(PermissionDenied):
            assign_assessment_classes(self.assessment.pk, self.student, self.request())
        get_user_model().objects.filter(pk=self.teacher.pk).update(is_active=False)
        with self.assertRaises(PermissionDenied):
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
        self.assert_no_assignments()

    def test_cross_owner_and_missing_assessments_have_same_404(self):
        for pk, actor in ((self.assessment.pk, self.other_teacher), (999999, self.teacher)):
            with self.subTest(pk=pk), self.assertRaises(Http404):
                assign_assessment_classes(pk, actor, self.request())
        self.assert_no_assignments()

    def test_non_published_states_are_conflicts(self):
        for state in ("DRAFT", "CLOSED", "ARCHIVED"):
            Assessment.objects.filter(pk=self.assessment.pk).update(status=state)
            with self.subTest(state=state), self.assertRaises(ClassAssignmentError) as raised:
                assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
            self.assertEqual(raised.exception.code, "class_assignment.assessment_not_published")
        self.assert_no_assignments()

    def test_unauthorized_or_unknown_class_404(self):
        other = self.make_class("Other", teacher=self.other_teacher)
        for classes in (self.request(other), [{"teaching_class_id": 999999}], self.request(self.item, other)):
            with self.subTest(classes=classes), self.assertRaises(Http404):
                assign_assessment_classes(self.assessment.pk, self.teacher, classes)
        self.assert_no_assignments()

    def test_inactive_references_deny_access(self):
        for instance in (self.item, self.year, self.subject, self.grade):
            type(instance).objects.filter(pk=instance.pk).update(is_active=False)
            with self.subTest(model=type(instance)), self.assertRaises(Http404):
                assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
            type(instance).objects.filter(pk=instance.pk).update(is_active=True)
        self.assert_no_assignments()

    def test_future_and_ended_staffing_and_year_are_denied(self):
        staffing = TeacherClassAssignment.objects.get()
        for values in (dict(start_date=self.today + timedelta(days=1)), dict(end_date=self.today - timedelta(days=1))):
            TeacherClassAssignment.objects.filter(pk=staffing.pk).update(**values)
            with self.subTest(values=values), self.assertRaises(Http404):
                assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
            TeacherClassAssignment.objects.filter(pk=staffing.pk).update(start_date=self.year.starts_on, end_date=None)
        with patch("assessments.services.timezone.localdate", return_value=date(2027, 1, 1)), self.assertRaises(Http404):
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
        with patch("assessments.services.timezone.localdate", return_value=date(2025, 12, 31)), self.assertRaises(Http404):
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request())

    def test_empty_roster_fails_entire_batch(self):
        empty = self.make_class("Empty")
        with self.assertRaises(ClassAssignmentError) as raised:
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request(self.item, empty))
        self.assertEqual(raised.exception.code, "class_assignment.empty_roster")
        self.assert_no_assignments()

    def test_duplicate_class_ids_and_malformed_service_input(self):
        for classes in ([], self.request(self.item, self.item), [{"teaching_class_id": True}],
                        [{"teaching_class_id": "1"}], [{"teaching_class_id": 1, "student_ids": [1]}],
                        [{"teaching_class_id": self.item.pk, "due_at": timezone.now().replace(tzinfo=None)}]):
            with self.subTest(classes=classes), self.assertRaises(ClassAssignmentError) as raised:
                assign_assessment_classes(self.assessment.pk, self.teacher, classes)
            self.assertEqual(raised.exception.status, 400)
        self.assert_no_assignments()

    def test_existing_individual_recipient_is_not_reattributed(self):
        recipient = assign_student(self.assessment.pk, self.teacher, self.student.pk)
        with self.assertRaises(ClassAssignmentError):
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
        recipient.refresh_from_db()
        self.assertIsNone(recipient.class_assignment_id)
        self.assertEqual(AssessmentClassAssignment.objects.count(), 0)

    def test_duplicate_existing_class_context_is_conflict(self):
        assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
        with self.assertRaises(ClassAssignmentError):
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
        self.assertEqual(StudentAssessmentAssignment.objects.count(), 1)
        self.assertEqual(AssessmentClassAssignment.objects.count(), 1)

    def test_duplicate_and_overlapping_roster_evidence_is_conflict(self):
        row = (self.enrollment.pk, self.student.pk, self.item.section_id)
        with patch("assessments.services._class_assignment_roster_rows", return_value=[row, row]), self.assertRaises(ClassAssignmentError):
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
        second = self.make_class("Second")
        rows = [row, (999, self.student.pk, second.section_id)]
        with patch("assessments.services._class_assignment_roster_rows", return_value=rows), self.assertRaises(ClassAssignmentError):
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request(self.item, second))
        self.assert_no_assignments()

    def test_roster_change_during_locking_fails_closed(self):
        row = (self.enrollment.pk, self.student.pk, self.item.section_id)
        with patch("assessments.services._class_assignment_roster_rows", side_effect=[[row], []]), self.assertRaises(ClassAssignmentError):
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
        self.assert_no_assignments()

    def test_oversized_roster_is_rejected_without_truncation(self):
        rows = [(index + 1, index + 1, self.item.section_id) for index in range(2001)]
        with patch("assessments.services._class_assignment_roster_rows", return_value=rows), self.assertRaises(ClassAssignmentError) as raised:
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
        self.assertEqual(raised.exception.code, "class_assignment.too_many_recipients")
        self.assertEqual(raised.exception.status, 400)
        self.assert_no_assignments()

    def test_inclusive_staffing_and_enrollment_boundaries(self):
        TeacherClassAssignment.objects.update(start_date=self.today, end_date=self.today)
        StudentEnrollment.objects.update(start_date=self.today, end_date=self.today)
        self.assertEqual(assign_assessment_classes(self.assessment.pk, self.teacher, self.request())["student_assignments_created"], 1)

    def test_curriculum_mismatch_or_unattributed_curriculum_is_rejected(self):
        other_subject = Subject.objects.create(name="English")
        CurriculumSubject.objects.filter(pk=self.offering.pk).update(subject=other_subject)
        with self.assertRaises(ClassAssignmentError) as raised:
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
        self.assertEqual(raised.exception.code, "class_assignment.curriculum_incompatible")
        Assessment.objects.filter(pk=self.assessment.pk).update(curriculum_subject=None)
        with self.assertRaises(ClassAssignmentError):
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
        self.assert_no_assignments()

    def test_failure_after_writes_rolls_back_context_recipients_and_attempts(self):
        second = self.make_class("Rollback second")
        student = get_user_model().objects.create_user(username="rollback-student", role="STUDENT")
        StudentEnrollment.objects.create(student=student, section=second.section, start_date=self.year.starts_on)
        original = __import__("assessments.services", fromlist=["ensure_initial_assessment_attempt"]).ensure_initial_assessment_attempt
        calls = []
        def fail(recipient):
            attempt = original(recipient)
            calls.append(recipient.pk)
            if len(calls) == 2:
                raise RuntimeError("controlled test failure")
            return attempt
        with patch("assessments.services.ensure_initial_assessment_attempt", side_effect=fail), self.assertRaises(RuntimeError):
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request(self.item, second))
        self.assertEqual(len(calls), 2)
        self.assert_no_assignments()

    def test_academic_rename_and_transfer_do_not_rewrite_snapshot(self):
        assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
        Section.objects.filter(pk=self.item.section_id).update(name="Renamed")
        StudentEnrollment.objects.filter(pk=self.enrollment.pk).update(end_date=self.today - timedelta(days=1))
        recipient = StudentAssessmentAssignment.objects.get()
        self.assertEqual(recipient.class_assignment.section_name_snapshot, "Rizal")
        self.assertEqual(recipient.class_assignment.roster_reference_date, self.today)


class ClassAssignmentAPITests(ClassAssignmentFixtures, APITestCase):
    def setUp(self):
        self.make_data()
        self.client.force_authenticate(self.teacher)
        clock = patch("assessments.services.timezone.localdate", return_value=self.today)
        clock.start()
        self.addCleanup(clock.stop)

    def url(self, pk=None):
        return reverse("assessments:class-assignment-create", args=[self.assessment.pk if pk is None else pk])

    def post(self, payload=None):
        return self.client.post(self.url(), payload if payload is not None else {"classes": self.request()}, format="json")

    def test_exact_201_summary_without_student_details(self):
        response = self.post()
        self.assertEqual(response.status_code, 201)
        self.assertEqual(set(response.data), {"assessment_id", "roster_reference_date", "class_assignments_created", "student_assignments_created", "classes"})
        self.assertEqual(response.data["roster_reference_date"], "2026-10-13")
        self.assertEqual(response.data["student_assignments_created"], 1)
        self.assertEqual(set(response.data["classes"][0]), {"class_assignment_id", "teaching_class_id", "recipient_count", "available_from", "due_at"})
        self.assertNotIn(self.student.username, str(response.data))

    def test_timezone_schedules_are_forwarded(self):
        payload = {"classes": [{"teaching_class_id": self.item.pk, "available_from": "2026-10-15T08:00:00+08:00", "due_at": "2026-10-16T17:00:00+08:00"}]}
        self.assertEqual(self.post(payload).status_code, 201)
        self.assertTrue(timezone.is_aware(StudentAssessmentAssignment.objects.get().due_at))

    def test_authentication_and_role_permissions(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.post().status_code, 401)
        for role in ("ADMIN", "STUDENT", "PARENT"):
            user = get_user_model().objects.create_user(username=f"role-{role}", role=role)
            self.client.force_authenticate(user)
            self.assertEqual(self.post().status_code, 403)
        self.assert_no_assignments()

    def test_stale_inactive_teacher_is_denied(self):
        get_user_model().objects.filter(pk=self.teacher.pk).update(is_active=False)
        self.assertEqual(self.post().status_code, 403)
        self.assert_no_assignments()

    def test_unknown_cross_owner_and_cross_class_are_generic_404(self):
        self.assertEqual(self.client.post(self.url(999999), {"classes": self.request()}, format="json").status_code, 404)
        self.client.force_authenticate(self.other_teacher)
        self.assertEqual(self.post().status_code, 404)
        self.client.force_authenticate(self.teacher)
        other = self.make_class("Unauthorized", teacher=self.other_teacher)
        self.assertEqual(self.post({"classes": self.request(other)}).status_code, 404)
        self.assert_no_assignments()

    def test_non_published_and_duplicate_requests_use_safe_409(self):
        Assessment.objects.filter(pk=self.assessment.pk).update(status="DRAFT")
        response = self.post()
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["code"], "class_assignment.assessment_not_published")
        Assessment.objects.filter(pk=self.assessment.pk).update(status="PUBLISHED")
        self.assertEqual(self.post().status_code, 201)
        response = self.post()
        self.assertEqual(response.status_code, 409)
        self.assertEqual(set(response.data), {"code", "detail"})

    def test_strict_ids_unknown_fields_and_request_shapes(self):
        valid = {"classes": self.request()}
        payloads = [[], {}, {**valid, "roster_reference_date": "1900-01-01"}, {"classes": []}, {"classes": {}},
                    {"classes": self.request(self.item, self.item)}, {"classes": self.request() * 51},
                    {"classes": [{"teaching_class_id": self.item.pk, "students": [self.student.pk]}]}]
        for value in (None, True, 0, -1, 1.5, "1", [], {}, 9007199254740992):
            payloads.append({"classes": [{"teaching_class_id": value}]})
        for payload in payloads:
            with self.subTest(payload=payload):
                response = self.post(payload)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.data["code"], "class_assignment.invalid_request")
        self.assert_no_assignments()

    def test_bad_timestamps_and_order_rejected(self):
        for value in ("not a date", "2026-10-13T10:00:00", "2026-02-30T10:00:00Z", 123, True):
            with self.subTest(value=value):
                self.assertEqual(self.post({"classes": [{"teaching_class_id": self.item.pk, "due_at": value}]}).status_code, 400)
        for deadline in ("2026-10-13T10:00:00Z", "2026-10-13T09:00:00Z"):
            self.assertEqual(self.post({"classes": [{"teaching_class_id": self.item.pk, "available_from": "2026-10-13T10:00:00Z", "due_at": deadline}]}).status_code, 400)
        self.assert_no_assignments()

    def test_get_and_mutation_methods_not_supported(self):
        for method in ("get", "put", "patch", "delete"):
            self.assertEqual(getattr(self.client, method)(self.url()).status_code, 405)
        self.assert_no_assignments()


class ClassAssignmentConcurrencyTests(ClassAssignmentFixtures, TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL row locks are required.")
        self.make_data()
        clock = patch("assessments.services.timezone.localdate", return_value=self.today)
        clock.start()
        self.addCleanup(clock.stop)

    def worker(self, callback):
        close_old_connections()
        try:
            with connection.cursor() as cursor:
                cursor.execute("SET lock_timeout = '5s'")
                cursor.execute("SET statement_timeout = '10s'")
            return callback()
        finally:
            connection.close()

    def test_concurrent_bulk_requests_create_only_one_set(self):
        barrier = Barrier(2)
        def operation():
            actor = get_user_model().objects.get(pk=self.teacher.pk)
            barrier.wait(timeout=10)
            try:
                assign_assessment_classes(self.assessment.pk, actor, self.request())
                return "created"
            except ClassAssignmentError:
                return "conflict"
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.worker(operation), range(2)))
        self.assertCountEqual(results, ["created", "conflict"])
        self.assertEqual(AssessmentClassAssignment.objects.count(), 1)
        self.assertEqual(StudentAssessmentAssignment.objects.count(), 1)
        self.assertEqual(StudentAssessmentAttempt.objects.count(), 1)

    def test_bulk_and_individual_assignment_serialize(self):
        barrier = Barrier(2)
        def operation(bulk):
            actor = get_user_model().objects.get(pk=self.teacher.pk)
            barrier.wait(timeout=10)
            try:
                if bulk:
                    assign_assessment_classes(self.assessment.pk, actor, self.request())
                else:
                    assign_student(self.assessment.pk, actor, self.student.pk)
                return "created"
            except (ClassAssignmentError, ValidationError):
                return "conflict"
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda bulk: self.worker(lambda: operation(bulk)), [False, True]))
        self.assertCountEqual(results, ["created", "conflict"])
        self.assertEqual(StudentAssessmentAssignment.objects.count(), 1)
        self.assertEqual(StudentAssessmentAttempt.objects.count(), 1)

    def test_enrollment_change_before_user_lock_causes_atomic_conflict(self):
        captured, changed = Event(), Event()
        def capture(section_ids, as_of):
            rows = _class_assignment_roster_rows(section_ids, as_of)
            if not captured.is_set():
                captured.set()
                if not changed.wait(timeout=10):
                    raise AssertionError("Enrollment writer did not finish.")
            return rows
        def assign():
            try:
                assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
                return "created"
            except ClassAssignmentError:
                return "conflict"
        def withdraw():
            if not captured.wait(timeout=10):
                raise AssertionError("Roster was not captured.")
            update_student_enrollment(enrollment_id=self.enrollment.pk, end_date=self.today - timedelta(days=1))
            changed.set()
        with patch("assessments.services._class_assignment_roster_rows", side_effect=capture), ThreadPoolExecutor(max_workers=2) as pool:
            assigning = pool.submit(self.worker, assign)
            withdrawing = pool.submit(self.worker, withdraw)
            withdrawing.result(timeout=15)
            self.assertEqual(assigning.result(timeout=15), "conflict")
        self.assert_no_assignments()

    def test_staffing_change_waits_for_assignment_and_preserves_history(self):
        captured, release, writer_started = Event(), Event(), Event()
        staffing = TeacherClassAssignment.objects.get()
        def capture(section_ids, as_of):
            rows = _class_assignment_roster_rows(section_ids, as_of)
            if not captured.is_set():
                captured.set()
                if not release.wait(timeout=10):
                    raise AssertionError("Bulk operation was not released.")
            return rows
        def revoke():
            writer_started.set()
            return update_teacher_class_assignment(assignment_id=staffing.pk, end_date=self.today - timedelta(days=1)).pk
        with patch("assessments.services._class_assignment_roster_rows", side_effect=capture), ThreadPoolExecutor(max_workers=2) as pool:
            assigning = pool.submit(self.worker, lambda: assign_assessment_classes(self.assessment.pk, self.teacher, self.request()))
            self.assertTrue(captured.wait(timeout=10))
            revoking = pool.submit(self.worker, revoke)
            self.assertTrue(writer_started.wait(timeout=10))
            release.set()
            self.assertEqual(assigning.result(timeout=15)["student_assignments_created"], 1)
            revoking.result(timeout=15)
        self.assertEqual(StudentAssessmentAssignment.objects.get().class_assignment.assigned_by_id, self.teacher.pk)
        with self.assertRaises(Http404):
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
