"""Bounded, deterministic text extraction for untrusted learning documents.

This module is deliberately independent of HTTP requests, users, persistence,
and AI generation. Callers provide an expected document type plus bytes (or a
binary file-like object) and receive normalized blocks and contiguous text
segments. All dependency failures are converted to fixed domain errors.
"""

from __future__ import annotations

import io
import re
import unicodedata
import zipfile
from dataclasses import dataclass
from pathlib import PureWindowsPath
from typing import BinaryIO

from docx import Document
from docx.table import Table
from docx.text.paragraph import Paragraph
from lxml import etree
from pypdf import PdfReader
from pypdf import apply_configuration
from pypdf.errors import LimitReachedError
from pypdf.generic import ContentStream
from pypdf.generic import DictionaryObject


MAX_DOCUMENT_BYTES = 4 * 1024 * 1024
MAX_PDF_PAGES = 100
MAX_NORMALIZED_TEXT_CHARACTERS = 100_000
TARGET_SEGMENT_MIN_CHARACTERS = 4_000
TARGET_SEGMENT_MAX_CHARACTERS = 6_000

DOCX_MAX_MEMBERS = 1_000
DOCX_MAX_MEMBER_UNCOMPRESSED_BYTES = 16 * 1024 * 1024
DOCX_MAX_TOTAL_UNCOMPRESSED_BYTES = 32 * 1024 * 1024

PDF_MAX_FORM_DATA_BYTES = 512 * 1024
PDF_MAX_DECODED_STREAM_BYTES = PDF_MAX_FORM_DATA_BYTES
PDF_MAX_PAGE_TREE_ENTRIES = MAX_PDF_PAGES * 4 + 16
PDF_MAX_PAGE_TREE_DEPTH = 32
PDF_MAX_XFORM_INVOCATIONS = 32

DOCUMENT_TYPE_DOCX = "docx"
DOCUMENT_TYPE_PDF = "pdf"
SUPPORTED_DOCUMENT_TYPES = frozenset({DOCUMENT_TYPE_DOCX, DOCUMENT_TYPE_PDF})

ERROR_INVALID_FILE = "document.invalid_file"
ERROR_UNSUPPORTED_TYPE = "document.unsupported_type"
ERROR_TOO_LARGE = "document.too_large"
ERROR_MALFORMED = "document.malformed"
ERROR_ENCRYPTED = "document.encrypted"
ERROR_PAGE_LIMIT_EXCEEDED = "document.page_limit_exceeded"
ERROR_NO_EXTRACTABLE_TEXT = "document.no_extractable_text"
ERROR_EXTRACTED_TEXT_TOO_LARGE = "document.extracted_text_too_large"
ERROR_UNSAFE_CONTAINER = "document.unsafe_container"

_SAFE_ERROR_DETAILS = {
    ERROR_INVALID_FILE: "The uploaded file does not match the selected document type.",
    ERROR_UNSUPPORTED_TYPE: "This document type is not supported.",
    ERROR_TOO_LARGE: "The document must be 4 MiB or smaller.",
    ERROR_MALFORMED: "The document could not be read.",
    ERROR_ENCRYPTED: "Encrypted or password-protected documents are not supported.",
    ERROR_PAGE_LIMIT_EXCEEDED: "PDF documents may contain at most 100 pages.",
    ERROR_NO_EXTRACTABLE_TEXT: "Upload a document containing readable text.",
    ERROR_EXTRACTED_TEXT_TOO_LARGE: (
        "The document contains too much extracted text."
    ),
    ERROR_UNSAFE_CONTAINER: "The document contains an unsupported or unsafe package.",
}

_DOCX_MAIN_CONTENT_TYPE = (
    "application/vnd.openxmlformats-officedocument."
    "wordprocessingml.document.main+xml"
)
_OFFICE_DOCUMENT_RELATIONSHIP_SUFFIX = "/officeDocument"
_UNSAFE_RELATIONSHIP_SUFFIXES = ("/oleObject", "/package", "/vbaProject")
_ZIP_SIGNATURES = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")
_HORIZONTAL_WHITESPACE_RE = re.compile(r"[^\S\n]+")
_EXCESSIVE_BLANK_LINES_RE = re.compile(r"\n{3,}")
_SENTENCE_BOUNDARY_RE = re.compile(r"(?<=[.!?])(?:[\"')\]]*)\s+")


