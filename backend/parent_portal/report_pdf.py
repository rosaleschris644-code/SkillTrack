import logging
import re
from datetime import timezone
from django.utils.dateparse import parse_datetime
from io import BytesIO
from pathlib import Path
from threading import Lock
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import KeepTogether
from reportlab.platypus import LongTable
from reportlab.platypus import Paragraph
from reportlab.platypus import SimpleDocTemplate
from reportlab.platypus import Spacer
from reportlab.platypus import Table
from reportlab.platypus import TableStyle


logger = logging.getLogger(__name__)


def format_report_approval_date(value):
    try:
        moment = parse_datetime(value) if isinstance(value, str) else None
        if moment is None or moment.tzinfo is None:
            return "Approval date unavailable"
        return moment.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    except (ValueError, TypeError, OverflowError):
        return "Approval date unavailable"

# This endpoint renders only one already-bounded assessment result. These
# backstops prevent unexpectedly large historical data from consuming
# unbounded worker memory without constraining ordinary multipage reports.
MAX_REPORT_TEXT_CHARACTERS = 100_000
MAX_REPORT_SKILL_ROWS = 1_000
MAX_REPORT_PDF_BYTES = 5 * 1024 * 1024

_INVALID_XML_CONTROLS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_FONT_DIRECTORY = Path(__file__).with_name("fonts")
_REGULAR_FONT = "SkillTrackReportRegular"
_BOLD_FONT = "SkillTrackReportBold"
_FONT_REGISTRATION_LOCK = Lock()


class ParentReportPdfRenderError(Exception):
    """A deliberately detail-free PDF rendering failure."""


def _register_report_fonts():
    # Register lazily so missing or invalid assets use the usual PDF error
    # response. Each document embeds only the TrueType subsets it uses.
    with _FONT_REGISTRATION_LOCK:
        registered = pdfmetrics.getRegisteredFontNames()
        for name, filename in (
            (_REGULAR_FONT, "NotoSansJP-Regular.ttf"),
            (_BOLD_FONT, "NotoSansJP-Bold.ttf"),
        ):
            if name not in registered:
                pdfmetrics.registerFont(TTFont(name, str(_FONT_DIRECTORY / filename)))


def _safe_paragraph_text(value):
    """Escape user-authored text before ReportLab parses paragraph markup."""
    text = _INVALID_XML_CONTROLS.sub(" ", str(value))
    return escape(text)


def _report_text_values(report):
    learner = report["learner"]
    yield learner["username"]
    yield learner["first_name"]
    yield learner["last_name"]
    yield report["assessment_title"]
    yield report["submitted_at"]
    for entry in report["skill_breakdown"]:
        yield entry["skill_name"]
        yield entry["level"]

    recommendation = report["recommendation"]
    if recommendation is not None:
        content = recommendation["content"]
        yield content["summary"]
        yield from content["strengths"]
        yield from content["focus_areas"]
        yield from content["recommended_actions"]


def _validate_report_bounds(report):
    if len(report["skill_breakdown"]) > MAX_REPORT_SKILL_ROWS:
        raise ParentReportPdfRenderError
    text_size = sum(len(str(value)) for value in _report_text_values(report))
    if text_size > MAX_REPORT_TEXT_CHARACTERS:
        raise ParentReportPdfRenderError


def _bullet_section(story, heading, items, styles):
    if not items:
        return
    story.append(Paragraph(_safe_paragraph_text(heading), styles["SectionHeading"]))
    for item in items:
        story.append(
            Paragraph(
                _safe_paragraph_text(item),
                styles["Body"],
                bulletText="\u2022",
            )
        )
    story.append(Spacer(1, 3 * mm))


