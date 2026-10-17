"""Minimal event identities and receipts; no persisted message or academic data."""

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q


class Notification(models.Model):
    class Kind(models.TextChoices):
        TEACHER_PARENT_REQUEST = "TEACHER_PARENT_REQUEST", "Parent request"
        TEACHER_REVIEW = "TEACHER_REVIEW", "Responses require review"
        TEACHER_DEADLINE = "TEACHER_DEADLINE", "Assignment deadline"
        STUDENT_ASSIGNED = "STUDENT_ASSIGNED", "Assessment assigned"
        STUDENT_DUE = "STUDENT_DUE", "Assessment due soon"
        STUDENT_RESULT = "STUDENT_RESULT", "Official result available"
        PARENT_APPROVED = "PARENT_APPROVED", "Report ready"
        PARENT_REJECTED = "PARENT_REJECTED", "Request rejected"
        ADMIN_IMPORT_FAILED = "ADMIN_IMPORT_FAILED", "Import failed"
        ADMIN_SETUP_FAILED = "ADMIN_SETUP_FAILED", "Setup operation failed"
        ADMIN_ACCOUNT_FAILED = "ADMIN_ACCOUNT_FAILED", "Account operation failed"

    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
                                  related_name="notifications")
    kind = models.CharField(max_length=32, choices=Kind.choices)
    event_key = models.CharField(max_length=64, editable=False)
    occurred_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)
    not_before = models.DateTimeField(null=True, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)
    assessment = models.ForeignKey("assessments.Assessment", null=True, blank=True,
                                   on_delete=models.SET_NULL, related_name="notifications")
    assignment = models.ForeignKey("assessments.StudentAssessmentAssignment", null=True, blank=True,
                                   on_delete=models.SET_NULL, related_name="notifications")
    submission = models.ForeignKey("assessments.Submission", null=True, blank=True,
                                   on_delete=models.SET_NULL, related_name="notifications")
    report_request = models.ForeignKey("parent_portal.ParentReportRequest", null=True, blank=True,
                                       on_delete=models.SET_NULL, related_name="notifications")
    attempt = models.ForeignKey("assessments.StudentAssessmentAttempt", null=True, blank=True,
                                on_delete=models.SET_NULL, related_name="notifications")
    deadline_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("-occurred_at", "-id")
        indexes = [models.Index(fields=("recipient", "-occurred_at", "-id"), name="notif_recipient_order_idx")]
        constraints = [
            models.UniqueConstraint(fields=("recipient", "event_key"), name="notif_recipient_event_uniq"),
            models.CheckConstraint(condition=Q(kind__in=(
                "TEACHER_PARENT_REQUEST", "TEACHER_REVIEW", "TEACHER_DEADLINE", "STUDENT_ASSIGNED",
                "STUDENT_DUE", "STUDENT_RESULT", "PARENT_APPROVED", "PARENT_REJECTED",
                "ADMIN_IMPORT_FAILED", "ADMIN_SETUP_FAILED", "ADMIN_ACCOUNT_FAILED",
            )), name="notif_known_kind"),
            # SET_NULL permits source deletion. Missing sources fail closed on reads.
            models.CheckConstraint(condition=(
                Q(kind__in=("TEACHER_PARENT_REQUEST", "PARENT_APPROVED", "PARENT_REJECTED"),
                  assessment__isnull=True, assignment__isnull=True, submission__isnull=True, attempt__isnull=True, deadline_at__isnull=True)
                | Q(kind__in=("TEACHER_REVIEW", "STUDENT_RESULT"), assignment__isnull=True,
                    assessment__isnull=True, report_request__isnull=True, attempt__isnull=True, deadline_at__isnull=True)
                | Q(kind="STUDENT_ASSIGNED", submission__isnull=True, report_request__isnull=True,
                    assessment__isnull=True, attempt__isnull=True, deadline_at__isnull=True)
                | Q(kind="STUDENT_DUE", assessment__isnull=True, submission__isnull=True,
                    report_request__isnull=True)
                | Q(kind="TEACHER_DEADLINE", assignment__isnull=True, attempt__isnull=True,
                    submission__isnull=True, report_request__isnull=True)
                # Preserve any 18A individual Teacher reminders without backfill.
                # New creation requires assessment; old rows fail closed on reads.
                | Q(kind="TEACHER_DEADLINE", assessment__isnull=True,
                    submission__isnull=True, report_request__isnull=True)
                | Q(kind__in=("ADMIN_IMPORT_FAILED", "ADMIN_SETUP_FAILED", "ADMIN_ACCOUNT_FAILED"), assignment__isnull=True,
                    submission__isnull=True, report_request__isnull=True, attempt__isnull=True,
                    assessment__isnull=True, deadline_at__isnull=True)
            ), name="notif_source_shape"),
        ]

    def clean(self):
        super().clean()
        required = {
            self.Kind.TEACHER_PARENT_REQUEST: "report_request_id",
            self.Kind.PARENT_APPROVED: "report_request_id", self.Kind.PARENT_REJECTED: "report_request_id",
            self.Kind.TEACHER_REVIEW: "submission_id", self.Kind.STUDENT_RESULT: "submission_id",
            self.Kind.STUDENT_ASSIGNED: "assignment_id", self.Kind.TEACHER_DEADLINE: "assessment_id",
            self.Kind.STUDENT_DUE: "assignment_id",
        }
        if self.kind in required and not getattr(self, required[self.kind]):
            raise ValidationError("A notification requires its typed source.")
        if self.kind == self.Kind.TEACHER_DEADLINE and not self.deadline_at:
            raise ValidationError("A grouped reminder requires a deadline.")
        if self.kind == self.Kind.STUDENT_DUE:
            if not self.attempt_id or not self.deadline_at or self.attempt.assignment_id != self.assignment_id:
                raise ValidationError("A reminder requires the matching attempt and deadline.")
