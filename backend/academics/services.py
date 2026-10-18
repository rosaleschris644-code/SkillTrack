from dataclasses import dataclass

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import UNUSABLE_PASSWORD_PREFIX
from django.core.exceptions import PermissionDenied
from django.core.exceptions import ValidationError
from django.db import connection
from django.db import transaction
from django.db.models import Count
from django.db.models import Case
from django.db.models import F
from django.db.models import Exists
from django.db.models import OuterRef
from django.db.models import Q
from django.db.models import Subquery
from django.db.models import Value
from django.db.models import When
from django.db.models.functions import Coalesce
from django.http import Http404
from django.utils import timezone

from audit_logs.models import AuditAction, AuditResult, AuditTarget
from audit_logs.services import record_audit_event

from .models import AcademicYear
from .models import CurriculumFramework
from .models import CurriculumSubject
from .models import GradeLevel
from .models import Section
from .models import Skill
from .models import StudentEnrollment
from .models import Subject
from .models import TeacherClassAssignment
from .models import TeachingClass


ACADEMIC_YEAR_ACTIVATION_LOCK_KEY = 874_230_011


def _require_active_teacher(actor):
    user_model = get_user_model()
    if not user_model.objects.filter(
        pk=getattr(actor, "pk", None), role=user_model.Role.TEACHER, is_active=True,
    ).exists():
        raise PermissionDenied


def _teacher_my_classes_queryset(actor, as_of, *, current_only=False):
    """Select one live own staffing period per operational class.

    Current periods precede future periods, then start date and PK break ties.
    Ownership and account eligibility stay inside this query so it can also
    authorize the roster's Section subquery, rather than just a prior lookup.
    """
    assignments = TeacherClassAssignment.objects.filter(
        teacher_id=actor.pk, teacher__role=get_user_model().Role.TEACHER,
        teacher__is_active=True, role__in=TeacherClassAssignment.Role.values,
        teaching_class_id=OuterRef("pk"),
    ).annotate(
        _effective_end=Coalesce("end_date", "teaching_class__section__academic_year__ends_on"),
    ).filter(
        Q(_effective_end__gte=as_of),
        start_date__gte=F("teaching_class__section__academic_year__starts_on"),
        start_date__lte=F("teaching_class__section__academic_year__ends_on"),
        _effective_end__gte=F("start_date"),
        _effective_end__lte=F("teaching_class__section__academic_year__ends_on"),
    )
    if current_only:
        assignments = assignments.filter(start_date__lte=as_of)
    selected = assignments.annotate(
        _priority=Case(When(start_date__lte=as_of, then=Value(0)), default=Value(1)),
    ).order_by("_priority", "start_date", "pk")
    classes = TeachingClass.objects.filter(
        is_active=True, subject__is_active=True,
        section__grade_level__is_active=True, section__academic_year__is_active=True,
        section__academic_year__ends_on__gte=as_of,
    )
    if current_only:
        classes = classes.filter(section__academic_year__starts_on__lte=as_of)
    return classes.select_related("section__academic_year", "section__grade_level", "subject").annotate(
        _assignment_id=Subquery(selected.values("pk")[:1]),
        _assignment_role=Subquery(selected.values("role")[:1]),
        _assignment_start=Subquery(selected.values("start_date")[:1]),
        _assignment_end=Subquery(selected.values("_effective_end")[:1]),
    ).filter(_assignment_id__isnull=False)


def _teacher_class_metadata(teaching_class, as_of):
    section = teaching_class.section
    year = section.academic_year
    current = teaching_class._assignment_start <= as_of
    return {
        "id": teaching_class.pk,
        "academic_year": {"id": year.pk, "name": year.name, "starts_on": year.starts_on, "ends_on": year.ends_on},
        "section": {"id": section.pk, "name": section.name},
        "grade_level": {"id": section.grade_level_id, "name": section.grade_level.name},
        "subject": {"id": teaching_class.subject_id, "name": teaching_class.subject.name},
        "teacher_assignment": {
            "id": teaching_class._assignment_id, "role": teaching_class._assignment_role,
            "start_date": teaching_class._assignment_start, "effective_end_date": teaching_class._assignment_end,
            "status": "CURRENT" if current else "UPCOMING",
        },
        "roster_available": current and year.starts_on <= as_of <= year.ends_on,
    }


