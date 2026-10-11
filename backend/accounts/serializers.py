from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.tokens import TokenError
from django.db import transaction

from .models import User
from .services import InvalidAccountSetupToken
from .services import consume_account_setup_token
from .services import consume_password_reset_token
from .services import InvalidPasswordResetToken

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

    setup_available = serializers.SerializerMethodField()

    def get_setup_available(self, obj):
        return not obj.has_usable_password()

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
            "setup_available",
        )
        read_only_fields = fields


class AdminUserCreateSerializer(serializers.Serializer):
    """Creates one TEACHER/STUDENT/PARENT account for the Admin Users UI.

    Managed users choose their own password through a one-time setup link.
    """

    username = serializers.CharField(max_length=150)
    role = serializers.ChoiceField(
        choices=[(role.value, role.label) for role in MANAGED_ROLES],
    )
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

    def create(self, validated_data):
        return User.objects.create_user(
            username=validated_data["username"],
            password=None,
            role=validated_data["role"],
            first_name=validated_data.get("first_name", ""),
            last_name=validated_data.get("last_name", ""),
            email=validated_data.get("email", ""),
            is_active=False,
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
    @transaction.atomic
    def validate(self, attrs):
        # Serialize issuance with a password reset's revocation sweep.
        User.objects.select_for_update().filter(
            username=attrs.get("username"),
        ).first()
        data = super().validate(attrs)
        data["user"] = UserSerializer(self.user).data
        return data


class LockedRefreshSerializer(TokenRefreshSerializer):
    @transaction.atomic
    def validate(self, attrs):
        # Decode only to locate the owner; the parent revalidates the token
        # after acquiring the same User lock used by password reset.
        candidate = RefreshToken(attrs["refresh"])
        user_id = candidate.payload.get(api_settings.USER_ID_CLAIM)
        if user_id is None or not User.objects.select_for_update().filter(
            **{api_settings.USER_ID_FIELD: user_id},
        ).exists():
            raise AuthenticationFailed("No active account found for the given token.")
        return super().validate(attrs)


INVALID_RESET_TOKEN_ERROR = "This reset link is invalid or expired."


class PasswordResetRequestSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField()

    def validate(self, attrs):
        if set(self.initial_data) != {"username", "email"}:
            raise serializers.ValidationError(UNKNOWN_FIELDS_ERROR)
        return attrs


class PasswordResetCompleteSerializer(serializers.Serializer):
    token = serializers.CharField(write_only=True, trim_whitespace=False)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        if set(self.initial_data) != {"token", "password"}:
            raise serializers.ValidationError(UNKNOWN_FIELDS_ERROR)
        return attrs

    def create(self, validated_data):
        try:
            return consume_password_reset_token(
                raw_token=validated_data["token"],
                new_password=validated_data["password"],
            )
        except InvalidPasswordResetToken as exc:
            raise serializers.ValidationError(
                {"token": [INVALID_RESET_TOKEN_ERROR]},
            ) from exc
        except DjangoValidationError as exc:
            raise serializers.ValidationError(
                {"password": list(exc.messages)},
            ) from exc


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
