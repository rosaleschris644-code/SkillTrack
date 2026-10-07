import io
import warnings
import zipfile
from unittest.mock import patch

from django.test import SimpleTestCase
from docx import Document
from pypdf import PageObject
from pypdf import PdfReader
from pypdf import PdfWriter
from pypdf import get_configuration
from reportlab.pdfgen import canvas

from .document_extraction import DOCX_MAX_MEMBERS
from .document_extraction import DOCUMENT_TYPE_DOCX
from .document_extraction import DOCUMENT_TYPE_PDF
from .document_extraction import ERROR_ENCRYPTED
from .document_extraction import ERROR_EXTRACTED_TEXT_TOO_LARGE
from .document_extraction import ERROR_INVALID_FILE
from .document_extraction import ERROR_MALFORMED
from .document_extraction import ERROR_NO_EXTRACTABLE_TEXT
from .document_extraction import ERROR_PAGE_LIMIT_EXCEEDED
from .document_extraction import ERROR_TOO_LARGE
from .document_extraction import ERROR_UNSAFE_CONTAINER
from .document_extraction import ERROR_UNSUPPORTED_TYPE
from .document_extraction import MAX_DOCUMENT_BYTES
from .document_extraction import MAX_NORMALIZED_TEXT_CHARACTERS
from .document_extraction import PDF_MAX_DECODED_STREAM_BYTES
from .document_extraction import PDF_MAX_FORM_DATA_BYTES
from .document_extraction import PDF_MAX_PAGE_TREE_DEPTH
from .document_extraction import PDF_MAX_PAGE_TREE_ENTRIES
from .document_extraction import PDF_MAX_XFORM_INVOCATIONS
from .document_extraction import TARGET_SEGMENT_MAX_CHARACTERS
from .document_extraction import TARGET_SEGMENT_MIN_CHARACTERS
from .document_extraction import DocumentExtractionError
from .document_extraction import normalize_document_text
from .document_extraction import segment_document_text
from .document_extraction import validate_and_extract_document


def _docx_bytes(*, paragraphs=(), table_rows=()):
    document = Document()
    for paragraph in paragraphs:
        document.add_paragraph(paragraph)
    if table_rows:
        table = document.add_table(rows=0, cols=len(table_rows[0]))
        for values in table_rows:
            cells = table.add_row().cells
            for cell, value in zip(cells, values):
                cell.text = value
    output = io.BytesIO()
    document.save(output)
    return output.getvalue()


def _rewrite_zip(content, *, replacements=None, remove=(), additions=None):
    replacements = replacements or {}
    additions = additions or {}
    source = zipfile.ZipFile(io.BytesIO(content))
    output = io.BytesIO()
    with source, zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as target:
        for info in source.infolist():
            if info.filename in remove:
                continue
            value = replacements.get(info.filename, source.read(info.filename))
            target.writestr(info.filename, value)
        for name, value in additions.items():
            target.writestr(name, value)
    return output.getvalue()


def _duplicate_zip_member(content, member_name):
    source = zipfile.ZipFile(io.BytesIO(content))
    output = io.BytesIO()
    with source, zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as target:
        for info in source.infolist():
            target.writestr(info.filename, source.read(info.filename))
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            target.writestr(member_name, source.read(member_name))
    return output.getvalue()


def _mark_zip_encrypted(content):
    patched = bytearray(content)
    for signature, flag_offset in ((b"PK\x03\x04", 6), (b"PK\x01\x02", 8)):
        position = 0
        while True:
            position = patched.find(signature, position)
            if position < 0:
                break
            flag_position = position + flag_offset
            flags = int.from_bytes(patched[flag_position:flag_position + 2], "little")
            patched[flag_position:flag_position + 2] = (flags | 1).to_bytes(2, "little")
            position += len(signature)
    return bytes(patched)


def _pdf_bytes(pages, *, page_compression=0):
    output = io.BytesIO()
    pdf = canvas.Canvas(output, pageCompression=page_compression)
    for text in pages:
        if text:
            pdf.drawString(72, 720, text)
        pdf.showPage()
    pdf.save()
    return output.getvalue()


def _pdf_with_repeated_form(text, *, invocations, page_compression=1):
    output = io.BytesIO()
    pdf = canvas.Canvas(output, pageCompression=page_compression)
    pdf.beginForm("LessonForm", 0, 0, 612, 792)
    pdf.setFont("Helvetica", 10)
    pdf.drawString(0, 0, text)
    pdf.endForm()
    for _ in range(invocations):
        pdf.doForm("LessonForm")
    pdf.showPage()
    pdf.save()
    return output.getvalue()