def get_teacher_my_classes(actor, *, as_of, page=1, page_size=25):
    _require_active_teacher(actor)
    classes = _teacher_my_classes_queryset(actor, as_of)
    total = classes.count()
    offset = (page - 1) * page_size
    return {
        "as_of": as_of, "page": page, "page_size": page_size, "total": total,
        "results": [_teacher_class_metadata(item, as_of) for item in classes[offset:offset + page_size]],
    }


def get_teacher_class_roster(actor, teaching_class_id, *, as_of, page=1, page_size=25):
    """Live Section roster; no enrollment or staffing history is returned.

    Each roster SQL read includes the effective ownership subquery. A final
    eligibility check catches revocation observed after the initial metadata
    read. This is not a locked snapshot: changes after the final read may still
    race the response; subsequent requests always re-evaluate current records.
    """
    _require_active_teacher(actor)
    authorized = _teacher_my_classes_queryset(actor, as_of, current_only=True).filter(pk=teaching_class_id)
    teaching_class = authorized.first()
    if teaching_class is None:
        raise Http404
    # A concurrent class move must not mix the original metadata with a new
    # Section's students. A fresh request may authorize the new class context.
    authorized = authorized.filter(
        section_id=teaching_class.section_id, subject_id=teaching_class.subject_id,
        section__academic_year_id=teaching_class.section.academic_year_id,
        section__grade_level_id=teaching_class.section.grade_level_id,
    )
    metadata = _teacher_class_metadata(teaching_class, as_of)
    enrollments = StudentEnrollment.objects.filter(
        section_id__in=Subquery(authorized.values("section_id")),
        student__role=get_user_model().Role.STUDENT, student__is_active=True,
        start_date__lte=as_of, start_date__gte=F("section__academic_year__starts_on"),
    ).annotate(_effective_end=Coalesce("end_date", "section__academic_year__ends_on")).filter(
        Q(_effective_end__gte=as_of), _effective_end__gte=F("start_date"),
        _effective_end__lte=F("section__academic_year__ends_on"),
    ).order_by("student__last_name", "student__first_name", "student__username", "student_id").values(
        "student_id", "student__username", "student__first_name", "student__last_name",
    ).distinct()
    total = enrollments.count()
    offset = (page - 1) * page_size
    results = [{
        "id": item["student_id"], "username": item["student__username"],
        "first_name": item["student__first_name"], "last_name": item["student__last_name"],
    } for item in enrollments[offset:offset + page_size]]
    if not authorized.exists():
        raise Http404
    return {
        "as_of": as_of, "page": page, "page_size": page_size, "total": total,
        "teaching_class": metadata, "results": results,
    }


def _admin_dashboard_year_state(academic_year, reference_date):
    if reference_date < academic_year.starts_on:
        return "UPCOMING"
    if reference_date > academic_year.ends_on:
        return "ENDED"
    return "CURRENT"


