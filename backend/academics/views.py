from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole
from accounts.permissions import IsTeacherOrAdmin

from .models import CurriculumFramework
from .models import CurriculumSubject
from .models import GradeLevel
from .models import Skill
from .models import Subject
from .serializers import CurriculumFrameworkConfigSerializer
from .serializers import CurriculumFrameworkWriteSerializer
from .serializers import CurriculumSubjectConfigSerializer
from .serializers import CurriculumSubjectWriteSerializer
from .serializers import GradeLevelConfigSerializer
from .serializers import GradeLevelWriteSerializer
from .serializers import SkillListSerializer
from .serializers import SubjectConfigSerializer
from .serializers import SubjectWriteSerializer


class SkillListView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def get(self, request):
        skills = Skill.objects.filter(is_active=True).order_by("name")
        return Response(SkillListSerializer(skills, many=True).data)


def _include_inactive(request):
    """True only for an explicit include_inactive=true query param.

    Anything else — missing, false, 0, or invalid text — must not include
    inactive rows, per the read-API contract.
    """
    return request.query_params.get("include_inactive") == "true"


def _as_int_or_none(raw_value):
    """Parses a query-param integer ID, returning None if it isn't one.

    Used to build a deliberately-empty filter for an unparsable ID instead
    of letting the ORM raise and turn into a 500.
    """
    try:
        return int(raw_value)
    except (TypeError, ValueError):
        return None


class CurriculumConfigAPIView(APIView):
    """Base for the general curriculum configuration read endpoints.

    Admin-only, read-only: every endpoint in this module lists or retrieves
    an existing general curriculum model, never mutates one.
    """

    permission_classes = (IsAuthenticated, IsAdminRole)


class GradeLevelConfigListView(CurriculumConfigAPIView):
    def get(self, request):
        queryset = GradeLevel.objects.order_by("position", "name", "id")
        if not _include_inactive(request):
            queryset = queryset.filter(is_active=True)
        return Response(GradeLevelConfigSerializer(queryset, many=True).data)

    def post(self, request):
        serializer = GradeLevelWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        grade_level = serializer.save()
        return Response(
            GradeLevelConfigSerializer(grade_level).data,
            status=status.HTTP_201_CREATED,
        )


class GradeLevelConfigDetailView(CurriculumConfigAPIView):
    def get(self, request, pk):
        grade_level = get_object_or_404(GradeLevel, pk=pk)
        return Response(GradeLevelConfigSerializer(grade_level).data)

    def patch(self, request, pk):
        grade_level = get_object_or_404(GradeLevel, pk=pk)
        serializer = GradeLevelWriteSerializer(
            grade_level, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        grade_level = serializer.save()
        return Response(GradeLevelConfigSerializer(grade_level).data)


class SubjectConfigListView(CurriculumConfigAPIView):
    def get(self, request):
        queryset = Subject.objects.select_related("parent_subject").order_by(
            "name", "id"
        )
        if not _include_inactive(request):
            queryset = queryset.filter(is_active=True)
        return Response(SubjectConfigSerializer(queryset, many=True).data)

    def post(self, request):
        serializer = SubjectWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        subject = serializer.save()
        return Response(
            SubjectConfigSerializer(subject).data,
            status=status.HTTP_201_CREATED,
        )


class SubjectConfigDetailView(CurriculumConfigAPIView):
    def get(self, request, pk):
        subject = get_object_or_404(
            Subject.objects.select_related("parent_subject"),
            pk=pk,
        )
        return Response(SubjectConfigSerializer(subject).data)

    def patch(self, request, pk):
        subject = get_object_or_404(
            Subject.objects.select_related("parent_subject"),
            pk=pk,
        )
        serializer = SubjectWriteSerializer(
            subject, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        subject = serializer.save()
        return Response(SubjectConfigSerializer(subject).data)


class CurriculumFrameworkConfigListView(CurriculumConfigAPIView):
    def get(self, request):
        queryset = CurriculumFramework.objects.order_by("name", "code", "id")
        if not _include_inactive(request):
            queryset = queryset.filter(is_active=True)
        return Response(
            CurriculumFrameworkConfigSerializer(queryset, many=True).data
        )

    def post(self, request):
        serializer = CurriculumFrameworkWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        framework = serializer.save()
        return Response(
            CurriculumFrameworkConfigSerializer(framework).data,
            status=status.HTTP_201_CREATED,
        )


class CurriculumFrameworkConfigDetailView(CurriculumConfigAPIView):
    def get(self, request, pk):
        framework = get_object_or_404(CurriculumFramework, pk=pk)
        return Response(CurriculumFrameworkConfigSerializer(framework).data)

    def patch(self, request, pk):
        framework = get_object_or_404(CurriculumFramework, pk=pk)
        serializer = CurriculumFrameworkWriteSerializer(
            framework, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        framework = serializer.save()
        return Response(CurriculumFrameworkConfigSerializer(framework).data)


class CurriculumSubjectConfigListView(CurriculumConfigAPIView):
    def get(self, request):
        queryset = CurriculumSubject.objects.select_related(
            "framework", "subject", "grade_level"
        ).order_by(
            "framework__name",
            "framework__code",
            "grade_level__position",
            "subject__name",
            "id",
        )
        if not _include_inactive(request):
            queryset = queryset.filter(is_active=True)

        framework_id = request.query_params.get("framework")
        if framework_id is not None:
            queryset = queryset.filter(framework_id=_as_int_or_none(framework_id))

        grade_level_id = request.query_params.get("grade_level")
        if grade_level_id is not None:
            queryset = queryset.filter(
                grade_level_id=_as_int_or_none(grade_level_id)
            )

        subject_id = request.query_params.get("subject")
        if subject_id is not None:
            queryset = queryset.filter(subject_id=_as_int_or_none(subject_id))

        course_type = request.query_params.get("course_type")
        if course_type is not None:
            queryset = queryset.filter(course_type=course_type)

        track = request.query_params.get("track")
        if track is not None:
            queryset = queryset.filter(track=track)

        return Response(
            CurriculumSubjectConfigSerializer(queryset, many=True).data
        )

    def post(self, request):
        serializer = CurriculumSubjectWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        curriculum_subject = serializer.save()
        return Response(
            CurriculumSubjectConfigSerializer(curriculum_subject).data,
            status=status.HTTP_201_CREATED,
        )


class CurriculumSubjectConfigDetailView(CurriculumConfigAPIView):
    def get(self, request, pk):
        curriculum_subject = get_object_or_404(
            CurriculumSubject.objects.select_related(
                "framework", "subject", "grade_level"
            ),
            pk=pk,
        )
        return Response(
            CurriculumSubjectConfigSerializer(curriculum_subject).data
        )

    def patch(self, request, pk):
        curriculum_subject = get_object_or_404(
            CurriculumSubject.objects.select_related(
                "framework", "subject", "grade_level"
            ),
            pk=pk,
        )
        serializer = CurriculumSubjectWriteSerializer(
            curriculum_subject, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        curriculum_subject = serializer.save()
        return Response(
            CurriculumSubjectConfigSerializer(curriculum_subject).data
        )
