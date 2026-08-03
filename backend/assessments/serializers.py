from rest_framework import serializers

from academics.models import Skill
from academics.serializers import SkillListSerializer

from .models import Assessment
from .models import Choice
from .models import Question
from .models import ResultRecommendation
from .models import StudentAssessmentAssignment
from .models import Submission
# Imported rather than reimplemented: the breakdown and the overall score
# must round the same way, so there is only ever one rounding rule.
from .services import _percentage_for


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
    skills = SkillListSerializer(many=True, read_only=True)

    class Meta:
        model = Question
        fields = (
            "id",
            "prompt",
            "position",
            "points",
            "explanation",
            "choices",
            "skills",
        )
        read_only_fields = fields


class QuestionWriteSerializer(serializers.ModelSerializer):
    skill_ids = serializers.ListField(
        child=serializers.IntegerField(),
        required=False,
        write_only=True,
    )

    class Meta:
        model = Question
        fields = ("prompt", "position", "points", "explanation", "skill_ids")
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

    def validate_skill_ids(self, value):
        skill_ids = list(dict.fromkeys(value))
        known_ids = set(
            Skill.objects.filter(pk__in=skill_ids).values_list("pk", flat=True)
        )
        if any(skill_id not in known_ids for skill_id in skill_ids):
            raise serializers.ValidationError("Select only existing skills.")
        active_ids = set(
            Skill.objects.filter(
                pk__in=skill_ids,
                is_active=True,
            ).values_list("pk", flat=True)
        )
        retained_ids = set()
        if self.instance is not None:
            retained_ids = set(
                self.instance.skills.filter(
                    pk__in=skill_ids,
                ).values_list("pk", flat=True)
            )
        if any(
            skill_id not in active_ids and skill_id not in retained_ids
            for skill_id in skill_ids
        ):
            raise serializers.ValidationError(
                "Select only active skills or retain skills already linked to this question."
            )
        return skill_ids

    def create(self, validated_data):
        skill_ids = validated_data.pop("skill_ids", None)
        question = super().create(validated_data)
        if skill_ids is not None:
            question.skills.set(skill_ids)
        return question

    def update(self, instance, validated_data):
        skill_ids = validated_data.pop("skill_ids", None)
        question = super().update(instance, validated_data)
        if skill_ids is not None:
            question.skills.set(skill_ids)
        return question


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


MAX_ANSWERS_PER_SUBMISSION = 200


class StudentChoiceSerializer(serializers.ModelSerializer):
    """A choice as the student sitting the assessment may see it.

    Deliberately narrower than ``ChoiceReadSerializer``: ``is_correct`` is
    authoring data and must never reach a student.
    """

    class Meta:
        model = Choice
        fields = ("id", "text", "position")
        read_only_fields = fields


class StudentQuestionSerializer(serializers.ModelSerializer):
    """A question to answer: no explanation, no skill tags, no answer key."""

    choices = StudentChoiceSerializer(many=True, read_only=True)

    class Meta:
        model = Question
        fields = ("id", "prompt", "position", "points", "choices")
        read_only_fields = fields


class StudentAssessmentDetailSerializer(serializers.ModelSerializer):
    total_points = serializers.SerializerMethodField()
    questions = StudentQuestionSerializer(many=True, read_only=True)

    class Meta:
        model = Assessment
        fields = (
            "id",
            "title",
            "description",
            "instructions",
            "duration_minutes",
            "total_points",
            "questions",
        )
        read_only_fields = fields

    def get_total_points(self, obj):
        return sum(question.points for question in obj.questions.all())


class StudentAssignmentListItemSerializer(serializers.ModelSerializer):
    assessment_id = serializers.IntegerField(read_only=True)
    assessment_title = serializers.CharField(
        source="assessment.title",
        read_only=True,
    )
    # Annotated by the view, matching AssessmentListSerializer's approach to
    # computed list fields rather than querying once per row.
    is_submitted = serializers.BooleanField(read_only=True)

    class Meta:
        model = StudentAssessmentAssignment
        fields = (
            "id",
            "assessment_id",
            "assessment_title",
            "assigned_at",
            "is_submitted",
        )
        read_only_fields = fields