def get_admin_dashboard_summary() -> dict:
    """Return bounded, school-wide operational readiness counts for Admins.

    An operational class is active itself and has both an active Subject and
    active Grade Level. The same definition drives the class total, section
    completeness, and Primary-Teacher coverage so inactive references cannot
    make setup appear complete.

    Academic-year-dependent values are deliberately unavailable when there is
    no active year or the selected active year has already ended. Global
    curriculum/account metrics are still computed in those states.
    """
    local_date = timezone.localdate()
    academic_year = AcademicYear.objects.filter(is_active=True).first()

    user_model = get_user_model()
    user_counts = user_model.objects.aggregate(
        active_students_total=Count(
            "id",
            filter=Q(role=user_model.Role.STUDENT, is_active=True),
        ),
        managed_accounts_awaiting_setup=Count(
            "id",
            filter=Q(
                role__in=(
                    user_model.Role.TEACHER,
                    user_model.Role.STUDENT,
                    user_model.Role.PARENT,
                ),
                password__startswith=UNUSABLE_PASSWORD_PREFIX,
            ),
        ),
    )

    effective_offerings = CurriculumSubject.objects.filter(
        is_active=True,
        framework__is_active=True,
        subject__is_active=True,
        grade_level__is_active=True,
    )
    active_skill = Skill.objects.filter(
        is_active=True,
        curriculum_subjects=OuterRef("pk"),
    )
    offering_counts = effective_offerings.annotate(
        has_active_skill=Exists(active_skill),
    ).aggregate(
        effective_active_offerings_total=Count("id"),
        effective_active_offerings_without_active_skills=Count(
            "id",
            filter=Q(has_active_skill=False),
        ),
    )

    active_year_payload = None
    operational_reference_date = None
    school_setup = {
        "sections_total": None,
        "sections_without_active_classes": None,
        "active_teaching_classes_total": None,
        "active_teaching_classes_without_primary_teacher": None,
        "active_students_total": user_counts["active_students_total"],
        "active_students_without_relevant_enrollment": None,
    }
    active_year_grade_levels_without_offerings = None

    if academic_year is not None:
        year_state = _admin_dashboard_year_state(academic_year, local_date)
        active_year_payload = {
            "id": academic_year.pk,
            "name": academic_year.name,
            "starts_on": academic_year.starts_on,
            "ends_on": academic_year.ends_on,
            "state": year_state,
        }
        if year_state == "CURRENT":
            operational_reference_date = local_date
        elif year_state == "UPCOMING":
            operational_reference_date = academic_year.starts_on

    if operational_reference_date is not None:
        operational_classes = TeachingClass.objects.filter(
            is_active=True,
            section__academic_year=academic_year,
            section__grade_level__is_active=True,
            subject__is_active=True,
        )

        operational_class_for_section = operational_classes.filter(
            section_id=OuterRef("pk"),
        )
        section_counts = Section.objects.filter(
            academic_year=academic_year,
        ).annotate(
            has_operational_class=Exists(operational_class_for_section),
        ).aggregate(
            sections_total=Count("id"),
            sections_without_active_classes=Count(
                "id",
                filter=Q(has_operational_class=False),
            ),
        )

        valid_primary_assignment = TeacherClassAssignment.objects.filter(
            teaching_class_id=OuterRef("pk"),
            role=TeacherClassAssignment.Role.PRIMARY,
            teacher__role=user_model.Role.TEACHER,
            teacher__is_active=True,
            start_date__lte=operational_reference_date,
        ).filter(
            Q(end_date__isnull=True)
            | Q(end_date__gte=operational_reference_date)
        )
        class_counts = operational_classes.annotate(
            has_valid_primary_teacher=Exists(valid_primary_assignment),
        ).aggregate(
            active_teaching_classes_total=Count("id"),
            active_teaching_classes_without_primary_teacher=Count(
                "id",
                filter=Q(has_valid_primary_teacher=False),
            ),
        )

        relevant_enrollment = StudentEnrollment.objects.filter(
            student_id=OuterRef("pk"),
            section__academic_year=academic_year,
            start_date__lte=operational_reference_date,
        ).filter(
            Q(end_date__isnull=True)
            | Q(end_date__gte=operational_reference_date)
        )
        active_students_without_relevant_enrollment = (
            user_model.objects.filter(
                role=user_model.Role.STUDENT,
                is_active=True,
            )
            .annotate(has_relevant_enrollment=Exists(relevant_enrollment))
            .filter(has_relevant_enrollment=False)
            .count()
        )

        effective_offering_for_grade = effective_offerings.filter(
            grade_level_id=OuterRef("pk"),
        )
        active_year_grade_levels_without_offerings = (
            GradeLevel.objects.filter(sections__academic_year=academic_year)
            .annotate(
                has_effective_offering=Exists(effective_offering_for_grade),
            )
            .filter(has_effective_offering=False)
            .distinct()
            .count()
        )

        school_setup.update(
            section_counts,
            **class_counts,
            active_students_without_relevant_enrollment=(
                active_students_without_relevant_enrollment
            ),
        )

    return {
        "active_academic_year": active_year_payload,
        "operational_reference_date": operational_reference_date,
        "school_setup": school_setup,
        "curriculum": {
            **offering_counts,
            "active_year_grade_levels_without_offerings": (
                active_year_grade_levels_without_offerings
            ),
        },
        "accounts": {
            "managed_accounts_awaiting_setup": user_counts[
                "managed_accounts_awaiting_setup"
            ],
        },
    }


