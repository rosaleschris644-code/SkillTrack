from rest_framework import serializers

from .models import Assessment
from .models import Choice
from .models import Question


class ChoiceReadSerializer(serializers.ModelSerializer):
    class Meta:
        model = Choice
        fields = ("id", "text", "position", "is_correct")
        read_only_fields = fields


class ChoiceWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Choice
        fields = ("text", "position", "is_correct")
        validators = ()

    def validate(self, attrs):
        question = self.context["question"]
        instance = self.instance

        position = attrs.get(
            "position",
            instance.position if instance is not None else None,
        )
        position_conflict = question.choices.filter(position=position)
        if instance is not None:
            position_conflict = position_conflict.exclude(pk=instance.pk)
        if position_conflict.exists():
            raise serializers.ValidationError(
                {"position": "A choice already uses this position."}
            )

        is_correct = attrs.get(
            "is_correct",
            instance.is_correct if instance is not None else False,
        )
        if is_correct:
            correct_conflict = question.choices.filter(is_correct=True)
            if instance is not None:
                correct_conflict = correct_conflict.exclude(pk=instance.pk)
            if correct_conflict.exists():
                raise serializers.ValidationError(
                    {
                        "is_correct": (
                            "This question already has a correct choice."
                        )
                    }
                )

        return attrs


class QuestionReadSerializer(serializers.ModelSerializer):
    choices = ChoiceReadSerializer(many=True, read_only=True)

    class Meta:
        model = Question
        fields = (
            "id",
            "prompt",
            "position",
            "points",
            "explanation",
            "choices",
        )
        read_only_fields = fields


class QuestionWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Question
        fields = ("prompt", "position", "points", "explanation")
        validators = ()

    def validate_position(self, value):
        assessment = self.context["assessment"]
        conflict = assessment.questions.filter(position=value)
        if self.instance is not None:
            conflict = conflict.exclude(pk=self.instance.pk)
        if conflict.exists():
            raise serializers.ValidationError(
                "A question already uses this position."
            )
        return value


class AssessmentListSerializer(serializers.ModelSerializer):
    question_count = serializers.IntegerField(read_only=True)
    total_points = serializers.IntegerField(
        source="api_total_points",
        read_only=True,
    )

    class Meta:
        model = Assessment
        fields = (
            "id",
            "title",
            "subject",
            "grade_level",
            "status",
            "duration_minutes",
            "question_count",
            "total_points",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields


class AssessmentDetailSerializer(serializers.ModelSerializer):
    created_by = serializers.IntegerField(
        source="created_by_id",
        read_only=True,
    )
    total_points = serializers.SerializerMethodField()
    questions = QuestionReadSerializer(many=True, read_only=True)

    class Meta:
        model = Assessment
        fields = (
            "id",
            "created_by",
            "title",
            "description",
            "instructions",
            "subject",
            "grade_level",
            "status",
            "duration_minutes",
            "total_points",
            "created_at",
            "updated_at",
            "questions",
        )
        read_only_fields = fields

    def get_total_points(self, obj):
        return sum(question.points for question in obj.questions.all())


class AssessmentWriteSerializer(serializers.ModelSerializer):
    created_by = serializers.IntegerField(
        source="created_by_id",
        read_only=True,
    )
    status = serializers.CharField(read_only=True)
    total_points = serializers.IntegerField(read_only=True)

    class Meta:
        model = Assessment
        fields = (
            "id",
            "created_by",
            "title",
            "description",
            "instructions",
            "subject",
            "grade_level",
            "status",
            "duration_minutes",
            "total_points",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "created_by",
            "status",
            "total_points",
            "created_at",
            "updated_at",
        )
