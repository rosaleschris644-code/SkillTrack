from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import DatabaseError, transaction
from django.db.models import Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from rest_framework import generics
from rest_framework import serializers
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.permissions import IsAuthenticated
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.throttling import SimpleRateThrottle
from rest_framework_simplejwt.views import TokenObtainPairView
from rest_framework_simplejwt.views import TokenRefreshView

from notifications.admin_events import record_admin_failure
from academics.models import TeacherClassAssignment
from academics.services import lock_teacher_assignment_scope
from audit_logs.models import AuditAction, AuditResult, AuditTarget
from audit_logs.services import record_audit_event

from .imports import BulkImportConflict
from .imports import BulkImportCreationError
from .imports import BulkImportRequestError
from .imports import build_bulk_import_preview
from .imports import confirm_bulk_import
from .models import User
from .models import AccountSetupToken
from .permissions import IsAdminRole
from .permissions import IsTeacherOrAdmin
from .serializers import AdminUserCreateSerializer
from .serializers import AdminUserEmailSerializer
from .serializers import AdminUserListSerializer
from .serializers import AdminUserStatusSerializer
from .serializers import AdminAccountSetupTokenIssueSerializer
from .serializers import AccountSetupCompleteSerializer
from .serializers import AccountSetupInvitationResponseSerializer
from .serializers import AccountSetupTokenIssueResponseSerializer
from .serializers import LoginSerializer
from .serializers import LockedRefreshSerializer
from .serializers import PasswordResetRequestSerializer
from .serializers import PasswordResetCompleteSerializer
from .serializers import LogoutSerializer
from .serializers import MANAGED_ROLE_VALUES
from .serializers import StudentPickerSerializer
from .serializers import UserSerializer
from .services import issue_account_setup_token
from .services import send_account_setup_invitation
from .services import AccountSetupInvitationDeliveryError
from .services import AccountSetupInvitationEmailError
from .services import AccountSetupTargetError
from .services import send_password_reset


class LoginView(TokenObtainPairView):
    permission_classes = [AllowAny]
    serializer_class = LoginSerializer


class RefreshView(TokenRefreshView):
    permission_classes = [AllowAny]
    serializer_class = LockedRefreshSerializer


class PasswordResetRequestThrottle(SimpleRateThrottle):
    scope = "password_reset_request"
    rate = "5/hour"

    def get_cache_key(self, request, view):
        # A reset request is public even when a caller happens to be signed in.
        # Use the same IP bucket for both caller states.
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [PasswordResetRequestThrottle]

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        target = User.objects.filter(
            username__iexact=serializer.validated_data["username"],
            email__iexact=serializer.validated_data["email"],
            is_active=True,
        ).first()
        if target is not None:
            try:
                send_password_reset(user=target)
            except (User.DoesNotExist, AccountSetupTargetError, AccountSetupInvitationEmailError,
                    AccountSetupInvitationDeliveryError):
                pass
        # Never disclose account existence or delivery outcome.
        return Response(status=status.HTTP_204_NO_CONTENT)


class PasswordResetCompleteView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = PasswordResetCompleteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(status=status.HTTP_204_NO_CONTENT)


class CurrentUserView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)


class StudentListView(generics.ListAPIView):
    """Active students, for a teacher or admin to pick from when assigning."""

    permission_classes = [IsAuthenticated, IsTeacherOrAdmin]
    serializer_class = StudentPickerSerializer

    def get_queryset(self):
        return User.objects.filter(
            is_active=True,
            role=User.Role.STUDENT,
        ).order_by("last_name", "first_name", "username", "id")