def activate_academic_year(*, year_id: int) -> AcademicYear:
    with transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT pg_advisory_xact_lock(%s)",
                [ACADEMIC_YEAR_ACTIVATION_LOCK_KEY],
            )

        target = AcademicYear.objects.select_for_update().get(pk=year_id)
        list(
            AcademicYear.objects.select_for_update()
            .filter(is_active=True)
            .exclude(pk=target.pk)
            .order_by("pk")
        )

        AcademicYear.objects.filter(is_active=True).exclude(
            pk=target.pk,
        ).update(is_active=False)
        AcademicYear.objects.filter(pk=target.pk).update(is_active=True)
        target.refresh_from_db(fields=("is_active",))
        return target


def lock_teacher_assignment_scope(*, teaching_class_ids, teacher_ids):
    teaching_class_ids = sorted({item for item in teaching_class_ids if item})
    teacher_ids = sorted({item for item in teacher_ids if item})
    list(
        TeachingClass.objects.select_for_update()
        .filter(pk__in=teaching_class_ids)
        .order_by("pk")
    )
    user_model = TeacherClassAssignment._meta.get_field("teacher").remote_field.model
    list(
        user_model.objects.select_for_update()
        .filter(pk__in=teacher_ids)
        .order_by("pk")
    )
    return list(
        TeacherClassAssignment.objects.select_for_update()
        .filter(teaching_class_id__in=teaching_class_ids)
        .order_by("pk")
    )


def _save_validated_assignment(assignment):
    assignment.full_clean()
    assignment._skip_assignment_validation = True
    try:
        assignment.save()
    finally:
        del assignment._skip_assignment_validation
    return assignment


class AcademicAuditError(Exception):
    """Audit failure: abort the source transaction, never a domain validation error."""


def _record_academic_change(*, actor, action, target_type, target_id):
    # Optional only for pre-existing internal callers. Admin entry points always
    # pass request.user explicitly; browser data never supplies this parameter.
    if actor is None:
        return
    try:
        record_audit_event(actor=actor, action=action, target_type=target_type,
                           target_id=target_id, result=AuditResult.SUCCESS,
                           context={"channel": "ADMIN_UI"})
    except Exception as exc:
        raise AcademicAuditError("Academic audit could not be recorded.") from exc


def _locked_assignment(locked_assignments, assignment_id, teacher_ids):
    assignment = next((item for item in locked_assignments if item.pk == assignment_id), None)
    if assignment is None:
        if not TeacherClassAssignment.objects.filter(pk=assignment_id).exists():
            raise TeacherClassAssignment.DoesNotExist
    elif assignment.teacher_id in teacher_ids:
        # Its Class is protected by the locking queryset's filter. An identity
        # changed by an earlier transaction is fine if the current User is also
        # within our locked scope (including an identical concurrent PATCH).
        return assignment
    # The pre-lock identity was only a lock-scope hint. Never acquire a newly
    # discovered Class/User lock after locking Assignment rows, or mutate a row
    # whose current identity was not protected by that scope.
    raise ValidationError({"non_field_errors": ["Teaching assignment changed. Please try again."]})


def create_teacher_class_assignment(*, actor=None, **values):
    assignment = TeacherClassAssignment(**values)
    with transaction.atomic():
        lock_teacher_assignment_scope(
            teaching_class_ids=(assignment.teaching_class_id,),
            teacher_ids=(assignment.teacher_id,),
        )
        assignment = _save_validated_assignment(assignment)
        _record_academic_change(actor=actor, action=AuditAction.TEACHER_ASSIGNMENT_CHANGED,
                                target_type=AuditTarget.TEACHER_CLASS_ASSIGNMENT, target_id=assignment.pk)
        return assignment