class DocumentExtractionErrorTests(SimpleTestCase):
    def assert_document_error(self, code, callback):
        with self.assertRaises(DocumentExtractionError) as raised:
            callback()
        self.assertEqual(raised.exception.code, code)
        self.assertNotIn("Traceback", raised.exception.detail)

    def test_unsupported_type_and_invalid_input_are_bounded(self):
        self.assert_document_error(
            ERROR_UNSUPPORTED_TYPE,
            lambda: validate_and_extract_document(b"content", document_type="txt"),
        )
        self.assert_document_error(
            ERROR_INVALID_FILE,
            lambda: validate_and_extract_document(b"", document_type=DOCUMENT_TYPE_PDF),
        )
        self.assert_document_error(
            ERROR_INVALID_FILE,
            lambda: validate_and_extract_document(
                io.StringIO("not bytes"), document_type=DOCUMENT_TYPE_PDF
            ),
        )

        class BrokenReader:
            def read(self, _size):
                raise RuntimeError("private adapter detail")

        self.assert_document_error(
            ERROR_INVALID_FILE,
            lambda: validate_and_extract_document(
                BrokenReader(), document_type=DOCUMENT_TYPE_PDF
            ),
        )

    def test_file_like_input_is_read_only_to_the_hard_limit_plus_one(self):
        class RecordingReader(io.BytesIO):
            requested_size = None

            def read(self, size=-1):
                self.requested_size = size
                return super().read(size)

        source = RecordingReader(b"%PDF-" + (b"x" * 20))
        with patch("assessments.document_extraction.MAX_DOCUMENT_BYTES", 10):
            self.assert_document_error(
                ERROR_TOO_LARGE,
                lambda: validate_and_extract_document(
                    source, document_type=DOCUMENT_TYPE_PDF
                ),
            )
        self.assertEqual(source.requested_size, 11)


