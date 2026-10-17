from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied
from django.db import connection, IntegrityError, transaction
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.test import APITestCase

from academics.models import Skill
from parent_portal.models import ParentReportRequest

from .models import Assessment, Question, QuestionSkill, StudentAnswer
from .models import StudentAssessmentAssignment, StudentAssessmentAttempt, Submission
from .services import compute_skill_breakdown, get_teacher_dashboard_summary
from .services import official_submission_for_assignment


class TeacherDashboardAnalyticsTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.users = {role: get_user_model().objects.create_user(username=f"analytics-{role}", role=role)
                     for role in ("TEACHER", "ADMIN", "STUDENT", "PARENT")}
        cls.teacher = cls.users["TEACHER"]
        cls.student = cls.users["STUDENT"]
        cls.other_teacher = get_user_model().objects.create_user(username="analytics-other", role="TEACHER")
        cls.url = reverse("assessments:dashboard-summary")

    def setUp(self):
        self.now = timezone.now()
        self.client.force_authenticate(self.teacher)

    def assignment(self, *, owner=None, status="PUBLISHED", mode="IMMEDIATE", title="Quiz", duration=None):
        assessment = Assessment.objects.create(
            created_by=owner or self.teacher, title=title, subject="Math", status=status,
            result_release_mode=mode, duration_minutes=duration,
        )
        assignment = StudentAssessmentAssignment.objects.create(assessment=assessment, student=self.student)
        attempt = StudentAssessmentAttempt.objects.create(assignment=assignment, attempt_number=1)
        return assignment, attempt

    def result(self, assignment, attempt, *, earned=3, total=5, status="SCORED", at=None):
        attempt.status = "COMPLETED"
        attempt.save(update_fields=("status",))
        submission = Submission.objects.create(assignment=assignment, attempt=attempt, status=status,
                                               earned_points=earned, total_points=total)
        Submission.objects.filter(pk=submission.pk).update(submitted_at=at or self.now)
        submission.submitted_at = at or self.now
        return submission

    def summary(self, *, events=False):
        with patch("assessments.services.timezone.now", return_value=self.now):
            response = self.client.get(self.url, {"include_activity_events": "1"} if events else {})
        self.assertEqual(response.status_code, 200)
        return response.data

    def decision(self, submission, *, status="APPROVED", at=None, reviewer=None, **kwargs):
        return ParentReportRequest.objects.create(
            parent=self.users["PARENT"], submission=submission, status=status,
            reviewed_at=(at or self.now) if status != "PENDING" else None,
            reviewed_by=(reviewer or self.teacher) if status != "PENDING" else None,
            **kwargs,
        )

    def test_activity_opt_in_preserves_default_contract_and_empty_shape(self):
        default = self.summary()
        expanded = self.summary(events=True)
        self.assertEqual(len(default), 14)
        self.assertNotIn("activity_events", default)
        self.assertEqual(set(expanded), set(default) | {"activity_events"})
        self.assertEqual(expanded["activity_events"], [])
        self.assertEqual({key: value for key, value in expanded.items() if key != "activity_events"}, default)

    def test_activity_opt_in_is_explicit_and_unambiguous(self):
        for query in ("include_activity_events=0", "include_activity_events=true", "include_activity_events=",
                      "include_activity_events=1&include_activity_events=1"):
            with self.subTest(query=query):
                self.assertEqual(self.client.get(f"{self.url}?{query}").status_code, 400)
        self.assertEqual(len(self.client.get(f"{self.url}?unrelated=1").data), 14)
        self.assertEqual(len(self.client.get(f"{self.url}?include_activity_events=1&unrelated=1").data), 15)

    def test_activity_uses_actual_event_times_and_minimal_metadata(self):
        assignment, attempt = self.assignment(status="ARCHIVED", title="Private result title")
        submission = self.result(assignment, attempt, status="RESULT_PUBLISHED", at=self.now - timedelta(days=3))
        reviewed = self.now - timedelta(days=1)
        report = self.decision(submission, at=reviewed, reviewer=self.users["ADMIN"])
        events = self.summary(events=True)["activity_events"]
        self.assertEqual([event["event_type"] for event in events], ["PARENT_REPORT_APPROVED", "SUBMISSION_RECEIVED"])
        self.assertEqual([parse_datetime(event["occurred_at"]) for event in events], [reviewed, submission.submitted_at])
        self.assertEqual(events[0], {
            "event_type": "PARENT_REPORT_APPROVED", "source_id": report.pk,
            "occurred_at": events[0]["occurred_at"], "assessment_id": assignment.assessment_id,
            "assessment_title": "Private result title", "submission_status": None,
        })
        self.assertEqual(events[1]["submission_status"], "RESULT_PUBLISHED")
        for event in events:
            self.assertEqual(set(event), {"event_type", "source_id", "occurred_at", "assessment_id", "assessment_title", "submission_status"})

    def test_activity_keeps_retake_receipts_and_legacy_preview_unchanged(self):
        assignment, first = self.assignment()
        original = self.result(assignment, first, earned=5, at=self.now - timedelta(days=1))
        second = StudentAssessmentAttempt.objects.create(assignment=assignment, attempt_number=2)
        retake = self.result(assignment, second, earned=1)
        self.assertEqual(official_submission_for_assignment(assignment).pk, original.pk)
        default = self.summary()
        data = self.summary(events=True)
        self.assertEqual(data["recent_activity"], default["recent_activity"])
        self.assertEqual([event["source_id"] for event in data["activity_events"]], [retake.pk, original.pk])
        self.assertTrue(all(event["event_type"] == "SUBMISSION_RECEIVED" for event in data["activity_events"]))

    def test_activity_decisions_exclude_pending_and_bound_both_sources_before_merge(self):
        decisions = []
        for index in range(8):
            assignment, attempt = self.assignment()
            submission = self.result(assignment, attempt, at=self.now - timedelta(days=2))
            report = self.decision(submission, status="REJECTED" if index % 2 else "APPROVED",
                                   at=self.now + timedelta(minutes=index))
            decisions.append(report)
        assignment, attempt = self.assignment()
        self.decision(self.result(assignment, attempt, at=self.now - timedelta(days=2)), status="PENDING")
        events = self.summary(events=True)["activity_events"]
        self.assertEqual(len(events), 5)
        self.assertEqual([event["source_id"] for event in events], [report.pk for report in reversed(decisions[-5:])])
        self.assertEqual({event["event_type"] for event in events}, {"PARENT_REPORT_APPROVED", "PARENT_REPORT_REJECTED"})

    def test_activity_timestamp_ties_use_composite_identity_and_documented_rank(self):
        submissions = []
        for state in ("APPROVED", "REJECTED"):
            assignment, attempt = self.assignment()
            submission = self.result(assignment, attempt)
            submissions.append(submission)
            self.decision(submission, pk=submission.pk, status=state)
        first, second = submissions
        events = self.summary(events=True)["activity_events"]
        self.assertEqual([(event["event_type"], event["source_id"]) for event in events], [
            ("PARENT_REPORT_REJECTED", second.pk), ("SUBMISSION_RECEIVED", second.pk),
            ("PARENT_REPORT_APPROVED", first.pk), ("SUBMISSION_RECEIVED", first.pk),
        ])

    def test_activity_ownership_is_applied_before_limit_and_admin_is_not_global(self):
        for owner in (self.teacher, self.users["ADMIN"], self.other_teacher):
            for index in range(6):
                assignment, attempt = self.assignment(owner=owner, title=owner.username)
                self.decision(self.result(assignment, attempt), reviewer=owner, at=self.now + timedelta(minutes=index))
        for owner in (self.teacher, self.users["ADMIN"]):
            self.client.force_authenticate(owner)
            events = self.summary(events=True)["activity_events"]
            self.assertEqual(len(events), 5)
            self.assertTrue(all(event["assessment_title"] == owner.username for event in events))
        for role in ("STUDENT", "PARENT"):
            self.client.force_authenticate(self.users[role])
            self.assertEqual(self.client.get(self.url, {"include_activity_events": "1"}).status_code, 403)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url, {"include_activity_events": "1"}).status_code, 401)

    def test_activity_rejects_missing_review_metadata_without_weakening_constraints(self):
        assignment, attempt = self.assignment()
        submission = self.result(assignment, attempt)
        for missing in ("reviewed_at", "reviewed_by"):
            values = {"reviewed_at": self.now, "reviewed_by": self.teacher, missing: None}
            with self.subTest(missing=missing), self.assertRaises(IntegrityError), transaction.atomic():
                ParentReportRequest.objects.create(parent=self.users["PARENT"], submission=submission,
                                                   status="APPROVED", **values)
        self.assertTrue(all(event["event_type"] == "SUBMISSION_RECEIVED" for event in self.summary(events=True)["activity_events"]))

    def test_activity_adds_one_projected_read_query_independent_of_record_count(self):
        assignment, attempt = self.assignment()
        self.decision(self.result(assignment, attempt, status="SUBMITTED"))
        with CaptureQueriesContext(connection) as default:
            self.summary()
        with CaptureQueriesContext(connection) as small:
            self.summary(events=True)
        self.assertEqual(len(small), len(default) + 1)
        for _ in range(8):
            assignment, attempt = self.assignment()
            self.decision(self.result(assignment, attempt, status="SUBMITTED"))
        with CaptureQueriesContext(connection) as large:
            data = self.summary(events=True)
        self.assertEqual(len(large), len(small))
        self.assertEqual(len(data["activity_events"]), 5)
        self.assertTrue(all(query["sql"].lstrip().upper().startswith("SELECT") for query in large))
        decision_sql = large.captured_queries[-1]["sql"]
        self.assertIn("LIMIT 5", decision_sql.upper())
        self.assertIn('"reviewed_at" IS NOT NULL', decision_sql)
        self.assertIn('"reviewed_by_id" IS NOT NULL', decision_sql)
        projection = decision_sql.split(" FROM ", 1)[0]
        for private in ("username", "first_name", "generated_content", "earned_points", "teacher_feedback"):
            self.assertNotIn(private, projection)

    def test_empty_exact_fourteen_field_contract(self):
        data = self.summary()
        self.assertEqual(set(data), {
            "assessments_total", "assessments_draft", "assessments_published", "assignments_total",
            "submissions_total", "recommendations_pending", "responses_needing_review",
            "parent_requests_pending", "grading_attention", "active_assessments",
            "performance_trend", "skill_performance", "recent_activity", "results_sampled",
        })
        self.assertEqual(data["results_sampled"], 0)
        for field in ("performance_trend", "skill_performance", "recent_activity"):
            self.assertEqual(data[field], [])

    def test_single_unreleased_result_is_sampled_without_trend(self):
        assignment, attempt = self.assignment(mode="MANUAL")
        submission = self.result(assignment, attempt)
        data = self.summary()
        self.assertEqual(data["results_sampled"], 1)
        self.assertEqual(data["performance_trend"], [])
        self.assertEqual(data["recent_activity"][0]["submission_id"], submission.pk)
        self.assertIsNone(assignment.assessment.results_released_at)

    def test_sampling_precedes_limit_and_uses_official_timestamp_ties(self):
        submissions = []
        for _ in range(23):
            assignment, attempt = self.assignment()
            submissions.append(self.result(assignment, attempt))
        # Newer ineligible and foreign records cannot displace owned valid results.
        for _ in range(21):
            assignment, attempt = self.assignment()
            self.result(assignment, attempt, status="SUBMITTED", at=self.now + timedelta(hours=1))
        other, attempt = self.assignment(owner=self.other_teacher)
        self.result(other, attempt, at=self.now + timedelta(days=1))
        data = self.summary()
        self.assertEqual(data["results_sampled"], 20)
        self.assertEqual([item["submission_id"] for item in data["performance_trend"]],
                         [item.pk for item in submissions[-20:]])
        self.assertEqual(len(data["recent_activity"]), 5)
        self.assertTrue(all(item["status"] == "SUBMITTED" for item in data["recent_activity"]))

    def test_chronological_trend_and_newest_activity_with_exact_item_keys(self):
        older, attempt = self.assignment(title="Older")
        first = self.result(older, attempt, at=self.now - timedelta(days=1))
        newer, attempt = self.assignment(title="Newer")
        second = self.result(newer, attempt, status="RESULT_PUBLISHED")
        data = self.summary()
        self.assertEqual([x["submission_id"] for x in data["performance_trend"]], [first.pk, second.pk])
        self.assertEqual([x["submission_id"] for x in data["recent_activity"]], [second.pk, first.pk])
        self.assertEqual(set(data["performance_trend"][0]), {
            "submission_id", "assignment_id", "assessment_id", "assessment_title", "submitted_at", "percentage",
        })
        self.assertEqual(set(data["recent_activity"][0]), {
            "submission_id", "assessment_id", "assessment_title", "submitted_at", "status",
        })
        self.assertEqual(parse_datetime(data["performance_trend"][0]["submitted_at"]), first.submitted_at)
        self.assertEqual(data["performance_trend"][0]["percentage"], 60)

    def test_official_retake_selection_and_ties_use_shared_authority(self):
        expected = []
        for first_score, second_score in ((2, 4), (4, 2), (3, 3)):
            assignment, first = self.assignment()
            self.result(assignment, first, earned=first_score)
            second = StudentAssessmentAttempt.objects.create(assignment=assignment, attempt_number=2)
            self.result(assignment, second, earned=second_score)
            expected.append(official_submission_for_assignment(assignment).pk)
        data = self.summary()
        self.assertEqual(data["results_sampled"], 3)
        self.assertCountEqual([x["submission_id"] for x in data["performance_trend"]], expected)
        self.assertEqual(len({x["assignment_id"] for x in data["performance_trend"]}), 3)

    def test_activity_timestamp_ties_keep_latest_five_real_submissions(self):
        records = []
        for state in ("SUBMITTED", "SCORED", "RESULT_PUBLISHED", "SUBMITTED", "SCORED", "SUBMITTED", "SCORED"):
            assignment, attempt = self.assignment()
            records.append(self.result(assignment, attempt, status=state))
        assignment, attempt = self.assignment()
        self.result(assignment, attempt, status="IN_PROGRESS", at=self.now + timedelta(days=1))
        self.assertEqual([item["submission_id"] for item in self.summary()["recent_activity"]],
                         [item.pk for item in reversed(records[-5:])])

    def test_closed_and_archived_scored_history_remains_teacher_visible(self):
        for state in ("CLOSED", "ARCHIVED"):
            assignment, attempt = self.assignment(status=state, mode="MANUAL")
            self.result(assignment, attempt)
        data = self.summary()
        self.assertEqual(data["results_sampled"], 2)
        self.assertEqual(len(data["performance_trend"]), 2)
        self.assertEqual(data["active_assessments"], [])

    def test_ready_active_and_pending_retake_are_not_scored_samples(self):
        for state in ("READY", "ACTIVE", "PENDING"):
            with self.subTest(state=state):
                assignment, first = self.assignment()
                self.result(assignment, first)
                second = StudentAssessmentAttempt.objects.create(assignment=assignment, attempt_number=2,
                    status="ACTIVE" if state == "ACTIVE" else "READY")
                if state == "PENDING":
                    self.result(assignment, second, status="SUBMITTED")
                self.assertEqual(self.summary()["results_sampled"], 0)

    def test_started_expired_retake_is_not_sampled_or_finalized(self):
        assignment, first = self.assignment(duration=10)
        self.result(assignment, first)
        second = StudentAssessmentAttempt.objects.create(
            assignment=assignment, attempt_number=2, status="ACTIVE",
            started_at=self.now - timedelta(minutes=20), expires_at=self.now - timedelta(minutes=10),
        )
        self.assertEqual(self.summary()["results_sampled"], 0)
        self.assertFalse(Submission.objects.filter(attempt=second).exists())

    def test_legacy_submission_does_not_create_attempt(self):
        assessment = Assessment.objects.create(created_by=self.teacher, title="Legacy", status="ARCHIVED")
        assignment = StudentAssessmentAssignment.objects.create(assessment=assessment, student=self.student)
        Submission.objects.create(assignment=assignment, status="SCORED", earned_points=1, total_points=1)
        self.assertEqual(self.summary()["results_sampled"], 1)
        self.assertFalse(assignment.attempts.exists())

    def test_invalid_and_pending_results_fail_closed(self):
        for earned, total, state in ((6, 5, "SCORED"), (0, 0, "SCORED"), (0, 5, "SUBMITTED"), (0, 5, "IN_PROGRESS")):
            assignment, attempt = self.assignment()
            self.result(assignment, attempt, earned=earned, total=total, status=state)
        self.assertEqual(self.summary()["results_sampled"], 0)
        self.assertEqual(self.summary()["skill_performance"], [])

    def test_noncompleted_attempt_cannot_contribute_scored_result(self):
        assignment, attempt = self.assignment()
        self.result(assignment, attempt)
        attempt.status = "ACTIVE"
        attempt.save(update_fields=("status",))
        self.assertEqual(self.summary()["results_sampled"], 0)

    def malformed_answer(self, assignment, submission, skill):
        question = Question.objects.create(assessment=assignment.assessment, prompt="Historical", points=5, position=1)
        QuestionSkill.objects.create(question=question, skill=skill)
        return StudentAnswer.objects.create(submission=submission, question=question, points_awarded=6,
                                          is_correct=False, text_response="Historical response")

    def test_excess_answer_award_excludes_otherwise_valid_official_submission_read_only(self):
        assignment, attempt = self.assignment()
        submission = self.result(assignment, attempt, earned=3, total=5)
        skill = Skill.objects.create(name="Historical skill")
        answer = self.malformed_answer(assignment, submission, skill)
        # Shared scoring is unchanged; analytics eligibility handles corruption.
        self.assertEqual(compute_skill_breakdown(submission)[0].earned, 6)
        with CaptureQueriesContext(connection) as captured:
            data = self.summary()
        self.assertEqual(data["results_sampled"], 0)
        self.assertEqual(data["skill_performance"], [])
        self.assertEqual(data["performance_trend"], [])
        self.assertFalse(any(item["sql"].lstrip().upper().startswith(("INSERT", "UPDATE", "DELETE")) for item in captured))
        answer.refresh_from_db()
        submission.refresh_from_db()
        self.assertEqual(answer.points_awarded, 6)
        self.assertEqual((submission.earned_points, submission.total_points), (3, 5))

    def test_newer_invalid_answers_cannot_displace_valid_sample(self):
        skill = Skill.objects.create(name="Sample skill")
        valid_results = []
        for _ in range(2):
            assignment, attempt = self.assignment()
            submission = self.result(assignment, attempt)
            answer = self.malformed_answer(assignment, submission, skill)
            answer.points_awarded = 3
            answer.save(update_fields=("points_awarded",))
            valid_results.append(submission)
        for _ in range(21):
            assignment, attempt = self.assignment()
            submission = self.result(assignment, attempt, at=self.now + timedelta(hours=1))
            self.malformed_answer(assignment, submission, skill)
        data = self.summary()
        self.assertEqual(data["results_sampled"], 2)
        self.assertEqual([item["submission_id"] for item in data["performance_trend"]],
                         [submission.pk for submission in valid_results])
        self.assertEqual((data["skill_performance"][0]["earned"], data["skill_performance"][0]["possible"]), (6, 10))
        for item in data["skill_performance"]:
            self.assertLessEqual(item["earned"], item["possible"])
            self.assertLessEqual(item["percentage"], 100)

    def test_invalid_official_answers_do_not_promote_nonofficial_retake(self):
        assignment, first = self.assignment()
        self.result(assignment, first, earned=3)
        second = StudentAssessmentAttempt.objects.create(assignment=assignment, attempt_number=2)
        official = self.result(assignment, second, earned=4)
        self.malformed_answer(assignment, official, Skill.objects.create(name="Retake skill"))
        self.assertEqual(official_submission_for_assignment(assignment).pk, official.pk)
        self.assertEqual(self.summary()["results_sampled"], 0)
        self.assertEqual(official_submission_for_assignment(assignment).pk, official.pk)

    def test_loaded_breakdown_revalidation_rejects_corruption_after_selection(self):
        assignment, attempt = self.assignment()
        submission = self.result(assignment, attempt)
        answer = self.malformed_answer(assignment, submission, Skill.objects.create(name="Race skill"))
        answer.points_awarded = 3
        answer.save(update_fields=("points_awarded",))

        def changed_loaded_answer(selected, *, questions):
            # Simulate a changed award observed by prefetch after the SQL guard.
            selected.answers.all()[0].points_awarded = 6
            return compute_skill_breakdown(selected, questions=questions)

        with patch("assessments.services.compute_skill_breakdown", side_effect=changed_loaded_answer):
            data = self.summary()
        self.assertEqual(data["results_sampled"], 0)
        self.assertEqual(data["skill_performance"], [])
        answer.refresh_from_db()
        self.assertEqual(answer.points_awarded, 3)

    def test_skill_aggregation_uses_same_sample_active_tags_and_shared_levels(self):
        shared = Skill.objects.create(name="Shared")
        second = Skill.objects.create(name="Second")
        inactive = Skill.objects.create(name="Inactive", is_active=False)
        for index in range(21):
            assignment, attempt = self.assignment()
            submission = self.result(assignment, attempt, earned=0 if index == 0 else 3)
            question = Question.objects.create(assessment=assignment.assessment, prompt="PRIVATE PROMPT", points=5, position=1)
            for skill in (shared, second, inactive):
                QuestionSkill.objects.create(question=question, skill=skill)
            StudentAnswer.objects.create(submission=submission, question=question, points_awarded=submission.earned_points,
                                        is_correct=False, text_response="PRIVATE RESPONSE", teacher_feedback="PRIVATE FEEDBACK")
            self.assertEqual(compute_skill_breakdown(submission)[0].possible, 5)
        data = self.summary()
        self.assertEqual(data["results_sampled"], 20)
        self.assertEqual([item["skill_name"] for item in data["skill_performance"]], ["Second", "Shared"])
        for item in data["skill_performance"]:
            self.assertEqual(set(item), {"skill_id", "skill_name", "earned", "possible", "percentage", "level"})
            self.assertEqual((item["earned"], item["possible"], item["percentage"], item["level"]), (60, 100, 60, "Developing"))
        for private in ("PRIVATE PROMPT", "PRIVATE RESPONSE", "PRIVATE FEEDBACK", "Inactive"):
            self.assertNotIn(private, str(data))

    def test_skill_preview_limit_and_deterministic_point_ranking(self):
        assignment, attempt = self.assignment()
        submission = self.result(assignment, attempt, total=6)
        question = Question.objects.create(assessment=assignment.assessment, prompt="Q", points=5, position=1)
        StudentAnswer.objects.create(submission=submission, question=question, is_correct=False,
                                    points_awarded=3, text_response="Test response")
        for index in range(22):
            skill = Skill.objects.create(name=f"Skill {index:02}")
            QuestionSkill.objects.create(question=question, skill=skill)
        small = Question.objects.create(assessment=assignment.assessment, prompt="Q2", points=1, position=2)
        QuestionSkill.objects.create(question=small, skill=Skill.objects.create(name="A smaller contribution"))
        data = self.summary()["skill_performance"]
        self.assertEqual(len(data), 20)
        self.assertEqual([x["skill_name"] for x in data], [f"Skill {index:02}" for index in range(20)])

    def test_owner_isolation_admin_and_permission_denials(self):
        for owner in (self.teacher, self.other_teacher, self.users["ADMIN"]):
            assignment, attempt = self.assignment(owner=owner, title=owner.username)
            self.result(assignment, attempt)
        for role in ("TEACHER", "ADMIN"):
            self.client.force_authenticate(self.users[role])
            data = self.summary()
            self.assertEqual(data["results_sampled"], 1)
            self.assertEqual(data["recent_activity"][0]["assessment_title"], self.users[role].username)
        for role in ("STUDENT", "PARENT"):
            self.client.force_authenticate(self.users[role])
            self.assertEqual(self.client.get(self.url).status_code, 403)
            with self.assertRaises(PermissionDenied):
                get_teacher_dashboard_summary(self.users[role])
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)

    def test_read_only_and_query_count_does_not_grow_per_result(self):
        skill = Skill.objects.create(name="Query count skill")

        def populated_result(points=3):
            assignment, attempt = self.assignment()
            submission = self.result(assignment, attempt)
            question = Question.objects.create(assessment=assignment.assessment, prompt="Q", position=1, points=5)
            QuestionSkill.objects.create(question=question, skill=skill)
            StudentAnswer.objects.create(submission=submission, question=question, points_awarded=points,
                                        is_correct=False, text_response="Test response")

        populated_result()
        with CaptureQueriesContext(connection) as small:
            self.summary()
        for _ in range(5):
            populated_result()
            populated_result(points=6)
        with CaptureQueriesContext(connection) as large:
            data = self.summary()
        self.assertEqual(data["results_sampled"], 6)
        self.assertEqual(len(small), len(large))
        self.assertLessEqual(len(large), 13)
        self.assertFalse(any(item["sql"].lstrip().upper().startswith(("INSERT", "UPDATE", "DELETE")) for item in large))
