from django.contrib.auth.models import AbstractUser
from django.contrib.auth.models import UserManager as DjangoUserManager
from django.db import models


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
