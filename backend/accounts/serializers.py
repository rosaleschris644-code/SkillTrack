from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.tokens import TokenError

from .models import User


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
