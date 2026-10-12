from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.test import APITestCase

from academics.models import Skill

from .models import Assessment, Question, QuestionSkill, StudentAnswer
from .models import StudentAssessmentAssignment, StudentAssessmentAttempt, Submission
from .services import compute_skill_breakdown, get_student_dashboard_summary
from .services import official_submission_for_assignment


class StudentDashboardSummaryTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.users = {
            role: user_model.objects.create_user(username=f"dashboard-{role}", role=role)
            for role in ("STUDENT", "TEACHER", "ADMIN", "PARENT")
        }
        cls.student = cls.users["STUDENT"]
        cls.teacher = cls.users["TEACHER"]
        cls.other_student = user_model.objects.create_user(username="dashboard-other", role="STUDENT")
        cls.url = reverse("assessments:student-dashboard-summary")

    def setUp(self):
        self.now = timezone.now()
        self.client.force_authenticate(self.student)

    def assignment(self, title="Quiz", *, student=None, status="PUBLISHED",
                   duration=None, mode="IMMEDIATE", available_from=None,
                   due_at=None, attempt_status="READY", started_at=None, expires_at=None):
        assessment = Assessment.objects.create(
            created_by=self.teacher, title=title, subject="Math", status=status,
            duration_minutes=duration, result_release_mode=mode,
        )
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment, student=student or self.student,
            available_from=available_from, due_at=due_at,
            started_at=started_at, expires_at=expires_at,
        )
        attempt = StudentAssessmentAttempt.objects.create(
            assignment=assignment, attempt_number=1, status=attempt_status,
            started_at=started_at, expires_at=expires_at,
        )
        return assignment, attempt

    def score(self, assignment, attempt, earned=1, total=2, *, at=None, skills=()):
        attempt.status = "COMPLETED"
        attempt.save(update_fields=("status",))
        submission = Submission.objects.create(
            assignment=assignment, attempt=attempt, status="SCORED",
            earned_points=earned, total_points=total,
        )
        if at is not None:
            Submission.objects.filter(pk=submission.pk).update(submitted_at=at)
            submission.submitted_at = at
        if skills:
            question = Question.objects.create(
                assessment=assignment.assessment, prompt="PRIVATE QUESTION", position=1, points=total,
            )
            for skill in skills:
                QuestionSkill.objects.create(question=question, skill=skill)
            StudentAnswer.objects.create(
                submission=submission, question=question, points_awarded=earned,
                is_correct=earned == total,
                teacher_feedback="PRIVATE FEEDBACK", text_response="PRIVATE ANSWER",
            )
        return submission

    def summary(self):
        with patch("assessments.services.timezone.now", return_value=self.now):
            response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        return response.data

    def test_permissions(self):
        for role in ("TEACHER", "ADMIN", "PARENT"):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                self.assertEqual(self.client.get(self.url).status_code, 403)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(self.url).status_code, 200)

    def test_empty_exact_contract(self):
        data = self.summary()
        self.assertEqual(set(data), {
            "server_now", "assignments_total", "submitted_total", "not_submitted_total",
            "next_assessment", "upcoming_assessments", "recent_results",
            "performance_trend", "skill_progress", "results_sampled",
        })
        self.assertEqual(data["assignments_total"], 0)
        self.assertEqual(data["submitted_total"], 0)
        self.assertEqual(data["not_submitted_total"], 0)
        self.assertIsNone(data["next_assessment"])
        for field in ("upcoming_assessments", "recent_results", "performance_trend", "skill_progress"):
            self.assertEqual(data[field], [])

    def test_ownership_and_no_sensitive_fields(self):
        own, attempt = self.assignment("My quiz")
        other, other_attempt = self.assignment("OTHER PRIVATE TITLE", student=self.other_student)
        skill = Skill.objects.create(name="Addition")
        self.score(own, attempt, skills=(skill,))
        self.score(other, other_attempt)
        data = self.summary()
        self.assertEqual(data["assignments_total"], 1)
        self.assertEqual(data["submitted_total"], 1)
        self.assertEqual(set(data["recent_results"][0]), {
            "submission_id", "assignment_id", "assessment_id", "assessment_title",
            "submitted_at", "earned_points", "total_points", "percentage",
        })
        self.assertEqual(data["recent_results"][0]["assignment_id"], own.pk)
        for secret in ("PRIVATE QUESTION", "PRIVATE FEEDBACK", "PRIVATE ANSWER", "OTHER PRIVATE TITLE"):
            self.assertNotIn(secret, str(data))

    def test_next_prioritizes_in_progress_over_ready(self):
        self.assignment("Ready", due_at=self.now + timedelta(minutes=5))
        active, _ = self.assignment(
            "Continue", duration=30, attempt_status="ACTIVE",
            started_at=self.now - timedelta(minutes=1), expires_at=self.now + timedelta(minutes=29),
        )
        data = self.summary()["next_assessment"]
        self.assertEqual(data["assignment_id"], active.pk)
        self.assertEqual(data["action"], "CONTINUE")
        self.assertEqual(set(data), {
            "assignment_id", "assessment_id", "assessment_title", "attempt_number", "action",
            "duration_minutes", "available_from", "due_at", "effective_cutoff",
        })

    def test_next_ready_uses_cutoff_then_assignment_order(self):
        first, _ = self.assignment("First", due_at=self.now + timedelta(hours=1))
        self.assignment("Second", due_at=first.due_at)
        self.assignment("Unscheduled")
        next_item = self.summary()["next_assessment"]
        self.assertEqual(next_item["assignment_id"], first.pk)
        self.assertEqual(next_item["action"], "START")

    def test_upcoming_uses_server_time_and_deterministic_bounds(self):
        assignments = []
        for index in range(7):
            assignment, _ = self.assignment(
                str(index), available_from=self.now + timedelta(days=1),
                due_at=self.now + timedelta(days=2),
            )
            assignments.append(assignment.pk)
        self.assignment("Closed future", status="CLOSED", available_from=self.now + timedelta(hours=1))
        data = self.summary()
        self.assertIsNone(data["next_assessment"])
        self.assertEqual([item["assignment_id"] for item in data["upcoming_assessments"]], assignments[:5])
        self.assertTrue(all(item["action"] == "UPCOMING" for item in data["upcoming_assessments"]))

    def test_open_boundary_is_inclusive_and_due_boundary_exclusive(self):
        open_assignment, _ = self.assignment(available_from=self.now)
        self.assignment("Due", due_at=self.now)
        self.assertEqual(self.summary()["next_assessment"]["assignment_id"], open_assignment.pk)

    def test_unstarted_expired_cancelled_and_closed_are_not_actionable(self):
        self.assignment("Unstarted expired", duration=5, due_at=self.now)
        self.assignment("Cancelled", attempt_status="CANCELLED")
        self.assignment("Closed", status="CLOSED")
        self.assignment("Archived", status="ARCHIVED")
        self.assertIsNone(self.summary()["next_assessment"])

    def test_started_expired_prioritizes_reconciliation_and_does_not_mutate(self):
        assignment, attempt = self.assignment(
            duration=30, attempt_status="ACTIVE", due_at=self.now,
            started_at=self.now - timedelta(minutes=10), expires_at=self.now + timedelta(minutes=20),
        )
        self.assignment("Other active", duration=30, attempt_status="ACTIVE",
                        started_at=self.now - timedelta(minutes=1), expires_at=self.now + timedelta(minutes=29))
        with CaptureQueriesContext(connection) as captured:
            data = self.summary()
        self.assertEqual(data["next_assessment"]["action"], "FINALIZE_EXPIRED")
        self.assertEqual(data["next_assessment"]["assignment_id"], assignment.pk)
        self.assertEqual(parse_datetime(data["next_assessment"]["effective_cutoff"]), self.now)
        attempt.refresh_from_db()
        self.assertEqual(attempt.status, "ACTIVE")
        self.assertEqual(Submission.objects.count(), 0)
        self.assertFalse(any(query["sql"].lstrip().upper().startswith(("INSERT", "UPDATE", "DELETE")) for query in captured))

    def test_retake_active_and_expired_unfinalized_hide_all_result_panels(self):
        assignment, attempt = self.assignment(duration=10)
        self.score(assignment, attempt, 9, 10)
        retake = StudentAssessmentAttempt.objects.create(
            assignment=assignment, attempt_number=2, status="ACTIVE",
            started_at=self.now - timedelta(minutes=5), expires_at=self.now + timedelta(minutes=5),
        )
        for expired in (False, True):
            with self.subTest(expired=expired):
                if expired:
                    retake.started_at = self.now - timedelta(minutes=20)
                    retake.expires_at = self.now - timedelta(minutes=10)
                    retake.save(update_fields=("started_at", "expires_at"))
                data = self.summary()
                self.assertEqual(data["next_assessment"]["attempt_number"], 2)
                self.assertEqual(data["next_assessment"]["action"], "FINALIZE_EXPIRED" if expired else "CONTINUE")
                for field in ("recent_results", "performance_trend", "skill_progress"):
                    self.assertEqual(data[field], [])
                self.assertEqual(data["results_sampled"], 0)

    def test_ready_retake_hides_results_without_starting(self):
        assignment, attempt = self.assignment()
        self.score(assignment, attempt)
        retake = StudentAssessmentAttempt.objects.create(assignment=assignment, attempt_number=2)
        data = self.summary()
        self.assertEqual(data["next_assessment"]["action"], "START")
        self.assertEqual(data["submitted_total"], 0)
        self.assertEqual(data["recent_results"], [])
        retake.refresh_from_db()
        self.assertIsNone(retake.started_at)

    def test_pending_grading_suppresses_previous_official_result(self):
        assignment, attempt = self.assignment()
        self.score(assignment, attempt)
        retake = StudentAssessmentAttempt.objects.create(assignment=assignment, attempt_number=2, status="COMPLETED")
        Submission.objects.create(assignment=assignment, attempt=retake, status="SUBMITTED", earned_points=0, total_points=2)
        data = self.summary()
        self.assertEqual(data["submitted_total"], 1)
        self.assertIsNone(data["next_assessment"])
        self.assertEqual(data["recent_results"], [])

    def test_manual_release_and_archived_history(self):
        assignment, attempt = self.assignment(mode="MANUAL", status="CLOSED")
        self.score(assignment, attempt)
        self.assertEqual(self.summary()["recent_results"], [])
        Assessment.objects.filter(pk=assignment.assessment_id).update(results_released_at=self.now, status="ARCHIVED")
        self.assertEqual(len(self.summary()["recent_results"]), 1)
        self.assertIsNone(self.summary()["next_assessment"])

    def test_official_exact_percentage_points_and_attempt_ties(self):
        for first_score, second_score, expected_attempt in (
            ((1, 3), (34, 100), 2), ((1, 2), (2, 4), 2), ((2, 4), (2, 4), 1), ((9, 10), (7, 10), 1),
        ):
            with self.subTest(first_score=first_score, second_score=second_score):
                assignment, attempt = self.assignment()
                self.score(assignment, attempt, *first_score)
                retake = StudentAssessmentAttempt.objects.create(assignment=assignment, attempt_number=2, status="COMPLETED")
                self.score(assignment, retake, *second_score)
                row = next(item for item in self.summary()["recent_results"] if item["assignment_id"] == assignment.pk)
                official = official_submission_for_assignment(assignment)
                self.assertEqual(row["submission_id"], official.pk)
                self.assertEqual(official.attempt.attempt_number, expected_attempt)

    def test_legacy_null_attempt_result_does_not_create_attempt(self):
        assignment, attempt = self.assignment()
        attempt.delete()
        Submission.objects.create(assignment=assignment, status="SCORED", earned_points=1, total_points=1)
        data = self.summary()
        self.assertEqual(data["results_sampled"], 1)
        self.assertEqual(StudentAssessmentAttempt.objects.count(), 0)

    def test_counts_preserve_existing_student_list_meaning(self):
        assignment, attempt = self.assignment(mode="MANUAL")
        self.score(assignment, attempt)
        self.assignment("Not submitted", status="CLOSED")
        listed = self.client.get(reverse("assessments:assigned-list")).data
        data = self.summary()
        self.assertEqual(data["assignments_total"], len(listed))
        self.assertEqual(data["submitted_total"], sum(item["is_submitted"] for item in listed))

    def test_skill_aggregation_uses_points_and_active_multiskill_tags(self):
        skill = Skill.objects.create(name="Addition")
        secondary = Skill.objects.create(name="Reasoning")
        inactive = Skill.objects.create(name="Inactive", is_active=False)
        first, attempt = self.assignment()
        scored = self.score(first, attempt, 1, 3, skills=(skill, secondary, inactive))
        second, attempt = self.assignment()
        self.score(second, attempt, 2, 2, skills=(skill,))
        own_breakdown = compute_skill_breakdown(scored)
        self.assertEqual({item.skill_id for item in own_breakdown}, {skill.pk, secondary.pk})
        skills = {item["skill_id"]: item for item in self.summary()["skill_progress"]}
        self.assertEqual(skills[skill.pk]["earned"], 3)
        self.assertEqual(skills[skill.pk]["possible"], 5)
        self.assertEqual(skills[skill.pk]["percentage"], 60)
        self.assertEqual(skills[secondary.pk]["percentage"], 33)
        self.assertNotIn(inactive.pk, skills)

    def test_single_result_has_no_fabricated_trend(self):
        assignment, attempt = self.assignment()
        self.score(assignment, attempt)
        self.assertEqual(self.summary()["performance_trend"], [])

    def test_visibility_filter_precedes_sample_limit_and_query_count_is_bounded(self):
        visible = []
        for index in range(25):
            assignment, attempt = self.assignment(str(index))
            visible.append(self.score(assignment, attempt, at=self.now - timedelta(days=25-index)).pk)
        for index in range(25):
            assignment, attempt = self.assignment(f"Withheld {index}", mode="MANUAL")
            self.score(assignment, attempt, at=self.now)
        with CaptureQueriesContext(connection) as captured:
            data = self.summary()
        self.assertEqual(data["assignments_total"], 50)
        self.assertEqual(data["results_sampled"], 20)
        self.assertEqual([item["submission_id"] for item in data["recent_results"]], list(reversed(visible))[:5])
        self.assertEqual([item["submission_id"] for item in data["performance_trend"]], visible[-20:])
        self.assertLessEqual(len(captured), 9)

    def test_skill_preview_is_bounded_and_uses_all_sample_results(self):
        skills = [Skill.objects.create(name=f"Skill {index:02d}") for index in range(23)]
        assignment, attempt = self.assignment()
        self.score(assignment, attempt, 1, 2, skills=skills)
        data = self.summary()
        self.assertEqual(len(data["skill_progress"]), 20)
        self.assertEqual([item["skill_name"] for item in data["skill_progress"]], [skill.name for skill in skills[:20]])

    def test_service_rejects_non_student_even_without_view(self):
        from django.core.exceptions import PermissionDenied
        with self.assertRaises(PermissionDenied):
            get_student_dashboard_summary(self.teacher)

    def test_explicit_unstarted_expired_attempt_is_not_restarted(self):
        self.assignment(attempt_status="EXPIRED")
        self.assertIsNone(self.summary()["next_assessment"])

    def test_never_started_expired_retake_allows_existing_official_result(self):
        assignment, attempt = self.assignment(duration=10, due_at=self.now)
        self.score(assignment, attempt)
        StudentAssessmentAttempt.objects.create(assignment=assignment, attempt_number=2, status="READY")
        data = self.summary()
        self.assertIsNone(data["next_assessment"])
        self.assertEqual(data["results_sampled"], 1)

    def test_already_finalized_expired_retake_does_not_request_finalization(self):
        assignment, attempt = self.assignment(duration=10)
        first = self.score(assignment, attempt, 2, 2)
        retake = StudentAssessmentAttempt.objects.create(
            assignment=assignment, attempt_number=2, status="COMPLETED",
            started_at=self.now - timedelta(minutes=20), expires_at=self.now - timedelta(minutes=10),
        )
        self.score(assignment, retake, 1, 2)
        data = self.summary()
        self.assertIsNone(data["next_assessment"])
        self.assertEqual(data["recent_results"][0]["submission_id"], first.pk)

    def test_malformed_score_candidates_fail_closed(self):
        assignment, attempt = self.assignment()
        valid = self.score(assignment, attempt, 1, 2)
        retake = StudentAssessmentAttempt.objects.create(assignment=assignment, attempt_number=2, status="COMPLETED")
        invalid = self.score(assignment, retake, 3, 2)
        self.assertEqual(self.summary()["recent_results"][0]["submission_id"], valid.pk)
        Submission.objects.filter(pk=valid.pk).update(total_points=0)
        self.assertEqual(self.summary()["recent_results"], [])
        self.assertEqual(Submission.objects.get(pk=invalid.pk).earned_points, 3)

    def test_skill_sample_excludes_older_results_and_has_constant_queries(self):
        skill = Skill.objects.create(name="Addition")
        for index in range(23):
            assignment, attempt = self.assignment()
            self.score(assignment, attempt, int(index >= 3), 1,
                       at=self.now - timedelta(days=23-index), skills=(skill,))
        with CaptureQueriesContext(connection) as captured:
            data = self.summary()
        self.assertEqual(data["results_sampled"], 20)
        self.assertEqual(data["skill_progress"][0]["earned"], 20)
        self.assertEqual(data["skill_progress"][0]["possible"], 20)
        self.assertEqual(data["skill_progress"][0]["percentage"], 100)
        self.assertLessEqual(len(captured), 9)

    def test_summary_http_methods_are_read_only(self):
        for method in (self.client.post, self.client.put, self.client.patch, self.client.delete):
            with self.subTest(method=method.__name__):
                self.assertEqual(method(self.url, {}, format="json").status_code, 405)

    def test_legacy_unsubmitted_assignment_is_read_only(self):
        assignment, attempt = self.assignment()
        attempt.delete()
        data = self.summary()
        self.assertEqual(data["next_assessment"]["assignment_id"], assignment.pk)
        self.assertEqual(data["next_assessment"]["action"], "START")
        self.assertEqual(StudentAssessmentAttempt.objects.count(), 0)

    def test_preloaded_selector_cannot_cross_assignment_boundary(self):
        assignment, _ = self.assignment()
        other, attempt = self.assignment(student=self.other_student)
        submission = self.score(other, attempt)
        self.assertIsNone(official_submission_for_assignment(assignment, submissions=[submission]))