class DocumentExtractionError(Exception):
    """Safe, bounded failure raised for every rejected document."""

    def __init__(self, code: str):
        if code not in _SAFE_ERROR_DETAILS:
            raise ValueError("Unknown document extraction error code.")
        self.code = code
        self.detail = _SAFE_ERROR_DETAILS[code]
        super().__init__(self.detail)


@dataclass(frozen=True)
class DocumentBlock:
    """One normalized source block in canonical document order."""

    index: int
    source: str
    text: str


@dataclass(frozen=True)
class DocumentSegment:
    """One contiguous, non-overlapping slice of normalized document text."""

    index: int
    text: str
    character_count: int
    source_block_indexes: tuple[int, ...]


@dataclass(frozen=True)
class ExtractedDocument:
    document_type: str
    text: str
    blocks: tuple[DocumentBlock, ...]
    segments: tuple[DocumentSegment, ...]


def _raise(code: str) -> None:
    raise DocumentExtractionError(code)


def _read_bounded(source: bytes | bytearray | memoryview | BinaryIO) -> bytes:
    if isinstance(source, (bytes, bytearray, memoryview)):
        content = bytes(source)
    else:
        read = getattr(source, "read", None)
        if not callable(read):
            _raise(ERROR_INVALID_FILE)
        declared_size = getattr(source, "size", None)
        if isinstance(declared_size, int) and declared_size > MAX_DOCUMENT_BYTES:
            _raise(ERROR_TOO_LARGE)
        try:
            content = read(MAX_DOCUMENT_BYTES + 1)
        except Exception:  # noqa: BLE001 - input adapters must fail with a safe category
            _raise(ERROR_INVALID_FILE)
        if not isinstance(content, bytes):
            _raise(ERROR_INVALID_FILE)

    if len(content) > MAX_DOCUMENT_BYTES:
        _raise(ERROR_TOO_LARGE)
    if not content:
        _raise(ERROR_INVALID_FILE)
    return content


def _normalize_text(value: str) -> str:
    value = unicodedata.normalize("NFC", value.replace("\r\n", "\n").replace("\r", "\n"))
    value = "".join(
        character
        for character in value
        if character in {"\n", "\t"}
        or not unicodedata.category(character).startswith("C")
    )
    value = _HORIZONTAL_WHITESPACE_RE.sub(" ", value)
    value = "\n".join(line.strip(" ") for line in value.split("\n"))
    value = _EXCESSIVE_BLANK_LINES_RE.sub("\n\n", value)
    return value.strip()


def normalize_document_text(value: str) -> str:
    """Normalize extracted text without summarizing or rewriting it."""

    if not isinstance(value, str):
        _raise(ERROR_INVALID_FILE)
    normalized = _normalize_text(value)
    if not normalized:
        _raise(ERROR_NO_EXTRACTABLE_TEXT)
    if len(normalized) > MAX_NORMALIZED_TEXT_CHARACTERS:
        _raise(ERROR_EXTRACTED_TEXT_TOO_LARGE)
    return normalized


def _safe_xml_root(content: bytes):
    try:
        parser = etree.XMLParser(
            resolve_entities=False,
            no_network=True,
            load_dtd=False,
            huge_tree=False,
            recover=False,
        )
        root = etree.fromstring(content, parser=parser)
    except (etree.XMLSyntaxError, TypeError, ValueError):
        _raise(ERROR_MALFORMED)
    if root.getroottree().docinfo.doctype:
        _raise(ERROR_UNSAFE_CONTAINER)
    return root


def _local_name(element) -> str:
    try:
        return etree.QName(element).localname
    except (TypeError, ValueError):
        _raise(ERROR_MALFORMED)


def _canonical_zip_name(name: str) -> str | None:
    if not name or "\\" in name or "\x00" in name:
        return None
    windows_path = PureWindowsPath(name)
    if name.startswith("/") or windows_path.is_absolute() or windows_path.drive:
        return None

    is_directory = name.endswith("/")
    path_without_trailing_separator = name[:-1] if is_directory else name
    components = path_without_trailing_separator.split("/")
    if not path_without_trailing_separator or any(
        component in {"", ".", ".."} for component in components
    ):
        return None

    canonical = unicodedata.normalize("NFC", "/".join(components))
    if is_directory:
        canonical += "/"
    return canonical.casefold()