class DocxDocumentExtractionTests(SimpleTestCase):
    def assert_document_error(self, code, content):
        with self.assertRaises(DocumentExtractionError) as raised:
            validate_and_extract_document(content, document_type=DOCUMENT_TYPE_DOCX)
        self.assertEqual(raised.exception.code, code)

    def test_extracts_paragraphs_and_simple_tables_in_document_order(self):
        document = Document()
        document.add_paragraph("Before the table")
        table = document.add_table(rows=1, cols=2)
        table.cell(0, 0).text = "Cell A"
        table.cell(0, 1).text = "Cell B"
        document.add_paragraph("After the table")
        output = io.BytesIO()
        document.save(output)

        result = validate_and_extract_document(
            output.getvalue(), document_type=DOCUMENT_TYPE_DOCX
        )

        self.assertEqual(
            result.text,
            "Before the table\n\nCell A | Cell B\n\nAfter the table",
        )
        self.assertEqual(
            [block.source for block in result.blocks],
            ["paragraph:1", "table:1:row:1", "paragraph:2"],
        )
        self.assertEqual("".join(segment.text for segment in result.segments), result.text)

    def test_normalizes_whitespace_and_unicode(self):
        content = _docx_bytes(paragraphs=("  Cafe\u0301\t lesson  \r\n\r\n\r\nNext  ",))

        result = validate_and_extract_document(content, document_type=DOCUMENT_TYPE_DOCX)

        self.assertEqual(result.text, "Caf\u00e9 lesson\n\nNext")

    def test_rejects_wrong_or_malformed_containers_and_missing_parts(self):
        self.assert_document_error(ERROR_INVALID_FILE, b"not-a-zip")
        self.assert_document_error(ERROR_MALFORMED, b"PK\x03\x04broken")
        missing_document = _rewrite_zip(
            _docx_bytes(paragraphs=("Lesson",)), remove=("word/document.xml",)
        )
        self.assert_document_error(ERROR_MALFORMED, missing_document)

    def test_rejects_traversal_and_case_insensitive_duplicate_members(self):
        content = _docx_bytes(paragraphs=("Lesson",))
        traversal = _rewrite_zip(content, additions={"../outside.xml": b"<root/>"})
        self.assert_document_error(ERROR_UNSAFE_CONTAINER, traversal)

        duplicate = _duplicate_zip_member(content, "word/document.xml")
        self.assert_document_error(ERROR_UNSAFE_CONTAINER, duplicate)

        case_duplicate = _rewrite_zip(
            content, additions={"WORD/DOCUMENT.XML": b"<root/>"}
        )
        self.assert_document_error(ERROR_UNSAFE_CONTAINER, case_duplicate)

        dot_alias = _rewrite_zip(
            content, additions={"word/./document.xml": b"<root/>"}
        )
        self.assert_document_error(ERROR_UNSAFE_CONTAINER, dot_alias)

        repeated_separator_alias = _rewrite_zip(
            content, additions={"word//document.xml": b"<root/>"}
        )
        self.assert_document_error(ERROR_UNSAFE_CONTAINER, repeated_separator_alias)

    def test_rejects_encrypted_members(self):
        encrypted = _mark_zip_encrypted(_docx_bytes(paragraphs=("Lesson",)))
        self.assert_document_error(ERROR_ENCRYPTED, encrypted)

    def test_rejects_macro_ole_and_external_relationship_content(self):
        content = _docx_bytes(paragraphs=("Lesson",))
        macro = _rewrite_zip(content, additions={"word/vbaProject.bin": b"macro"})
        self.assert_document_error(ERROR_UNSAFE_CONTAINER, macro)

        ole = _rewrite_zip(content, additions={"word/embeddings/object1.bin": b"ole"})
        self.assert_document_error(ERROR_UNSAFE_CONTAINER, ole)

        with zipfile.ZipFile(io.BytesIO(content)) as package:
            relationship_name = "word/_rels/document.xml.rels"
            relationships = package.read(relationship_name)
        external = relationships.replace(
            b"</Relationships>",
            (
                b'<Relationship Id="unsafe" '
                b'Type="http://schemas.openxmlformats.org/officeDocument/2006/'
                b'relationships/hyperlink" Target="https://example.invalid" '
                b'TargetMode="External"/></Relationships>'
            ),
        )
        unsafe_relationship = _rewrite_zip(
            content, replacements={relationship_name: external}
        )
        self.assert_document_error(ERROR_UNSAFE_CONTAINER, unsafe_relationship)

    def test_rejects_xml_document_type_declarations(self):
        content = _docx_bytes(paragraphs=("Lesson",))
        with zipfile.ZipFile(io.BytesIO(content)) as package:
            document_xml = package.read("word/document.xml")
        declaration_end = document_xml.index(b"?>") + 2
        unsafe_xml = (
            document_xml[:declaration_end]
            + b'<!DOCTYPE document [<!ENTITY unsafe "expanded">]>'
            + document_xml[declaration_end:]
        )
        unsafe_document = _rewrite_zip(
            content, replacements={"word/document.xml": unsafe_xml}
        )

        self.assert_document_error(ERROR_UNSAFE_CONTAINER, unsafe_document)

    def test_rejects_member_count_and_expanded_size_limits(self):
        content = _docx_bytes(paragraphs=("Lesson",))
        with zipfile.ZipFile(io.BytesIO(content)) as package:
            existing_count = len(package.infolist())
        excessive_members = _rewrite_zip(
            content,
            additions={
                f"custom/item-{index}.bin": b""
                for index in range(DOCX_MAX_MEMBERS - existing_count + 1)
            },
        )
        self.assert_document_error(ERROR_UNSAFE_CONTAINER, excessive_members)

        with patch(
            "assessments.document_extraction.DOCX_MAX_MEMBER_UNCOMPRESSED_BYTES", 1
        ):
            self.assert_document_error(ERROR_UNSAFE_CONTAINER, content)

        with patch(
            "assessments.document_extraction.DOCX_MAX_MEMBER_UNCOMPRESSED_BYTES",
            100_000,
        ), patch(
            "assessments.document_extraction.DOCX_MAX_TOTAL_UNCOMPRESSED_BYTES", 1
        ):
            self.assert_document_error(ERROR_UNSAFE_CONTAINER, content)

    def test_rejects_blank_oversized_text_and_oversized_upload(self):
        self.assert_document_error(ERROR_NO_EXTRACTABLE_TEXT, _docx_bytes())

        content = _docx_bytes(paragraphs=("A sufficiently long lesson",))
        with patch(
            "assessments.document_extraction.MAX_NORMALIZED_TEXT_CHARACTERS", 5
        ):
            self.assert_document_error(ERROR_EXTRACTED_TEXT_TOO_LARGE, content)

        with patch("assessments.document_extraction.MAX_DOCUMENT_BYTES", 5):
            self.assert_document_error(ERROR_TOO_LARGE, content)

    def test_merged_cells_are_emitted_once_but_independent_equal_cells_remain(self):
        horizontal = Document()
        horizontal_table = horizontal.add_table(rows=1, cols=2)
        horizontal_cell = horizontal_table.cell(0, 0).merge(
            horizontal_table.cell(0, 1)
        )
        horizontal_cell.text = "Merged lesson"
        horizontal_output = io.BytesIO()
        horizontal.save(horizontal_output)

        horizontal_result = validate_and_extract_document(
            horizontal_output.getvalue(), document_type=DOCUMENT_TYPE_DOCX
        )
        self.assertEqual(horizontal_result.text, "Merged lesson")

        vertical = Document()
        vertical_table = vertical.add_table(rows=2, cols=2)
        vertical_table.cell(0, 0).text = "First part"
        vertical_table.cell(1, 0).text = "Second part"
        vertical_table.cell(0, 0).merge(vertical_table.cell(1, 0))
        vertical_table.cell(0, 1).text = "Row one"
        vertical_table.cell(1, 1).text = "Row two"
        vertical_output = io.BytesIO()
        vertical.save(vertical_output)

        vertical_result = validate_and_extract_document(
            vertical_output.getvalue(), document_type=DOCUMENT_TYPE_DOCX
        )
        self.assertEqual(
            vertical_result.text,
            "First part\nSecond part | Row one\n\nRow two",
        )

        independent = _docx_bytes(table_rows=(("Yes", "Yes"),))
        independent_result = validate_and_extract_document(
            independent, document_type=DOCUMENT_TYPE_DOCX
        )
        self.assertEqual(independent_result.text, "Yes | Yes")


