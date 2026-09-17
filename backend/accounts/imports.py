import csv
import io
from collections import Counter
from dataclasses import dataclass
from datetime import date
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.db import connection
from django.db import transaction
from django.db.models.functions import Lower
from openpyxl import load_workbook
from rest_framework import serializers

from academics.models import Section
from academics.models import StudentEnrollment
from academics.services import create_student_enrollment


MAX_IMPORT_UPLOAD_BYTES = 2 * 1024 * 1024
MAX_IMPORT_ROWS = 1000
IMPORT_HEADERS = ("username", "first_name", "last_name", "email")
STUDENT_ROSTER = "STUDENT_ROSTER"
TEACHER = "TEACHER"
PARENT_GUARDIAN = "PARENT_GUARDIAN"
# One positive bigint key reserved for serializing bulk-import confirmations.
BULK_IMPORT_CONFIRMATION_LOCK_KEY = 1_734_209_441

User = get_user_model()
IMPORT_ROLE_BY_KIND = {
    STUDENT_ROSTER: User.Role.STUDENT,
    TEACHER: User.Role.TEACHER,
    PARENT_GUARDIAN: User.Role.PARENT,
}


class BulkImportRequestError(Exception):
    def __init__(self, errors):
        super().__init__("The bulk import request is invalid.")
        self.errors = errors


class BulkImportConflict(Exception):
    def __init__(self, preview):
        super().__init__("The bulk import can no longer be confirmed.")
        self.preview = preview


class BulkImportCreationError(Exception):
    pass


@dataclass(frozen=True)
class ImportCell:
    value: object
    is_formula: bool = False


@dataclass(frozen=True)
class ImportRow:
    row_number: int
    cells: dict[str, ImportCell]


def _field_error(message):
    return [message]


def _raise_file_error(message):
    raise BulkImportRequestError({"file": _field_error(message)})


def _is_blank(value):
    return value is None or (isinstance(value, str) and not value.strip())


def _validate_headers(values):
    headers = list(values)
    if any(not isinstance(value, str) for value in headers):
        _raise_file_error("Column headers must be text.")
    if len(headers) != len(set(headers)):
        _raise_file_error("The file contains duplicate column headers.")

    missing = [header for header in IMPORT_HEADERS if header not in headers]
    unknown = [header for header in headers if header not in IMPORT_HEADERS]
    errors = []
    if missing:
        errors.append(f"Missing required columns: {', '.join(missing)}.")
    if unknown:
        errors.append(f"Unknown columns are not allowed: {', '.join(unknown)}.")
    if errors:
        raise BulkImportRequestError({"file": errors})
    return headers


def _parse_csv(content):
    try:
        text = content.decode("utf-8-sig")
        records = list(csv.reader(io.StringIO(text), strict=True))
    except (UnicodeDecodeError, csv.Error):
        _raise_file_error("Upload a readable UTF-8 CSV file.")
    if not records:
        _raise_file_error("The file must include a header row.")

    headers = _validate_headers(records[0])
    rows = []
    for row_number, values in enumerate(records[1:], start=2):
        if len(values) > len(headers):
            _raise_file_error("A data row contains more values than the header row.")
        padded = values + [""] * (len(headers) - len(values))
        if all(_is_blank(value) for value in padded):
            continue
        rows.append(
            ImportRow(
                row_number=row_number,
                cells={
                    header: ImportCell(
                        value=value,
                        is_formula=value.lstrip().startswith("="),
                    )
                    for header, value in zip(headers, padded)
                },
            )
        )
        if len(rows) > MAX_IMPORT_ROWS:
            _raise_file_error(
                f"The file may contain at most {MAX_IMPORT_ROWS} nonblank data rows."
            )
    return rows


def _parse_xlsx(content):
    try:
        workbook = load_workbook(
            io.BytesIO(content),
            read_only=True,
            data_only=False,
            keep_links=False,
        )
    except Exception:
        _raise_file_error("Upload a readable .xlsx file.")

    try:
        worksheet = workbook.active
        iterator = worksheet.iter_rows()
        header_cells = next(iterator, None)
        if header_cells is None:
            _raise_file_error("The file must include a header row.")
        if any(cell.data_type == "f" for cell in header_cells):
            _raise_file_error("Formula cells are not allowed in the header row.")
        headers = _validate_headers([cell.value for cell in header_cells])

        rows = []
        for row_number, cells in enumerate(iterator, start=2):
            values = [cell.value for cell in cells]
            if len(values) > len(headers) and any(
                not _is_blank(value) for value in values[len(headers):]
            ):
                _raise_file_error(
                    "A data row contains a value outside the declared columns."
                )
            relevant = list(cells[: len(headers)])
            if len(relevant) < len(headers):
                relevant.extend([None] * (len(headers) - len(relevant)))
            if all(
                cell is None or _is_blank(cell.value)
                for cell in relevant
            ):
                continue
            rows.append(
                ImportRow(
                    row_number=row_number,
                    cells={
                        header: ImportCell(
                            value=(cell.value if cell is not None else None),
                            is_formula=(cell is not None and cell.data_type == "f"),
                        )
                        for header, cell in zip(headers, relevant)
                    },
                )
            )
            if len(rows) > MAX_IMPORT_ROWS:
                _raise_file_error(
                    f"The file may contain at most {MAX_IMPORT_ROWS} nonblank data rows."
                )
        return rows
    except (BulkImportRequestError, StopIteration):
        raise
    except Exception:
        _raise_file_error("Upload a readable .xlsx file.")
    finally:
        workbook.close()


