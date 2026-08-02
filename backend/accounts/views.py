from rest_framework import generics
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView
from rest_framework_simplejwt.views import TokenRefreshView

from .models import User
from .permissions import IsTeacherOrAdmin
from .serializers import LoginSerializer
from .serializers import LogoutSerializer
from .serializers import StudentPickerSerializer
from .serializers import UserSerializer


class LoginView(TokenObtainPairView):
    permission_classes = [AllowAny]
    serializer_class = LoginSerializer


class RefreshView(TokenRefreshView):
    permission_classes = [AllowAny]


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


class LogoutView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = LogoutSerializer

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(status=status.HTTP_204_NO_CONTENT)