class PdfDocumentExtractionTests(SimpleTestCase):
    def assert_document_error(self, code, content):
        with self.assertRaises(DocumentExtractionError) as raised:
            validate_and_extract_document(content, document_type=DOCUMENT_TYPE_PDF)
        self.assertEqual(raised.exception.code, code)

    def test_extracts_multiple_pages_in_order_and_tolerates_blank_pages(self):
        content = _pdf_bytes(("First page lesson", "", "Third page lesson"))

        result = validate_and_extract_document(content, document_type=DOCUMENT_TYPE_PDF)

        self.assertLess(result.text.index("First page lesson"), result.text.index("Third page lesson"))
        self.assertEqual([block.source for block in result.blocks], ["page:1", "page:3"])

    def test_rejects_wrong_bytes_and_malformed_pdf(self):
        self.assert_document_error(ERROR_INVALID_FILE, b"not-a-pdf")
        self.assert_document_error(ERROR_MALFORMED, b"%PDF-1.7\nmalformed")

    def test_rejects_encrypted_pdf(self):
        source = PdfReader(io.BytesIO(_pdf_bytes(("Secret lesson",))))
        writer = PdfWriter()
        for page in source.pages:
            writer.add_page(page)
        writer.encrypt("password")
        output = io.BytesIO()
        writer.write(output)

        self.assert_document_error(ERROR_ENCRYPTED, output.getvalue())

    def test_rejects_page_limit_before_text_validation(self):
        writer = PdfWriter()
        for _ in range(101):
            writer.add_blank_page(width=612, height=792)
        output = io.BytesIO()
        writer.write(output)

        self.assert_document_error(ERROR_PAGE_LIMIT_EXCEEDED, output.getvalue())

        with patch("assessments.document_extraction.PDF_MAX_PAGE_TREE_ENTRIES", 2):
            self.assert_document_error(
                ERROR_PAGE_LIMIT_EXCEEDED,
                _pdf_bytes(("One", "Two", "Three")),
            )

    def test_exactly_one_hundred_pages_remains_valid(self):
        content = _pdf_bytes(("Readable lesson",) + (("",) * 99))

        result = validate_and_extract_document(content, document_type=DOCUMENT_TYPE_PDF)

        self.assertEqual(result.text, "Readable lesson")
        self.assertEqual(result.blocks[0].source, "page:1")

    def test_pdf_parsing_uses_context_local_limits_and_restores_defaults(self):
        default_configuration = get_configuration()
        observed_configuration = {}
        original_extract_text = PageObject.extract_text

        def capture_configuration(page, *args, **kwargs):
            configuration = get_configuration()
            observed_configuration.update(
                {
                    "declared": configuration.maximum_declared_stream_length,
                    "array": configuration.array_based_stream_maximum_output_length,
                    "jbig2": configuration.jbig2_maximum_output_length,
                    "lzw": configuration.lzw_maximum_output_length,
                    "run_length": configuration.run_length_maximum_output_length,
                    "decoded": configuration.zlib_maximum_output_length,
                    "recovery": configuration.zlib_maximum_recovery_input_length,
                    "image": configuration.image_maximum_buffer_size,
                    "page_entries": configuration.page_tree_maximum_entries,
                    "page_depth": configuration.page_tree_maximum_depth,
                    "xforms": configuration.xform_maximum_invocations_per_extraction,
                }
            )
            return original_extract_text(page, *args, **kwargs)

        with patch.object(PageObject, "extract_text", capture_configuration):
            result = validate_and_extract_document(
                _pdf_bytes(("Configured lesson",)),
                document_type=DOCUMENT_TYPE_PDF,
            )

        self.assertEqual(result.text, "Configured lesson")
        self.assertEqual(
            observed_configuration,
            {
                "declared": MAX_DOCUMENT_BYTES,
                "array": PDF_MAX_DECODED_STREAM_BYTES,
                "jbig2": PDF_MAX_DECODED_STREAM_BYTES,
                "lzw": PDF_MAX_DECODED_STREAM_BYTES,
                "run_length": PDF_MAX_DECODED_STREAM_BYTES,
                "decoded": PDF_MAX_DECODED_STREAM_BYTES,
                "recovery": MAX_DOCUMENT_BYTES,
                "image": PDF_MAX_DECODED_STREAM_BYTES,
                "page_entries": PDF_MAX_PAGE_TREE_ENTRIES,
                "page_depth": PDF_MAX_PAGE_TREE_DEPTH,
                "xforms": PDF_MAX_XFORM_INVOCATIONS,
            },
        )
        self.assertEqual(get_configuration(), default_configuration)

    def test_compressed_stream_limit_maps_to_safe_malformed_error(self):
        content = _pdf_bytes(
            ("bounded resource " * 100,),
            page_compression=1,
        )
        default_configuration = get_configuration()

        with patch(
            "assessments.document_extraction.PDF_MAX_DECODED_STREAM_BYTES", 64
        ):
            self.assert_document_error(ERROR_MALFORMED, content)
        self.assertEqual(get_configuration(), default_configuration)

    def test_rejects_repeated_text_heavy_form_before_page_text_is_built(self):
        form_text = "Repeated classroom lesson content " * 750
        content = _pdf_with_repeated_form(
            form_text,
            invocations=40,
        )
        self.assertLess(len(content), MAX_DOCUMENT_BYTES)
        self.assertGreater(40, PDF_MAX_XFORM_INVOCATIONS)
        self.assertGreater(
            len(form_text) * 40,
            MAX_NORMALIZED_TEXT_CHARACTERS,
        )
        default_configuration = get_configuration()

        with patch.object(PageObject, "extract_text") as extract_text:
            self.assert_document_error(ERROR_MALFORMED, content)

        extract_text.assert_not_called()
        self.assertEqual(get_configuration(), default_configuration)

    def test_rejects_oversized_unfiltered_form_before_page_text_is_built(self):
        content = _pdf_with_repeated_form(
            "A" * (PDF_MAX_FORM_DATA_BYTES + 1),
            invocations=PDF_MAX_XFORM_INVOCATIONS,
            page_compression=0,
        )
        self.assertLess(len(content), MAX_DOCUMENT_BYTES)

        reader = PdfReader(io.BytesIO(content), strict=True)
        page_resources = reader.pages[0].get_inherited("/Resources")
        form_reference = next(iter(page_resources["/XObject"].values()))
        form = form_reference.get_object()
        self.assertIsNone(form.get("/Filter"))
        self.assertGreater(len(form.get_data()), PDF_MAX_FORM_DATA_BYTES)
        default_configuration = get_configuration()

        with patch.object(PageObject, "extract_text") as extract_text:
            self.assert_document_error(ERROR_MALFORMED, content)

        extract_text.assert_not_called()
        self.assertEqual(get_configuration(), default_configuration)

    def test_rejects_oversized_compressed_form_before_page_text_is_built(self):
        content = _pdf_with_repeated_form(
            "A" * (PDF_MAX_FORM_DATA_BYTES + 1),
            invocations=1,
            page_compression=1,
        )
        self.assertLess(len(content), MAX_DOCUMENT_BYTES)
        default_configuration = get_configuration()

        with patch.object(PageObject, "extract_text") as extract_text:
            self.assert_document_error(ERROR_MALFORMED, content)

        extract_text.assert_not_called()
        self.assertEqual(get_configuration(), default_configuration)

    def test_accepts_reasonable_form_reuse_and_keeps_form_budget_bounded(self):
        for page_compression in (0, 1):
            with self.subTest(page_compression=page_compression):
                content = _pdf_with_repeated_form(
                    "Reusable classroom diagram label",
                    invocations=3,
                    page_compression=page_compression,
                )

                result = validate_and_extract_document(
                    content,
                    document_type=DOCUMENT_TYPE_PDF,
                )

                self.assertEqual(
                    result.text.count("Reusable classroom diagram label"),
                    3,
                )
        self.assertLessEqual(
            PDF_MAX_FORM_DATA_BYTES * PDF_MAX_XFORM_INVOCATIONS,
            16 * 1024 * 1024,
        )

    def test_text_limit_stops_before_extracting_later_pages(self):
        content = _pdf_bytes(("A" * 60_000, "B" * 60_000, "C" * 10))
        original_extract_text = PageObject.extract_text
        extracted_pages = []

        def count_extracted_pages(page, *args, **kwargs):
            extracted_pages.append(page)
            return original_extract_text(page, *args, **kwargs)

        with patch.object(PageObject, "extract_text", count_extracted_pages):
            self.assert_document_error(ERROR_EXTRACTED_TEXT_TOO_LARGE, content)

        self.assertEqual(len(extracted_pages), 2)

    def test_rejects_image_only_equivalent_and_extracted_text_limit(self):
        self.assert_document_error(ERROR_NO_EXTRACTABLE_TEXT, _pdf_bytes(("",)))

        content = _pdf_bytes(("A sufficiently long PDF lesson",))
        with patch(
            "assessments.document_extraction.MAX_NORMALIZED_TEXT_CHARACTERS", 5
        ):
            self.assert_document_error(ERROR_EXTRACTED_TEXT_TOO_LARGE, content)

    def test_rejects_oversized_upload_before_parsing(self):
        content = _pdf_bytes(("Lesson",))
        with patch("assessments.document_extraction.MAX_DOCUMENT_BYTES", 5):
            self.assert_document_error(ERROR_TOO_LARGE, content)


