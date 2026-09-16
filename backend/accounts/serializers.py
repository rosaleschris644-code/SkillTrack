from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.tokens import TokenError

from .models import User
from .services import InvalidAccountSetupToken
from .services import consume_account_setup_token

# The v1 Admin User Management surface manages only these three roles.
# ADMIN accounts are deliberately never listed, created, or mutated
# through this endpoint group — see accounts/views.py.
MANAGED_ROLES = (User.Role.TEACHER, User.Role.STUDENT, User.Role.PARENT)
MANAGED_ROLE_VALUES = tuple(role.value for role in MANAGED_ROLES)


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "username", "first_name", "last_name", "role")
        read_only_fields = fields


class StudentPickerSerializer(serializers.ModelSerializer):
    """A student as a teacher/admin may pick them for an assignment.

    Deliberately narrower than ``UserSerializer``: a picker has no reason to
    carry ``role`` since the endpoint already only returns students.
    """

    class Meta:
        model = User
        fields = ("id", "username", "first_name", "last_name")
        read_only_fields = fields


class AdminUserListSerializer(serializers.ModelSerializer):
    """An Admin's read view of one managed (TEACHER/STUDENT/PARENT) account.

    Deliberately excludes password, JWT, and permission internals — only
    the fields the Admin Users UI needs to display and act on.
    """

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "role",
            "is_active",
            "first_name",
            "last_name",
            "email",
        )
        read_only_fields = fields


class AdminUserCreateSerializer(serializers.Serializer):
    """Creates one TEACHER/STUDENT/PARENT account for the Admin Users UI.

    A plain ``Serializer`` rather than a ``ModelSerializer``: password
    hashing must go through ``User.objects.create_user()``, not a
    ModelSerializer's default unhashed instance construction, so this
    validates the input shape and hands the actual creation to ``save()``.
    """

    username = serializers.CharField(max_length=150)
    role = serializers.ChoiceField(
        choices=[(role.value, role.label) for role in MANAGED_ROLES],
    )
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    first_name = serializers.CharField(
        max_length=150, required=False, allow_blank=True, default="",
    )
    last_name = serializers.CharField(
        max_length=150, required=False, allow_blank=True, default="",
    )
    email = serializers.EmailField(required=False, allow_blank=True, default="")

    def validate_username(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Enter a username.")
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError(
                "A user with this username already exists.",
            )
        return value

    def validate_password(self, value):
        try:
            validate_password(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages)) from exc
        return value

    def create(self, validated_data):
        return User.objects.create_user(
            username=validated_data["username"],
            password=validated_data["password"],
            role=validated_data["role"],
            first_name=validated_data.get("first_name", ""),
            last_name=validated_data.get("last_name", ""),
            email=validated_data.get("email", ""),
            is_active=True,
        )


class AdminUserStatusSerializer(serializers.Serializer):
    """Shape guard only — ``is_active`` is the sole field this endpoint
    ever accepts. Username, role, and password changes are rejected here
    before the request ever reaches the model, so this endpoint can never
    be used to edit anything but active/inactive status.
    """

    is_active = serializers.BooleanField()

    def validate(self, attrs):
        allowed_fields = {"is_active"}
        unknown = set(self.initial_data.keys()) - allowed_fields
        if unknown:
            raise serializers.ValidationError(
                "This request has unknown fields.",
            )
        return attrs


class AdminUserEmailSerializer(serializers.Serializer):
    email = serializers.EmailField(allow_blank=True)

    def validate(self, attrs):
        if set(self.initial_data.keys()) - {"email"}:
            raise serializers.ValidationError(
                "This request has unknown fields.",
            )
        return attrs


UNKNOWN_FIELDS_ERROR = "This request has unknown fields."
INVALID_SETUP_TOKEN_ERROR = "This setup link is invalid or expired."


class AdminAccountSetupTokenIssueSerializer(serializers.Serializer):
    def validate(self, attrs):
        if self.initial_data:
            raise serializers.ValidationError(UNKNOWN_FIELDS_ERROR)
        return attrs


class AccountSetupTokenIssueResponseSerializer(serializers.Serializer):
    token = serializers.CharField(read_only=True)
    expires_at = serializers.DateTimeField(read_only=True)


class AccountSetupInvitationResponseSerializer(serializers.Serializer):
    expires_at = serializers.DateTimeField(read_only=True)


class AccountSetupCompleteSerializer(serializers.Serializer):
    token = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        error_messages={
            "required": INVALID_SETUP_TOKEN_ERROR,
            "blank": INVALID_SETUP_TOKEN_ERROR,
            "invalid": INVALID_SETUP_TOKEN_ERROR,
        },
    )
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        allowed_fields = {"token", "password"}
        if set(self.initial_data.keys()) - allowed_fields:
            raise serializers.ValidationError(UNKNOWN_FIELDS_ERROR)
        return attrs

    def create(self, validated_data):
        try:
            return consume_account_setup_token(
                raw_token=validated_data["token"],
                new_password=validated_data["password"],
            )
        except InvalidAccountSetupToken as exc:
            raise serializers.ValidationError(
                {"token": [INVALID_SETUP_TOKEN_ERROR]},
            ) from exc
        except DjangoValidationError as exc:
            raise serializers.ValidationError(
                {"password": list(exc.messages)},
            ) from exc


class LoginSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        data = super().validate(attrs)
        data["user"] = UserSerializer(self.user).data
        return data


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField(write_only=True)

    default_error_messages = {
        "invalid_refresh": "The refresh token is invalid or expired.",
    }

    def validate_refresh(self, value):
        try:
            token = RefreshToken(value)
            token_user_id = token["user_id"]
        except (KeyError, TokenError):
            self.fail("invalid_refresh")

        request = self.context["request"]
        if str(token_user_id) != str(request.user.pk):
            self.fail("invalid_refresh")

        return token

    def save(self, **kwargs):
        self.validated_data["refresh"].blacklist()
