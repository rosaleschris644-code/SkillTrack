from rest_framework import serializers

from .models import Skill


class SkillListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Skill
        fields = ("id", "name")
        read_only_fields = fields
