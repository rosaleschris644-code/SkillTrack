from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q


class ParentStudentLink(models.Model):
    """A controlled, verified relationship between one Parent and one Student.

    Only a verified link authorizes a Parent to request a report for that
    student's results — see ``parent_portal.services``.
    """

    parent = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="parent_student_links",
    )
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="student_parent_links",
    )
    is_verified = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-created_at", "id")
        constraints = [
            models.UniqueConstraint(
                fields=("parent", "student"),
                name="parentstudentlink_parent_student_uniq",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}
        user_model = self._meta.get_field("parent").remote_field.model

        if self.parent_id and not user_model.objects.filter(
            pk=self.parent_id, role=user_model.Role.PARENT,
        ).exists():
            errors.setdefault("parent", []).append(
                "Select a user with the Parent role."
            )
        if self.student_id and not user_model.objects.filter(
            pk=self.student_id, role=user_model.Role.STUDENT,
        ).exists():
            errors.setdefault("student", []).append(
                "Select a user with the Student role."
            )
        if errors:
            raise ValidationError(errors)

    def __str__(self):
        state = "verified" if self.is_verified else "unverified"
        return f"{self.parent} → {self.student} ({state})"


class ParentReportRequest(models.Model):
    """One Parent's request for read-only access to one submitted result.

    Mirrors ``assessments.ResultRecommendation``'s reviewed-lifecycle shape:
    PENDING carries no reviewer, APPROVED/REJECTED both require one.
    """

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    parent = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="report_requests",
    )
    submission = models.ForeignKey(
        "assessments.Submission",
        on_delete=models.PROTECT,
        related_name="parent_report_requests",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="reviewed_parent_report_requests",
        null=True,
        blank=True,
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-created_at", "id")
        constraints = [
            models.UniqueConstraint(
                fields=("parent", "submission"),
                name="parentreportrequest_parent_submission_uniq",
            ),
            # Mirrors ResultRecommendation's lifecycle invariant constraint:
            # PENDING carries no reviewer/timestamp, APPROVED/REJECTED both
            # require one.
            models.CheckConstraint(
                condition=(
                    Q(
                        status="PENDING",
                        reviewed_by__isnull=True,
                        reviewed_at__isnull=True,
                    )
                    | Q(
                        status="APPROVED",
                        reviewed_by__isnull=False,
                        reviewed_at__isnull=False,
                    )
                    | Q(
                        status="REJECTED",
                        reviewed_by__isnull=False,
                        reviewed_at__isnull=False,
                    )
                ),
                name="parentreportrequest_lifecycle_invariant",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}
        user_model = self._meta.get_field("parent").remote_field.model

        if self.parent_id and not user_model.objects.filter(
            pk=self.parent_id, role=user_model.Role.PARENT,
        ).exists():
            errors.setdefault("parent", []).append(
                "Select a user with the Parent role."
            )

        if self.status == self.Status.PENDING:
            if self.reviewed_by_id:
                errors.setdefault("reviewed_by", []).append(
                    "Must be empty while pending."
                )
            if self.reviewed_at:
                errors.setdefault("reviewed_at", []).append(
                    "Must be empty while pending."
                )
        else:
            if not self.reviewed_by_id:
                errors.setdefault("reviewed_by", []).append(
                    "Required once reviewed."
                )
            if not self.reviewed_at:
                errors.setdefault("reviewed_at", []).append(
                    "Required once reviewed."
                )

        if errors:
            raise ValidationError(errors)

    def __str__(self):
        return f"{self.parent} — {self.submission} ({self.status})"
