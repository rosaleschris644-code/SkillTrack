from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from parent_portal.models import ParentReportRequest, ParentStudentLink

from .models import Assessment, ResultRecommendation, StudentAssessmentAttempt
from .models import StudentAssessmentAssignment, Submission
from .services import official_result_is_visible
from .services import official_submission_for_assignment


class OfficialResultSelectionTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="official-teacher", password="test", role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="official-other", password="test", role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="official-student", password="test", role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="official-parent", password="test", role=user_model.Role.PARENT,
        )

    def make_assignment(self, *, mode=Assessment.ResultReleaseMode.IMMEDIATE):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Official result quiz",
            subject="Math",
            status=Assessment.Status.PUBLISHED,
            result_release_mode=mode,
        )
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        attempt_one = StudentAssessmentAttempt.objects.create(
            assignment=assignment,
            attempt_number=1,
            status=StudentAssessmentAttempt.Status.COMPLETED,
        )
        return assessment, assignment, attempt_one

    def submission(self, assignment, attempt, earned, total):
        return Submission.objects.create(
            assignment=assignment,
            attempt=attempt,
            status=Submission.Status.SCORED,
            earned_points=earned,
            total_points=total,
        )

    def attempt_two(self, assignment, *, status_value=StudentAssessmentAttempt.Status.COMPLETED):
        return StudentAssessmentAttempt.objects.create(
            assignment=assignment,
            attempt_number=2,
            status=status_value,
        )

    def test_selector_uses_exact_percentage_then_points_then_attempt_number(self):
        _, assignment, attempt_one = self.make_assignment()
        first = self.submission(assignment, attempt_one, 1, 3)
        attempt_two = self.attempt_two(assignment)
        second = self.submission(assignment, attempt_two, 34, 100)
        self.assertEqual(official_submission_for_assignment(assignment), second)

        Submission.objects.filter(pk=first.pk).update(earned_points=1, total_points=2)
        Submission.objects.filter(pk=second.pk).update(earned_points=2, total_points=4)
        self.assertEqual(official_submission_for_assignment(assignment), second)

        Submission.objects.filter(pk=first.pk).update(earned_points=2, total_points=4)
        self.assertEqual(official_submission_for_assignment(assignment), first)

    def test_selector_excludes_noncompleted_and_malformed_scores(self):
        _, assignment, attempt_one = self.make_assignment()
        valid = self.submission(assignment, attempt_one, 1, 2)
        attempt_two = self.attempt_two(
            assignment, status_value=StudentAssessmentAttempt.Status.ACTIVE,
        )
        invalid = self.submission(assignment, attempt_two, 2, 2)
        self.assertEqual(official_submission_for_assignment(assignment), valid)

        attempt_two.status = StudentAssessmentAttempt.Status.COMPLETED
        attempt_two.save(update_fields=("status",))
        Submission.objects.filter(pk=invalid.pk).update(earned_points=2, total_points=0)
        self.assertEqual(official_submission_for_assignment(assignment), valid)
        Submission.objects.filter(pk=invalid.pk).update(earned_points=3, total_points=2)
        self.assertEqual(official_submission_for_assignment(assignment), valid)

    def test_selector_accepts_legacy_null_attempt_as_attempt_one(self):
        _, assignment, attempt_one = self.make_assignment()
        attempt_one.delete()
        legacy = self.submission(assignment, None, 1, 1)
        self.assertEqual(official_submission_for_assignment(assignment), legacy)

    def test_actionable_retake_hides_result_until_expired(self):
        assessment, assignment, attempt_one = self.make_assignment()
        self.submission(assignment, attempt_one, 1, 1)
        attempt_two = self.attempt_two(
            assignment, status_value=StudentAssessmentAttempt.Status.READY,
        )
        self.assertFalse(official_result_is_visible(assignment))
        attempt_two.status = StudentAssessmentAttempt.Status.ACTIVE
        attempt_two.expires_at = timezone.now() + timedelta(hours=1)
        attempt_two.started_at = timezone.now()
        attempt_two.save(update_fields=("status", "started_at", "expires_at"))
        self.assertFalse(official_result_is_visible(assignment))
        self.assertTrue(
            official_result_is_visible(
                assignment,
                at=attempt_two.expires_at + timedelta(seconds=1),
            )
        )
        attempt_two.status = StudentAssessmentAttempt.Status.EXPIRED
        attempt_two.started_at = None
        attempt_two.expires_at = None
        attempt_two.save(update_fields=("status", "started_at", "expires_at"))

        self.client.force_authenticate(self.student)
        response = self.client.get(reverse(
            "assessments:assigned-result", kwargs={"assignment_id": assignment.pk},
        ))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        listed = self.client.get(reverse("assessments:assigned-list"))
        self.assertTrue(listed.data[0]["is_submitted"])
        self.assertTrue(listed.data[0]["result_available"])

    def test_teacher_lists_and_reads_both_attempts_with_one_official(self):
        assessment, assignment, attempt_one = self.make_assignment()
        first = self.submission(assignment, attempt_one, 9, 10)
        second = self.submission(assignment, self.attempt_two(assignment), 7, 10)
        self.client.force_authenticate(self.teacher)

        listed = self.client.get(reverse(
            "assessments:teacher-result-list", kwargs={"assessment_id": assessment.pk},
        ))
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual({item["submission_id"] for item in listed.data}, {first.pk, second.pk})
        self.assertEqual(sum(item["is_official"] for item in listed.data), 1)
        alias = self.client.get(reverse(
            "assessments:teacher-result-detail",
            kwargs={"assessment_id": assessment.pk, "assignment_id": assignment.pk},
        ))
        self.assertEqual(alias.data["id"], first.pk)
        exact = self.client.get(reverse(
            "assessments:teacher-submission-result-detail",
            kwargs={"assessment_id": assessment.pk, "submission_id": second.pk},
        ))
        self.assertEqual(exact.status_code, status.HTTP_200_OK)
        self.assertEqual(exact.data["attempt_number"], 2)
        self.assertFalse(exact.data["is_official"])

    def test_parent_pending_request_cannot_approve_after_official_changes(self):
        assessment, assignment, attempt_one = self.make_assignment()
        first = self.submission(assignment, attempt_one, 9, 10)
        ParentStudentLink.objects.create(
            parent=self.parent, student=self.student, is_verified=True,
        )
        request = ParentReportRequest.objects.create(
            parent=self.parent, submission=first,
        )
        second = self.submission(assignment, self.attempt_two(assignment), 10, 10)
        self.client.force_authenticate(self.teacher)
        response = self.client.post(reverse(
            "parent_portal:teacher-request-approve",
            kwargs={"request_id": request.pk},
        ))
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data, {
            "code": "parent_report_request.result_changed",
            "detail": "This result is no longer the learner's official result.",
        })
        request.refresh_from_db()
        self.assertEqual(request.status, ParentReportRequest.Status.PENDING)
        self.assertEqual(official_submission_for_assignment(assignment), second)

    def test_historical_parent_report_keeps_score_but_omits_nonofficial_recommendation(self):
        _assessment, assignment, attempt_one = self.make_assignment()
        first = self.submission(assignment, attempt_one, 8, 10)
        ParentStudentLink.objects.create(
            parent=self.parent, student=self.student, is_verified=True,
        )
        historical = ParentReportRequest.objects.create(
            parent=self.parent,
            submission=first,
            status=ParentReportRequest.Status.APPROVED,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        content = {
            "summary": "Historical guidance",
            "strengths": ["Effort"],
            "focus_areas": ["Accuracy"],
            "recommended_actions": ["Review"],
        }
        ResultRecommendation.objects.create(
            submission=first,
            status=ResultRecommendation.Status.APPROVED,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=content,
            final_content=content,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        second = self.submission(assignment, self.attempt_two(assignment), 10, 10)
        self.client.force_authenticate(self.parent)

        historical_response = self.client.get(reverse(
            "parent_portal:request-detail", kwargs={"request_id": historical.pk},
        ))
        current_response = self.client.post(
            reverse("parent_portal:request-list-create"),
            {"submission_id": second.pk},
            format="json",
        )
        self.assertEqual(historical_response.status_code, status.HTTP_200_OK)
        self.assertEqual(historical_response.data["report"]["earned_points"], 8)
        self.assertIsNone(historical_response.data["report"]["recommendation"])
        self.assertEqual(current_response.status_code, status.HTTP_201_CREATED)