def _build_report_pdf(report):
    _validate_report_bounds(report)
    _register_report_fonts()
    output = BytesIO()
    document = SimpleDocTemplate(
        output,
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title="SkillTrack learner report",
        author="SkillTrack",
        subject="Teacher-approved learner assessment report",
        pageCompression=1,
    )

    base_styles = getSampleStyleSheet()
    styles = {
        "Title": ParagraphStyle(
            "ReportTitle",
            parent=base_styles["Title"],
            fontName=_BOLD_FONT,
            fontSize=18,
            leading=22,
            textColor=colors.HexColor("#0c4a6e"),
            alignment=TA_CENTER,
            spaceAfter=4 * mm,
            splitLongWords=True,
        ),
        "Subtitle": ParagraphStyle(
            "ReportSubtitle",
            parent=base_styles["BodyText"],
            fontName=_REGULAR_FONT,
            fontSize=10,
            leading=14,
            textColor=colors.HexColor("#475569"),
            alignment=TA_CENTER,
            spaceAfter=6 * mm,
            splitLongWords=True,
        ),
        "SectionHeading": ParagraphStyle(
            "SectionHeading",
            parent=base_styles["Heading2"],
            fontName=_BOLD_FONT,
            fontSize=12,
            leading=15,
            textColor=colors.HexColor("#0f172a"),
            spaceBefore=4 * mm,
            spaceAfter=2 * mm,
            splitLongWords=True,
        ),
        "Body": ParagraphStyle(
            "ReportBody",
            parent=base_styles["BodyText"],
            fontName=_REGULAR_FONT,
            bulletFontName=_REGULAR_FONT,
            fontSize=9.5,
            leading=14,
            textColor=colors.HexColor("#1e293b"),
            spaceAfter=1.5 * mm,
            leftIndent=4 * mm,
            firstLineIndent=-3 * mm,
            splitLongWords=True,
        ),
        "Cell": ParagraphStyle(
            "TableCell",
            parent=base_styles["BodyText"],
            fontName=_REGULAR_FONT,
            fontSize=8.5,
            leading=11,
            textColor=colors.HexColor("#1e293b"),
            splitLongWords=True,
        ),
        "CellHeader": ParagraphStyle(
            "TableCellHeader",
            parent=base_styles["BodyText"],
            fontName=_BOLD_FONT,
            fontSize=8.5,
            leading=11,
            textColor=colors.white,
            splitLongWords=True,
        ),
    }

    learner = report["learner"]
    learner_name = " ".join(
        part.strip()
        for part in (learner["first_name"], learner["last_name"])
        if part.strip()
    ) or learner["username"]

    story = [
        Paragraph("SkillTrack learner report", styles["Title"]),
        Paragraph(
            _safe_paragraph_text(report["assessment_title"]),
            styles["Subtitle"],
        ),
    ]

    summary_rows = [
        ["Learner", Paragraph(_safe_paragraph_text(learner_name), styles["Cell"])],
        ["Report approved", format_report_approval_date(report.get("approved_at"))],
        [
            "Submitted",
            Paragraph(_safe_paragraph_text(report["submitted_at"]), styles["Cell"]),
        ],
        [
            "Score",
            f'{report["earned_points"]} of {report["total_points"]}',
        ],
        ["Percentage", f'{report["percentage"]}%'],
    ]
    summary = Table(summary_rows, colWidths=(35 * mm, 120 * mm), hAlign="LEFT")
    summary.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (0, -1), _BOLD_FONT),
                ("FONTNAME", (1, 0), (1, -1), _REGULAR_FONT),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("TEXTCOLOR", (0, 0), (0, -1), colors.HexColor("#334155")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                ("TOPPADDING", (0, 0), (-1, -1), 7),
                ("LINEBELOW", (0, 0), (-1, -2), 0.35, colors.HexColor("#cbd5e1")),
            ]
        )
    )
    story.extend([summary, Spacer(1, 5 * mm)])

    if report["skill_breakdown"]:
        story.append(Paragraph("Skill breakdown", styles["SectionHeading"]))
        skill_rows = [
            [
                Paragraph("Skill", styles["CellHeader"]),
                Paragraph("Points", styles["CellHeader"]),
                Paragraph("Percent", styles["CellHeader"]),
                Paragraph("Level", styles["CellHeader"]),
            ]
        ]
        for entry in report["skill_breakdown"]:
            skill_rows.append(
                [
                    Paragraph(_safe_paragraph_text(entry["skill_name"]), styles["Cell"]),
                    f'{entry["earned"]} / {entry["possible"]}',
                    f'{entry["percentage"]}%',
                    Paragraph(_safe_paragraph_text(entry["level"]), styles["Cell"]),
                ]
            )
        skills = LongTable(
            skill_rows,
            colWidths=(72 * mm, 26 * mm, 25 * mm, 35 * mm),
            repeatRows=1,
            hAlign="LEFT",
        )
        skills.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0369a1")),
                    ("FONTNAME", (0, 1), (-1, -1), _REGULAR_FONT),
                    ("FONTSIZE", (0, 1), (-1, -1), 8.5),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#cbd5e1")),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
                    ("LEFTPADDING", (0, 0), (-1, -1), 5),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.extend([skills, Spacer(1, 5 * mm)])

    recommendation = report["recommendation"]
    if recommendation is not None:
        content = recommendation["content"]
        recommendation_story = [
            Paragraph("Teacher recommendation", styles["SectionHeading"]),
            Paragraph(_safe_paragraph_text(content["summary"]), styles["Body"]),
        ]
        _bullet_section(
            recommendation_story, "Strengths", content["strengths"], styles,
        )
        _bullet_section(
            recommendation_story, "Focus areas", content["focus_areas"], styles,
        )
        _bullet_section(
            recommendation_story,
            "Recommended actions",
            content["recommended_actions"],
            styles,
        )
        story.append(KeepTogether(recommendation_story[:2]))
        story.extend(recommendation_story[2:])

    document.build(story)
    pdf_bytes = output.getvalue()
    if not pdf_bytes.startswith(b"%PDF-") or len(pdf_bytes) > MAX_REPORT_PDF_BYTES:
        raise ParentReportPdfRenderError
    return pdf_bytes


def render_parent_report_pdf(report):
    """Render one authorized browser-report payload without persisting it."""
    try:
        return _build_report_pdf(report)
    except ParentReportPdfRenderError:
        raise
    except Exception as exc:
        # Do not log exception text, traceback, or report content: provider and
        # renderer errors may contain private learner data.
        logger.error(
            "Parent report PDF rendering failed.",
            extra={"exception_type": type(exc).__name__},
        )
        raise ParentReportPdfRenderError from None
