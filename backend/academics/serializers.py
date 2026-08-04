from rest_framework import serializers

from .models import CurriculumFramework
from .models import CurriculumSubject
from .models import GradeLevel
from .models import Skill
from .models import Subject


class SkillListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Skill
        fields = ("id", "name")
        read_only_fields = fields


class GradeLevelConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = GradeLevel
        fields = ("id", "name", "position", "is_active")
        read_only_fields = fields


class SubjectConfigSerializer(serializers.ModelSerializer):
    parent_subject_name = serializers.CharField(
        source="parent_subject.name",
        read_only=True,
        default=None,
    )

    class Meta:
        model = Subject
        fields = (
            "id",
            "name",
            "parent_subject",
            "parent_subject_name",
            "is_active",
        )
        read_only_fields = fields


class CurriculumFrameworkConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = CurriculumFramework
        fields = ("id", "code", "name", "is_active")
        read_only_fields = fields


class CurriculumFrameworkNestedSerializer(serializers.ModelSerializer):
    class Meta:
        model = CurriculumFramework
        fields = ("id", "code", "name")
        read_only_fields = fields


class SubjectNestedSerializer(serializers.ModelSerializer):
    class Meta:
        model = Subject
        fields = ("id", "name")
        read_only_fields = fields


class GradeLevelNestedSerializer(serializers.ModelSerializer):
    class Meta:
        model = GradeLevel
        fields = ("id", "name", "position")
        read_only_fields = fields


class CurriculumSubjectConfigSerializer(serializers.ModelSerializer):
    framework = CurriculumFrameworkNestedSerializer(read_only=True)
    subject = SubjectNestedSerializer(read_only=True)
    grade_level = GradeLevelNestedSerializer(read_only=True)

    class Meta:
        model = CurriculumSubject
        fields = (
            "id",
            "framework",
            "subject",
            "grade_level",
            "course_type",
            "track",
            "cluster",
            "is_active",
        )
        read_only_fields = fields
