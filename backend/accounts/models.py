from django.contrib.auth.models import AbstractUser
from django.contrib.auth.models import UserManager as DjangoUserManager
from django.core.validators import RegexValidator
from django.core.exceptions import ValidationError
from django.db import models
from django.db import transaction
from django.utils import timezone


class UserManager(DjangoUserManager):
    @staticmethod
    def _require_role(extra_fields):
        if not extra_fields.get("role"):
            raise ValueError("The role must be set.")

    def create_user(self, username, email=None, password=None, **extra_fields):
        self._require_role(extra_fields)
        return super().create_user(username, email, password, **extra_fields)

    async def acreate_user(
        self,
        username,
        email=None,
        password=None,
        **extra_fields,
    ):
        self._require_role(extra_fields)
        return await super().acreate_user(
            username,
            email,
            password,
            **extra_fields,
        )

    def create_superuser(
        self,
        username,
        email=None,
        password=None,
        **extra_fields,
    ):
        self._require_role(extra_fields)
        return super().create_superuser(
            username,
            email,
            password,
            **extra_fields,
        )

    async def acreate_superuser(
        self,
        username,
        email=None,
        password=None,
        **extra_fields,
    ):
        self._require_role(extra_fields)
        return await super().acreate_superuser(
            username,
            email,
            password,
            **extra_fields,
        )


class User(AbstractUser):
    class Role(models.TextChoices):
        ADMIN = "ADMIN", "Administrator"
        TEACHER = "TEACHER", "Teacher"
        STUDENT = "STUDENT", "Student"
        PARENT = "PARENT", "Parent"

    role = models.CharField(max_length=20, choices=Role.choices)

    REQUIRED_FIELDS = [*AbstractUser.REQUIRED_FIELDS, "role"]

    objects = UserManager()

    def _teacher_assignment_transition_errors(self):
        if not self.pk or self._state.adding:
            return
        original = type(self).objects.filter(pk=self.pk).values(
            "role", "is_active"
        ).first()
        if original is None:
            return
        role_changing_away = (
            original["role"] == self.Role.TEACHER
            and self.role != self.Role.TEACHER
        )
        deactivating = original["is_active"] and not self.is_active
        if not (role_changing_away or deactivating):
            return

        from academics.models import TeacherClassAssignment

        today = timezone.localdate()
        has_operational_assignment = TeacherClassAssignment.objects.filter(
            teacher_id=self.pk,
        ).filter(
            models.Q(end_date__gte=today)
            | models.Q(
                end_date__isnull=True,
                teaching_class__section__academic_year__ends_on__gte=today,
            )
        ).exists()
        if not has_operational_assignment:
            return
        errors = {}
        if role_changing_away:
            errors["role"] = (
                "End or remove this teacher's current and upcoming class assignments before changing the account role."
            )
        if deactivating:
            errors["is_active"] = (
                "End or remove this teacher's current and upcoming class assignments before deactivating the account."
            )
        return errors

    def _validate_teacher_assignment_account_state(self):
        errors = self._teacher_assignment_transition_errors()
        if errors:
            raise ValidationError(errors)

    def clean(self):
        super().clean()
        self._validate_teacher_assignment_account_state()

    def save(self, *args, **kwargs):
        update_fields = kwargs.get("update_fields")
        relevant_fields = {"role", "is_active"}
        if update_fields is not None and not relevant_fields.intersection(update_fields):
            return super().save(*args, **kwargs)
        if not self.pk or self._state.adding:
            return super().save(*args, **kwargs)

        from academics.models import TeacherClassAssignment
        from academics.services import lock_teacher_assignment_scope

        initial_class_ids = TeacherClassAssignment.objects.filter(
            teacher_id=self.pk,
        ).values_list("teaching_class_id", flat=True)
        with transaction.atomic():
            lock_teacher_assignment_scope(
                teaching_class_ids=initial_class_ids,
                teacher_ids=(self.pk,),
            )
            original = type(self).objects.select_for_update().filter(
                pk=self.pk,
            ).values("role", "is_active").first()
            if original is not None:
                role_changing_away = (
                    original["role"] == self.Role.TEACHER
                    and self.role != self.Role.TEACHER
                )
                deactivating = original["is_active"] and not self.is_active
                if role_changing_away or deactivating:
                    today = timezone.localdate()
                    has_operational_assignment = TeacherClassAssignment.objects.filter(
                        teacher_id=self.pk,
                    ).filter(
                        models.Q(end_date__gte=today)
                        | models.Q(
                            end_date__isnull=True,
                            teaching_class__section__academic_year__ends_on__gte=today,
                        )
                    ).exists()
                    if has_operational_assignment:
                        errors = {}
                        if role_changing_away:
                            errors["role"] = "End or remove this teacher's current and upcoming class assignments before changing the account role."
                        if deactivating:
                            errors["is_active"] = "End or remove this teacher's current and upcoming class assignments before deactivating the account."
                        raise ValidationError(errors)
            return super().save(*args, **kwargs)


class AccountSetupToken(models.Model):
    class Purpose(models.TextChoices):
        ACCOUNT_SETUP = "ACCOUNT_SETUP", "Account setup"
        PASSWORD_RESET = "PASSWORD_RESET", "Password reset"

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="account_setup_tokens",
    )
    token_digest = models.CharField(
        max_length=64,
        unique=True,
        validators=[
            RegexValidator(
                regex=r"^[0-9a-f]{64}$",
                message="Enter a lowercase SHA-256 hex digest.",
            ),
        ],
    )
    purpose = models.CharField(
        max_length=32,
        choices=Purpose.choices,
        default=Purpose.ACCOUNT_SETUP,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    consumed_at = models.DateTimeField(null=True, blank=True)
    invalidated_at = models.DateTimeField(null=True, blank=True)
    issued_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="issued_account_setup_tokens",
    )

    class Meta:
        ordering = ("-created_at", "-id")

    def __str__(self):
        return f"Account setup token {self.pk} for user {self.user_id}"
