from django.db import connection
from django.db import transaction

from .models import AcademicYear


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