def update_teacher_class_assignment(*, assignment_id, actor=None, **values):
    original = TeacherClassAssignment.objects.values(
        "teaching_class_id",
        "teacher_id",
    ).get(pk=assignment_id)
    proposed_teaching_class = values.get("teaching_class")
    proposed_teacher = values.get("teacher")
    proposed_teaching_class_id = getattr(
        proposed_teaching_class,
        "pk",
        proposed_teaching_class,
    ) or original["teaching_class_id"]
    proposed_teacher_id = getattr(proposed_teacher, "pk", proposed_teacher) or original["teacher_id"]
    with transaction.atomic():
        locked_assignments = lock_teacher_assignment_scope(
            teaching_class_ids=(
                original["teaching_class_id"],
                proposed_teaching_class_id,
            ),
            teacher_ids=(original["teacher_id"], proposed_teacher_id),
        )
        assignment = _locked_assignment(locked_assignments, assignment_id,
                                        (original["teacher_id"], proposed_teacher_id))
        fields = ("teaching_class_id", "teacher_id", "role", "start_date", "end_date")
        previous = tuple(getattr(assignment, field) for field in fields)
        for field_name, value in values.items():
            setattr(assignment, field_name, value)
        assignment = _save_validated_assignment(assignment)
        if previous != tuple(getattr(assignment, field) for field in fields):
            _record_academic_change(actor=actor, action=AuditAction.TEACHER_ASSIGNMENT_CHANGED,
                                    target_type=AuditTarget.TEACHER_CLASS_ASSIGNMENT, target_id=assignment.pk)
        return assignment


def delete_teacher_class_assignment(*, assignment_id, actor=None):
    original = TeacherClassAssignment.objects.values(
        "teaching_class_id",
        "teacher_id",
    ).get(pk=assignment_id)
    with transaction.atomic():
        locked_assignments = lock_teacher_assignment_scope(
            teaching_class_ids=(original["teaching_class_id"],),
            teacher_ids=(original["teacher_id"],),
        )
        assignment = _locked_assignment(locked_assignments, assignment_id, (original["teacher_id"],))
        target_id = assignment.pk
        assignment._validate_deletion()
        assignment._skip_assignment_validation = True
        try:
            assignment.delete()
        finally:
            del assignment._skip_assignment_validation
        _record_academic_change(actor=actor, action=AuditAction.TEACHER_ASSIGNMENT_CHANGED,
                                target_type=AuditTarget.TEACHER_CLASS_ASSIGNMENT, target_id=target_id)


def lock_student_enrollment_scope(*, student_ids):
    student_ids = sorted({item for item in student_ids if item})
    user_model = StudentEnrollment._meta.get_field("student").remote_field.model
    list(
        user_model.objects.select_for_update()
        .filter(pk__in=student_ids)
        .order_by("pk")
    )
    return list(
        StudentEnrollment.objects.select_for_update()
        .filter(student_id__in=student_ids)
        .order_by("pk")
    )


def lock_student_enrollment_update(*, enrollment_id):
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT pg_advisory_xact_lock(%s::bigint)",
            [-enrollment_id],
        )


def _save_validated_student_enrollment(enrollment):
    enrollment.full_clean()
    enrollment._skip_enrollment_validation = True
    try:
        enrollment.save()
    finally:
        del enrollment._skip_enrollment_validation
    return enrollment


def create_student_enrollment(*, actor=None, **values):
    enrollment = StudentEnrollment(**values)
    with transaction.atomic():
        lock_student_enrollment_scope(student_ids=(enrollment.student_id,))
        enrollment = _save_validated_student_enrollment(enrollment)
        _record_academic_change(actor=actor, action=AuditAction.ENROLLMENT_CREATED,
                                target_type=AuditTarget.STUDENT_ENROLLMENT, target_id=enrollment.pk)
        return enrollment


def update_student_enrollment(*, enrollment_id, actor=None, **values):
    with transaction.atomic():
        lock_student_enrollment_update(enrollment_id=enrollment_id)
        original = StudentEnrollment.objects.values("student_id").get(
            pk=enrollment_id
        )
        proposed_student = values.get("student")
        proposed_student_id = (
            getattr(proposed_student, "pk", proposed_student)
            if proposed_student is not None
            else original["student_id"]
        )
        locked_enrollments = lock_student_enrollment_scope(
            student_ids=(original["student_id"], proposed_student_id),
        )
        enrollment = next(
            item for item in locked_enrollments if item.pk == enrollment_id
        )
        previous_section_id = enrollment.section_id
        for field_name, value in values.items():
            setattr(enrollment, field_name, value)
        enrollment = _save_validated_student_enrollment(enrollment)
        # This event describes a section change on this record, not an inferred
        # cross-record transfer. Student-only and date-only edits have no approved
        # classification in Area 21A and must not be mislabeled as transfers.
        if previous_section_id != enrollment.section_id:
            _record_academic_change(actor=actor, action=AuditAction.ENROLLMENT_TRANSFERRED,
                                    target_type=AuditTarget.STUDENT_ENROLLMENT, target_id=enrollment.pk)
        return enrollment