class AssignableAssessmentSerializer(serializers.ModelSerializer):
    # Annotated by the view: Count("student_assignments") over the actor's
    # own published assessments, so this stays a single query.
    assigned_student_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Assessment
        fields = ("id", "title", "subject", "assigned_student_count")
        read_only_fields = fields


class TeacherAssignmentListItemSerializer(serializers.ModelSerializer):
    student_id = serializers.IntegerField(read_only=True)
    student_username = serializers.CharField(
        source="student.username",
        read_only=True,
    )
    student_first_name = serializers.CharField(
        source="student.first_name",
        read_only=True,
    )
    student_last_name = serializers.CharField(
        source="student.last_name",
        read_only=True,
    )
    # Annotated by the view, matching StudentAssignmentListItemSerializer's
    # approach to computed list fields rather than querying once per row.
    is_submitted = serializers.BooleanField(read_only=True)

    class Meta:
        model = StudentAssessmentAssignment
        fields = (
            "id",
            "student_id",
            "student_username",
            "student_first_name",
            "student_last_name",
            "assigned_at",
            "is_submitted",
        )
        read_only_fields = fields


class AssignStudentInputSerializer(serializers.Serializer):
    student_id = serializers.IntegerField(min_value=1)


class SkillBreakdownEntrySerializer(serializers.Serializer):
    """Serializes services.SkillBreakdownEntry instances."""

    skill_id = serializers.IntegerField(read_only=True)
    skill_name = serializers.CharField(read_only=True)
    earned = serializers.IntegerField(read_only=True)
    possible = serializers.IntegerField(read_only=True)
    percentage = serializers.IntegerField(read_only=True)
    level = serializers.CharField(read_only=True)


class SubmissionResultSerializer(serializers.ModelSerializer):
    """A scored submission plus its per-skill breakdown.

    The caller supplies the breakdown through ``context["skill_breakdown"]``
    so the view stays the one place that invokes the scoring services.
    """

    assignment_id = serializers.IntegerField(read_only=True)
    assessment_id = serializers.IntegerField(
        source="assignment.assessment_id",
        read_only=True,
    )
    assessment_title = serializers.CharField(
        source="assignment.assessment.title",
        read_only=True,
    )
    percentage = serializers.SerializerMethodField()
    skill_breakdown = serializers.SerializerMethodField()

    class Meta:
        model = Submission
        fields = (
            "id",
            "assignment_id",
            "assessment_id",
            "assessment_title",
            "status",
            "submitted_at",
            "earned_points",
            "total_points",
            "percentage",
            "skill_breakdown",
        )
        read_only_fields = fields

    def get_percentage(self, obj):
        return _percentage_for(obj.earned_points, obj.total_points)

    def get_skill_breakdown(self, obj):
        return SkillBreakdownEntrySerializer(
            self.context["skill_breakdown"],
            many=True,
        ).data


class TeacherResultListItemSerializer(serializers.ModelSerializer):
    """One submitted result row for a teacher/admin reviewing their own assessment.

    Deliberately carries explicit ``assignment_id``/``submission_id`` rather
    than an ambiguous bare ``id``, since the detail route is keyed by
    assignment id while this row is a ``Submission``.
    """

    submission_id = serializers.IntegerField(source="id", read_only=True)
    assignment_id = serializers.IntegerField(read_only=True)
    assessment_id = serializers.IntegerField(
        source="assignment.assessment_id",
        read_only=True,
    )
    assessment_title = serializers.CharField(
        source="assignment.assessment.title",
        read_only=True,
    )
    student_id = serializers.IntegerField(
        source="assignment.student_id",
        read_only=True,
    )
    student_username = serializers.CharField(
        source="assignment.student.username",
        read_only=True,
    )
    student_first_name = serializers.CharField(
        source="assignment.student.first_name",
        read_only=True,
    )
    student_last_name = serializers.CharField(
        source="assignment.student.last_name",
        read_only=True,
    )
    percentage = serializers.SerializerMethodField()

    class Meta:
        model = Submission
        fields = (
            "assignment_id",
            "submission_id",
            "assessment_id",
            "assessment_title",
            "student_id",
            "student_username",
            "student_first_name",
            "student_last_name",
            "status",
            "submitted_at",
            "earned_points",
            "total_points",
            "percentage",
        )
        read_only_fields = fields

    def get_percentage(self, obj):
        return _percentage_for(obj.earned_points, obj.total_points)


