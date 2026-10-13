from datetime import timedelta
from dataclasses import asdict
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from academics.models import Skill, TeacherClassAssignment
from .models import Assessment, AssessmentClassAssignment, Question, QuestionSkill
from .models import StudentAnswer, StudentAssessmentAssignment, StudentAssessmentAttempt, Submission
from .services import compute_skill_breakdown, official_submission_for_assignment
from .test_class_assignments import ClassAssignmentFixtures


class ClassSkillPerformanceTests(ClassAssignmentFixtures, APITestCase):
    def setUp(self):
        self.make_data()
        self.now = timezone.now()
        clock = patch("assessments.services.timezone.localdate", return_value=self.today)
        clock.start()
        self.addCleanup(clock.stop)
        clock = patch("assessments.services.timezone.now", return_value=self.now)
        clock.start()
        self.addCleanup(clock.stop)
        self.context = self.make_context()
        self.question = Question.objects.create(assessment=self.assessment, prompt="Question", points=5, position=1)
        self.skill = Skill.objects.create(name="Arithmetic")
        QuestionSkill.objects.create(question=self.question, skill=self.skill)
        self.client.force_authenticate(self.teacher)
        self.list_url = reverse("assessments:class-analytics-contexts")
        self.url = reverse("assessments:class-skill-performance", args=[self.context.pk])

    def make_context(self, *, assessment=None, item=None, owner=None):
        return AssessmentClassAssignment.objects.create(
            assessment=assessment or self.assessment, teaching_class=item or self.item,
            assigned_by=owner or self.teacher, roster_reference_date=self.today,
        )

    def recipient(self, *, student=None, context=None, legacy=False):
        context = context or self.context
        return StudentAssessmentAssignment.objects.create(
            assessment=context.assessment, student=student or self.student,
            class_assignment=None if legacy else context,
        )

    def result(self, recipient, *, earned=3, total=5, number=1, status="SCORED", legacy=False):
        attempt = None if legacy else StudentAssessmentAttempt.objects.create(
            assignment=recipient, attempt_number=number, status="COMPLETED",
        )
        result = Submission.objects.create(
            assignment=recipient, attempt=attempt, earned_points=earned, total_points=total, status=status,
        )
        StudentAnswer.objects.create(
            submission=result, question=self.question, text_response="Saved answer",
            is_correct=bool(earned), points_awarded=earned,
        )
        return result

    def report(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response["Cache-Control"], "no-store")
        return response.data

    def contexts(self, **query):
        return self.client.get(self.list_url, {"teaching_class_id": self.item.pk, **query})

    def test_exact_empty_contract_and_historical_snapshots(self):
        data = self.report()
        self.assertEqual(set(data), {"as_of", "context", "assigned_recipients", "submitted_recipients",
            "eligible_scored_recipients", "has_eligible_results", "skill_performance"})
        self.assertEqual(set(data["context"]), {"id", "assessment", "teaching_class_id", "academic_year",
            "section", "grade_level", "subject", "roster_reference_date", "created_at"})
        self.assertEqual(data["skill_performance"], [])
        self.assertFalse(data["has_eligible_results"])
        self.assertEqual(data["assigned_recipients"], 0)
        self.item.section.name = "Renamed section"
        self.item.section.save()
        self.assertEqual(self.report()["context"]["section"]["name"], "Rizal")
        self.assertEqual(self.contexts().data["results"][0]["section"]["name"], "Rizal")

    def test_roles_and_unauthenticated_denied(self):
        self.client.force_authenticate(None)
        for url in (self.url, self.list_url):
            self.assertEqual(self.client.get(url).status_code, 401)
        for role in ("ADMIN", "STUDENT", "PARENT"):
            user = get_user_model().objects.create_user(username=role, role=role)
            self.client.force_authenticate(user)
            self.assertEqual(self.client.get(self.url).status_code, 403)
            self.assertEqual(self.contexts().status_code, 403)

    def test_inactive_teacher_denied_even_with_preloaded_authentication(self):
        get_user_model().objects.filter(pk=self.teacher.pk).update(is_active=False)
        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.assertEqual(self.contexts().status_code, 403)

    def test_cross_teacher_and_nonexistent_contexts_have_same_safe_404(self):
        TeacherClassAssignment.objects.create(teaching_class=self.item, teacher=self.other_teacher,
            role="CO_TEACHER", start_date=self.year.starts_on)
        self.client.force_authenticate(self.other_teacher)
        denied = self.client.get(self.url)
        missing = self.client.get(reverse("assessments:class-skill-performance", args=[999999]))
        self.assertEqual(denied.status_code, 404)
        self.assertEqual(denied.data, missing.data)
        self.assertEqual(self.contexts().data["results"], [])

    def test_cross_class_context_and_ownership_are_required(self):
        item = self.make_class("Foreign", teacher=self.other_teacher)
        context = self.make_context(item=item)
        url = reverse("assessments:class-skill-performance", args=[context.pk])
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.contexts(teaching_class_id=item.pk).status_code, 404)
        Assessment.objects.filter(pk=self.assessment.pk).update(created_by=self.other_teacher)
        self.assertEqual(self.client.get(self.url).status_code, 404)

    def test_revoked_expired_and_upcoming_staffing_deny_access(self):
        staffing = TeacherClassAssignment.objects.get(teaching_class=self.item)
        for values in ({"end_date": self.today - timedelta(days=1)},
                       {"start_date": self.today + timedelta(days=1)}):
            TeacherClassAssignment.objects.filter(pk=staffing.pk).update(**values)
            with self.subTest(values=values):
                self.assertEqual(self.client.get(self.url).status_code, 404)
                self.assertEqual(self.contexts().status_code, 404)
            TeacherClassAssignment.objects.filter(pk=staffing.pk).update(
                start_date=self.year.starts_on, end_date=None)
        staffing.delete()
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.contexts().status_code, 404)

    def test_inactive_class_references_and_outside_year_deny_access(self):
        for record in (self.item, self.year, self.grade, self.subject):
            type(record).objects.filter(pk=record.pk).update(is_active=False)
            self.assertEqual(self.client.get(self.url).status_code, 404)
            type(record).objects.filter(pk=record.pk).update(is_active=True)
        for day in (self.year.starts_on - timedelta(days=1), self.year.ends_on + timedelta(days=1)):
            with patch("assessments.services.timezone.localdate", return_value=day):
                self.assertEqual(self.client.get(self.url).status_code, 404)

    def test_published_closed_archived_access_and_draft_exclusion(self):
        for state in ("PUBLISHED", "CLOSED", "ARCHIVED"):
            Assessment.objects.filter(pk=self.assessment.pk).update(status=state)
            self.assertEqual(self.client.get(self.url).status_code, 200)
        Assessment.objects.filter(pk=self.assessment.pk).update(status="DRAFT")
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.contexts().data["results"], [])

    def test_transfers_do_not_reattribute_retained_recipients(self):
        recipient = self.recipient()
        self.result(recipient)
        self.enrollment.delete()
        self.assertEqual(self.report()["assigned_recipients"], 1)
        self.assertEqual(self.report()["eligible_scored_recipients"], 1)

    def test_legacy_null_provenance_is_not_attributed(self):
        self.result(self.recipient(legacy=True))
        self.assertEqual(self.report()["assigned_recipients"], 0)

    def test_different_contexts_and_assessments_are_not_combined(self):
        other = self.make_context(item=self.make_class("Second class"))
        self.recipient(context=other)
        assessment = Assessment.objects.create(created_by=self.teacher, title="Other assessment", status="PUBLISHED")
        context = self.make_context(assessment=assessment)
        self.recipient(context=context)
        self.assertEqual(self.report()["assigned_recipients"], 0)
        self.assertEqual(self.contexts().data["total"], 2)

    def test_unassignment_changes_retained_not_original_roster_count(self):
        recipient = self.recipient()
        self.assertEqual(self.report()["assigned_recipients"], 1)
        recipient.delete()
        self.assertEqual(self.report()["assigned_recipients"], 0)

    def test_valid_skills_equal_deterministic_breakdown(self):
        submission = self.result(self.recipient())
        data = self.report()
        self.assertEqual(data["skill_performance"], [asdict(item) for item in compute_skill_breakdown(submission)])
        self.assertEqual(data["submitted_recipients"], 1)
        self.assertEqual(data["eligible_scored_recipients"], 1)

    def test_multi_tag_points_are_not_divided_and_inactive_skills_excluded(self):
        second = Skill.objects.create(name="Second")
        inactive = Skill.objects.create(name="Inactive", is_active=False)
        for skill in (second, inactive):
            QuestionSkill.objects.create(question=self.question, skill=skill)
        self.result(self.recipient(), earned=5)
        skills = self.report()["skill_performance"]
        self.assertEqual(len(skills), 2)
        self.assertTrue(all(item["earned"] == 5 and item["possible"] == 5 for item in skills))

    def test_omitted_answer_contributes_zero_with_full_denominator(self):
        submission = self.result(self.recipient(), earned=0)
        submission.answers.all().delete()
        skill = self.report()["skill_performance"][0]
        self.assertEqual((skill["earned"], skill["possible"], skill["percentage"]), (0, 5, 0))

    def test_equal_point_questions_keep_denominator_without_answer_join_multiplication(self):
        second = Question.objects.create(assessment=self.assessment, prompt="Second", points=5, position=2)
        QuestionSkill.objects.create(question=second, skill=self.skill)
        self.result(self.recipient(), earned=5, total=10)  # The second answer is missing.
        student = get_user_model().objects.create_user(username="equal-points", role="STUDENT")
        submission = self.result(self.recipient(student=student), earned=5, total=10)
        StudentAnswer.objects.create(submission=submission, question=second, text_response="Second answer",
                                     points_awarded=5, is_correct=True)
        Submission.objects.filter(pk=submission.pk).update(earned_points=10)
        data = self.report()
        row = data["skill_performance"][0]
        self.assertEqual((row["earned"], row["possible"], row["percentage"]), (15, 20, 75))
        self.assertEqual((data["assigned_recipients"], data["submitted_recipients"], data["eligible_scored_recipients"]),
                         (2, 2, 2))
        from .services import _level_for
        self.assertEqual(row["level"], _level_for(75))

    def test_grouped_multi_tag_answers_do_not_double_count_skill_totals(self):
        second_skill = Skill.objects.create(name="Second skill")
        QuestionSkill.objects.create(question=self.question, skill=second_skill)
        second_question = Question.objects.create(assessment=self.assessment, prompt="Second", points=5, position=2)
        QuestionSkill.objects.create(question=second_question, skill=self.skill)
        self.result(self.recipient(), earned=3, total=10)
        student = get_user_model().objects.create_user(username="multi-tag-recipient", role="STUDENT")
        submission = self.result(self.recipient(student=student), earned=2, total=10)
        StudentAnswer.objects.create(submission=submission, question=second_question, text_response="Second answer",
                                     points_awarded=5, is_correct=True)
        Submission.objects.filter(pk=submission.pk).update(earned_points=7)
        rows = self.report()["skill_performance"]
        self.assertEqual({row["skill_id"]: (row["earned"], row["possible"]) for row in rows},
                         {self.skill.pk: (10, 20), second_skill.pk: (5, 10)})
        self.assertTrue(all(row["percentage"] == 50 for row in rows))

    def test_missing_and_zero_answers_preserve_every_active_skill(self):
        skills = [self.skill, Skill.objects.create(name="Reading"), Skill.objects.create(name="Writing")]
        questions = [self.question]
        for position, skill in enumerate(skills[1:], start=2):
            question = Question.objects.create(assessment=self.assessment, prompt=str(position), points=5, position=position)
            QuestionSkill.objects.create(question=question, skill=skill)
            questions.append(question)
        submission = self.result(self.recipient(), earned=0, total=15)
        StudentAnswer.objects.create(submission=submission, question=questions[1], text_response="Incorrect answer",
                                     points_awarded=0, is_correct=False)
        # The Writing answer is missing entirely, not a persisted zero row.
        rows = self.report()["skill_performance"]
        self.assertEqual([row["skill_id"] for row in rows], [skill.pk for skill in skills])
        self.assertTrue(all((row["earned"], row["possible"], row["percentage"], row["level"])
                            == (0, 5, 0, "Needs Improvement") for row in rows))

    def test_grouped_join_uses_only_eligible_official_context_submissions(self):
        self.result(self.recipient(), earned=3)
        users = {name: get_user_model().objects.create_user(username=f"grouped-{name}", role="STUDENT")
                 for name in ("pending", "malformed", "retake", "foreign", "legacy")}
        self.result(self.recipient(student=users["pending"]), earned=4, status="SUBMITTED")
        bad = self.result(self.recipient(student=users["malformed"]), earned=4)
        StudentAnswer.objects.filter(submission=bad).update(points_awarded=6)
        retake = self.recipient(student=users["retake"])
        self.result(retake, earned=2)
        self.result(retake, earned=4, number=2)
        foreign = self.make_context(item=self.make_class("Foreign context"))
        self.result(self.recipient(student=users["foreign"], context=foreign), earned=5)
        self.result(self.recipient(student=users["legacy"], legacy=True), earned=5)
        data = self.report()
        self.assertEqual((data["assigned_recipients"], data["submitted_recipients"], data["eligible_scored_recipients"]),
                         (4, 4, 2))
        row = data["skill_performance"][0]
        self.assertEqual((row["earned"], row["possible"], row["percentage"]), (7, 10, 70))

    def test_skill_sql_groups_filtered_answers_with_only_metadata_correlation(self):
        self.result(self.recipient())
        with CaptureQueriesContext(connection) as queries:
            self.report()
        reads = [query["sql"] for query in queries if 'FROM "assessments_questionskill"' in query["sql"]]
        self.assertEqual(len(reads), 1)
        sql = reads[0]
        self.assertIn('LEFT OUTER JOIN "assessments_studentanswer"', sql)
        self.assertIn('_eligible_answers."submission_id" IN', sql)
        self.assertIn('SUM(_eligible_answers."points_awarded")', sql)
        self.assertNotIn('FROM "assessments_studentanswer"', sql)
        self.assertNotIn('SUM(DISTINCT', sql)
        self.assertEqual(sql.rsplit("GROUP BY ", 1)[1].split(" ORDER BY ", 1)[0], "1, 2")

    def test_teacher_can_see_manual_unreleased_performance_without_releasing_it(self):
        Assessment.objects.filter(pk=self.assessment.pk).update(result_release_mode="MANUAL")
        self.result(self.recipient())
        self.assertEqual(self.report()["eligible_scored_recipients"], 1)
        self.assessment.refresh_from_db()
        self.assertIsNone(self.assessment.results_released_at)

    def test_retake_best_and_tie_selection_equal_authoritative_helper(self):
        for first, second in ((2, 4), (4, 2), (3, 3)):
            with self.subTest(first=first, second=second):
                user = get_user_model().objects.create_user(username=f"retake-{first}-{second}", role="STUDENT")
                recipient = self.recipient(student=user)
                self.result(recipient, earned=first)
                self.result(recipient, earned=second, number=2)
                official = official_submission_for_assignment(recipient)
                self.assertEqual(official.earned_points, max(first, second))
                if first == second:
                    self.assertEqual(official.attempt.attempt_number, 1)
        data = self.report()
        self.assertEqual(data["eligible_scored_recipients"], 3)
        self.assertEqual((data["skill_performance"][0]["earned"], data["skill_performance"][0]["possible"]), (11, 15))

    def test_foreign_attempt_link_cannot_fabricate_class_performance(self):
        recipient = self.recipient()
        submission = self.result(recipient, legacy=True)
        student = get_user_model().objects.create_user(username="foreign-attempt", role="STUDENT")
        foreign = self.recipient(student=student, legacy=True)
        attempt = StudentAssessmentAttempt.objects.create(
            assignment=foreign, attempt_number=1, status="COMPLETED",
        )
        Submission.objects.filter(pk=submission.pk).update(attempt=attempt)
        self.assertFalse(recipient.attempts.exists())
        data = self.report()
        self.assertEqual((data["assigned_recipients"], data["submitted_recipients"], data["eligible_scored_recipients"]),
                         (1, 1, 0))
        self.assertFalse(data["has_eligible_results"])
        self.assertEqual(data["skill_performance"], [])
        self.assertEqual(Submission.objects.get(pk=submission.pk).attempt_id, attempt.pk)

    def test_foreign_official_attempt_is_rejected_without_promoting_lower_retake(self):
        recipient = self.recipient()
        self.result(recipient, earned=2)
        malformed = self.result(recipient, earned=4, number=2)
        student = get_user_model().objects.create_user(username="foreign-retake", role="STUDENT")
        foreign = self.recipient(student=student, legacy=True)
        attempt = StudentAssessmentAttempt.objects.create(
            assignment=foreign, attempt_number=2, status="COMPLETED",
        )
        Submission.objects.filter(pk=malformed.pk).update(attempt=attempt)
        # The shared selectors rank this historical row first. Area 7A must
        # exclude the recipient, not replace that official row with Attempt 1.
        self.assertEqual(official_submission_for_assignment(recipient).pk, malformed.pk)
        data = self.report()
        self.assertEqual(data["eligible_scored_recipients"], 0)
        self.assertEqual(data["skill_performance"], [])

    def test_lower_ranked_foreign_attempt_does_not_displace_valid_official_result(self):
        recipient = self.recipient()
        valid = self.result(recipient, earned=4)
        malformed = self.result(recipient, earned=2, number=2)
        student = get_user_model().objects.create_user(username="foreign-lower", role="STUDENT")
        foreign = self.recipient(student=student, legacy=True)
        attempt = StudentAssessmentAttempt.objects.create(
            assignment=foreign, attempt_number=2, status="COMPLETED",
        )
        Submission.objects.filter(pk=malformed.pk).update(attempt=attempt)
        self.assertEqual(official_submission_for_assignment(recipient).pk, valid.pk)
        data = self.report()
        self.assertEqual(data["eligible_scored_recipients"], 1)
        self.assertEqual(data["skill_performance"][0]["earned"], 4)

    def test_concurrent_skill_deactivation_cannot_erase_earned_points(self):
        from django.db.models.query import QuerySet

        self.result(self.recipient())
        second = Skill.objects.create(name="Second active skill")
        QuestionSkill.objects.create(question=self.question, skill=second)
        original_fetch = QuerySet._fetch_all
        changed = False

        def deactivate_after_denominator_read(queryset):
            nonlocal changed
            original_fetch(queryset)
            # Reproduce the old gap: the denominator has been read, but a
            # separate earned-points read would now see an inactive skill.
            if not changed and queryset.model is QuestionSkill and "points" in queryset.query.annotations:
                changed = True
                Skill.objects.filter(pk=self.skill.pk).update(is_active=False)

        with patch.object(QuerySet, "_fetch_all", deactivate_after_denominator_read), CaptureQueriesContext(connection) as queries:
            data = self.report()
        self.assertTrue(changed)
        expected = {self.skill.pk: (3, 5, 60), second.pk: (3, 5, 60)}
        self.assertEqual({row["skill_id"]: (row["earned"], row["possible"], row["percentage"])
                          for row in data["skill_performance"]}, expected)
        skill_reads = [query["sql"] for query in queries
                       if query["sql"].lstrip().upper().startswith("SELECT")
                       and 'FROM "assessments_questionskill"' in query["sql"]]
        self.assertEqual(len(skill_reads), 1)
        self.assertIn('SUM(', skill_reads[0])
        self.assertEqual([row["skill_id"] for row in self.report()["skill_performance"]], [second.pk])

    def test_new_ready_or_active_retake_blocks_previous_official_result(self):
        recipient = self.recipient()
        self.result(recipient)
        current = StudentAssessmentAttempt.objects.create(assignment=recipient, attempt_number=2)
        for status in ("READY", "ACTIVE"):
            StudentAssessmentAttempt.objects.filter(pk=current.pk).update(status=status)
            self.assertEqual(self.report()["eligible_scored_recipients"], 0)

    def test_pending_grading_blocks_previous_official_result(self):
        recipient = self.recipient()
        self.result(recipient)
        self.result(recipient, number=2, status="SUBMITTED")
        data = self.report()
        self.assertEqual(data["submitted_recipients"], 1)
        self.assertEqual(data["eligible_scored_recipients"], 0)

    def test_submitted_cohort_without_scores_is_explicitly_empty(self):
        self.result(self.recipient(), status="SUBMITTED")
        data = self.report()
        self.assertEqual(data["submitted_recipients"], 1)
        self.assertFalse(data["has_eligible_results"])
        self.assertEqual(data["skill_performance"], [])

    def test_expired_unreconciled_retake_excluded_for_effective_deadline(self):
        recipient = self.recipient()
        self.result(recipient)
        Assessment.objects.filter(pk=self.assessment.pk).update(duration_minutes=15)
        StudentAssessmentAssignment.objects.filter(pk=recipient.pk).update(due_at=self.now - timedelta(seconds=1))
        StudentAssessmentAttempt.objects.create(assignment=recipient, attempt_number=2, status="ACTIVE",
            started_at=self.now - timedelta(minutes=5), expires_at=self.now + timedelta(minutes=10))
        self.assertEqual(self.report()["eligible_scored_recipients"], 0)
        self.assertEqual(Submission.objects.count(), 1)

    def test_expired_unreconciled_retake_excluded_for_timer(self):
        recipient = self.recipient()
        self.result(recipient)
        Assessment.objects.filter(pk=self.assessment.pk).update(duration_minutes=15)
        StudentAssessmentAttempt.objects.create(assignment=recipient, attempt_number=2, status="EXPIRED",
            started_at=self.now - timedelta(minutes=20), expires_at=self.now - timedelta(minutes=5))
        self.assertEqual(self.report()["eligible_scored_recipients"], 0)

    def test_cancelled_retake_and_ended_never_started_retake_do_not_hide_official_score(self):
        recipient = self.recipient()
        self.result(recipient)
        current = StudentAssessmentAttempt.objects.create(assignment=recipient, attempt_number=2, status="CANCELLED")
        self.assertEqual(self.report()["eligible_scored_recipients"], 1)
        StudentAssessmentAttempt.objects.filter(pk=current.pk).update(status="READY")
        StudentAssessmentAssignment.objects.filter(pk=recipient.pk).update(due_at=self.now - timedelta(seconds=1))
        self.assertEqual(self.report()["eligible_scored_recipients"], 1)

    def test_foreign_question_award_excludes_entire_result(self):
        submission = self.result(self.recipient())
        other = Assessment.objects.create(created_by=self.other_teacher, title="Private")
        question = Question.objects.create(assessment=other, prompt="Private", points=5, position=1)
        StudentAnswer.objects.filter(submission=submission).update(question=question)
        self.assertEqual(self.report()["eligible_scored_recipients"], 0)

    def test_authorization_rechecked_after_aggregation(self):
        self.result(self.recipient())
        from .services import _percentage_for

        def revoke(earned, possible):
            TeacherClassAssignment.objects.filter(teaching_class=self.item).delete()
            return _percentage_for(earned, possible)

        with patch("assessments.services._percentage_for", side_effect=revoke):
            self.assertEqual(self.client.get(self.url).status_code, 404)

    def test_changed_cohort_fails_closed(self):
        recipient = self.recipient()
        self.result(recipient)
        from .services import _percentage_for

        def add_recipient(earned, possible):
            student = get_user_model().objects.create_user(username="concurrent-recipient", role="STUDENT")
            self.recipient(student=student)
            return _percentage_for(earned, possible)

        with patch("assessments.services._percentage_for", side_effect=add_recipient):
            response = self.client.get(self.url)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["code"], "class_analytics.changed")

    def test_invalid_submission_totals_excluded(self):
        submission = self.result(self.recipient())
        for earned, total in ((6, 5), (3, 0), (3, 6), (4, 5)):
            Submission.objects.filter(pk=submission.pk).update(earned_points=earned, total_points=total)
            self.assertEqual(self.report()["eligible_scored_recipients"], 0)

    def test_invalid_awards_excluded_without_promoting_lower_retake(self):
        recipient = self.recipient()
        self.result(recipient, earned=2)
        official = self.result(recipient, earned=4, number=2)
        StudentAnswer.objects.filter(submission=official).update(points_awarded=6)
        self.assertEqual(self.report()["eligible_scored_recipients"], 0)
        self.assertEqual(official_submission_for_assignment(recipient).pk, official.pk)
        self.assertEqual(StudentAnswer.objects.get(submission=official).points_awarded, 6)

    def test_null_pending_awards_in_scored_historical_record_excluded(self):
        submission = self.result(self.recipient())
        StudentAnswer.objects.filter(submission=submission).update(points_awarded=None, is_correct=None)
        self.assertEqual(self.report()["eligible_scored_recipients"], 0)

    def test_legacy_official_result_does_not_create_attempts(self):
        self.result(self.recipient(), legacy=True)
        self.assertEqual(self.report()["eligible_scored_recipients"], 1)
        self.assertEqual(StudentAssessmentAttempt.objects.count(), 0)

    def test_more_than_twenty_recipients_are_fully_aggregated_with_constant_queries(self):
        self.result(self.recipient())
        with CaptureQueriesContext(connection) as first:
            self.report()
        for index in range(24):
            user = get_user_model().objects.create_user(username=f"cohort-{index}", role="STUDENT")
            self.result(self.recipient(student=user))
        with CaptureQueriesContext(connection) as larger:
            data = self.report()
        self.assertEqual(len(first), len(larger))
        self.assertLessEqual(len(larger), 12)
        self.assertEqual(data["eligible_scored_recipients"], 25)
        self.assertEqual((data["skill_performance"][0]["earned"], data["skill_performance"][0]["possible"]), (75, 125))

    def test_recipient_limit_fails_instead_of_truncating(self):
        self.recipient()
        student = get_user_model().objects.create_user(username="over-limit", role="STUDENT")
        self.recipient(student=student)
        with patch("assessments.services.CLASS_ANALYTICS_LIMIT", 1), \
             patch("assessments.services._dashboard_result_assignments") as eligibility, \
             CaptureQueriesContext(connection) as queries:
            response = self.client.get(self.url)
        self.assertEqual(response.status_code, 413)
        self.assertEqual(response.data["code"], "class_analytics.limit_exceeded")
        eligibility.assert_not_called()
        self.assertFalse(any('"assessments_submission"' in query["sql"] or '"assessments_studentanswer"' in query["sql"]
                             for query in queries))

    def test_more_than_two_thousand_questions_with_no_submissions_is_valid_empty_report(self):
        self.recipient()
        Question.objects.bulk_create([
            Question(assessment=self.assessment, prompt=f"Question {index}", points=1, position=index)
            for index in range(2, 2002)
        ])
        self.assertEqual(self.assessment.questions.count(), 2001)
        data = self.report()
        self.assertEqual(data["assigned_recipients"], 1)
        self.assertEqual(data["submitted_recipients"], 0)
        self.assertFalse(data["has_eligible_results"])
        self.assertEqual(data["skill_performance"], [])

    def test_more_than_two_thousand_skills_are_not_capped_or_truncated(self):
        skills = Skill.objects.bulk_create([Skill(name=f"Skill {index:04}") for index in range(2000)])
        QuestionSkill.objects.bulk_create([QuestionSkill(question=self.question, skill=skill) for skill in skills])
        self.result(self.recipient())
        data = self.report()
        self.assertEqual(len(data["skill_performance"]), 2001)
        self.assertTrue(all((row["earned"], row["possible"], row["percentage"]) == (3, 5, 60)
                            for row in data["skill_performance"]))

    def test_recipient_limit_allows_complete_cohort_at_boundary(self):
        self.result(self.recipient())
        student = get_user_model().objects.create_user(username="at-limit", role="STUDENT")
        self.result(self.recipient(student=student))
        with patch("assessments.services.CLASS_ANALYTICS_LIMIT", 2):
            data = self.report()
        self.assertEqual(data["assigned_recipients"], 2)
        self.assertEqual(data["eligible_scored_recipients"], 2)
        self.assertEqual((data["skill_performance"][0]["earned"], data["skill_performance"][0]["possible"]), (6, 10))

    def test_new_recipient_after_preflight_is_not_silently_omitted(self):
        from .services import _dashboard_result_assignments

        self.result(self.recipient())

        def add_before_eligibility(recipients, at):
            student = get_user_model().objects.create_user(username="after-preflight", role="STUDENT")
            self.recipient(student=student)
            return _dashboard_result_assignments(recipients, at)

        with patch("assessments.services._dashboard_result_assignments", side_effect=add_before_eligibility):
            response = self.client.get(self.url)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["code"], "class_analytics.changed")

    def test_gets_are_read_only_and_do_not_return_learner_identities_or_answers(self):
        self.result(self.recipient())
        with CaptureQueriesContext(connection) as queries:
            data = self.report()
            self.assertEqual(self.contexts().status_code, 200)
        self.assertTrue(all(query["sql"].lstrip().upper().startswith("SELECT") for query in queries))
        for private in (self.student.username, "Saved answer", "teacher_feedback", "selected_choice", "student_id"):
            self.assertNotIn(private, str(data))

    def test_context_pagination_defaults_bounds_and_empty_page(self):
        data = self.contexts().data
        self.assertEqual(set(data), {"as_of", "page", "page_size", "total", "results"})
        self.assertEqual((data["page"], data["page_size"], data["total"]), (1, 25, 1))
        self.assertEqual(self.contexts(page_size=50).status_code, 200)
        self.assertEqual(self.contexts(page=2).data["results"], [])

    def test_stable_context_pagination_order(self):
        for index in range(3):
            assessment = Assessment.objects.create(created_by=self.teacher, title=str(index), status="PUBLISHED")
            self.make_context(assessment=assessment)
        ids = list(AssessmentClassAssignment.objects.order_by("-created_at", "-pk").values_list("pk", flat=True))
        self.assertEqual([row["id"] for row in self.contexts(page_size=2).data["results"]], ids[:2])
        self.assertEqual([row["id"] for row in self.contexts(page=2, page_size=2).data["results"]], ids[2:])

    def test_malformed_duplicate_and_unsupported_queries_rejected(self):
        for suffix in ("", "?teaching_class_id=0", "?teaching_class_id=-1", "?teaching_class_id=true",
            "?teaching_class_id=9007199254740992", "?teaching_class_id=1&teaching_class_id=1",
            f"?teaching_class_id={self.item.pk}&page=0", f"?teaching_class_id={self.item.pk}&page_size=51",
            f"?teaching_class_id={self.item.pk}&page=1&page=2", f"?teaching_class_id={self.item.pk}&extra=1"):
            self.assertEqual(self.client.get(self.list_url + suffix).status_code, 400)
        self.assertEqual(self.client.get(self.url + "?extra=1").status_code, 400)
        self.assertEqual(self.contexts(teaching_class_id=999999).status_code, 404)

    def test_get_only_no_mutation_handlers(self):
        for method in ("post", "put", "patch", "delete", "head"):
            for url in (self.url, self.list_url):
                self.assertEqual(getattr(self.client, method)(url).status_code, 405)

    def test_real_aggregation_queries_compile_for_postgresql_without_connecting(self):
        from django.db import connections
        from django.db.backends.postgresql.base import DatabaseWrapper
        from django.db.models.sql.query import Query

        self.result(self.recipient())
        pg = DatabaseWrapper({"ENGINE": "django.db.backends.postgresql", "NAME": "compile_only", "OPTIONS": {}},
            alias="class_analytics_compile_only")
        original = Query.get_compiler
        compiled = set()

        def forbid_connection(*args, **kwargs):
            raise AssertionError("Compilation must not connect to PostgreSQL")

        def compile_both(query, using=None, connection=None, elide_empty=True):
            models = (AssessmentClassAssignment, StudentAssessmentAssignment, Question, QuestionSkill, StudentAnswer)
            if query.model in models and using != pg.alias and getattr(connection, "alias", None) != pg.alias:
                compiler = original(query, using=pg.alias, connection=pg, elide_empty=elide_empty)
                sql, _ = compiler.as_sql()
                self.assertTrue(sql)
                if query.model is QuestionSkill and "earned" in query.annotations:
                    self.assertIn('LEFT OUTER JOIN "assessments_studentanswer"', sql)
                    self.assertIn('SUM(_eligible_answers."points_awarded")', sql)
                    self.assertNotIn('FROM "assessments_studentanswer"', sql)
                    self.assertNotIn('SUM(DISTINCT', sql)
                    self.assertEqual(sql.rsplit("GROUP BY ", 1)[1].split(" ORDER BY ", 1)[0], "1, 2")
                compiled.add(query.model)
            return original(query, using=using, connection=connection, elide_empty=elide_empty)

        pg.ensure_connection = forbid_connection
        connections[pg.alias] = pg
        self.addCleanup(lambda: connections.__delitem__(pg.alias))
        with patch.object(Query, "get_compiler", compile_both):
            self.report()
            self.assertEqual(self.contexts().status_code, 200)
        self.assertEqual(compiled, {AssessmentClassAssignment, StudentAssessmentAssignment, Question, QuestionSkill, StudentAnswer})
