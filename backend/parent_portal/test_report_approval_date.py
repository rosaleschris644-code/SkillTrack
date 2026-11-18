from datetime import datetime, timezone
from io import BytesIO
from unittest.mock import patch
from types import SimpleNamespace

from django.test import SimpleTestCase
from pypdf import PdfReader

from .report_pdf import format_report_approval_date, render_parent_report_pdf
from .views import _approved_report_payload


class ReportApprovalDateTests(SimpleTestCase):
    def report(self, date):
        return {"learner": {"username": "synthetic", "first_name": "QA", "last_name": "Learner"},
                "assessment_title": "Synthetic report", "approved_at": date,
                "submitted_at": "2026-01-01T00:00:00Z", "earned_points": 1, "total_points": 2,
                "percentage": 50, "skill_breakdown": [], "recommendation": None}

    def test_pdf_uses_approval_date_separately_from_submission(self):
        pdf = render_parent_report_pdf(self.report("2026-01-03T08:00:00+08:00"))
        text = "\n".join(page.extract_text() for page in PdfReader(BytesIO(pdf)).pages)
        for expected in ("Report approved", "2026-01-03 00:00 UTC", "Submitted", "2026-01-01"):
            self.assertIn(expected, text)

    def test_legacy_missing_or_invalid_dates_are_not_invented(self):
        for value in (None, "", "invalid", "2026-01-03T00:00:00"):
            self.assertEqual(format_report_approval_date(value), "Approval date unavailable")
        text = PdfReader(BytesIO(render_parent_report_pdf(self.report(None)))).pages[0].extract_text()
        self.assertIn("Approval date unavailable", text)

    def test_shared_payload_uses_review_timestamp_and_approved_projection(self):
        submission = SimpleNamespace(assignment=SimpleNamespace(assessment=object(), student=object()))
        report_request = SimpleNamespace(submission=submission, reviewed_at=datetime(2026, 1, 3, tzinfo=timezone.utc))
        with patch("parent_portal.views.assessment_results_are_visible", return_value=True), patch("parent_portal.views.compute_skill_breakdown", return_value=[]), patch("parent_portal.views.SubmissionResultSerializer") as result, patch("parent_portal.views.UserIdentitySerializer") as identity, patch("parent_portal.views.ResultRecommendation.objects.filter") as recommendations, patch("parent_portal.views.official_submission_for_assignment", return_value=submission):
            result.return_value.data = self.report(None)
            identity.return_value.data = self.report(None)["learner"]
            recommendations.return_value.first.return_value = None
            payload = _approved_report_payload(report_request)
            self.assertEqual(format_report_approval_date(payload["approved_at"]), "2026-01-03 00:00 UTC")
            self.assertIsNone(payload["recommendation"])
            report_request.reviewed_at = None
            self.assertIsNone(_approved_report_payload(report_request)["approved_at"])
