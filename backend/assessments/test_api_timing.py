from datetime import UTC
from datetime import datetime
from datetime import timedelta
from unittest.mock import patch

from django.core.exceptions import ValidationError
from django.urls import reverse
from django.utils.dateparse import parse_datetime
from rest_framework import status

from .models import Assessment
from .models import StudentAssessmentAssignment
from .models import Submission
from .services import ASSIGNMENT_DEADLINE_PASSED_CODE
from .services import ASSIGNMENT_DEADLINE_PASSED_MESSAGE
from .services import ASSIGNMENT_INVALID_CODE
from .services import ASSIGNMENT_INVALID_MESSAGE
from .services import ASSIGNMENT_NOT_OPEN_CODE
from .services import ASSIGNMENT_NOT_OPEN_MESSAGE
from .services import TIMED_ASSESSMENT_REQUIRED_CODE
from .services import TIMED_ASSESSMENT_REQUIRED_MESSAGE
from .services import TIMING_STATUS_ACTIVE
from .services import TIMING_STATUS_EXPIRED
from .services import TIMING_STATUS_NOT_STARTED
from .services import TIMING_STATUS_SUBMITTED
from .services import TIMING_STATUS_UNTIMED
from .test_api_student import StudentDeliveryAPITestCase


TIMING_NOW = datetime(2026, 10, 1, 8, 0, tzinfo=UTC)
TIMING_RESPONSE_FIELDS = {
    "pre_start",
    "status",
    "availability_code",
    "available_from",
    "due_at",
    "started_at",
    "expires_at",
    "effective_cutoff",
    "server_now",
}