class AdminUserListCreateView(APIView):
    """Admin User Management v1: list/create TEACHER, STUDENT, and PARENT
    accounts only. ADMIN accounts are never listed or creatable here — see
    ``accounts.serializers.MANAGED_ROLES``.
    """

    permission_classes = [IsAuthenticated, IsAdminRole]

    def get(self, request):
        queryset = User.objects.filter(role__in=MANAGED_ROLE_VALUES)

        search = request.query_params.get("search")
        if search:
            queryset = queryset.filter(
                Q(username__icontains=search)
                | Q(first_name__icontains=search)
                | Q(last_name__icontains=search)
            )

        role = request.query_params.get("role")
        if role is not None:
            if role not in MANAGED_ROLE_VALUES:
                return Response(
                    {"role": ["Enter a valid role."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            queryset = queryset.filter(role=role)

        status_param = request.query_params.get("status")
        if status_param == "active":
            queryset = queryset.filter(is_active=True)
        elif status_param == "inactive":
            queryset = queryset.filter(is_active=False)
        elif status_param is not None:
            return Response(
                {"status": ["Enter a valid status."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        queryset = queryset.order_by("username", "id")
        return Response(AdminUserListSerializer(queryset, many=True).data)

    def post(self, request):
        if "password" in request.data or set(request.data) - {
            "username", "role", "first_name", "last_name", "email",
        }:
            raise serializers.ValidationError("This request has unknown fields.")
        serializer = AdminUserCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(
            AdminUserListSerializer(user).data,
            status=status.HTTP_201_CREATED,
        )


class AdminBulkImportPreviewView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]
    parser_classes = [MultiPartParser]

    def post(self, request):
        try:
            preview = build_bulk_import_preview(request.data)
        except BulkImportRequestError as exc:
            return Response(exc.errors, status=status.HTTP_400_BAD_REQUEST)
        return Response(preview)


@method_decorator(transaction.non_atomic_requests, name="dispatch")
class AdminBulkImportConfirmView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]
    parser_classes = [MultiPartParser]

    def post(self, request):
        try:
            result = confirm_bulk_import(request.data, actor=request.user)
        except BulkImportRequestError as exc:
            return Response(exc.errors, status=status.HTTP_400_BAD_REQUEST)
        except BulkImportConflict as exc:
            return Response(
                {
                    "detail": (
                        "The import can no longer be confirmed. "
                        "Review the latest validation results."
                    ),
                    "preview": exc.preview,
                },
                status=status.HTTP_409_CONFLICT,
            )
        except BulkImportCreationError as exc:
            record_admin_failure(actor=request.user, operation="import_confirm",
                                 error=exc, import_data=request.data)
            return Response(
                {
                    "detail": (
                        "The import could not be completed. "
                        "No records were created."
                    ),
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response(result, status=status.HTTP_201_CREATED)


class AdminUserStatusView(APIView):
    """Admin User Management v1: activate/deactivate one managed account.

    Narrowly scoped by design: only ``is_active`` may be set (enforced by
    ``AdminUserStatusSerializer`), and only TEACHER/STUDENT/PARENT accounts
    are reachable at all — an ADMIN target id resolves as a generic 404,
    identical to a nonexistent id, so an ADMIN account's existence is never
    distinguishable through this endpoint.
    """

    permission_classes = [IsAuthenticated, IsAdminRole]

    def patch(self, request, user_id):
        user = get_object_or_404(
            User, pk=user_id, role__in=MANAGED_ROLE_VALUES,
        )
        serializer = AdminUserStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        requested_status = serializer.validated_data["is_active"]
        class_ids = set(TeacherClassAssignment.objects.filter(
            teacher_id=user.pk,
        ).values_list("teaching_class_id", flat=True))
        try:
            with transaction.atomic():
                # Match User.save/staffing: TeachingClass -> User -> assignments.
                # Locking the User first would invert their established order.
                lock_teacher_assignment_scope(
                    teaching_class_ids=class_ids, teacher_ids=(user.pk,),
                )
                user = get_object_or_404(
                    User.objects.select_for_update(),
                    pk=user_id, role__in=MANAGED_ROLE_VALUES,
                )
                current_class_ids = set(TeacherClassAssignment.objects.filter(
                    teacher_id=user.pk,
                ).values_list("teaching_class_id", flat=True))
                if not current_class_ids.issubset(class_ids):
                    # Staffing changed before the User lock. Do not let the
                    # nested User.save acquire a new class lock after that lock.
                    raise serializers.ValidationError({
                        "is_active": ["Teaching assignments changed. Please try again."],
                    })
                previous_status = user.is_active
                if requested_status and not user.has_usable_password():
                    raise serializers.ValidationError({
                        "is_active": ["Complete account setup before activating this account."],
                    })
                user.is_active = requested_status
                try:
                    user.full_clean(validate_constraints=False)
                except DjangoValidationError as exc:
                    raise serializers.ValidationError(exc.message_dict) from exc
                if previous_status != requested_status:
                    # Still in the source transaction: a later save failure also
                    # removes this event. Recording before save preserves the
                    # existing superuser exception even for self-deactivation.
                    record_audit_event(
                        actor=request.user,
                        action=AuditAction.USER_ACTIVATED if requested_status else AuditAction.USER_DEACTIVATED,
                        target_type=AuditTarget.USER, target_id=user.pk,
                        result=AuditResult.SUCCESS, context={"channel": "ADMIN_UI"},
                    )
                try:
                    user.save(update_fields=["is_active"])
                except DjangoValidationError as exc:
                    raise serializers.ValidationError(exc.message_dict) from exc
        except (DatabaseError, DjangoValidationError):
            # Outside atomic: neither the source change nor its audit can commit.
            return Response(
                {"detail": "Account status could not be updated. Please try again."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response(AdminUserListSerializer(user).data)


class AdminUserEmailView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def patch(self, request, user_id):
        serializer = AdminUserEmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            user = get_object_or_404(
                User.objects.select_for_update(),
                pk=user_id,
                role__in=MANAGED_ROLE_VALUES,
            )
            changed = user.email != serializer.validated_data["email"]
            user.email = serializer.validated_data["email"]
            user.save(update_fields=["email"])
            if changed:
                AccountSetupToken.objects.filter(
                    user=user, consumed_at__isnull=True, invalidated_at__isnull=True,
                ).update(invalidated_at=timezone.now())
        return Response(AdminUserListSerializer(user).data)


class AdminAccountSetupTokenIssueView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def post(self, request, user_id):
        user = get_object_or_404(
            User,
            pk=user_id,
            role__in=MANAGED_ROLE_VALUES,
        )
        serializer = AdminAccountSetupTokenIssueSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            token, raw_token = issue_account_setup_token(
                user=user,
                issued_by=request.user,
            )
        except AccountSetupTargetError as exc:
            raise Http404 from exc
        response = AccountSetupTokenIssueResponseSerializer(
            {"token": raw_token, "expires_at": token.expires_at},
        )
        return Response(response.data, status=status.HTTP_201_CREATED)


@method_decorator(transaction.non_atomic_requests, name="dispatch")
class AdminAccountSetupInvitationView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def post(self, request, user_id):
        user = get_object_or_404(
            User,
            pk=user_id,
            role__in=MANAGED_ROLE_VALUES,
        )
        request_serializer = AdminAccountSetupTokenIssueSerializer(data=request.data)
        request_serializer.is_valid(raise_exception=True)
        try:
            token = send_account_setup_invitation(
                user=user,
                issued_by=request.user,
            )
        except AccountSetupTargetError as exc:
            raise Http404 from exc
        except AccountSetupInvitationEmailError as exc:
            raise serializers.ValidationError(
                {
                    "email": [
                        "Add a valid email address before sending a setup invitation."
                    ],
                },
            ) from exc
        except AccountSetupInvitationDeliveryError as exc:
            record_admin_failure(actor=request.user, operation="setup_invitation",
                                 target_id=user.pk, error=exc)
            return Response(
                {"detail": "We could not send the setup invitation. Please try again."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        response = AccountSetupInvitationResponseSerializer(
            {"expires_at": token.expires_at},
        )
        return Response(response.data, status=status.HTTP_201_CREATED)


@method_decorator(transaction.non_atomic_requests, name="dispatch")
class AdminPasswordResetView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def post(self, request, user_id):
        user = get_object_or_404(User, pk=user_id, role__in=MANAGED_ROLE_VALUES)
        request_serializer = AdminAccountSetupTokenIssueSerializer(data=request.data)
        request_serializer.is_valid(raise_exception=True)
        try:
            token = send_password_reset(user=user, issued_by=request.user)
        except (User.DoesNotExist, AccountSetupTargetError) as exc:
            raise Http404 from exc
        except AccountSetupInvitationEmailError as exc:
            raise serializers.ValidationError({
                "email": ["Add a valid email address before sending a password reset."],
            }) from exc
        except AccountSetupInvitationDeliveryError as exc:
            record_admin_failure(actor=request.user, operation="password_reset",
                                 target_id=user.pk, error=exc)
            return Response(
                {"detail": "We could not send the password reset. Please try again."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        response = AccountSetupInvitationResponseSerializer(
            {"expires_at": token.expires_at},
        )
        return Response(response.data, status=status.HTTP_201_CREATED)


class AccountSetupCompleteView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = AccountSetupCompleteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(status=status.HTTP_204_NO_CONTENT)


class LogoutView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = LogoutSerializer

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(status=status.HTTP_204_NO_CONTENT)