def _read_import_rows(upload):
    if upload.size > MAX_IMPORT_UPLOAD_BYTES:
        _raise_file_error("The upload must be 2 MiB or smaller.")
    extension = Path(upload.name or "").suffix.lower()
    if extension not in {".csv", ".xlsx"}:
        _raise_file_error("Upload a .csv or .xlsx file.")
    try:
        content = upload.read(MAX_IMPORT_UPLOAD_BYTES + 1)
    except (OSError, ValueError):
        _raise_file_error("The uploaded file could not be read.")
    if len(content) > MAX_IMPORT_UPLOAD_BYTES:
        _raise_file_error("The upload must be 2 MiB or smaller.")
    if extension == ".csv":
        return _parse_csv(content)
    return _parse_xlsx(content)


def _normalize_cell(field_name, cell):
    if cell.is_formula:
        return "", _field_error("Formula cells are not allowed.")
    value = cell.value
    if value is None:
        return "", []
    if not isinstance(value, str):
        if field_name == "username" and isinstance(value, (int, float)):
            return "", _field_error(
                "Format usernames and identifiers as text before uploading."
            )
        return "", _field_error("Enter text in this column.")
    return value.strip(), []


def _append_error(errors, field_name, message):
    errors.setdefault(field_name, []).append(message)


def _validate_rows(rows):
    username_field = User._meta.get_field("username")
    first_name_field = User._meta.get_field("first_name")
    last_name_field = User._meta.get_field("last_name")
    email_field = User._meta.get_field("email")
    normalized = []

    for row in rows:
        data = {}
        errors = {}
        for field_name in IMPORT_HEADERS:
            value, cell_errors = _normalize_cell(field_name, row.cells[field_name])
            data[field_name] = value
            if cell_errors:
                errors[field_name] = cell_errors

        username = data["username"]
        if not errors.get("username"):
            if not username:
                _append_error(errors, "username", "Enter a username.")
            else:
                try:
                    username_field.run_validators(username)
                except DjangoValidationError as exc:
                    errors["username"] = list(exc.messages)

        for field_name, model_field in (
            ("first_name", first_name_field),
            ("last_name", last_name_field),
        ):
            if not errors.get(field_name) and len(data[field_name]) > model_field.max_length:
                _append_error(
                    errors,
                    field_name,
                    f"Ensure this value has at most {model_field.max_length} characters.",
                )

        email = data["email"]
        if not errors.get("email") and email:
            if len(email) > email_field.max_length:
                _append_error(
                    errors,
                    "email",
                    f"Ensure this value has at most {email_field.max_length} characters.",
                )
            else:
                try:
                    validate_email(email)
                except DjangoValidationError:
                    _append_error(errors, "email", "Enter a valid email address.")

        normalized.append(
            {
                "row_number": row.row_number,
                "data": data,
                "errors": errors,
            }
        )

    username_counts = Counter(
        item["data"]["username"].lower()
        for item in normalized
        if item["data"]["username"]
        and "username" not in item["errors"]
    )
    valid_usernames = set(username_counts)
    existing_usernames = set(
        User.objects.annotate(normalized_username=Lower("username"))
        .filter(normalized_username__in=valid_usernames)
        .values_list("normalized_username", flat=True)
    )
    for item in normalized:
        username = item["data"]["username"]
        key = username.lower()
        if not username or "username" in item["errors"]:
            continue
        if username_counts[key] > 1:
            _append_error(
                item["errors"],
                "username",
                "This username appears more than once in the file.",
            )
        if key in existing_usernames:
            _append_error(
                item["errors"],
                "username",
                "A user with this username already exists.",
            )
    return normalized


class StudentRosterContextSerializer(serializers.Serializer):
    section_id = serializers.IntegerField(min_value=1)
    start_date = serializers.DateField()
    end_date = serializers.DateField(required=False, allow_null=True)


def _validate_student_context(data):
    serializer = StudentRosterContextSerializer(data=data)
    serializer.is_valid(raise_exception=False)
    if serializer.errors:
        raise BulkImportRequestError(serializer.errors)

    values = serializer.validated_data
    section = (
        Section.objects.select_related("academic_year", "grade_level")
        .filter(pk=values["section_id"])
        .first()
    )
    if section is None:
        raise BulkImportRequestError(
            {"section_id": _field_error("Select a valid section.")}
        )

    candidate = StudentEnrollment(
        section=section,
        start_date=values["start_date"],
        end_date=values.get("end_date"),
    )
    try:
        candidate.full_clean(exclude=("student",), validate_unique=False)
    except DjangoValidationError as exc:
        errors = {}
        for field_name, messages in exc.message_dict.items():
            response_field = "section_id" if field_name == "section" else field_name
            errors[response_field] = list(messages)
        raise BulkImportRequestError(errors) from exc

    return {
        "section": {
            "id": section.pk,
            "name": section.name,
        },
        "academic_year": {
            "id": section.academic_year.pk,
            "name": section.academic_year.name,
            "starts_on": section.academic_year.starts_on.isoformat(),
            "ends_on": section.academic_year.ends_on.isoformat(),
        },
        "grade_level": {
            "id": section.grade_level.pk,
            "name": section.grade_level.name,
        },
        "start_date": values["start_date"].isoformat(),
        "end_date": (
            values["end_date"].isoformat() if values.get("end_date") else None
        ),
    }


