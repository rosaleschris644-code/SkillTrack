from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsTeacherOrAdmin

from .models import Skill
from .serializers import SkillListSerializer


class SkillListView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def get(self, request):
        skills = Skill.objects.filter(is_active=True).order_by("name")
        return Response(SkillListSerializer(skills, many=True).data)
