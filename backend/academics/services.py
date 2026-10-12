from dataclasses import dataclass

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import UNUSABLE_PASSWORD_PREFIX
from django.db import connection
from django.db import transaction
from django.db.models import Count
from django.db.models import Exists
from django.db.models import OuterRef
from django.db.models import Q
from django.utils import timezone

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


def create_teacher_class_assignment(**values):
    assignment = TeacherClassAssignment(**values)
    with transaction.atomic():
        lock_teacher_assignment_scope(
            teaching_class_ids=(assignment.teaching_class_id,),
            teacher_ids=(assignment.teacher_id,),
        )
        return _save_validated_assignment(assignment)


def update_teacher_class_assignment(*, assignment_id, **values):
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
        assignment = next(
            item for item in locked_assignments if item.pk == assignment_id
        )
        for field_name, value in values.items():
            setattr(assignment, field_name, value)
        return _save_validated_assignment(assignment)


def delete_teacher_class_assignment(*, assignment_id):
    original = TeacherClassAssignment.objects.values(
        "teaching_class_id",
        "teacher_id",
    ).get(pk=assignment_id)
    with transaction.atomic():
        locked_assignments = lock_teacher_assignment_scope(
            teaching_class_ids=(original["teaching_class_id"],),
            teacher_ids=(original["teacher_id"],),
        )
        assignment = next(
            item for item in locked_assignments if item.pk == assignment_id
        )
        assignment._validate_deletion()
        assignment._skip_assignment_validation = True
        try:
            assignment.delete()
        finally:
            del assignment._skip_assignment_validation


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


def create_student_enrollment(**values):
    enrollment = StudentEnrollment(**values)
    with transaction.atomic():
        lock_student_enrollment_scope(student_ids=(enrollment.student_id,))
        return _save_validated_student_enrollment(enrollment)


def update_student_enrollment(*, enrollment_id, **values):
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
        for field_name, value in values.items():
            setattr(enrollment, field_name, value)
        return _save_validated_student_enrollment(enrollment)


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