def build_bulk_import_preview(data):
    request_fields = set(data)
    allowed_fields = {"kind", "file", "section_id", "start_date", "end_date"}
    unexpected = sorted(request_fields - allowed_fields)
    if unexpected:
        raise BulkImportRequestError(
            {
                field_name: _field_error("This field is not allowed.")
                for field_name in unexpected
            }
        )

    kind = data.get("kind")
    if kind not in IMPORT_ROLE_BY_KIND:
        raise BulkImportRequestError(
            {"kind": _field_error("Select a valid import kind.")}
        )
    upload = data.get("file")
    if upload is None or not hasattr(upload, "read"):
        raise BulkImportRequestError({"file": _field_error("Upload a file.")})

    context_fields = {"section_id", "start_date", "end_date"}
    supplied_context_fields = request_fields & context_fields
    if kind == STUDENT_ROSTER:
        context_data = {
            field_name: data.get(field_name)
            for field_name in context_fields
            if field_name in data
        }
        if context_data.get("end_date") == "":
            context_data["end_date"] = None
        context = _validate_student_context(context_data)
    else:
        if supplied_context_fields:
            raise BulkImportRequestError(
                {
                    field_name: _field_error(
                        "This field is only allowed for student roster imports."
                    )
                    for field_name in sorted(supplied_context_fields)
                }
            )
        context = None

    rows = _validate_rows(_read_import_rows(upload))
    invalid_rows = sum(bool(row["errors"]) for row in rows)
    return {
        "kind": kind,
        "summary": {
            "total_rows": len(rows),
            "valid_rows": len(rows) - invalid_rows,
            "invalid_rows": invalid_rows,
            "can_confirm": bool(rows) and invalid_rows == 0,
        },
        "context": context,
        "rows": rows,
        "errors": {},
    }


def _acquire_bulk_import_confirmation_lock():
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT pg_advisory_xact_lock(%s::bigint)",
            [BULK_IMPORT_CONFIRMATION_LOCK_KEY],
        )


def _create_imported_user(*, data, role):
    return User.objects.create_user(
        username=data["username"],
        first_name=data["first_name"],
        last_name=data["last_name"],
        email=data["email"],
        role=role,
        is_active=True,
        is_staff=False,
        is_superuser=False,
        password=None,
    )


def _safe_user_result(user):
    return {
        "id": user.pk,
        "username": user.username,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "email": user.email,
        "role": user.role,
    }


def confirm_bulk_import(data):
    try:
        with transaction.atomic():
            _acquire_bulk_import_confirmation_lock()
            preview = build_bulk_import_preview(data)
            if not preview["summary"]["can_confirm"]:
                raise BulkImportConflict(preview)

            role = IMPORT_ROLE_BY_KIND[preview["kind"]]
            context = preview["context"]
            section = None
            start_date = None
            end_date = None
            if preview["kind"] == STUDENT_ROSTER:
                section = Section.objects.get(pk=context["section"]["id"])
                start_date = date.fromisoformat(context["start_date"])
                end_date = (
                    date.fromisoformat(context["end_date"])
                    if context["end_date"] is not None
                    else None
                )

            result_rows = []
            created_enrollments = 0
            for row in preview["rows"]:
                user = _create_imported_user(data=row["data"], role=role)
                enrollment_result = None
                if preview["kind"] == STUDENT_ROSTER:
                    enrollment = create_student_enrollment(
                        student=user,
                        section=section,
                        start_date=start_date,
                        end_date=end_date,
                    )
                    created_enrollments += 1
                    enrollment_result = {
                        "id": enrollment.pk,
                        "section_id": enrollment.section_id,
                        "start_date": enrollment.start_date.isoformat(),
                        "end_date": (
                            enrollment.end_date.isoformat()
                            if enrollment.end_date is not None
                            else None
                        ),
                    }
                result_rows.append(
                    {
                        "row_number": row["row_number"],
                        "user": _safe_user_result(user),
                        "student_enrollment": enrollment_result,
                    }
                )

            return {
                "kind": preview["kind"],
                "summary": {
                    "created_users": len(result_rows),
                    "created_enrollments": created_enrollments,
                },
                "context": context,
                "rows": result_rows,
            }
    except (BulkImportRequestError, BulkImportConflict):
        raise
    except Exception as exc:
        raise BulkImportCreationError from exc