@dataclass(frozen=True)
class DependencyCount:
    code: str
    label: str
    count: int

    def as_dict(self):
        return {"code": self.code, "label": self.label, "count": self.count}


@dataclass(frozen=True)
class CurriculumDeletionAssessment:
    model_name: str
    object_id: int
    dependencies: tuple[DependencyCount, ...]

    @property
    def total_dependencies(self):
        return sum(dependency.count for dependency in self.dependencies)

    @property
    def can_hard_delete(self):
        return self.total_dependencies == 0

    def as_dict(self):
        return {
            "model_name": self.model_name,
            "object_id": self.object_id,
            "dependencies": [dependency.as_dict() for dependency in self.dependencies],
            "total_dependencies": self.total_dependencies,
            "can_hard_delete": self.can_hard_delete,
        }


def _curriculum_framework_dependencies(instance):
    return (
        DependencyCount(
            code="curriculum_subject_offerings",
            label="curriculum subject offerings",
            count=instance.curriculum_subjects.count(),
        ),
    )


def _grade_level_dependencies(instance):
    return (
        DependencyCount(
            code="curriculum_subject_offerings",
            label="curriculum subject offerings",
            count=instance.curriculum_subjects.count(),
        ),
        DependencyCount(
            code="sections",
            label="sections",
            count=instance.sections.count(),
        ),
    )


def _subject_dependencies(instance):
    return (
        DependencyCount(
            code="curriculum_subject_offerings",
            label="curriculum subject offerings",
            count=instance.curriculum_subjects.count(),
        ),
        DependencyCount(
            code="component_subjects",
            label="component subjects",
            count=instance.components.count(),
        ),
        DependencyCount(
            code="teaching_classes",
            label="teaching classes",
            count=instance.teaching_classes.count(),
        ),
    )


def _curriculum_subject_dependencies(instance):
    return (
        DependencyCount(
            code="assessments",
            label="assessments",
            count=instance.assessments.count(),
        ),
        DependencyCount(
            code="linked_skills",
            label="linked skills",
            count=instance.skills.count(),
        ),
    )


def _skill_dependencies(instance):
    return (
        DependencyCount(
            code="question_skill_links",
            label="question skill links",
            count=instance.question_links.count(),
        ),
        DependencyCount(
            code="linked_curriculum_subjects",
            label="linked curriculum subjects",
            count=instance.curriculum_subjects.count(),
        ),
    )


# Explicit (model, name, dependency-resolver) dispatch table. Deliberately not
# a generic `_meta`/ContentType relation crawler: every supported model and
# every counted relation is named here so the future API/UI contract stays
# reviewable, and adding a new supported model is a one-line addition rather
# than an automatic, unreviewed expansion of what gets reported.
_CURRICULUM_DELETION_DISPATCH = (
    (CurriculumFramework, "CurriculumFramework", _curriculum_framework_dependencies),
    (GradeLevel, "GradeLevel", _grade_level_dependencies),
    (Subject, "Subject", _subject_dependencies),
    (CurriculumSubject, "CurriculumSubject", _curriculum_subject_dependencies),
    (Skill, "Skill", _skill_dependencies),
)


def inspect_curriculum_deletion(instance) -> CurriculumDeletionAssessment:
    """Read-only report of the direct dependencies that would block a hard
    delete of ``instance`` under SkillTrack's curriculum lifecycle policy.

    Performs no mutation: every count below is a plain ``.count()`` query
    against an existing reverse relation.
    """
    for model_class, model_name, dependency_fn in _CURRICULUM_DELETION_DISPATCH:
        if isinstance(instance, model_class):
            if instance.pk is None:
                raise ValueError(
                    f"{model_name} instance must be saved before its "
                    "deletion dependencies can be inspected."
                )
            return CurriculumDeletionAssessment(
                model_name=model_name,
                object_id=instance.pk,
                dependencies=dependency_fn(instance),
            )

    raise TypeError(
        f"{type(instance).__name__} is not a supported curriculum model for "
        "deletion-dependency inspection."
    )