class DocumentNormalizationAndSegmentationTests(SimpleTestCase):
    def test_normalization_is_deterministic_and_removes_controls(self):
        source = "  Cafe\u0301\t topic\x00\r\n\r\n\r\n  second\u200b line  "

        first = normalize_document_text(source)
        second = normalize_document_text(source)

        self.assertEqual(first, "Caf\u00e9 topic\n\nsecond line")
        self.assertEqual(first, second)

    def test_symbol_only_text_survives_but_blank_and_control_only_text_do_not(self):
        self.assertEqual(normalize_document_text("  \u222b  \u221a  \u2260  \u00b1  "), "\u222b \u221a \u2260 \u00b1")
        self.assertEqual(normalize_document_text("  \u2192  \u21d4  \u2026  "), "\u2192 \u21d4 \u2026")

        for rejected in ("   \t\r\n  ", "\x00\u200b"):
            with self.subTest(rejected=repr(rejected)):
                with self.assertRaises(DocumentExtractionError) as raised:
                    normalize_document_text(rejected)
                self.assertEqual(raised.exception.code, ERROR_NO_EXTRACTABLE_TEXT)

    def test_segmentation_is_deterministic_contiguous_and_bounded(self):
        text = normalize_document_text(
            "\n\n".join(
                f"Paragraph {index}. " + ("lesson content " * 80)
                for index in range(12)
            )
        )

        first = segment_document_text(text)
        second = segment_document_text(text)

        self.assertEqual(first, second)
        self.assertEqual("".join(segment.text for segment in first), text)
        self.assertTrue(all(segment.character_count == len(segment.text) for segment in first))
        self.assertTrue(
            all(
                TARGET_SEGMENT_MIN_CHARACTERS <= len(segment.text)
                <= TARGET_SEGMENT_MAX_CHARACTERS
                for segment in first[:-1]
            )
        )
        self.assertLessEqual(len(first[-1].text), TARGET_SEGMENT_MAX_CHARACTERS)

    def test_long_unbroken_block_uses_stable_hard_splits_without_loss(self):
        text = "A" * (TARGET_SEGMENT_MAX_CHARACTERS * 2 + 17)

        segments = segment_document_text(text)

        self.assertEqual([len(segment.text) for segment in segments], [6000, 6000, 17])
        self.assertEqual("".join(segment.text for segment in segments), text)
