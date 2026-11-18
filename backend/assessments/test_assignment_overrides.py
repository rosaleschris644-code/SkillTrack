from datetime import datetime, timedelta, timezone
from types import SimpleNamespace as NS
from unittest.mock import MagicMock, patch
from contextlib import ExitStack

from django.core.exceptions import ValidationError, PermissionDenied
from django.test import SimpleTestCase

from .assignment_overrides import effective_due_at, effective_duration_minutes, attempt_limit, validate_override_change, update_assignment_overrides
from .services import enforce_assignment_availability, enforce_assignment_access, calculate_duration_expiry, build_student_assessment_timing_snapshot
from .serializers import AssignmentOverrideInputSerializer

NOW = datetime(2026, 11, 20, tzinfo=timezone.utc)


def assignment(**changes):
    return NS(assessment=NS(duration_minutes=30, status="PUBLISHED"), available_from=None,
        due_at=NOW + timedelta(hours=1), due_at_override=None, duration_minutes_override=None,
        attempt_limit_override=None, allow_late_submissions=False, started_at=None, expires_at=None, **changes)


class AssignmentOverrideTests(SimpleTestCase):
    def test_active_untimed_work_cannot_be_changed_into_a_new_timer(self):
        item = assignment()
        item.assessment.duration_minutes = None
        attempt = NS(status="ACTIVE", attempt_number=1, started_at=None, expires_at=None)
        with self.assertRaises(ValidationError):
            validate_override_change(item, {"duration_minutes_override": 10}, attempt=attempt, submitted=False, at=NOW)

    def test_student_projection_uses_effective_values_and_preserves_legacy_shape(self):
        from .models import Assessment, StudentAssessmentAssignment
        from .serializers import StudentAssignmentListItemSerializer, StudentAssessmentDetailSerializer, StudentPreStartSerializer
        assessment = Assessment(id=1, title="Synthetic", status="PUBLISHED", duration_minutes=30)
        item = StudentAssessmentAssignment(id=2, assessment=assessment, due_at=NOW + timedelta(hours=1),
            due_at_override=NOW + timedelta(hours=2), duration_minutes_override=15, assigned_at=NOW)
        item.is_submitted = False; item.submitted_at = None; item.attempt_expires_at = None
        self.assertEqual(StudentAssignmentListItemSerializer(item).data["due_at"], "2026-11-20T02:00:00Z")
        self.assertEqual(StudentAssessmentDetailSerializer(context={"attempt": NS(assignment=item)}).get_duration_minutes(assessment), 15)
        summary = {"title": "Synthetic", "question_count": 1, "total_points": 1, "duration_minutes": 30,
                   "attempts_allowed": 1, "instructions": "", "track_focus_changes": False}
        self.assertNotIn("attempt_limit_override", StudentPreStartSerializer(summary).data)
        self.assertEqual(StudentPreStartSerializer({**summary, "attempt_limit_override": 1}).data["attempt_limit_override"], 1)
    def test_limit_one_blocks_teacher_grant_and_two_preserves_explicit_grant(self):
        from contextlib import nullcontext
        from .services import grant_assessment_retake
        item = assignment()
        item.student_id = 5; item.student = object(); item.pk = 2
        for limit in (1, 2, None):
            item.attempt_limit_override = limit
            with self.subTest(limit=limit), ExitStack() as stack:
                stack.enter_context(patch("assessments.services.transaction.atomic", return_value=nullcontext()))
                stack.enter_context(patch("assessments.services._owned_assessment", return_value=item.assessment))
                rows = stack.enter_context(patch("assessments.services.StudentAssessmentAssignment.objects.select_for_update"))
                rows.return_value.filter.return_value.first.return_value = item
                stack.enter_context(patch("assessments.services.current_assessment_attempt", return_value=NS(attempt_number=1, status="COMPLETED", expires_at=None)))
                stack.enter_context(patch("assessments.services._submission_for_attempt", return_value=None))
                create = stack.enter_context(patch("assessments.services.StudentAssessmentAttempt.objects.create"))
                stack.enter_context(patch("notifications.events.assignments_created"))
                stack.enter_context(patch("notifications.events.results_available"))
                if limit == 1:
                    with self.assertRaises(ValidationError): grant_assessment_retake(1, object(), 2)
                    create.assert_not_called()
                else:
                    grant_assessment_retake(1, object(), 2)
                    create.assert_called_once()
                    self.assertEqual(create.call_args.kwargs["attempt_number"], 2)

    def test_closed_or_archived_override_updates_fail_before_assignment_write(self):
        for status in ("CLOSED", "ARCHIVED"):
            with self.subTest(status=status), patch("assessments.models.Assessment.objects.select_for_update") as query:
                query.return_value.filter.return_value.first.return_value = NS(status=status)
                with self.assertRaises(ValidationError):
                    update_assignment_overrides.__wrapped__(1, 2, NS(is_authenticated=True, is_active=True, role="TEACHER"), {"attempt_limit_override": 1})

    def test_inheritance_set_and_clear_are_non_destructive(self):
        item = assignment()
        original = item.due_at
        self.assertEqual(effective_due_at(item), original)
        self.assertEqual(effective_duration_minutes(item), 30)
        self.assertEqual(attempt_limit(item), 2)
        item.due_at_override = NOW + timedelta(hours=2)
        item.duration_minutes_override = 60
        item.attempt_limit_override = 1
        self.assertEqual(effective_due_at(item), item.due_at_override)
        self.assertEqual(effective_duration_minutes(item), 60)
        self.assertEqual(attempt_limit(item), 1)
        item.due_at_override = item.duration_minutes_override = item.attempt_limit_override = None
        self.assertEqual(item.due_at, original)
        self.assertEqual(effective_duration_minutes(item), 30)

    def test_effective_deadline_and_late_policy(self):
        item = assignment()
        item.due_at_override = NOW - timedelta(seconds=1)
        with self.assertRaises(ValidationError): enforce_assignment_availability(item, at=NOW)
        item.allow_late_submissions = True
        enforce_assignment_availability(item, at=NOW)
        item.available_from = NOW + timedelta(minutes=1)
        with self.assertRaises(ValidationError): enforce_assignment_availability(item, at=NOW)

    def test_override_timer_and_expiry_remain_server_enforced_even_when_late_allowed(self):
        item = assignment()
        item.allow_late_submissions = True
        item.duration_minutes_override = 5
        item.started_at = NOW - timedelta(minutes=6)
        item.expires_at = calculate_duration_expiry(item.started_at, effective_duration_minutes(item))
        with self.assertRaises(ValidationError): enforce_assignment_access(item, at=NOW)
        self.assertEqual(build_student_assessment_timing_snapshot(item, at=NOW).status, "EXPIRED")

    def test_invalid_conflicting_or_historical_changes_rejected(self):
        item = assignment()
        attempt = NS(attempt_number=1, status="READY", started_at=None, expires_at=None)
        for changes in ({"attempt_limit_override": 3}, {"duration_minutes_override": 0}, {"duration_minutes_override": True}, {"due_at_override": NOW}, {"unknown": 1}):
            with self.subTest(changes=changes), self.assertRaises(ValidationError):
                validate_override_change(item, changes, attempt=attempt, submitted=False, at=NOW)
        attempt.attempt_number = 2
        with self.assertRaises(ValidationError): validate_override_change(item, {"attempt_limit_override": 1}, attempt=attempt, submitted=True, at=NOW)
        attempt.status = "EXPIRED"
        with self.assertRaises(ValidationError): validate_override_change(item, {"due_at_override": NOW + timedelta(hours=2)}, attempt=attempt, submitted=False, at=NOW)
        attempt.status = "ACTIVE"; item.started_at = attempt.started_at = NOW
        with self.assertRaises(ValidationError): validate_override_change(item, {"duration_minutes_override": 60}, attempt=attempt, submitted=False, at=NOW)
        with self.assertRaises(ValidationError): validate_override_change(item, {"due_at_override": NOW + timedelta(hours=2)}, attempt=attempt, submitted=False, at=NOW)

    def test_request_validation_is_strict_and_null_clears(self):
        for field in ("due_at_override", "duration_minutes_override", "attempt_limit_override"):
            serializer = AssignmentOverrideInputSerializer(data={field: None})
            self.assertTrue(serializer.is_valid(), serializer.errors)
        for payload in ({"attempt_limit_override": 3}, {"attempt_limit_override": True}, {"duration_minutes_override": "30"}, {"due_at_override": "2026-12-01T09:00:00"}, {"due_at_override": True}, {"other": 1}):
            self.assertFalse(AssignmentOverrideInputSerializer(data=payload).is_valid())

    def test_non_teacher_or_inactive_actor_denied_without_queries(self):
        for role, active in (("ADMIN", True), ("STUDENT", True), ("PARENT", True), ("TEACHER", False)):
            with self.subTest(role=role, active=active), self.assertRaises(PermissionDenied):
                update_assignment_overrides.__wrapped__(1, 1, NS(is_authenticated=True, is_active=active, role=role), {"attempt_limit_override": 1})

    def test_direct_and_class_updates_reuse_ownership_and_current_roster(self):
        for is_class in (False, True):
            with self.subTest(is_class=is_class), ExitStack() as stack:
                item = assignment()
                item.student = NS(is_active=True, role="STUDENT"); item.student_id = 5
                item.class_assignment_id = 9 if is_class else None
                item.class_assignment = NS(teaching_class_id=10, teaching_class=NS(section_id=11))
                item.save = MagicMock()
                assessment = item.assessment
                queries = stack.enter_context(patch("assessments.models.Assessment.objects.select_for_update"))
                queries.return_value.filter.return_value.first.return_value = assessment
                rows = stack.enter_context(patch("assessments.models.StudentAssessmentAssignment.objects.select_for_update"))
                rows.return_value.filter.return_value.first.return_value = item
                stack.enter_context(patch("assessments.services.current_assessment_attempt", return_value=NS(attempt_number=1, status="READY", started_at=None, expires_at=None)))
                stack.enter_context(patch("assessments.services._submission_for_attempt", return_value=None))
                classes = stack.enter_context(patch("assessments.services._teacher_my_classes_queryset"))
                classes.return_value.filter.return_value.exists.return_value = True
                roster = stack.enter_context(patch("assessments.services._class_assignment_roster_rows", return_value=[(1, 5, 11)]))
                update_assignment_overrides.__wrapped__(1, 2, NS(is_authenticated=True, is_active=True, role="TEACHER"), {"attempt_limit_override": 1})
                self.assertEqual(item.attempt_limit_override, 1)
                item.save.assert_called_once_with(update_fields=["attempt_limit_override"])
                self.assertEqual(roster.called, is_class)
