from django.core.exceptions import NON_FIELD_ERRORS
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from django.db import OperationalError
from django.db import transaction
from django.db.models import ProtectedError
from django.db.models import Prefetch
from django.db.models import RestrictedError
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from rest_framework import status
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole
from accounts.permissions import IsTeacherOrAdmin
from accounts.permissions import IsTeacherRole
from notifications.admin_events import record_admin_failure

from .models import AcademicYear
from .models import CurriculumFramework
from .models import CurriculumSubject
from .models import GradeLevel
from .models import Section
from .models import Skill
from .models import StudentEnrollment
from .models import Subject
from .models import TeachingClass
from .models import TeacherClassAssignment
from .serializers import AcademicYearSerializer
from .serializers import AcademicYearWriteSerializer
from .serializers import AdminDashboardSummarySerializer
from .serializers import CurriculumFrameworkConfigSerializer
from .serializers import CurriculumFrameworkWriteSerializer
from .serializers import CurriculumSubjectConfigSerializer
from .serializers import CurriculumSubjectWriteSerializer
from .serializers import GradeLevelConfigSerializer
from .serializers import GradeLevelWriteSerializer
from .serializers import SectionSerializer
from .serializers import SectionWriteSerializer
from .serializers import SkillListSerializer
from .serializers import SkillConfigSerializer
from .serializers import SkillConfigWriteSerializer
from .serializers import StudentEnrollmentSerializer
from .serializers import StudentEnrollmentWriteSerializer
from .serializers import SubjectConfigSerializer
from .serializers import SubjectWriteSerializer
from .serializers import TeachingClassSerializer
from .serializers import TeachingClassWriteSerializer
from .serializers import TeacherClassAssignmentSerializer
from .serializers import TeacherClassAssignmentWriteSerializer
from .serializers import TeacherMyClassesPageSerializer
from .serializers import TeacherClassRosterPageSerializer
from .services import activate_academic_year
from .services import AcademicAuditError
from .services import get_admin_dashboard_summary
from .services import get_teacher_my_classes
from .services import get_teacher_class_roster
from .services import inspect_curriculum_deletion
from .services import create_teacher_class_assignment
from .services import create_student_enrollment
from .services import delete_teacher_class_assignment
from .services import update_teacher_class_assignment
from .services import update_student_enrollment


def _teacher_read_pagination(request):
    allowed = {"page", "page_size"}
    if set(request.query_params) - allowed:
        raise DRFValidationError({"detail": "Invalid pagination parameters."})
    values = {"page": 1, "page_size": 25}
    for key in allowed:
        supplied = request.query_params.getlist(key)
        if not supplied:
            continue
        raw = supplied[0]
        if (len(supplied) != 1 or not raw or len(raw) > 16
            or not raw.isascii() or not raw.isdecimal()):
            raise DRFValidationError({"detail": "Invalid pagination parameters."})
        value = int(raw)
        if value < 1 or value > 9_007_199_254_740_991 or (key == "page_size" and value > 50):
            raise DRFValidationError({"detail": "Invalid pagination parameters."})
        values[key] = value
    return values


class TeacherAcademicReadAPIView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherRole)

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


class TeacherMyClassesView(TeacherAcademicReadAPIView):
    def get(self, request):
        pagination = _teacher_read_pagination(request)
        data = get_teacher_my_classes(request.user, as_of=timezone.localdate(), **pagination)
        return Response(TeacherMyClassesPageSerializer(data).data)


class TeacherClassRosterView(TeacherAcademicReadAPIView):
    def get(self, request, teaching_class_id):
        if teaching_class_id < 1 or teaching_class_id > 9_007_199_254_740_991:
            raise Http404
        pagination = _teacher_read_pagination(request)
        data = get_teacher_class_roster(request.user, teaching_class_id,
                                        as_of=timezone.localdate(), **pagination)
        return Response(TeacherClassRosterPageSerializer(data).data)


def _parse_positive_int(raw_value):
    """Parses a required positive integer, returning None if invalid.

    Unlike `_as_int_or_none`, this rejects non-positive values (zero,
    negative) and is used where the caller must reject the request rather
    than silently return an empty filtered result.
    """
    try:
        parsed = int(raw_value)
    except (TypeError, ValueError):
        return None
    return parsed if parsed > 0 else None