def _read_zip_part(package: zipfile.ZipFile, name: str) -> bytes:
    try:
        return package.read(name)
    except (KeyError, OSError, RuntimeError, ValueError, zipfile.BadZipFile):
        _raise(ERROR_MALFORMED)


def _validate_docx_package(content: bytes) -> None:
    if not content.startswith(_ZIP_SIGNATURES):
        _raise(ERROR_INVALID_FILE)
    try:
        package = zipfile.ZipFile(io.BytesIO(content))
    except (OSError, ValueError, zipfile.BadZipFile):
        _raise(ERROR_MALFORMED)

    with package:
        members = package.infolist()
        if len(members) > DOCX_MAX_MEMBERS:
            _raise(ERROR_UNSAFE_CONTAINER)

        names = [member.filename for member in members]
        canonical_names = []
        total_expanded = 0
        for member in members:
            canonical_name = _canonical_zip_name(member.filename)
            if canonical_name is None:
                _raise(ERROR_UNSAFE_CONTAINER)
            canonical_names.append(canonical_name)
            if member.flag_bits & 0x1:
                _raise(ERROR_ENCRYPTED)
            if member.file_size > DOCX_MAX_MEMBER_UNCOMPRESSED_BYTES:
                _raise(ERROR_UNSAFE_CONTAINER)
            total_expanded += member.file_size
            if total_expanded > DOCX_MAX_TOTAL_UNCOMPRESSED_BYTES:
                _raise(ERROR_UNSAFE_CONTAINER)
        if len(canonical_names) != len(set(canonical_names)):
            _raise(ERROR_UNSAFE_CONTAINER)

        required_parts = {"[Content_Types].xml", "_rels/.rels", "word/document.xml"}
        if not required_parts.issubset(names):
            _raise(ERROR_MALFORMED)

        lowered_names = {name.casefold() for name in names}
        if any(
            name.startswith(("word/embeddings/", "word/activex/"))
            or name.endswith("/vbaproject.bin")
            or name == "word/vbaproject.bin"
            for name in lowered_names
        ):
            _raise(ERROR_UNSAFE_CONTAINER)

        try:
            corrupt_member = package.testzip()
        except (OSError, RuntimeError, ValueError, zipfile.BadZipFile):
            _raise(ERROR_MALFORMED)
        if corrupt_member is not None:
            _raise(ERROR_MALFORMED)

        xml_roots = {}
        for name in names:
            lowered = name.casefold()
            if lowered.endswith(".xml") or lowered.endswith(".rels"):
                xml_roots[name] = _safe_xml_root(_read_zip_part(package, name))

        content_types_root = xml_roots["[Content_Types].xml"]
        main_content_type = None
        for element in content_types_root.iter():
            content_type = (element.get("ContentType") or "").casefold()
            if "macroenabled" in content_type or "vbaproject" in content_type:
                _raise(ERROR_UNSAFE_CONTAINER)
            if (
                _local_name(element) == "Override"
                and element.get("PartName") == "/word/document.xml"
            ):
                main_content_type = element.get("ContentType")
        if main_content_type != _DOCX_MAIN_CONTENT_TYPE:
            _raise(ERROR_MALFORMED)

        office_document_target = None
        for name, root in xml_roots.items():
            if not name.casefold().endswith(".rels"):
                continue
            for relationship in root.iter():
                if _local_name(relationship) != "Relationship":
                    continue
                relationship_type = relationship.get("Type") or ""
                if (relationship.get("TargetMode") or "").casefold() == "external":
                    _raise(ERROR_UNSAFE_CONTAINER)
                if relationship_type.casefold().endswith(
                    tuple(suffix.casefold() for suffix in _UNSAFE_RELATIONSHIP_SUFFIXES)
                ):
                    _raise(ERROR_UNSAFE_CONTAINER)
                if (
                    name == "_rels/.rels"
                    and relationship_type.endswith(_OFFICE_DOCUMENT_RELATIONSHIP_SUFFIX)
                ):
                    office_document_target = relationship.get("Target")

        if (office_document_target or "").lstrip("/") != "word/document.xml":
            _raise(ERROR_MALFORMED)


def _append_block(blocks: list[DocumentBlock], *, source: str, text: str) -> None:
    normalized = _normalize_text(text)
    if normalized:
        blocks.append(
            DocumentBlock(index=len(blocks), source=source, text=normalized)
        )


