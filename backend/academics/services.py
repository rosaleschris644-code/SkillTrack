from django.db import connection
from django.db import transaction

from .models import AcademicYear
from .models import TeacherClassAssignment
from .models import TeachingClass


ACADEMIC_YEAR_ACTIVATION_LOCK_KEY = 874_230_011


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