class StudentAssessmentTimingAPITests(StudentDeliveryAPITestCase):
    def test_pre_start_summary_is_authoritative_and_excludes_question_content(self):
        assessment, assignment = self.make_timing_assignment()
        assessment.instructions = "Read carefully."
        assessment.save(update_fields=["instructions"])
        self.client.force_authenticate(self.student)
        response = self.client.get(self.timing_url(assignment.pk))
        self.assertEqual(response.status_code, 200)
        summary = response.data["pre_start"]
        self.assertEqual(set(summary), {"title", "question_count", "total_points", "duration_minutes", "attempts_allowed", "instructions", "track_focus_changes"})
        self.assertEqual(summary["title"], assessment.title)
        self.assertEqual(summary["instructions"], "Read carefully.")
        self.assertEqual(summary["question_count"], assessment.questions.count())
        self.assertEqual(summary["total_points"], sum(q.points for q in assessment.questions.all()))
        self.assertEqual(summary["duration_minutes"], assessment.duration_minutes)
        self.assertEqual(summary["attempts_allowed"], assignment.attempts.get().attempt_number)
        self.assertEqual(summary["track_focus_changes"], assessment.track_focus_changes)

    def timing_url(self, assignment_id):
        return reverse(
            "assessments:assigned-timing",
            kwargs={"assignment_id": assignment_id},
        )

    def start_url(self, assignment_id):
        return reverse(
            "assessments:assigned-start",
            kwargs={"assignment_id": assignment_id},
        )

    def make_timing_assignment(
        self,
        *,
        student=None,
        duration_minutes=20,
        assessment_status=Assessment.Status.PUBLISHED,
        available_from=None,
        due_at=None,
        started_at=None,
        expires_at=None,
    ):
        assessment = self.make_assessment(
            duration_minutes=duration_minutes,
            status=assessment_status,
        )
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=student or self.student,
            available_from=available_from,
            due_at=due_at,
            started_at=started_at,
            expires_at=expires_at,
        )
        return assessment, assignment

    def assert_error(self, response, *, status_code, code, detail):
        self.assertEqual(response.status_code, status_code)
        self.assertEqual(response.data, {"code": code, "detail": detail})

    def test_timing_endpoints_require_authentication(self):
        _, assignment = self.make_timing_assignment()

        responses = (
            self.client.get(self.timing_url(assignment.pk)),
            self.client.post(self.start_url(assignment.pk), {}, format="json"),
        )

        for response in responses:
            with self.subTest(method=response.request["REQUEST_METHOD"]):
                self.assertEqual(
                    response.status_code,
                    status.HTTP_401_UNAUTHORIZED,
                )

    def test_timing_endpoints_forbid_non_student_roles(self):
        _, assignment = self.make_timing_assignment()

        for user in (self.teacher, self.admin_user, self.parent):
            self.authenticate(user)
            responses = (
                self.client.get(self.timing_url(assignment.pk)),
                self.client.post(
                    self.start_url(assignment.pk),
                    {},
                    format="json",
                ),
            )
            for response in responses:
                with self.subTest(
                    role=user.role,
                    method=response.request["REQUEST_METHOD"],
                ):
                    self.assertEqual(
                        response.status_code,
                        status.HTTP_403_FORBIDDEN,
                    )

    def test_missing_and_cross_student_assignments_share_the_safe_404(self):
        _, theirs = self.make_timing_assignment(student=self.other_student)
        self.authenticate()

        for assignment_id in (theirs.pk, 999_999_999):
            responses = (
                self.client.get(self.timing_url(assignment_id)),
                self.client.post(
                    self.start_url(assignment_id),
                    {},
                    format="json",
                ),
            )
            for response in responses:
                with self.subTest(
                    assignment_id=assignment_id,
                    method=response.request["REQUEST_METHOD"],
                ):
                    self.assert_error(
                        response,
                        status_code=status.HTTP_404_NOT_FOUND,
                        code="assignment.not_found",
                        detail="This assignment is unavailable.",
                    )

    def test_untimed_status_preserves_existing_behavior(self):
        _, assignment = self.make_timing_assignment(duration_minutes=None)
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMING_NOW):
            response = self.client.get(self.timing_url(assignment.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(set(response.data), TIMING_RESPONSE_FIELDS)
        self.assertEqual(response.data["status"], TIMING_STATUS_UNTIMED)
        self.assertIsNone(response.data["availability_code"])
        self.assertIsNone(response.data["started_at"])
        self.assertIsNone(response.data["expires_at"])
        self.assertIsNone(response.data["effective_cutoff"])
        self.assertEqual(parse_datetime(response.data["server_now"]), TIMING_NOW)

    def test_timed_unstarted_status_uses_authoritative_schedule_data(self):
        available_from = TIMING_NOW - timedelta(hours=1)
        due_at = TIMING_NOW + timedelta(hours=1)
        _, assignment = self.make_timing_assignment(
            available_from=available_from,
            due_at=due_at,
        )
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMING_NOW):
            response = self.client.get(self.timing_url(assignment.pk))

        self.assertEqual(response.data["status"], TIMING_STATUS_NOT_STARTED)
        self.assertIsNone(response.data["availability_code"])
        self.assertEqual(
            parse_datetime(response.data["available_from"]),
            available_from,
        )
        self.assertEqual(parse_datetime(response.data["due_at"]), due_at)
        self.assertEqual(
            parse_datetime(response.data["effective_cutoff"]),
            due_at,
        )

    def test_status_reports_before_opening_and_exact_opening_boundaries(self):
        _, assignment = self.make_timing_assignment(available_from=TIMING_NOW)
        self.authenticate()

        with patch(
            "assessments.services.timezone.now",
            return_value=TIMING_NOW - timedelta(microseconds=1),
        ):
            before = self.client.get(self.timing_url(assignment.pk))
        with patch("assessments.services.timezone.now", return_value=TIMING_NOW):
            exact = self.client.get(self.timing_url(assignment.pk))

        self.assertEqual(before.data["status"], TIMING_STATUS_NOT_STARTED)
        self.assertEqual(
            before.data["availability_code"],
            ASSIGNMENT_NOT_OPEN_CODE,
        )
        self.assertEqual(exact.data["status"], TIMING_STATUS_NOT_STARTED)
        self.assertIsNone(exact.data["availability_code"])

    def test_status_marks_the_exact_assignment_deadline_expired(self):
        _, assignment = self.make_timing_assignment(due_at=TIMING_NOW)
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMING_NOW):
            response = self.client.get(self.timing_url(assignment.pk))

        self.assertEqual(response.data["status"], TIMING_STATUS_EXPIRED)
        self.assertEqual(
            response.data["availability_code"],
            ASSIGNMENT_DEADLINE_PASSED_CODE,
        )

    def test_active_status_uses_the_earliest_effective_cutoff(self):
        cases = (
            (
                TIMING_NOW + timedelta(minutes=10),
                TIMING_NOW + timedelta(minutes=20),
            ),
            (
                TIMING_NOW + timedelta(minutes=30),
                TIMING_NOW + timedelta(minutes=20),
            ),
        )
        self.authenticate()

        for due_at, expires_at in cases:
            with self.subTest(due_at=due_at, expires_at=expires_at):
                _, assignment = self.make_timing_assignment(
                    due_at=due_at,
                    started_at=TIMING_NOW - timedelta(minutes=1),
                    expires_at=expires_at,
                )
                with patch(
                    "assessments.services.timezone.now",
                    return_value=TIMING_NOW,
                ):
                    response = self.client.get(self.timing_url(assignment.pk))

                self.assertEqual(response.data["status"], TIMING_STATUS_ACTIVE)
                self.assertEqual(
                    parse_datetime(response.data["effective_cutoff"]),
                    min(due_at, expires_at),
                )

    def test_status_marks_the_exact_duration_expiry_expired(self):
        _, assignment = self.make_timing_assignment(
            started_at=TIMING_NOW - timedelta(minutes=20),
            expires_at=TIMING_NOW,
        )
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMING_NOW):
            response = self.client.get(self.timing_url(assignment.pk))

        self.assertEqual(response.data["status"], TIMING_STATUS_EXPIRED)
        self.assertIsNone(response.data["availability_code"])

    def test_submitted_status_precedes_schedule_and_lifecycle_blocks(self):
        assessment, assignment = self.make_timing_assignment(
            due_at=TIMING_NOW - timedelta(minutes=1),
        )
        Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=1,
            total_points=1,
        )
        Assessment.objects.filter(pk=assessment.pk).update(
            status=Assessment.Status.ARCHIVED,
        )
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMING_NOW):
            response = self.client.get(self.timing_url(assignment.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], TIMING_STATUS_SUBMITTED)
        self.assertIsNone(response.data["availability_code"])

    def test_non_published_unsubmitted_assignment_is_safely_unavailable(self):
        for assessment_status in (
            Assessment.Status.DRAFT,
            Assessment.Status.CLOSED,
            Assessment.Status.ARCHIVED,
        ):
            with self.subTest(assessment_status=assessment_status):
                _, assignment = self.make_timing_assignment(
                    assessment_status=assessment_status,
                )
                self.authenticate()
                responses = (
                    self.client.get(self.timing_url(assignment.pk)),
                    self.client.post(
                        self.start_url(assignment.pk),
                        {},
                        format="json",
                    ),
                )
                for response in responses:
                    self.assert_error(
                        response,
                        status_code=status.HTTP_404_NOT_FOUND,
                        code="assignment.not_found",
                        detail="This assignment is unavailable.",
                    )

    def test_untimed_start_uses_the_exact_safe_error(self):
        _, assignment = self.make_timing_assignment(duration_minutes=None)
        self.authenticate()

        response = self.client.post(
            self.start_url(assignment.pk),
            {},
            format="json",
        )

        self.assert_error(
            response,
            status_code=status.HTTP_400_BAD_REQUEST,
            code=TIMED_ASSESSMENT_REQUIRED_CODE,
            detail=TIMED_ASSESSMENT_REQUIRED_MESSAGE,
        )

    def test_start_enforces_opening_with_the_exact_boundary_allowed(self):
        _, assignment = self.make_timing_assignment(available_from=TIMING_NOW)
        self.authenticate()

        with patch(
            "assessments.services.timezone.now",
            return_value=TIMING_NOW - timedelta(microseconds=1),
        ):
            before = self.client.post(
                self.start_url(assignment.pk),
                {},
                format="json",
            )
        with patch("assessments.services.timezone.now", return_value=TIMING_NOW):
            exact = self.client.post(
                self.start_url(assignment.pk),
                {},
                format="json",
            )

        self.assert_error(
            before,
            status_code=status.HTTP_403_FORBIDDEN,
            code=ASSIGNMENT_NOT_OPEN_CODE,
            detail=ASSIGNMENT_NOT_OPEN_MESSAGE,
        )
        self.assertEqual(exact.status_code, status.HTTP_200_OK)
        self.assertEqual(exact.data["status"], TIMING_STATUS_ACTIVE)

    def test_start_rejects_the_exact_assignment_deadline(self):
        _, assignment = self.make_timing_assignment(due_at=TIMING_NOW)
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMING_NOW):
            response = self.client.post(
                self.start_url(assignment.pk),
                {},
                format="json",
            )

        self.assert_error(
            response,
            status_code=status.HTTP_403_FORBIDDEN,
            code=ASSIGNMENT_DEADLINE_PASSED_CODE,
            detail=ASSIGNMENT_DEADLINE_PASSED_MESSAGE,
        )

    def test_existing_submission_precedes_start_schedule_errors(self):
        _, assignment = self.make_timing_assignment(
            due_at=TIMING_NOW - timedelta(minutes=1),
        )
        Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=1,
            total_points=1,
        )
        self.authenticate()

        response = self.client.post(
            self.start_url(assignment.pk),
            {},
            format="json",
        )

        self.assert_error(
            response,
            status_code=status.HTTP_409_CONFLICT,
            code="submission.already_submitted",
            detail="This assessment has already been submitted.",
        )

    def test_successful_start_returns_and_persists_authoritative_timing(self):
        _, assignment = self.make_timing_assignment()
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMING_NOW):
            response = self.client.post(
                self.start_url(assignment.pk),
                {},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(set(response.data), TIMING_RESPONSE_FIELDS)
        self.assertEqual(response.data["status"], TIMING_STATUS_ACTIVE)
        self.assertEqual(parse_datetime(response.data["started_at"]), TIMING_NOW)
        self.assertEqual(
            parse_datetime(response.data["expires_at"]),
            TIMING_NOW + timedelta(minutes=20),
        )
        self.assertEqual(
            parse_datetime(response.data["effective_cutoff"]),
            TIMING_NOW + timedelta(minutes=20),
        )
        self.assertEqual(parse_datetime(response.data["server_now"]), TIMING_NOW)
        assignment.refresh_from_db()
        self.assertEqual(assignment.started_at, TIMING_NOW)
        self.assertEqual(
            assignment.expires_at,
            TIMING_NOW + timedelta(minutes=20),
        )

    def test_repeated_start_preserves_the_original_timing_pair(self):
        _, assignment = self.make_timing_assignment()
        later = TIMING_NOW + timedelta(minutes=1)
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMING_NOW):
            first = self.client.post(
                self.start_url(assignment.pk),
                {},
                format="json",
            )
        with patch("assessments.services.timezone.now", return_value=later):
            repeated = self.client.post(
                self.start_url(assignment.pk),
                {},
                format="json",
            )

        self.assertEqual(repeated.status_code, status.HTTP_200_OK)
        self.assertEqual(repeated.data["started_at"], first.data["started_at"])
        self.assertEqual(repeated.data["expires_at"], first.data["expires_at"])
        self.assertEqual(parse_datetime(repeated.data["server_now"]), later)

    def test_start_rejects_client_controlled_timing_fields(self):
        _, assignment = self.make_timing_assignment()
        self.authenticate()

        payloads = (
            {"started_at": TIMING_NOW.isoformat()},
            {"expires_at": TIMING_NOW.isoformat()},
            {"server_now": TIMING_NOW.isoformat()},
        )
        for payload in payloads:
            with self.subTest(payload=payload):
                response = self.client.post(
                    self.start_url(assignment.pk),
                    payload,
                    format="json",
                )
                self.assert_error(
                    response,
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code=ASSIGNMENT_INVALID_CODE,
                    detail=ASSIGNMENT_INVALID_MESSAGE,
                )

        assignment.refresh_from_db()
        self.assertIsNone(assignment.started_at)
        self.assertIsNone(assignment.expires_at)

    def test_unexpected_start_service_errors_are_sanitized(self):
        _, assignment = self.make_timing_assignment()
        self.authenticate()

        with patch(
            "assessments.views.start_timed_assessment_assignment",
            side_effect=ValidationError(
                "private internal detail",
                code="assignment.private",
            ),
        ):
            response = self.client.post(
                self.start_url(assignment.pk),
                {},
                format="json",
            )

        self.assert_error(
            response,
            status_code=status.HTTP_400_BAD_REQUEST,
            code=ASSIGNMENT_INVALID_CODE,
            detail=ASSIGNMENT_INVALID_MESSAGE,
        )

    def test_timing_routes_expose_only_the_approved_methods(self):
        _, assignment = self.make_timing_assignment()
        self.authenticate()

        self.assertEqual(
            self.client.post(
                self.timing_url(assignment.pk),
                {},
                format="json",
            ).status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            self.client.get(self.start_url(assignment.pk)).status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
