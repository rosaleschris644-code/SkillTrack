from io import BytesIO
from unittest.mock import patch

from django.test import SimpleTestCase
from pypdf import PdfReader

from .report_pdf import (
    MAX_REPORT_SKILL_ROWS,
    MAX_REPORT_TEXT_CHARACTERS,
    ParentReportPdfRenderError,
    render_parent_report_pdf,
)


class ParentReportPdfTests(SimpleTestCase):
    def report(self):
        return {
            "learner": {"username": "fictional", "first_name": "Anne", "last_name": "Smith"},
            "assessment_title": "Fictional assessment",
            "submitted_at": "2026-12-11T08:48:00+08:00",
            "approved_at": "2026-12-12T09:06:00+08:00",
            "earned_points": 3,
            "total_points": 5,
            "percentage": 60,
            "skill_breakdown": [],
            "recommendation": None,
        }

    def read_pdf(self, report):
        return PdfReader(BytesIO(render_parent_report_pdf(report)))

    def skill(self, name):
        return {
            "skill_name": name,
            "earned": 3,
            "possible": 5,
            "percentage": 60,
            "level": "Developing",
        }

    def test_original_japanese_identity_and_assessment_are_preserved(self):
        report = self.report()
        report["learner"].update(first_name="明子", last_name="山田")
        report["assessment_title"] = "Fictional international learner — 数学"
        page = self.read_pdf(report).pages[0]
        text = page.extract_text()
        self.assertIn("明子 山田", text)
        self.assertIn(report["assessment_title"], text)
        self.assertIn("3 of 5", text)
        self.assertIn("60%", text)
        self.assertIn("2026-12-12 01:06 UTC", text)
        self.assertIn(report["submitted_at"], text)

        embedded_faces = set()
        for ref in page["/Resources"]["/Font"].values():
            font = ref.get_object()
            if "/FontDescriptor" in font and "/FontFile2" in font["/FontDescriptor"]:
                self.assertIn("/ToUnicode", font)
                embedded_faces.add(str(font["/BaseFont"]).split("+")[-1])
        self.assertEqual(embedded_faces, {"NotoSansJP-Regular", "NotoSansJP-Bold"})

    def test_mixed_script_recommendation_and_markup_remain_literal(self):
        report = self.report()
        report["learner"].update(first_name="Anaïs 明子", last_name="Peña")
        report["assessment_title"] = "Filipinó & 数学 <Review>"
        report["skill_breakdown"] = [self.skill("Pag-unawa 理解")]
        report["recommendation"] = {
            "content": {
                "summary": "教師評価: compare <facts> & <b>evidence</b>.",
                "strengths": ["読む and explain."],
                "focus_areas": ["Review\x01技能."],
                "recommended_actions": ["Practice カタカナ and ñ."],
            }
        }
        text = self.read_pdf(report).pages[0].extract_text()
        for value in (
            "Anaïs 明子 Peña", report["assessment_title"], "Pag-unawa 理解",
            "教師評価: compare <facts> & <b>evidence</b>.", "読む and explain.",
            "Review 技能.", "Practice カタカナ and ñ.", "•",
        ):
            with self.subTest(text=value):
                self.assertIn(value, text)

    def test_ordinary_english_multipage_table_keeps_order_and_headers(self):
        report = self.report()
        report["skill_breakdown"] = [self.skill(f"Skill item {i:02}") for i in range(48)]
        long_name = "UnbrokenSkillName" * 6
        report["skill_breakdown"][18] = self.skill("Skill item 18 " + long_name)
        pages = [page.extract_text() for page in self.read_pdf(report).pages]
        self.assertGreater(len(pages), 1)
        for page in pages:
            self.assertIn("Skill\nPoints\nPercent\nLevel", page)
        text = "".join(pages)
        self.assertIn("Fictional assessment", text)
        self.assertIn("Anne Smith", text)
        self.assertIn(long_name, "".join(text.split()))
        offsets = [text.index(f"Skill item {i:02}") for i in range(48)]
        self.assertEqual(offsets, sorted(offsets))

    def test_renderer_retains_text_row_and_pdf_size_limits(self):
        report = self.report()
        report["assessment_title"] = "数" * (MAX_REPORT_TEXT_CHARACTERS + 1)
        with self.assertRaises(ParentReportPdfRenderError):
            render_parent_report_pdf(report)

        report = self.report()
        report["skill_breakdown"] = [self.skill("Skill")] * (MAX_REPORT_SKILL_ROWS + 1)
        with self.assertRaises(ParentReportPdfRenderError):
            render_parent_report_pdf(report)

        with patch("parent_portal.report_pdf.MAX_REPORT_PDF_BYTES", 100):
            with self.assertRaises(ParentReportPdfRenderError):
                render_parent_report_pdf(self.report())

    def test_font_failure_is_generic_and_does_not_log_private_details(self):
        with (
            patch("parent_portal.report_pdf._register_report_fonts", side_effect=OSError("private text")),
            self.assertLogs("parent_portal.report_pdf", level="ERROR") as logs,
            self.assertRaises(ParentReportPdfRenderError) as error,
        ):
            render_parent_report_pdf(self.report())
        self.assertEqual(str(error.exception), "")
        self.assertEqual(logs.records[0].getMessage(), "Parent report PDF rendering failed.")