class TeacherResultDetailSerializer(SubmissionResultSerializer):
    """A teacher/admin's read-only view of one owned, submitted result.

    Subclasses ``SubmissionResultSerializer`` so the score/percentage/skill
    breakdown fields and rounding stay identical to the student's own result;
    only the student-identity fields are added on top.
    """

    student_id = serializers.IntegerField(
        source="assignment.student_id",
        read_only=True,
    )
    student_username = serializers.CharField(
        source="assignment.student.username",
        read_only=True,
    )
    student_first_name = serializers.CharField(
        source="assignment.student.first_name",
        read_only=True,
    )
    student_last_name = serializers.CharField(
        source="assignment.student.last_name",
        read_only=True,
    )

    class Meta(SubmissionResultSerializer.Meta):
        fields = (
            "id",
            "assignment_id",
            "assessment_id",
            "assessment_title",
            "student_id",
            "student_username",
            "student_first_name",
            "student_last_name",
            "status",
            "submitted_at",
            "earned_points",
            "total_points",
            "percentage",
            "skill_breakdown",
        )
        read_only_fields = fields


class StudentAnswerInputSerializer(serializers.Serializer):
    question_id = serializers.IntegerField(min_value=1)
    choice_id = serializers.IntegerField(min_value=1)


class SubmissionInputSerializer(serializers.Serializer):
    """Shape guard for the submit body.

    Only the envelope is checked here so a malformed request fails as a 400
    before reaching the service; which questions and choices are acceptable
    remains submit_assessment_answers' decision.
    """

    answers = serializers.ListField(
        child=StudentAnswerInputSerializer(),
        allow_empty=False,
        max_length=MAX_ANSWERS_PER_SUBMISSION,
    )


class RecommendationActionSerializer(serializers.Serializer):
    """Shape guard for the teacher PATCH body.

    Only ``action`` and an optional ``content`` are ever accepted; any other
    top-level field is rejected here so no client-supplied status, source,
    reviewer, timestamp, submission, or ID can reach the service layer.
    """

    action = serializers.ChoiceField(choices=("approve", "reject"))
    content = serializers.JSONField(required=False)

    def validate(self, attrs):
        allowed_fields = {"action", "content"}
        unknown = set(self.initial_data.keys()) - allowed_fields
        if unknown:
            raise serializers.ValidationError(
                "This request has unknown fields."
            )
        if attrs.get("action") == "reject" and "content" in attrs:
            raise serializers.ValidationError(
                "A reject action must not include content."
            )
        return attrs


class TeacherRecommendationSerializer(serializers.ModelSerializer):
    """A teacher/admin's full view of one recommendation, in any status."""

    is_teacher_revised = serializers.SerializerMethodField()

    class Meta:
        model = ResultRecommendation
        fields = (
            "id",
            "status",
            "source",
            "generated_content",
            "final_content",
            "is_teacher_revised",
            "reviewed_at",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_is_teacher_revised(self, obj):
        return (
            obj.status == ResultRecommendation.Status.APPROVED
            and obj.final_content != obj.generated_content
        )


class StudentRecommendationSerializer(serializers.Serializer):
    """A student's own view of one APPROVED recommendation.

    Deliberately narrower than ``TeacherRecommendationSerializer``:
    ``id``, ``status``, ``source``, and ``generated_content`` are never
    exposed to the student — only the reviewed content a teacher approved,
    plus whether it was edited before approval.
    """

    content = serializers.SerializerMethodField()
    is_teacher_revised = serializers.SerializerMethodField()

    def get_content(self, obj):
        return obj.final_content

    def get_is_teacher_revised(self, obj):
        return obj.final_content != obj.generated_content


class TeacherDashboardSummarySerializer(serializers.Serializer):
    """Small, owner-scoped counts for the teacher/admin workspace landing.

    A plain ``Serializer`` rather than a ``ModelSerializer``: the source is
    a synthetic dict of counts (see ``get_teacher_dashboard_summary``), not
    a single model instance.
    """

    assessments_total = serializers.IntegerField()
    assessments_draft = serializers.IntegerField()
    assessments_published = serializers.IntegerField()
    assignments_total = serializers.IntegerField()
    submissions_total = serializers.IntegerField()
    recommendations_pending = serializers.IntegerField()