def _extract_docx_blocks(content: bytes) -> tuple[DocumentBlock, ...]:
    try:
        _validate_docx_package(content)
        document = Document(io.BytesIO(content))
        inner_content = document.iter_inner_content()
        blocks: list[DocumentBlock] = []
        paragraph_number = 0
        table_number = 0
        for item in inner_content:
            if isinstance(item, Paragraph):
                paragraph_number += 1
                _append_block(
                    blocks,
                    source=f"paragraph:{paragraph_number}",
                    text=item.text,
                )
            elif isinstance(item, Table):
                table_number += 1
                seen_table_cells = set()
                for row_number, row in enumerate(item.rows, start=1):
                    unique_cell_text = []
                    for cell in row.cells:
                        cell_element = cell._tc  # noqa: SLF001 - OOXML identity is authoritative
                        if cell_element in seen_table_cells:
                            continue
                        seen_table_cells.add(cell_element)
                        unique_cell_text.append(cell.text)
                    cell_text = " | ".join(unique_cell_text)
                    _append_block(
                        blocks,
                        source=f"table:{table_number}:row:{row_number}",
                        text=cell_text,
                    )
        return tuple(blocks)
    except DocumentExtractionError:
        raise
    except Exception:  # noqa: BLE001 - dependency errors become one safe category
        _raise(ERROR_MALFORMED)


def _validate_pdf_xform_workload(page, pdf) -> None:
    """Reject excessive Form reuse before pypdf concatenates extracted text."""

    invocation_count = 0
    cached_operations = {}

    def operations_for(obj, *, is_page=False):
        cache_key = id(obj)
        if cache_key not in cached_operations:
            content_stream = (
                obj.get_contents()
                if is_page
                else ContentStream(obj, pdf, "bytes")
            )
            if (
                not is_page
                and content_stream is not None
                and len(content_stream.get_data()) > PDF_MAX_FORM_DATA_BYTES
            ):
                _raise(ERROR_MALFORMED)
            cached_operations[cache_key] = (
                tuple(content_stream.operations) if content_stream is not None else ()
            )
        return cached_operations[cache_key]

    def inspect_object(obj, *, active_form_ids=frozenset(), is_page=False):
        nonlocal invocation_count

        form_operations = operations_for(obj) if not is_page else None
        resources = obj.get_inherited(
            key="/Resources",
            default=DictionaryObject(),
        )
        resources = resources.get_object()
        if not isinstance(resources, DictionaryObject):
            raise ValueError("PDF resources are malformed.")
        xobjects_reference = resources.get("/XObject")
        if xobjects_reference is None:
            return
        xobjects = xobjects_reference.get_object()
        if not isinstance(xobjects, DictionaryObject):
            raise ValueError("PDF XObjects are malformed.")

        operations = (
            operations_for(obj, is_page=True)
            if is_page
            else form_operations
        )
        for operands, operator in operations:
            if operator != b"Do" or not operands:
                continue
            form = xobjects[operands[0]].get_object()
            if str(form.get("/Subtype")) == "/Image":
                continue

            form_id = id(form)
            if form_id in active_form_ids:
                continue

            invocation_count += 1
            if invocation_count > PDF_MAX_XFORM_INVOCATIONS:
                _raise(ERROR_MALFORMED)
            inspect_object(
                form,
                active_form_ids=active_form_ids | {form_id},
            )

    inspect_object(page, is_page=True)