class SkillListView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def get(self, request):
        skills = Skill.objects.filter(is_active=True)

        raw_values = request.query_params.getlist("curriculum_subject")
        if raw_values:
            if len(raw_values) > 1:
                return Response(
                    {
                        "curriculum_subject": [
                            "Provide only one curriculum_subject value."
                        ]
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            curriculum_subject_id = _parse_positive_int(raw_values[0])
            if curriculum_subject_id is None:
                return Response(
                    {
                        "curriculum_subject": [
                            "Enter a valid curriculum subject ID."
                        ]
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            skills = skills.filter(
                curriculum_subjects__id=curriculum_subject_id
            ).distinct()

        skills = skills.order_by("name")
        return Response(SkillListSerializer(skills, many=True).data)


class CurriculumSubjectOfferingListView(APIView):
    """Read-only active Curriculum Offerings for assessment authoring.

    Distinct from CurriculumSubjectConfigListView (admin-only, includes
    inactive records, supports config filters): teachers need read access
    to select a Curriculum Offering while creating/editing an Assessment,
    but must never see inactive offerings or reach the admin config surface.
    """

    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def get(self, request):
        curriculum_subjects = (
            CurriculumSubject.objects.select_related(
                "framework", "subject", "grade_level"
            )
            .filter(is_active=True)
            .order_by(
                "framework__name",
                "framework__code",
                "grade_level__position",
                "subject__name",
                "id",
            )
        )
        return Response(
            CurriculumSubjectConfigSerializer(
                curriculum_subjects, many=True
            ).data
        )


def _include_inactive(request):
    """True only for an explicit include_inactive=true query param.

    Anything else — missing, false, 0, or invalid text — must not include
    inactive rows, per the read-API contract.
    """
    return request.query_params.get("include_inactive") == "true"


def _as_int_or_none(raw_value):
    """Parses a query-param integer ID, returning None if it isn't one.

    Used to build a deliberately-empty filter for an unparsable ID instead
    of letting the ORM raise and turn into a 500.
    """
    try:
        return int(raw_value)
    except (TypeError, ValueError):
        return None


class CurriculumConfigAPIView(APIView):
    """Base for the general curriculum configuration read endpoints.

    Admin-only, read-only: every endpoint in this module lists or retrieves
    an existing general curriculum model, never mutates one.
    """

    permission_classes = (IsAuthenticated, IsAdminRole)

    def handle_exception(self, exc):
        from audit_logs.services import AuditWriteError
        if isinstance(exc, (AcademicAuditError, AuditWriteError)):
            return Response(
                {"detail": "Academic change could not be completed. Please try again."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return super().handle_exception(exc)


class AdminDashboardSummaryView(APIView):
    """Bounded, read-only operational summary for the Admin dashboard."""

    permission_classes = (IsAuthenticated, IsAdminRole)

    def get(self, request):
        summary = get_admin_dashboard_summary()
        return Response(AdminDashboardSummarySerializer(summary).data)


class AcademicYearListCreateView(CurriculumConfigAPIView):
    def get(self, request):
        academic_years = AcademicYear.objects.order_by("-starts_on", "-id")
        return Response(AcademicYearSerializer(academic_years, many=True).data)

    def post(self, request):
        serializer = AcademicYearWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        academic_year = serializer.save()
        return Response(
            AcademicYearSerializer(academic_year).data,
            status=status.HTTP_201_CREATED,
        )


class AcademicYearDetailView(CurriculumConfigAPIView):
    def patch(self, request, pk):
        academic_year = get_object_or_404(AcademicYear, pk=pk)
        serializer = AcademicYearWriteSerializer(
            academic_year,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        academic_year = serializer.save()
        return Response(AcademicYearSerializer(academic_year).data)


@method_decorator(transaction.non_atomic_requests, name="dispatch")
class AcademicYearActivateView(CurriculumConfigAPIView):
    def post(self, request, pk):
        get_object_or_404(AcademicYear, pk=pk)
        try:
            academic_year = activate_academic_year(year_id=pk)
        except OperationalError as exc:
            record_admin_failure(actor=request.user, operation="year_activation",
                                 target_id=pk, error=exc)
            return Response(
                {"detail": "The School Year could not be activated. Please try again."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response(AcademicYearSerializer(academic_year).data)


class SectionListCreateView(CurriculumConfigAPIView):
    def get(self, request):
        sections = Section.objects.select_related(
            "academic_year", "grade_level"
        )
        return Response(SectionSerializer(sections, many=True).data)

    def post(self, request):
        serializer = SectionWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        section = serializer.save()
        return Response(
            SectionSerializer(section).data,
            status=status.HTTP_201_CREATED,
        )


class SectionDetailView(CurriculumConfigAPIView):
    def patch(self, request, pk):
        section = get_object_or_404(
            Section.objects.select_related("academic_year", "grade_level"),
            pk=pk,
        )
        serializer = SectionWriteSerializer(
            section,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        section = serializer.save()
        return Response(SectionSerializer(section).data)


class TeachingClassListCreateView(CurriculumConfigAPIView):
    def get(self, request):
        teaching_classes = TeachingClass.objects.select_related(
            "section",
            "section__academic_year",
            "section__grade_level",
            "subject",
        )
        return Response(
            TeachingClassSerializer(teaching_classes, many=True).data
        )

    def post(self, request):
        serializer = TeachingClassWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        teaching_class = serializer.save()
        return Response(
            TeachingClassSerializer(teaching_class).data,
            status=status.HTTP_201_CREATED,
        )


class TeachingClassDetailView(CurriculumConfigAPIView):
    def patch(self, request, pk):
        teaching_class = get_object_or_404(
            TeachingClass.objects.select_related(
                "section",
                "section__academic_year",
                "section__grade_level",
                "subject",
            ),
            pk=pk,
        )
        serializer = TeachingClassWriteSerializer(
            teaching_class,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        teaching_class = serializer.save()
        return Response(TeachingClassSerializer(teaching_class).data)


def _teacher_class_assignment_queryset():
    return TeacherClassAssignment.objects.select_related(
        "teaching_class",
        "teaching_class__section",
        "teaching_class__section__academic_year",
        "teaching_class__section__grade_level",
        "teaching_class__subject",
        "teacher",
    )


def _raise_domain_validation_error(exc):
    if hasattr(exc, "message_dict"):
        detail = dict(exc.message_dict)
        non_field_messages = detail.pop(NON_FIELD_ERRORS, None)
        if non_field_messages:
            detail["non_field_errors"] = non_field_messages
    else:
        detail = {"non_field_errors": exc.messages}
    raise DRFValidationError(detail=detail) from exc


class TeacherClassAssignmentListCreateView(CurriculumConfigAPIView):
    def get(self, request):
        assignments = _teacher_class_assignment_queryset()
        raw_values = request.query_params.getlist("teaching_class")
        if raw_values:
            if len(raw_values) > 1:
                return Response(
                    {
                        "teaching_class": [
                            "Provide only one teaching_class value."
                        ]
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            teaching_class_id = _parse_positive_int(raw_values[0])
            if teaching_class_id is None:
                return Response(
                    {
                        "teaching_class": [
                            "Enter a valid teaching class ID."
                        ]
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            assignments = assignments.filter(
                teaching_class_id=teaching_class_id
            )
        return Response(
            TeacherClassAssignmentSerializer(assignments, many=True).data
        )

    def post(self, request):
        serializer = TeacherClassAssignmentWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            assignment = create_teacher_class_assignment(
                actor=request.user,
                **serializer.validated_data
            )
        except DjangoValidationError as exc:
            _raise_domain_validation_error(exc)
        assignment = get_object_or_404(
            _teacher_class_assignment_queryset(),
            pk=assignment.pk,
        )
        return Response(
            TeacherClassAssignmentSerializer(assignment).data,
            status=status.HTTP_201_CREATED,
        )


class TeacherClassAssignmentDetailView(CurriculumConfigAPIView):
    def patch(self, request, pk):
        get_object_or_404(TeacherClassAssignment, pk=pk)
        serializer = TeacherClassAssignmentWriteSerializer(
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        try:
            assignment = update_teacher_class_assignment(
                assignment_id=pk,
                actor=request.user,
                **serializer.validated_data,
            )
        except TeacherClassAssignment.DoesNotExist as exc:
            raise Http404 from exc
        except DjangoValidationError as exc:
            _raise_domain_validation_error(exc)
        assignment = get_object_or_404(
            _teacher_class_assignment_queryset(),
            pk=assignment.pk,
        )
        return Response(TeacherClassAssignmentSerializer(assignment).data)

    def delete(self, request, pk):
        get_object_or_404(TeacherClassAssignment, pk=pk)
        try:
            delete_teacher_class_assignment(assignment_id=pk, actor=request.user)
        except TeacherClassAssignment.DoesNotExist as exc:
            raise Http404 from exc
        except DjangoValidationError as exc:
            _raise_domain_validation_error(exc)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _student_enrollment_queryset():
    return StudentEnrollment.objects.select_related(
        "student",
        "section",
        "section__academic_year",
        "section__grade_level",
    )


class StudentEnrollmentListCreateView(CurriculumConfigAPIView):
    def get(self, request):
        enrollments = _student_enrollment_queryset()
        raw_values = request.query_params.getlist("section")
        if raw_values:
            if len(raw_values) > 1:
                return Response(
                    {"section": ["Provide only one section value."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            section_id = _parse_positive_int(raw_values[0])
            if section_id is None:
                return Response(
                    {"section": ["Enter a valid section ID."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            enrollments = enrollments.filter(section_id=section_id)
        return Response(StudentEnrollmentSerializer(enrollments, many=True).data)

    def post(self, request):
        serializer = StudentEnrollmentWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            enrollment = create_student_enrollment(actor=request.user, **serializer.validated_data)
        except DjangoValidationError as exc:
            _raise_domain_validation_error(exc)
        enrollment = get_object_or_404(
            _student_enrollment_queryset(),
            pk=enrollment.pk,
        )
        return Response(
            StudentEnrollmentSerializer(enrollment).data,
            status=status.HTTP_201_CREATED,
        )


class StudentEnrollmentDetailView(CurriculumConfigAPIView):
    def patch(self, request, pk):
        get_object_or_404(StudentEnrollment, pk=pk)
        serializer = StudentEnrollmentWriteSerializer(
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        try:
            enrollment = update_student_enrollment(
                enrollment_id=pk,
                actor=request.user,
                **serializer.validated_data,
            )
        except StudentEnrollment.DoesNotExist as exc:
            raise Http404 from exc
        except DjangoValidationError as exc:
            _raise_domain_validation_error(exc)
        enrollment = get_object_or_404(
            _student_enrollment_queryset(),
            pk=enrollment.pk,
        )
        return Response(StudentEnrollmentSerializer(enrollment).data)


DELETION_BLOCKED_ACTIVE_MESSAGE = (
    "Deactivate this record before it can be permanently deleted."
)
DELETION_BLOCKED_DEPENDENCIES_MESSAGE = (
    "This record still has dependent data and cannot be permanently deleted."
)
DELETION_RACE_MESSAGE = (
    "This record's dependencies changed and it can no longer be safely deleted."
)


def _deletion_preview_payload(instance, resource_type):
    """Builds the one stable preview contract from inspect_curriculum_deletion().

    Reuses the service's own dependency keys, labels, counts, and
    deterministic ordering as the single source of truth — no dependency
    counting is duplicated here.
    """
    assessment = inspect_curriculum_deletion(instance)
    blocker_count = assessment.total_dependencies
    return {
        "resource_type": resource_type,
        "resource_id": instance.pk,
        "is_active": instance.is_active,
        "requires_deactivation": instance.is_active,
        "has_blockers": blocker_count > 0,
        "blocker_count": blocker_count,
        "can_delete": not instance.is_active and blocker_count == 0,
        "dependencies": [
            dependency.as_dict() for dependency in assessment.dependencies
        ],
    }


class CurriculumDeletionPreviewAPIView(CurriculumConfigAPIView):
    """Shared, read-only deletion-preview endpoint for one curriculum model.

    Subclasses set ``model`` and ``resource_type``; ``select_related`` is
    optional and only affects query efficiency, never the response shape.
    """

    model = None
    resource_type = None
    select_related = ()

    def get(self, request, pk):
        queryset = self.model.objects.all()
        if self.select_related:
            queryset = queryset.select_related(*self.select_related)
        instance = get_object_or_404(queryset, pk=pk)
        return Response(_deletion_preview_payload(instance, self.resource_type))


def _save_curriculum(serializer, actor):
    from audit_logs.services import curriculum_snapshot, record_success
    from audit_logs.admin_support import curriculum_target
    with transaction.atomic():
        before = None
        if serializer.instance is not None:
            current = get_object_or_404(type(serializer.instance).objects.select_for_update(), pk=serializer.instance.pk)
            before = curriculum_snapshot(current)
            # Validate again against the locked row, not the stale pre-lock object.
            serializer = type(serializer)(current, data=serializer.initial_data, partial=serializer.partial)
            serializer.is_valid(raise_exception=True)
        instance = serializer.save()
        if before != curriculum_snapshot(instance):
            record_success(actor=actor, action="CURRICULUM_CHANGED",
                           target_type=curriculum_target(instance),
                           target_id=instance.pk, channel="ADMIN_UI")
        return instance


def _perform_safe_delete(model, pk, actor):
    """Re-checks the current database state and deletes only if safe.

    Never trusts a prior preview response: the active-flag and dependency
    counts are both re-read from the database, under a row lock, inside the
    same transaction that performs the delete.
    """
    try:
        with transaction.atomic():
            instance = get_object_or_404(
                model.objects.select_for_update(), pk=pk
            )
            if instance.is_active:
                return Response(
                    {
                        "code": "active_record",
                        "detail": DELETION_BLOCKED_ACTIVE_MESSAGE,
                    },
                    status=status.HTTP_409_CONFLICT,
                )
            assessment = inspect_curriculum_deletion(instance)
            if assessment.total_dependencies > 0:
                return Response(
                    {
                        "code": "has_dependencies",
                        "detail": DELETION_BLOCKED_DEPENDENCIES_MESSAGE,
                        "blocker_count": assessment.total_dependencies,
                        "dependencies": [
                            dependency.as_dict()
                            for dependency in assessment.dependencies
                        ],
                    },
                    status=status.HTTP_409_CONFLICT,
                )
            from audit_logs.services import record_success
            record_success(actor=actor, action="CURRICULUM_CHANGED",
                           target_type={GradeLevel: "GRADE_LEVEL", Subject: "SUBJECT", Skill: "SKILL",
                                        CurriculumFramework: "CURRICULUM_FRAMEWORK", CurriculumSubject: "CURRICULUM_SUBJECT"}[model],
                           target_id=instance.pk, channel="ADMIN_UI")
            instance.delete()
    except (ProtectedError, RestrictedError, IntegrityError):
        return Response(
            {"code": "deletion_conflict", "detail": DELETION_RACE_MESSAGE},
            status=status.HTTP_409_CONFLICT,
        )
    return Response(status=status.HTTP_204_NO_CONTENT)


class GradeLevelConfigListView(CurriculumConfigAPIView):
    def get(self, request):
        queryset = GradeLevel.objects.order_by("position", "name", "id")
        if not _include_inactive(request):
            queryset = queryset.filter(is_active=True)
        return Response(GradeLevelConfigSerializer(queryset, many=True).data)

    def post(self, request):
        serializer = GradeLevelWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        grade_level = _save_curriculum(serializer, request.user)
        return Response(
            GradeLevelConfigSerializer(grade_level).data,
            status=status.HTTP_201_CREATED,
        )


class GradeLevelConfigDetailView(CurriculumConfigAPIView):
    def get(self, request, pk):
        grade_level = get_object_or_404(GradeLevel, pk=pk)
        return Response(GradeLevelConfigSerializer(grade_level).data)

    def patch(self, request, pk):
        grade_level = get_object_or_404(GradeLevel, pk=pk)
        serializer = GradeLevelWriteSerializer(
            grade_level, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        grade_level = _save_curriculum(serializer, request.user)
        return Response(GradeLevelConfigSerializer(grade_level).data)

    def delete(self, request, pk):
        return _perform_safe_delete(GradeLevel, pk, request.user)


class GradeLevelDeletionPreviewView(CurriculumDeletionPreviewAPIView):
    model = GradeLevel
    resource_type = "grade_level"


class SubjectConfigListView(CurriculumConfigAPIView):
    def get(self, request):
        queryset = Subject.objects.select_related("parent_subject").order_by(
            "name", "id"
        )
        if not _include_inactive(request):
            queryset = queryset.filter(is_active=True)
        return Response(SubjectConfigSerializer(queryset, many=True).data)

    def post(self, request):
        serializer = SubjectWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        subject = _save_curriculum(serializer, request.user)
        return Response(
            SubjectConfigSerializer(subject).data,
            status=status.HTTP_201_CREATED,
        )


class SubjectConfigDetailView(CurriculumConfigAPIView):
    def get(self, request, pk):
        subject = get_object_or_404(
            Subject.objects.select_related("parent_subject"),
            pk=pk,
        )
        return Response(SubjectConfigSerializer(subject).data)

    def patch(self, request, pk):
        subject = get_object_or_404(
            Subject.objects.select_related("parent_subject"),
            pk=pk,
        )
        serializer = SubjectWriteSerializer(
            subject, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        subject = _save_curriculum(serializer, request.user)
        return Response(SubjectConfigSerializer(subject).data)

    def delete(self, request, pk):
        return _perform_safe_delete(Subject, pk, request.user)


class SubjectDeletionPreviewView(CurriculumDeletionPreviewAPIView):
    model = Subject
    resource_type = "subject"
    select_related = ("parent_subject",)


class CurriculumFrameworkConfigListView(CurriculumConfigAPIView):
    def get(self, request):
        queryset = CurriculumFramework.objects.order_by("name", "code", "id")
        if not _include_inactive(request):
            queryset = queryset.filter(is_active=True)
        return Response(
            CurriculumFrameworkConfigSerializer(queryset, many=True).data
        )

    def post(self, request):
        serializer = CurriculumFrameworkWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        framework = _save_curriculum(serializer, request.user)
        return Response(
            CurriculumFrameworkConfigSerializer(framework).data,
            status=status.HTTP_201_CREATED,
        )


class CurriculumFrameworkConfigDetailView(CurriculumConfigAPIView):
    def get(self, request, pk):
        framework = get_object_or_404(CurriculumFramework, pk=pk)
        return Response(CurriculumFrameworkConfigSerializer(framework).data)

    def patch(self, request, pk):
        framework = get_object_or_404(CurriculumFramework, pk=pk)
        serializer = CurriculumFrameworkWriteSerializer(
            framework, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        framework = _save_curriculum(serializer, request.user)
        return Response(CurriculumFrameworkConfigSerializer(framework).data)

    def delete(self, request, pk):
        return _perform_safe_delete(CurriculumFramework, pk, request.user)


class CurriculumFrameworkDeletionPreviewView(CurriculumDeletionPreviewAPIView):
    model = CurriculumFramework
    resource_type = "curriculum_framework"


class CurriculumSubjectConfigListView(CurriculumConfigAPIView):
    def get(self, request):
        queryset = CurriculumSubject.objects.select_related(
            "framework", "subject", "grade_level"
        ).order_by(
            "framework__name",
            "framework__code",
            "grade_level__position",
            "subject__name",
            "id",
        )
        if not _include_inactive(request):
            queryset = queryset.filter(is_active=True)

        framework_id = request.query_params.get("framework")
        if framework_id is not None:
            queryset = queryset.filter(framework_id=_as_int_or_none(framework_id))

        grade_level_id = request.query_params.get("grade_level")
        if grade_level_id is not None:
            queryset = queryset.filter(
                grade_level_id=_as_int_or_none(grade_level_id)
            )

        subject_id = request.query_params.get("subject")
        if subject_id is not None:
            queryset = queryset.filter(subject_id=_as_int_or_none(subject_id))

        course_type = request.query_params.get("course_type")
        if course_type is not None:
            queryset = queryset.filter(course_type=course_type)

        track = request.query_params.get("track")
        if track is not None:
            queryset = queryset.filter(track=track)

        return Response(
            CurriculumSubjectConfigSerializer(queryset, many=True).data
        )

    def post(self, request):
        serializer = CurriculumSubjectWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        curriculum_subject = _save_curriculum(serializer, request.user)
        return Response(
            CurriculumSubjectConfigSerializer(curriculum_subject).data,
            status=status.HTTP_201_CREATED,
        )


class CurriculumSubjectConfigDetailView(CurriculumConfigAPIView):
    def get(self, request, pk):
        curriculum_subject = get_object_or_404(
            CurriculumSubject.objects.select_related(
                "framework", "subject", "grade_level"
            ),
            pk=pk,
        )
        return Response(
            CurriculumSubjectConfigSerializer(curriculum_subject).data
        )

    def patch(self, request, pk):
        curriculum_subject = get_object_or_404(
            CurriculumSubject.objects.select_related(
                "framework", "subject", "grade_level"
            ),
            pk=pk,
        )
        serializer = CurriculumSubjectWriteSerializer(
            curriculum_subject, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        curriculum_subject = _save_curriculum(serializer, request.user)
        return Response(
            CurriculumSubjectConfigSerializer(curriculum_subject).data
        )

    def delete(self, request, pk):
        return _perform_safe_delete(CurriculumSubject, pk, request.user)


class CurriculumSubjectDeletionPreviewView(CurriculumDeletionPreviewAPIView):
    model = CurriculumSubject
    resource_type = "curriculum_subject"
    select_related = ("framework", "subject", "grade_level")


def _skill_config_queryset():
    curriculum_subjects = CurriculumSubject.objects.select_related(
        "framework",
        "subject",
        "grade_level",
    )
    return Skill.objects.prefetch_related(
        Prefetch("curriculum_subjects", queryset=curriculum_subjects)
    ).order_by("name", "id")


class SkillConfigListView(CurriculumConfigAPIView):
    def get(self, request):
        queryset = _skill_config_queryset()
        if not _include_inactive(request):
            queryset = queryset.filter(is_active=True)

        search = request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(name__icontains=search)

        raw_values = request.query_params.getlist("curriculum_subject")
        if raw_values:
            if len(raw_values) > 1:
                return Response(
                    {
                        "curriculum_subject": [
                            "Provide only one curriculum_subject value."
                        ]
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            curriculum_subject_id = _parse_positive_int(raw_values[0])
            if curriculum_subject_id is None:
                return Response(
                    {
                        "curriculum_subject": [
                            "Enter a valid curriculum subject ID."
                        ]
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            queryset = queryset.filter(
                curriculum_subjects__id=curriculum_subject_id
            ).distinct()

        return Response(SkillConfigSerializer(queryset, many=True).data)

    def post(self, request):
        serializer = SkillConfigWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        skill = _save_curriculum(serializer, request.user)
        skill = get_object_or_404(_skill_config_queryset(), pk=skill.pk)
        return Response(
            SkillConfigSerializer(skill).data,
            status=status.HTTP_201_CREATED,
        )


class SkillConfigDetailView(CurriculumConfigAPIView):
    def get(self, request, pk):
        skill = get_object_or_404(_skill_config_queryset(), pk=pk)
        return Response(SkillConfigSerializer(skill).data)

    def patch(self, request, pk):
        skill = get_object_or_404(_skill_config_queryset(), pk=pk)
        serializer = SkillConfigWriteSerializer(
            skill,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        skill = _save_curriculum(serializer, request.user)
        skill = get_object_or_404(_skill_config_queryset(), pk=skill.pk)
        return Response(SkillConfigSerializer(skill).data)

    def delete(self, request, pk):
        return _perform_safe_delete(Skill, pk, request.user)


class SkillDeletionPreviewView(CurriculumDeletionPreviewAPIView):
    model = Skill
    resource_type = "skill"