def _extract_pdf_blocks(content: bytes) -> tuple[DocumentBlock, ...]:
    if not content.startswith(b"%PDF-"):
        _raise(ERROR_INVALID_FILE)
    try:
        with apply_configuration(
            maximum_declared_stream_length=MAX_DOCUMENT_BYTES,
            array_based_stream_maximum_output_length=PDF_MAX_DECODED_STREAM_BYTES,
            jbig2_maximum_output_length=PDF_MAX_DECODED_STREAM_BYTES,
            lzw_maximum_output_length=PDF_MAX_DECODED_STREAM_BYTES,
            run_length_maximum_output_length=PDF_MAX_DECODED_STREAM_BYTES,
            zlib_maximum_output_length=PDF_MAX_DECODED_STREAM_BYTES,
            zlib_maximum_recovery_input_length=MAX_DOCUMENT_BYTES,
            image_maximum_buffer_size=PDF_MAX_DECODED_STREAM_BYTES,
            page_tree_maximum_entries=PDF_MAX_PAGE_TREE_ENTRIES,
            page_tree_maximum_depth=PDF_MAX_PAGE_TREE_DEPTH,
            xform_maximum_invocations_per_extraction=PDF_MAX_XFORM_INVOCATIONS,
        ):
            reader = PdfReader(io.BytesIO(content), strict=True)
            if reader.is_encrypted:
                _raise(ERROR_ENCRYPTED)
            try:
                page_count = len(reader.pages)
            except LimitReachedError:
                _raise(ERROR_PAGE_LIMIT_EXCEEDED)
            if page_count > MAX_PDF_PAGES:
                _raise(ERROR_PAGE_LIMIT_EXCEEDED)

            blocks: list[DocumentBlock] = []
            cumulative_characters = 0
            for page_number, page in enumerate(reader.pages, start=1):
                _validate_pdf_xform_workload(page, reader)
                extracted = page.extract_text() or ""
                normalized = _normalize_text(extracted)
                if not normalized:
                    continue
                additional_characters = len(normalized) + (2 if blocks else 0)
                cumulative_characters += additional_characters
                if cumulative_characters > MAX_NORMALIZED_TEXT_CHARACTERS:
                    _raise(ERROR_EXTRACTED_TEXT_TOO_LARGE)
                blocks.append(
                    DocumentBlock(
                        index=len(blocks),
                        source=f"page:{page_number}",
                        text=normalized,
                    )
                )
            return tuple(blocks)
    except DocumentExtractionError:
        raise
    except Exception:  # noqa: BLE001 - dependency errors become one safe category
        _raise(ERROR_MALFORMED)


def _block_spans(blocks: tuple[DocumentBlock, ...]) -> tuple[tuple[int, int, int], ...]:
    spans = []
    offset = 0
    for block in blocks:
        start = offset
        end = start + len(block.text)
        spans.append((block.index, start, end))
        offset = end + 2
    return tuple(spans)


def _split_position(text: str, start: int) -> int:
    maximum = min(start + TARGET_SEGMENT_MAX_CHARACTERS, len(text))
    if maximum == len(text):
        return maximum
    minimum = min(start + TARGET_SEGMENT_MIN_CHARACTERS, maximum)

    paragraph = text.rfind("\n\n", minimum, maximum)
    if paragraph >= minimum:
        return paragraph + 2

    sentence_end = None
    for match in _SENTENCE_BOUNDARY_RE.finditer(text, minimum, maximum):
        sentence_end = match.end()
    if sentence_end is not None:
        return sentence_end

    whitespace_end = None
    for match in re.finditer(r"\s+", text[minimum:maximum]):
        whitespace_end = minimum + match.end()
    return whitespace_end or maximum


def segment_document_text(
    text: str,
    *,
    blocks: tuple[DocumentBlock, ...] = (),
) -> tuple[DocumentSegment, ...]:
    """Split normalized text into stable, contiguous 4k-6k target segments."""

    normalized = normalize_document_text(text)
    if normalized != text:
        text = normalized
        blocks = ()

    spans = _block_spans(blocks) if blocks else ()
    segments = []
    start = 0
    while start < len(text):
        end = _split_position(text, start)
        segment_text = text[start:end]
        source_indexes = tuple(
            block_index
            for block_index, block_start, block_end in spans
            if block_start < end and block_end > start
        )
        segments.append(
            DocumentSegment(
                index=len(segments),
                text=segment_text,
                character_count=len(segment_text),
                source_block_indexes=source_indexes,
            )
        )
        start = end
    return tuple(segments)


def _build_result(
    document_type: str,
    blocks: tuple[DocumentBlock, ...],
) -> ExtractedDocument:
    combined = "\n\n".join(block.text for block in blocks)
    normalized = normalize_document_text(combined)
    return ExtractedDocument(
        document_type=document_type,
        text=normalized,
        blocks=blocks,
        segments=segment_document_text(normalized, blocks=blocks),
    )


def validate_and_extract_document(
    source: bytes | bytearray | memoryview | BinaryIO,
    *,
    document_type: str,
) -> ExtractedDocument:
    """Validate and extract one DOCX or text-readable PDF entirely in memory."""

    if document_type not in SUPPORTED_DOCUMENT_TYPES:
        _raise(ERROR_UNSUPPORTED_TYPE)
    content = _read_bounded(source)
    if document_type == DOCUMENT_TYPE_DOCX:
        return _build_result(document_type, _extract_docx_blocks(content))
    return _build_result(document_type, _extract_pdf_blocks(content))
