from datetime import datetime
from uuid import UUID

from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.db.models import F
from rest_framework import serializers

from academics.models import CurriculumSubject
from academics.models import Skill
from academics.serializers import CurriculumSubjectConfigSerializer

from .models import Assessment
from .models import AcceptedAnswerAlternative
from .models import AcceptedAnswerGroup
from .models import Choice
from .models import Question
from .models import QuestionRubricCriterion
from .models import QuestionBankChoice
from .models import QuestionBankItem
from .models import ResultRecommendation
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentAttempt
from .models import StudentAnswer
from .models import StudentAnswerRubricScore
from .models import Submission
# Imported rather than reimplemented: the breakdown and the overall score
# must round the same way, so there is only ever one rounding rule.
from .services import MAX_DRAFT_ANSWERS
from .services import _percentage_for
from .services import deterministic_choice_order
from .services import deterministic_question_order
from .services import official_result_is_visible
from .services import normalize_text_answer
from .services import MAX_CONSTRUCTED_RESPONSE_ITEMS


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

        if question.question_type in {
            Question.QuestionType.SHORT_ANSWER,
            Question.QuestionType.ENUMERATION,
            Question.QuestionType.ESSAY,
        }:
            raise serializers.ValidationError(
                "This question type does not use choices."
            )
        if question.question_type == Question.QuestionType.TRUE_FALSE:
            if instance is None:
                raise serializers.ValidationError(
                    "True / False choices are created automatically."
                )
            if "text" in attrs or "position" in attrs:
                raise serializers.ValidationError(
                    "True / False choice text and order cannot be changed."
                )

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


class AcceptedAnswerAlternativeSerializer(serializers.ModelSerializer):
    class Meta:
        model = AcceptedAnswerAlternative
        fields = ("id", "text")
        read_only_fields = fields


class AcceptedAnswerGroupSerializer(serializers.ModelSerializer):
    alternatives = AcceptedAnswerAlternativeSerializer(many=True, read_only=True)

    class Meta:
        model = AcceptedAnswerGroup
        fields = ("id", "position", "alternatives")
        read_only_fields = fields


class QuestionRubricCriterionSerializer(serializers.ModelSerializer):
    class Meta:
        model = QuestionRubricCriterion
        fields = ("id", "position", "title", "description", "max_points")
        read_only_fields = fields


class QuestionReadSerializer(serializers.ModelSerializer):
    choices = ChoiceReadSerializer(many=True, read_only=True)
    accepted_answer_groups = AcceptedAnswerGroupSerializer(many=True, read_only=True)
    rubric_criteria = QuestionRubricCriterionSerializer(many=True, read_only=True)
    skills = serializers.SerializerMethodField()

    class Meta:
        model = Question
        fields = (
            "id",
            "question_type",
            "prompt",
            "position",
            "points",
            "explanation",
            "choices",
            "accepted_answer_groups",
            "rubric_criteria",
            "skills",
        )
        read_only_fields = fields

    def get_skills(self, obj):
        return [
            {
                "id": skill.pk,
                "name": skill.name,
                "is_active": skill.is_active,
            }
            for skill in obj.skills.all()
        ]


class QuestionBankChoiceReadSerializer(serializers.ModelSerializer):
    class Meta:
        model = QuestionBankChoice
        fields = ("position", "text", "is_correct")
        read_only_fields = fields


class QuestionBankSkillSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = Skill
        fields = ("id", "name")
        read_only_fields = fields


class QuestionBankListItemSerializer(serializers.ModelSerializer):
    curriculum_subject = CurriculumSubjectConfigSerializer(read_only=True)
    skills = QuestionBankSkillSummarySerializer(many=True, read_only=True)

    class Meta:
        model = QuestionBankItem
        fields = (
            "id",
            "curriculum_subject",
            "question_type",
            "difficulty",
            "prompt",
            "points",
            "skills",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields


class QuestionBankDetailSerializer(QuestionBankListItemSerializer):
    choices = QuestionBankChoiceReadSerializer(many=True, read_only=True)

    class Meta(QuestionBankListItemSerializer.Meta):
        fields = (
            "id",
            "curriculum_subject",
            "question_type",
            "difficulty",
            "prompt",
            "explanation",
            "points",
            "skills",
            "choices",
            "creation_request_id",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields


class ExactFieldsSerializer(serializers.Serializer):
    def to_internal_value(self, data):
        if not isinstance(data, dict):
            raise serializers.ValidationError("Expected an object.")
        if set(data) - set(self.fields):
            raise serializers.ValidationError("Unknown fields are not allowed.")
        return super().to_internal_value(data)


class AssessmentDuplicateInputSerializer(ExactFieldsSerializer):
    pass


class IntegrityExactFieldsSerializer(ExactFieldsSerializer):
    def to_internal_value(self, data):
        # DRF Serializer.errors expects a mapping, not a bare list error.
        if not isinstance(data, dict) or set(data) - set(self.fields):
            raise serializers.ValidationError({"detail": "Expected exactly the allowed fields."})
        return super().to_internal_value(data)


class IntegrityPolicyWriteSerializer(IntegrityExactFieldsSerializer):
    tracking_enabled = serializers.JSONField()

    def validate_tracking_enabled(self, value):
        if type(value) is not bool:
            raise serializers.ValidationError("Provide a boolean.")
        return value


class IntegritySignalWriteSerializer(IntegrityExactFieldsSerializer):
    attempt_id = serializers.JSONField()
    event_id = serializers.JSONField()
    event_type = serializers.ChoiceField(choices=("PAGE_HIDDEN",))

    def validate_attempt_id(self, value):
        if type(value) is not int or not 1 <= value <= 9_007_199_254_740_991:
            raise serializers.ValidationError("Provide a positive safe integer.")
        return value

    def validate_event_id(self, value):
        from uuid import UUID
        if not isinstance(value, str) or len(value) != 36:
            raise serializers.ValidationError("Provide a UUID string.")
        try:
            parsed = UUID(value)
        except ValueError as exc:
            raise serializers.ValidationError("Provide a UUID string.") from exc
        if str(parsed) != value.lower():
            raise serializers.ValidationError("Provide a canonical UUID string.")
        return parsed


class IntegrityTeacherPolicySerializer(serializers.Serializer):
    tracking_enabled = serializers.BooleanField(read_only=True)


class IntegrityStudentPolicySerializer(IntegrityTeacherPolicySerializer):
    attempt_id = serializers.IntegerField(allow_null=True, read_only=True)
    event_type = serializers.ChoiceField(choices=("PAGE_HIDDEN",), allow_null=True, read_only=True)
    max_events = serializers.IntegerField(allow_null=True, read_only=True)
    recorded_count = serializers.IntegerField(read_only=True)
    limit_reached = serializers.BooleanField(read_only=True)
    recording_allowed = serializers.BooleanField(read_only=True)
    unavailable_reason = serializers.CharField(allow_null=True, read_only=True)


class IntegritySignalReceiptSerializer(serializers.Serializer):
    created = serializers.BooleanField(read_only=True)
    event_id = serializers.UUIDField(read_only=True)
    event_type = serializers.ChoiceField(choices=("PAGE_HIDDEN",), read_only=True)
    recorded_at = serializers.DateTimeField(read_only=True)
    recorded_count = serializers.IntegerField(read_only=True)
    max_events = serializers.IntegerField(read_only=True)
    limit_reached = serializers.BooleanField(read_only=True)


class IntegrityRecordedTimeSerializer(serializers.Serializer):
    recorded_at = serializers.DateTimeField(read_only=True)


class IntegrityTeacherSummarySerializer(IntegrityTeacherPolicySerializer):
    recorded_count = serializers.IntegerField(read_only=True)
    limit_reached = serializers.BooleanField(read_only=True)
    max_events = serializers.IntegerField(allow_null=True, read_only=True)
    events = IntegrityRecordedTimeSerializer(many=True, read_only=True)


class StrictPositiveIntegerField(serializers.IntegerField):
    def to_internal_value(self, data):
        if isinstance(data, bool) or not isinstance(data, int) or data < 1:
            self.fail("invalid")
        return data


class StrictBooleanField(serializers.BooleanField):
    def to_internal_value(self, data):
        if not isinstance(data, bool):
            self.fail("invalid")
        return data


class AddQuestionFromBankInputSerializer(ExactFieldsSerializer):
    bank_item_id = StrictPositiveIntegerField()


class SaveQuestionToBankInputSerializer(ExactFieldsSerializer):
    question_id = StrictPositiveIntegerField()
    creation_request_id = serializers.UUIDField()
    difficulty = serializers.ChoiceField(
        choices=QuestionBankItem.Difficulty.values,
        allow_null=True,
        required=False,
        default=None,
    )


class QuestionBankChoiceInputSerializer(ExactFieldsSerializer):
    position = StrictPositiveIntegerField()
    text = serializers.CharField(allow_blank=False, trim_whitespace=True)
    is_correct = StrictBooleanField()


class QuestionBankMutableInputSerializer(ExactFieldsSerializer):
    curriculum_subject_id = StrictPositiveIntegerField()
    question_type = serializers.ChoiceField(
        choices=QuestionBankItem.QuestionType.values,
    )
    difficulty = serializers.ChoiceField(
        choices=QuestionBankItem.Difficulty.values,
        allow_null=True,
    )
    prompt = serializers.CharField(allow_blank=False, trim_whitespace=True)
    explanation = serializers.CharField(allow_blank=True, trim_whitespace=True)
    points = StrictPositiveIntegerField(max_value=100)
    choices = QuestionBankChoiceInputSerializer(many=True)
    skill_ids = serializers.ListField(child=StrictPositiveIntegerField())


class QuestionBankCreateInputSerializer(QuestionBankMutableInputSerializer):
    creation_request_id = serializers.UUIDField()


class QuestionBankUpdateInputSerializer(QuestionBankMutableInputSerializer):
    pass


class QuestionWriteSerializer(serializers.ModelSerializer):
    skill_ids = serializers.ListField(
        child=serializers.IntegerField(),
        required=False,
        write_only=True,
    )
    accepted_answer_groups = serializers.JSONField(required=False, write_only=True)
    rubric_criteria = serializers.JSONField(required=False, write_only=True)

    class Meta:
        model = Question
        fields = (
            "question_type",
            "prompt",
            "position",
            "points",
            "explanation",
            "skill_ids",
            "accepted_answer_groups",
            "rubric_criteria",
        )
        validators = ()

    def validate_question_type(self, value):
        if self.instance is not None and value != self.instance.question_type:
            raise serializers.ValidationError(
                "Question type cannot be changed after creation."
            )
        return value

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

        assessment = self.context["assessment"]
        if assessment.curriculum_subject_id is not None:
            compatible_ids = set(
                Skill.objects.filter(
                    pk__in=skill_ids,
                    is_active=True,
                    curriculum_subjects__pk=assessment.curriculum_subject_id,
                ).values_list("pk", flat=True)
            )
            if any(
                skill_id not in compatible_ids and skill_id not in retained_ids
                for skill_id in skill_ids
            ):
                raise serializers.ValidationError(
                    "Select only skills linked to this assessment's "
                    "curriculum offering, or retain skills already linked "
                    "to this question."
                )
        return skill_ids

    def validate(self, attrs):
        question_type = attrs.get(
            "question_type",
            self.instance.question_type if self.instance is not None else None,
        )
        groups = attrs.get("accepted_answer_groups")
        rubric = attrs.get("rubric_criteria")
        points = attrs.get(
            "points",
            self.instance.points if self.instance is not None else None,
        )
        if question_type == Question.QuestionType.ESSAY:
            if groups not in (None, []):
                raise serializers.ValidationError(
                    {"accepted_answer_groups": "Essay questions use a rubric."}
                )
            if rubric is None:
                if self.instance is None:
                    raise serializers.ValidationError(
                        {"rubric_criteria": "Add a complete Essay rubric."}
                    )
                if sum(
                    criterion.max_points
                    for criterion in self.instance.rubric_criteria.all()
                ) != points:
                    raise serializers.ValidationError(
                        {"rubric_criteria": "Rubric points must equal question points."}
                    )
                return attrs
            if (
                not isinstance(rubric, list)
                or not rubric
                or len(rubric) > MAX_CONSTRUCTED_RESPONSE_ITEMS
            ):
                raise serializers.ValidationError(
                    {"rubric_criteria": "Add a complete Essay rubric."}
                )
            existing_ids = (
                set(self.instance.rubric_criteria.values_list("id", flat=True))
                if self.instance is not None
                else set()
            )
            seen_ids = set()
            normalized_rubric = []
            total = 0
            for position, criterion in enumerate(rubric, start=1):
                criterion_keys = set(criterion) if isinstance(criterion, dict) else set()
                if not isinstance(criterion, dict) or criterion_keys not in (
                    {"title", "description", "max_points"},
                    {"id", "title", "description", "max_points"},
                ):
                    raise serializers.ValidationError(
                        {"rubric_criteria": "Use valid rubric criteria."}
                    )
                criterion_id = criterion.get("id")
                if (
                    criterion_id is not None
                    and (
                        isinstance(criterion_id, bool)
                        or not isinstance(criterion_id, int)
                        or criterion_id not in existing_ids
                        or criterion_id in seen_ids
                    )
                ):
                    raise serializers.ValidationError(
                        {"rubric_criteria": "Use valid rubric criteria."}
                    )
                title = criterion.get("title")
                description = criterion.get("description")
                max_points = criterion.get("max_points")
                if (
                    not isinstance(title, str)
                    or not title.strip()
                    or len(title.strip()) > 200
                    or not isinstance(description, str)
                    or not description.strip()
                    or isinstance(max_points, bool)
                    or not isinstance(max_points, int)
                    or max_points < 1
                    or max_points > 100
                ):
                    raise serializers.ValidationError(
                        {"rubric_criteria": "Complete every rubric criterion."}
                    )
                seen_ids.add(criterion_id)
                total += max_points
                normalized_rubric.append(
                    {
                        "id": criterion_id,
                        "position": position,
                        "title": title.strip(),
                        "description": description.strip(),
                        "max_points": max_points,
                    }
                )
            if total != points:
                raise serializers.ValidationError(
                    {"rubric_criteria": "Rubric points must equal question points."}
                )
            attrs["rubric_criteria"] = normalized_rubric
            return attrs
        if rubric not in (None, []):
            raise serializers.ValidationError(
                {"rubric_criteria": "Only Essay questions use a rubric."}
            )
        is_text_question = question_type in {
            Question.QuestionType.SHORT_ANSWER,
            Question.QuestionType.ENUMERATION,
        }
        if not is_text_question:
            if groups not in (None, []):
                raise serializers.ValidationError(
                    {"accepted_answer_groups": "Choices are used for this question type."}
                )
            return attrs
        if groups is None:
            if self.instance is None:
                raise serializers.ValidationError(
                    {"accepted_answer_groups": "Add the accepted answers."}
                )
            return attrs
        if (
            not isinstance(groups, list)
            or not groups
            or len(groups) > MAX_CONSTRUCTED_RESPONSE_ITEMS
        ):
            raise serializers.ValidationError(
                {"accepted_answer_groups": "Add the accepted answers."}
            )
        if question_type == Question.QuestionType.SHORT_ANSWER and len(groups) != 1:
            raise serializers.ValidationError(
                {"accepted_answer_groups": "Short Answer requires one answer group."}
            )
        normalized_groups = []
        accepted_across_groups = set()
        for position, group in enumerate(groups, start=1):
            if not isinstance(group, dict) or set(group) != {"alternatives"}:
                raise serializers.ValidationError(
                    {"accepted_answer_groups": "Use valid accepted-answer groups."}
                )
            alternatives = group["alternatives"]
            if not isinstance(alternatives, list) or not alternatives:
                raise serializers.ValidationError(
                    {"accepted_answer_groups": "Each group needs an accepted answer."}
                )
            cleaned = []
            normalized = set()
            for alternative in alternatives:
                if not isinstance(alternative, str) or not alternative.strip():
                    raise serializers.ValidationError(
                        {"accepted_answer_groups": "Accepted answers cannot be blank."}
                    )
                value = alternative.strip()
                key = normalize_text_answer(value)
                if key in normalized:
                    raise serializers.ValidationError(
                        {"accepted_answer_groups": "Accepted answers must be distinct."}
                    )
                normalized.add(key)
                cleaned.append(value)
            if (
                question_type == Question.QuestionType.ENUMERATION
                and normalized & accepted_across_groups
            ):
                raise serializers.ValidationError(
                    {
                        "accepted_answer_groups": (
                            "Accepted answers cannot overlap between items."
                        )
                    }
                )
            accepted_across_groups.update(normalized)
            normalized_groups.append((position, cleaned))
        attrs["accepted_answer_groups"] = normalized_groups
        return attrs

    @staticmethod
    def _replace_accepted_answers(question, groups):
        question.accepted_answer_groups.all().delete()
        for position, alternatives in groups:
            group = AcceptedAnswerGroup.objects.create(
                question=question,
                position=position,
            )
            AcceptedAnswerAlternative.objects.bulk_create(
                AcceptedAnswerAlternative(group=group, text=text)
                for text in alternatives
            )

    @staticmethod
    def _replace_rubric(question, criteria):
        existing = {item.pk: item for item in question.rubric_criteria.all()}
        question.rubric_criteria.update(position=F("position") + 1000)
        retained_ids = set()
        for criterion in criteria:
            criterion_id = criterion["id"]
            values = {
                "position": criterion["position"],
                "title": criterion["title"],
                "description": criterion["description"],
                "max_points": criterion["max_points"],
            }
            if criterion_id is None:
                created = QuestionRubricCriterion.objects.create(
                    question=question,
                    **values,
                )
                retained_ids.add(created.pk)
                continue
            item = existing[criterion_id]
            for field, value in values.items():
                setattr(item, field, value)
            item.save(update_fields=tuple(values))
            retained_ids.add(criterion_id)
        question.rubric_criteria.exclude(pk__in=retained_ids).delete()

    def create(self, validated_data):
        skill_ids = validated_data.pop("skill_ids", None)
        groups = validated_data.pop("accepted_answer_groups", None)
        rubric = validated_data.pop("rubric_criteria", None)
        question = super().create(validated_data)
        if question.question_type == Question.QuestionType.TRUE_FALSE:
            Choice.objects.bulk_create(
                (
                    Choice(question=question, text="True", position=1),
                    Choice(question=question, text="False", position=2),
                )
            )
        if skill_ids is not None:
            question.skills.set(skill_ids)
        if groups is not None:
            self._replace_accepted_answers(question, groups)
        if rubric is not None:
            self._replace_rubric(question, rubric)
        return question

    def update(self, instance, validated_data):
        skill_ids = validated_data.pop("skill_ids", None)
        groups = validated_data.pop("accepted_answer_groups", None)
        rubric = validated_data.pop("rubric_criteria", None)
        question = super().update(instance, validated_data)
        if skill_ids is not None:
            question.skills.set(skill_ids)
        if groups is not None:
            self._replace_accepted_answers(question, groups)
        if rubric is not None:
            self._replace_rubric(question, rubric)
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
            "randomize_delivery_order",
            "result_release_mode",
            "results_released_at",
            "question_count",
            "total_points",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields


class AssessmentLifecycleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Assessment
        fields = ("id", "status")
        read_only_fields = fields


class AssessmentResultReleaseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Assessment
        fields = (
            "id",
            "status",
            "result_release_mode",
            "results_released_at",
        )
        read_only_fields = fields


class AssessmentDetailSerializer(serializers.ModelSerializer):
    answer_review_policy = serializers.CharField(read_only=True)
    created_by = serializers.IntegerField(
        source="created_by_id",
        read_only=True,
    )
    total_points = serializers.SerializerMethodField()
    questions = QuestionReadSerializer(many=True, read_only=True)
    curriculum_subject = CurriculumSubjectConfigSerializer(
        read_only=True,
        allow_null=True,
    )

    class Meta:
        model = Assessment
        fields = (
            "id",
            "created_by",
            "answer_review_policy",
            "title",
            "description",
            "instructions",
            "subject",
            "grade_level",
            "curriculum_subject",
            "status",
            "duration_minutes",
            "randomize_delivery_order",
            "result_release_mode",
            "results_released_at",
            "total_points",
            "created_at",
            "updated_at",
            "questions",
        )
        read_only_fields = fields

    def get_total_points(self, obj):
        return sum(question.points for question in obj.questions.all())


class AssessmentWriteSerializer(serializers.ModelSerializer):
    answer_review_policy = serializers.ChoiceField(choices=Assessment.AnswerReviewPolicy.choices, required=False)
    subject = serializers.CharField()
    grade_level = serializers.CharField(required=False, allow_blank=True)
    created_by = serializers.IntegerField(
        source="created_by_id",
        read_only=True,
    )
    status = serializers.CharField(read_only=True)
    total_points = serializers.IntegerField(read_only=True)
    results_released_at = serializers.DateTimeField(read_only=True)
    curriculum_subject = serializers.PrimaryKeyRelatedField(
        queryset=CurriculumSubject.objects.all(),
        required=False,
        allow_null=True,
    )

    class Meta:
        model = Assessment
        fields = (
            "id",
            "created_by",
            "answer_review_policy",
            "title",
            "description",
            "instructions",
            "subject",
            "grade_level",
            "status",
            "duration_minutes",
            "randomize_delivery_order",
            "result_release_mode",
            "results_released_at",
            "curriculum_subject",
            "total_points",
            "created_at",
            "updated_at",
        )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        incoming_offering = self.initial_data.get("curriculum_subject")
        retained_offering = (
            self.instance is not None and self.instance.curriculum_subject_id
        )
        if incoming_offering not in (None, "", "null") or retained_offering:
            self.fields["subject"].required = False

    @staticmethod
    def _normalized(value):
        return " ".join((value or "").split()).casefold()

    def validate(self, attrs):
        offering = attrs.get("curriculum_subject")
        supplied = "curriculum_subject" in self.initial_data
        if not supplied:
            return attrs

        if offering is None:
            if self.instance is not None and self.instance.curriculum_subject_id:
                raise serializers.ValidationError(
                    {"curriculum_subject": "You cannot clear the curriculum offering."}
                )
            return attrs

        if (
            self.instance is not None
            and self.instance.curriculum_subject_id != offering.pk
            and self.instance.questions.exists()
        ):
            raise serializers.ValidationError(
                {
                    "curriculum_subject": (
                        "Curriculum offering cannot be changed after questions have been added."
                    )
                }
            )

        if not offering.is_active and (
            self.instance is None
            or self.instance.curriculum_subject_id != offering.pk
        ):
            raise serializers.ValidationError(
                {"curriculum_subject": "Select an active curriculum offering."}
            )

        canonical_subject = offering.subject.name
        canonical_grade = offering.grade_level.name
        errors = {}
        if "subject" in self.initial_data and self._normalized(
            self.initial_data.get("subject")
        ) != self._normalized(canonical_subject):
            errors["subject"] = "Subject must match the selected curriculum offering."
        if "grade_level" in self.initial_data and self._normalized(
            self.initial_data.get("grade_level")
        ) != self._normalized(canonical_grade):
            errors["grade_level"] = "Grade level must match the selected curriculum offering."
        if errors:
            raise serializers.ValidationError(errors)
        attrs["subject"] = canonical_subject
        attrs["grade_level"] = canonical_grade
        return attrs
        read_only_fields = (
            "id",
            "created_by",
            "status",
            "results_released_at",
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
    response_item_count = serializers.SerializerMethodField()

    class Meta:
        model = Question
        fields = (
            "id",
            "question_type",
            "prompt",
            "position",
            "points",
            "choices",
            "response_item_count",
        )
        read_only_fields = fields

    def get_response_item_count(self, obj):
        if obj.question_type == Question.QuestionType.SHORT_ANSWER:
            return 1
        if obj.question_type == Question.QuestionType.ESSAY:
            return 1
        if obj.question_type == Question.QuestionType.ENUMERATION:
            return obj.accepted_answer_groups.count()
        return None


class StudentAssessmentDetailSerializer(serializers.ModelSerializer):
    duration_minutes = serializers.SerializerMethodField()

    def get_duration_minutes(self, obj):
        from .assignment_overrides import effective_duration_minutes
        attempt = self.context.get("attempt")
        return effective_duration_minutes(attempt.assignment) if attempt else obj.duration_minutes
    total_points = serializers.SerializerMethodField()
    questions = serializers.SerializerMethodField()

    class Meta:
        model = Assessment
        fields = (
            "id",
            "title",
            "description",
            "instructions",
            "status",
            "duration_minutes",
            "total_points",
            "questions",
        )
        read_only_fields = fields

    def get_total_points(self, obj):
        return sum(question.points for question in obj.questions.all())

    def get_questions(self, obj):
        """Serialize canonical or Attempt-specific student presentation order.

        Database positions remain authoring metadata.  When delivery
        randomization is enabled, this method derives only the response order
        and its contiguous presentation positions; it never mutates model
        instances or persists an order.
        """
        questions = list(obj.questions.all())
        attempt = self.context.get("attempt")
        if not obj.randomize_delivery_order or attempt is None:
            return StudentQuestionSerializer(
                questions,
                many=True,
                context=self.context,
            ).data

        questions_by_id = {question.pk: question for question in questions}
        ordered_questions = (
            questions_by_id[question_id]
            for question_id in deterministic_question_order(
                questions_by_id,
                attempt_id=attempt.pk,
            )
        )
        serialized_questions = []
        for question_position, question in enumerate(ordered_questions, start=1):
            data = StudentQuestionSerializer(question, context=self.context).data
            choices = list(question.choices.all())
            choices_by_id = {choice.pk: choice for choice in choices}
            ordered_choice_ids = (
                tuple(choices_by_id)
                if question.question_type == Question.QuestionType.TRUE_FALSE
                else deterministic_choice_order(
                    choices_by_id,
                    attempt_id=attempt.pk,
                    question_id=question.pk,
                )
            )
            data["choices"] = [
                {
                    **StudentChoiceSerializer(
                        choices_by_id[choice_id],
                        context=self.context,
                    ).data,
                    "position": choice_position,
                }
                for choice_position, choice_id in enumerate(
                    ordered_choice_ids,
                    start=1,
                )
            ]
            data["position"] = question_position
            serialized_questions.append(data)
        return serialized_questions


class StudentAssignmentListItemSerializer(serializers.ModelSerializer):
    due_at = serializers.DateTimeField(source="effective_due_at", read_only=True, allow_null=True)
    attempt_expires_at = serializers.DateTimeField(read_only=True, allow_null=True)
    assessment_id = serializers.IntegerField(read_only=True)
    assessment_title = serializers.CharField(
        source="assessment.title",
        read_only=True,
    )
    assessment_status = serializers.CharField(
        source="assessment.status",
        read_only=True,
    )
    # Annotated by the view, matching AssessmentListSerializer's approach to
    # computed list fields rather than querying once per row.
    is_submitted = serializers.BooleanField(read_only=True)
    submitted_at = serializers.DateTimeField(allow_null=True, read_only=True)
    result_available = serializers.SerializerMethodField()

    class Meta:
        model = StudentAssessmentAssignment
        fields = (
            "id",
            "assessment_id",
            "assessment_title",
            "assessment_status",
            "available_from",
            "due_at",
            "allow_late_submissions",
            "attempt_expires_at",
            "assigned_at",
            "is_submitted",
            "submitted_at",
            "result_available",
        )
        read_only_fields = fields

    def get_result_available(self, obj):
        return bool(
            obj.is_submitted
            and official_result_is_visible(obj)
        )


class StudentDashboardAssessmentSerializer(serializers.Serializer):
    assignment_id = serializers.IntegerField(read_only=True)
    assessment_id = serializers.IntegerField(read_only=True)
    assessment_title = serializers.CharField(read_only=True)
    attempt_number = serializers.IntegerField(read_only=True)
    action = serializers.ChoiceField(
        choices=("START", "CONTINUE", "FINALIZE_EXPIRED", "UPCOMING"), read_only=True,
    )
    duration_minutes = serializers.IntegerField(allow_null=True, read_only=True)
    available_from = serializers.DateTimeField(allow_null=True, read_only=True)
    due_at = serializers.DateTimeField(allow_null=True, read_only=True)
    effective_cutoff = serializers.DateTimeField(allow_null=True, read_only=True)


class StudentDashboardResultSerializer(serializers.Serializer):
    submission_id = serializers.IntegerField(read_only=True)
    assignment_id = serializers.IntegerField(read_only=True)
    assessment_id = serializers.IntegerField(read_only=True)
    assessment_title = serializers.CharField(read_only=True)
    submitted_at = serializers.DateTimeField(read_only=True)
    earned_points = serializers.IntegerField(read_only=True)
    total_points = serializers.IntegerField(read_only=True)
    percentage = serializers.IntegerField(read_only=True)


class StudentDashboardSkillSerializer(serializers.Serializer):
    skill_id = serializers.IntegerField(read_only=True)
    skill_name = serializers.CharField(read_only=True)
    earned = serializers.IntegerField(read_only=True)
    possible = serializers.IntegerField(read_only=True)
    percentage = serializers.IntegerField(read_only=True)
    level = serializers.CharField(read_only=True)


class StudentDashboardSummarySerializer(serializers.Serializer):
    server_now = serializers.DateTimeField(read_only=True)
    assignments_total = serializers.IntegerField(read_only=True)
    submitted_total = serializers.IntegerField(read_only=True)
    not_submitted_total = serializers.IntegerField(read_only=True)
    next_assessment = StudentDashboardAssessmentSerializer(allow_null=True, read_only=True)
    upcoming_assessments = StudentDashboardAssessmentSerializer(many=True, read_only=True)
    recent_results = StudentDashboardResultSerializer(many=True, read_only=True)
    performance_trend = StudentDashboardResultSerializer(many=True, read_only=True)
    skill_progress = StudentDashboardSkillSerializer(many=True, read_only=True)
    results_sampled = serializers.IntegerField(read_only=True)


class StudentPreStartSerializer(serializers.Serializer):
    attempt_limit_override = serializers.IntegerField(read_only=True, required=False)
    title = serializers.CharField(read_only=True)
    question_count = serializers.IntegerField(read_only=True)
    total_points = serializers.IntegerField(read_only=True)
    duration_minutes = serializers.IntegerField(read_only=True)
    attempts_allowed = serializers.IntegerField(read_only=True)
    instructions = serializers.CharField(read_only=True)
    track_focus_changes = serializers.BooleanField(read_only=True)


class StudentAssessmentTimingSerializer(serializers.Serializer):
    def to_representation(self, instance):
        data = super().to_representation(instance)
        # Preserve the strict legacy timing contract while the policy is OFF.
        if not data.get("allow_late_submissions", False):
            data.pop("allow_late_submissions", None)
        return data

    pre_start = StudentPreStartSerializer(read_only=True, allow_null=True)
    status = serializers.CharField(read_only=True)
    allow_late_submissions = serializers.BooleanField(read_only=True)
    availability_code = serializers.CharField(
        allow_null=True,
        read_only=True,
    )
    available_from = serializers.DateTimeField(allow_null=True, read_only=True)
    due_at = serializers.DateTimeField(allow_null=True, read_only=True)
    started_at = serializers.DateTimeField(allow_null=True, read_only=True)
    expires_at = serializers.DateTimeField(allow_null=True, read_only=True)
    effective_cutoff = serializers.DateTimeField(
        allow_null=True,
        read_only=True,
    )
    server_now = serializers.DateTimeField(read_only=True)


class AssignableAssessmentSerializer(serializers.ModelSerializer):
    # Annotated by the view: Count("student_assignments") over the actor's
    # own published assessments, so this stays a single query.
    assigned_student_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Assessment
        fields = ("id", "title", "subject", "assigned_student_count")
        read_only_fields = fields


class TeacherAssignmentListItemSerializer(serializers.ModelSerializer):
    due_at = serializers.DateTimeField(source="effective_due_at", read_only=True, allow_null=True)
    overrides = serializers.SerializerMethodField()

    def get_overrides(self, obj):
        return {key: getattr(obj, key) for key in ("due_at_override", "duration_minutes_override", "attempt_limit_override")}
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
    has_submission_history = serializers.BooleanField(read_only=True)
    current_attempt_number = serializers.IntegerField(read_only=True)
    current_attempt_status = serializers.CharField(read_only=True)
    can_grant_retake = serializers.BooleanField(read_only=True)

    class Meta:
        model = StudentAssessmentAssignment
        fields = (
            "id",
            "student_id",
            "student_username",
            "student_first_name",
            "student_last_name",
            "available_from",
            "due_at",
            "allow_late_submissions",
            "assigned_at",
            "is_submitted",
            "has_submission_history",
            "current_attempt_number",
            "current_attempt_status",
            "can_grant_retake",
            "overrides",
        )
        read_only_fields = fields


class RetakeGrantSerializer(serializers.ModelSerializer):
    assignment_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = StudentAssessmentAttempt
        fields = (
            "id",
            "assignment_id",
            "attempt_number",
            "status",
            "granted_at",
        )
        read_only_fields = fields


class ExplicitTimezoneDateTimeField(serializers.DateTimeField):
    default_error_messages = {
        "timezone_aware": "Use an ISO 8601 datetime with a timezone offset.",
    }

    def to_internal_value(self, value):
        try:
            parsed = parse_datetime(value) if isinstance(value, str) else value
        except (ValueError, OverflowError):
            self.fail("invalid", format="ISO 8601")
        if isinstance(parsed, datetime) and timezone.is_naive(parsed):
            self.fail("timezone_aware")
        result = super().to_internal_value(value)
        if timezone.is_naive(result):
            self.fail("timezone_aware")
        return result


class AssignmentOverrideInputSerializer(serializers.Serializer):
    due_at_override = ExplicitTimezoneDateTimeField(required=False, allow_null=True)
    duration_minutes_override = serializers.IntegerField(min_value=1, max_value=600, required=False, allow_null=True)
    attempt_limit_override = serializers.IntegerField(min_value=1, max_value=2, required=False, allow_null=True)

    def to_internal_value(self, data):
        if not isinstance(data, dict) or not data or set(data) - set(self.fields):
            raise serializers.ValidationError("Provide only override fields; null clears an override.")
        if data.get("due_at_override") is not None and not isinstance(data["due_at_override"], (str, datetime)):
            raise serializers.ValidationError("Provide a timezone-aware deadline or null.")
        if any(value is not None and type(value) is not int for key, value in data.items() if key != "due_at_override"):
            raise serializers.ValidationError("Override limits must be integers or null.")
        return super().to_internal_value(data)


class AssignStudentInputSerializer(serializers.Serializer):
    allow_late_submissions = StrictBooleanField(required=False, default=False)
    student_id = serializers.IntegerField(min_value=1)
    available_from = ExplicitTimezoneDateTimeField(
        required=False,
        allow_null=True,
    )
    due_at = ExplicitTimezoneDateTimeField(
        required=False,
        allow_null=True,
    )

    def validate(self, attrs):
        available_from = attrs.get("available_from")
        due_at = attrs.get("due_at")
        if available_from and due_at and available_from >= due_at:
            raise serializers.ValidationError(
                {"due_at": "The deadline must be after the opening time."}
            )
        return attrs


class ClassAssignmentScheduleInputSerializer(ExactFieldsSerializer):
    allow_late_submissions = StrictBooleanField(required=False, default=False)
    teaching_class_id = StrictPositiveIntegerField(max_value=9007199254740991)
    available_from = ExplicitTimezoneDateTimeField(required=False, allow_null=True)
    due_at = ExplicitTimezoneDateTimeField(required=False, allow_null=True)

    def validate(self, attrs):
        if attrs.get("available_from") and attrs.get("due_at") and attrs["available_from"] >= attrs["due_at"]:
            raise serializers.ValidationError("The deadline must be after the opening time.")
        return attrs


class ClassAssignmentInputSerializer(ExactFieldsSerializer):
    classes = ClassAssignmentScheduleInputSerializer(many=True, allow_empty=False, max_length=50)

    def validate_classes(self, classes):
        ids = [item["teaching_class_id"] for item in classes]
        if len(set(ids)) != len(ids):
            raise serializers.ValidationError("Select each class only once.")
        return classes


class CreatedClassAssignmentSerializer(serializers.Serializer):
    def to_representation(self, instance):
        data = super().to_representation(instance)
        # Old clients require the exact default-OFF class receipt shape.
        if not data.get("allow_late_submissions", False):
            data.pop("allow_late_submissions", None)
        return data

    allow_late_submissions = serializers.BooleanField(read_only=True)
    class_assignment_id = serializers.IntegerField(read_only=True)
    teaching_class_id = serializers.IntegerField(read_only=True)
    recipient_count = serializers.IntegerField(read_only=True)
    available_from = serializers.DateTimeField(read_only=True, allow_null=True)
    due_at = serializers.DateTimeField(read_only=True, allow_null=True)


class ClassAssignmentSummarySerializer(serializers.Serializer):
    assessment_id = serializers.IntegerField(read_only=True)
    roster_reference_date = serializers.DateField(read_only=True)
    class_assignments_created = serializers.IntegerField(read_only=True)
    student_assignments_created = serializers.IntegerField(read_only=True)
    classes = CreatedClassAssignmentSerializer(many=True, read_only=True)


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
    graded_essays = serializers.SerializerMethodField()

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
            "graded_essays",
        )
        read_only_fields = fields

    def get_percentage(self, obj):
        return _percentage_for(obj.earned_points, obj.total_points)

    def get_skill_breakdown(self, obj):
        return SkillBreakdownEntrySerializer(
            self.context["skill_breakdown"],
            many=True,
        ).data

    def get_graded_essays(self, obj):
        """Return only finalized Teacher-reviewed Essay grading."""
        graded = (
            obj.answers.filter(
                question__question_type=Question.QuestionType.ESSAY,
                reviewed_by__isnull=False,
            )
            .select_related("question")
            .prefetch_related("rubric_scores__criterion")
            .order_by("question__position", "id")
        )
        return FinalizedEssayAnswerSerializer(graded, many=True).data


class WithheldSubmissionReceiptSerializer(serializers.ModelSerializer):
    result_available = serializers.SerializerMethodField()
    grading_pending = serializers.SerializerMethodField()

    class Meta:
        model = Submission
        fields = (
            "assignment_id",
            "submitted_at",
            "result_available",
            "grading_pending",
        )
        read_only_fields = fields

    def get_result_available(self, obj):
        return False

    def get_grading_pending(self, obj):
        return obj.status == Submission.Status.SUBMITTED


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
    attempt_number = serializers.SerializerMethodField()
    is_official = serializers.BooleanField(read_only=True)
    grading_pending = serializers.SerializerMethodField()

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
            "attempt_number",
            "is_official",
            "grading_pending",
        )
        read_only_fields = fields

    def get_percentage(self, obj):
        if obj.status == Submission.Status.SUBMITTED:
            return None
        return _percentage_for(obj.earned_points, obj.total_points)

    def get_grading_pending(self, obj):
        return obj.status == Submission.Status.SUBMITTED

    def get_attempt_number(self, obj):
        return getattr(
            obj,
            "attempt_number",
            obj.attempt.attempt_number if obj.attempt_id else 1,
        )


class PendingStudentAnswerSerializer(serializers.ModelSerializer):
    question_id = serializers.IntegerField(read_only=True)
    question_prompt = serializers.CharField(source="question.prompt", read_only=True)
    question_type = serializers.CharField(source="question.question_type", read_only=True)
    question_points = serializers.IntegerField(source="question.points", read_only=True)
    accepted_answer_groups = AcceptedAnswerGroupSerializer(
        source="question.accepted_answer_groups",
        many=True,
        read_only=True,
    )
    rubric_criteria = QuestionRubricCriterionSerializer(
        source="question.rubric_criteria",
        many=True,
        read_only=True,
    )

    class Meta:
        model = StudentAnswer
        fields = (
            "id",
            "question_id",
            "question_prompt",
            "question_type",
            "question_points",
            "text_response",
            "enumeration_response",
            "accepted_answer_groups",
            "rubric_criteria",
            "teacher_feedback",
        )
        read_only_fields = fields


class FinalizedEssayRubricScoreSerializer(serializers.ModelSerializer):
    position = serializers.IntegerField(source="criterion.position", read_only=True)
    title = serializers.CharField(source="criterion.title", read_only=True)
    description = serializers.CharField(source="criterion.description", read_only=True)
    max_points = serializers.IntegerField(source="criterion.max_points", read_only=True)

    class Meta:
        model = StudentAnswerRubricScore
        fields = (
            "criterion_id", "position", "title", "description",
            "max_points", "points_awarded",
        )
        read_only_fields = fields


class FinalizedEssayAnswerSerializer(serializers.ModelSerializer):
    question_prompt = serializers.CharField(source="question.prompt", read_only=True)
    question_points = serializers.IntegerField(source="question.points", read_only=True)
    rubric_scores = FinalizedEssayRubricScoreSerializer(many=True, read_only=True)

    class Meta:
        model = StudentAnswer
        fields = (
            "id", "question_id", "question_prompt", "question_points",
            "text_response", "points_awarded", "teacher_feedback",
            "reviewed_at", "rubric_scores",
        )
        read_only_fields = fields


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
    attempt_number = serializers.SerializerMethodField()
    is_official = serializers.SerializerMethodField()
    grading_pending = serializers.SerializerMethodField()
    pending_answers = serializers.SerializerMethodField()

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
            "attempt_number",
            "is_official",
            "grading_pending",
            "pending_answers",
            "graded_essays",
        )
        read_only_fields = fields

    def get_attempt_number(self, obj):
        return obj.attempt.attempt_number if obj.attempt_id else 1

    def get_is_official(self, obj):
        return bool(self.context.get("is_official"))

    def get_percentage(self, obj):
        if obj.status == Submission.Status.SUBMITTED:
            return None
        return super().get_percentage(obj)

    def get_skill_breakdown(self, obj):
        if obj.status == Submission.Status.SUBMITTED:
            return []
        return super().get_skill_breakdown(obj)

    def get_grading_pending(self, obj):
        return obj.status == Submission.Status.SUBMITTED

    def get_pending_answers(self, obj):
        if obj.status != Submission.Status.SUBMITTED:
            return []
        return PendingStudentAnswerSerializer(
            obj.answers.filter(is_correct__isnull=True)
            .select_related("question")
            .prefetch_related(
                "question__accepted_answer_groups__alternatives",
                "question__rubric_criteria",
            ),
            many=True,
        ).data

class StudentAnswerInputSerializer(ExactFieldsSerializer):
    question_id = serializers.JSONField()
    choice_id = serializers.JSONField(required=False)
    text_response = serializers.JSONField(required=False)
    enumeration_response = serializers.JSONField(required=False)

    def validate(self, attrs):
        if len(set(attrs) - {"question_id"}) != 1:
            raise serializers.ValidationError("Provide exactly one response.")
        return attrs


class StudentDraftAnswerInputSerializer(ExactFieldsSerializer):
    # Preserve the JSON value type so the draft service, rather than DRF's
    # coercive IntegerField, remains authoritative for strict identifier
    # validation (including rejecting booleans and floating-point values).
    question_id = serializers.JSONField()
    choice_id = serializers.JSONField(required=False)
    text_response = serializers.JSONField(required=False)
    enumeration_response = serializers.JSONField(required=False)

    def validate(self, attrs):
        if len(set(attrs) - {"question_id"}) != 1:
            raise serializers.ValidationError("Provide exactly one response.")
        return attrs


class StudentDraftAnswersListField(serializers.ListField):
    def to_internal_value(self, data):
        # DRF's max-length validator normally runs after every child. Reject
        # oversized JSON arrays first so their nested entries are never parsed.
        if isinstance(data, list) and len(data) > MAX_DRAFT_ANSWERS:
            self.fail("max_length", max_length=MAX_DRAFT_ANSWERS)
        return super().to_internal_value(data)


class StudentDraftWriteSerializer(serializers.Serializer):
    revision = serializers.JSONField()
    answers = StudentDraftAnswersListField(
        child=StudentDraftAnswerInputSerializer(),
        allow_empty=True,
        max_length=MAX_DRAFT_ANSWERS,
    )


class StudentDraftAnswerSnapshotSerializer(serializers.Serializer):
    question_id = serializers.IntegerField(read_only=True)
    choice_id = serializers.IntegerField(read_only=True, required=False)
    text_response = serializers.CharField(read_only=True, required=False)
    enumeration_response = serializers.ListField(
        child=serializers.CharField(), read_only=True, required=False
    )

    def to_representation(self, instance):
        if hasattr(instance, "as_dict"):
            return instance.as_dict()
        return super().to_representation(instance)


class StudentDraftSnapshotSerializer(serializers.Serializer):
    revision = serializers.IntegerField(read_only=True)
    updated_at = serializers.DateTimeField(read_only=True, allow_null=True)
    answers = StudentDraftAnswerSnapshotSerializer(many=True, read_only=True)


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


class RubricScoreInputSerializer(ExactFieldsSerializer):
    criterion_id = serializers.JSONField()
    points_awarded = serializers.JSONField()


class GradingDecisionSerializer(ExactFieldsSerializer):
    decision = serializers.ChoiceField(
        choices=("accept", "reject"),
        required=False,
    )
    rubric_scores = serializers.ListField(
        child=RubricScoreInputSerializer(),
        allow_empty=False,
        max_length=MAX_CONSTRUCTED_RESPONSE_ITEMS,
        required=False,
    )
    feedback = serializers.CharField(
        allow_blank=True,
        max_length=5000,
        required=False,
    )

    def validate(self, attrs):
        if "decision" in attrs and set(attrs) <= {"decision", "feedback"}:
            return attrs
        if "rubric_scores" in attrs and set(attrs) <= {"rubric_scores", "feedback"}:
            attrs.setdefault("feedback", "")
            return attrs
        raise serializers.ValidationError(
            "Provide either one grading decision or complete rubric scores."
        )


class RecommendationActionSerializer(serializers.Serializer):
    """Shape guard for the teacher PATCH body.

    Only ``action`` and an optional ``content`` are ever accepted; any other
    top-level field is rejected here so no client-supplied status, source,
    reviewer, timestamp, submission, or ID can reach the service layer.
    """

    action = serializers.ChoiceField(choices=("approve", "reject", "regenerate"))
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
        if attrs.get("action") == "regenerate" and "content" in attrs:
            raise serializers.ValidationError("A regenerate action must not include content.")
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


class TeacherDashboardGradingAttentionSerializer(serializers.Serializer):
    assessment_id = serializers.IntegerField(min_value=1, read_only=True)
    assessment_title = serializers.CharField(read_only=True)
    assessment_status = serializers.ChoiceField(
        choices=(Assessment.Status.PUBLISHED, Assessment.Status.CLOSED),
        read_only=True,
    )
    responses_needing_review = serializers.IntegerField(
        min_value=0,
        read_only=True,
    )


class TeacherDashboardActiveAssessmentSerializer(serializers.Serializer):
    assessment_id = serializers.IntegerField(min_value=1, read_only=True)
    title = serializers.CharField(read_only=True)
    subject = serializers.CharField(read_only=True)
    grade_level = serializers.CharField(read_only=True)
    assigned_students = serializers.IntegerField(min_value=0, read_only=True)
    submitted_students = serializers.IntegerField(min_value=0, read_only=True)
    responses_needing_review = serializers.IntegerField(
        min_value=0,
        read_only=True,
    )


class TeacherDashboardPerformanceObservationSerializer(serializers.Serializer):
    submission_id = serializers.IntegerField(min_value=1, read_only=True)
    assignment_id = serializers.IntegerField(min_value=1, read_only=True)
    assessment_id = serializers.IntegerField(min_value=1, read_only=True)
    assessment_title = serializers.CharField(read_only=True)
    submitted_at = serializers.DateTimeField(read_only=True)
    percentage = serializers.IntegerField(min_value=0, max_value=100, read_only=True)


class TeacherDashboardSkillPerformanceSerializer(serializers.Serializer):
    skill_id = serializers.IntegerField(min_value=1, read_only=True)
    skill_name = serializers.CharField(read_only=True)
    earned = serializers.IntegerField(min_value=0, read_only=True)
    possible = serializers.IntegerField(min_value=1, read_only=True)
    percentage = serializers.IntegerField(min_value=0, max_value=100, read_only=True)
    level = serializers.ChoiceField(choices=("Proficient", "Developing", "Needs Improvement"), read_only=True)


class TeacherDashboardRecentActivitySerializer(serializers.Serializer):
    submission_id = serializers.IntegerField(min_value=1, read_only=True)
    assessment_id = serializers.IntegerField(min_value=1, read_only=True)
    assessment_title = serializers.CharField(read_only=True)
    submitted_at = serializers.DateTimeField(read_only=True)
    status = serializers.ChoiceField(choices=(Submission.Status.SUBMITTED, Submission.Status.SCORED,
                                            Submission.Status.RESULT_PUBLISHED), read_only=True)


class TeacherDashboardActivityEventSerializer(serializers.Serializer):
    event_type = serializers.ChoiceField(choices=(
        "SUBMISSION_RECEIVED", "PARENT_REPORT_APPROVED", "PARENT_REPORT_REJECTED",
    ), read_only=True)
    source_id = serializers.IntegerField(min_value=1, read_only=True)
    occurred_at = serializers.DateTimeField(read_only=True)
    assessment_id = serializers.IntegerField(min_value=1, read_only=True)
    assessment_title = serializers.CharField(read_only=True)
    submission_status = serializers.ChoiceField(choices=(
        Submission.Status.SUBMITTED, Submission.Status.SCORED, Submission.Status.RESULT_PUBLISHED,
    ), allow_null=True, read_only=True)


class TeacherDashboardSummarySerializer(serializers.Serializer):
    """Owner-scoped operational summary for the teacher/admin landing.

    A plain ``Serializer`` rather than a ``ModelSerializer``: the source is
    a synthetic aggregate payload (see ``get_teacher_dashboard_summary``),
    not a single model instance.
    """

    assessments_total = serializers.IntegerField()
    assessments_draft = serializers.IntegerField()
    assessments_published = serializers.IntegerField()
    assignments_total = serializers.IntegerField()
    submissions_total = serializers.IntegerField()
    recommendations_pending = serializers.IntegerField()
    responses_needing_review = serializers.IntegerField(min_value=0)
    parent_requests_pending = serializers.IntegerField(min_value=0)
    grading_attention = TeacherDashboardGradingAttentionSerializer(many=True)
    active_assessments = TeacherDashboardActiveAssessmentSerializer(many=True)
    performance_trend = TeacherDashboardPerformanceObservationSerializer(many=True, read_only=True)
    skill_performance = TeacherDashboardSkillPerformanceSerializer(many=True, read_only=True)
    recent_activity = TeacherDashboardRecentActivitySerializer(many=True, read_only=True)
    results_sampled = serializers.IntegerField(min_value=0, max_value=20, read_only=True)
    activity_events = TeacherDashboardActivityEventSerializer(many=True, read_only=True, required=False)


AI_QUESTION_DRAFT_DIFFICULTIES = ("easy", "medium", "hard")
AI_QUESTION_DRAFT_REQUIRED_CHOICE_COUNT = 4
MAX_DATABASE_IDENTIFIER = 9_223_372_036_854_775_807


class StrictMultipartPositiveIntegerField(serializers.IntegerField):
    """Accept only a plain positive base-10 integer from multipart data."""

    def to_internal_value(self, data):
        if isinstance(data, bool):
            self.fail("invalid")
        if isinstance(data, str):
            if not data.isascii() or not data.isdecimal():
                self.fail("invalid")
        elif not isinstance(data, int):
            self.fail("invalid")
        return super().to_internal_value(data)


class AiQuestionDraftGenerateRequestSerializer(serializers.Serializer):
    """Shape guard for the AI question-draft generation request body.

    Only these five fields are ever accepted; any other top-level field is
    rejected here, the same convention ``RecommendationActionSerializer``
    already uses.
    """

    ALLOWED_FIELDS = frozenset(
        {"topic", "learner_level", "skill_id", "difficulty", "count"}
    )

    topic = serializers.CharField(max_length=200)
    learner_level = serializers.CharField(
        max_length=80, required=False, allow_blank=True, default="",
    )
    skill_id = serializers.IntegerField(min_value=1)
    difficulty = serializers.ChoiceField(choices=AI_QUESTION_DRAFT_DIFFICULTIES)
    count = serializers.IntegerField(min_value=1, max_value=3)

    def validate_skill_id(self, value):
        if not Skill.objects.filter(pk=value, is_active=True).exists():
            raise serializers.ValidationError("Select an active skill.")
        return value

    def validate(self, attrs):
        unknown = set(self.initial_data.keys()) - self.ALLOWED_FIELDS
        if unknown:
            raise serializers.ValidationError("This request has unknown fields.")
        return attrs


class DocumentQuestionDraftGenerateRequestSerializer(serializers.Serializer):
    """Validated values for the exact multipart document-generation contract."""

    ALLOWED_FIELDS = frozenset({"file", "skill_id", "difficulty", "count", "question_type"})
    question_type = serializers.ChoiceField(choices=Question.QuestionType.choices, required=False, default="MCQ")

    file = serializers.FileField()
    skill_id = StrictMultipartPositiveIntegerField(
        min_value=1,
        max_value=MAX_DATABASE_IDENTIFIER,
    )
    difficulty = serializers.ChoiceField(choices=AI_QUESTION_DRAFT_DIFFICULTIES)
    count = StrictMultipartPositiveIntegerField(min_value=1, max_value=3)

    def validate_skill_id(self, value):
        if not Skill.objects.filter(pk=value, is_active=True).exists():
            raise serializers.ValidationError("Select an active skill.")
        return value

    def validate(self, attrs):
        unknown = set(self.initial_data.keys()) - self.ALLOWED_FIELDS
        if unknown:
            raise serializers.ValidationError("This request has unknown fields.")
        return attrs


class StrictBooleanField(serializers.BooleanField):
    """A boolean field that accepts only an actual JSON/Python boolean.

    ``serializers.BooleanField`` deliberately coerces many truthy/falsy
    string and numeric representations (``"yes"``, ``"true"``, ``"0"``,
    ``1``, ...) to support form-encoded input; the AI question-draft
    approval contract requires ``is_correct`` to be exactly ``true`` or
    ``false`` and nothing else, so every other type — including numbers,
    lists, objects, and ``null`` — must be rejected rather than coerced.
    Used only for this one field; every other boolean field in this module
    (including the manually-authored ``ChoiceWriteSerializer.is_correct``)
    keeps DRF's normal, lenient ``BooleanField`` behavior unchanged.
    """

    def to_internal_value(self, data):
        if type(data) is not bool:
            self.fail("invalid", input=data)
        return data


class AiQuestionDraftChoiceInputSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=200)
    is_correct = StrictBooleanField()


class AiQuestionDraftApproveRequestSerializer(serializers.Serializer):
    def to_internal_value(self, data):
        if isinstance(data, dict) and "question_data" in data:
            from .document_typed_drafts import validate_question_data
            if set(data) != {"draft_id", "prompt", "points", "skill_id", "choices", "question_data"}:
                raise serializers.ValidationError("Invalid draft fields.")
            if data["choices"] != []:
                raise serializers.ValidationError("Unexpected choices.")
            if not isinstance(data["draft_id"], str) or not isinstance(data["prompt"], str):
                raise serializers.ValidationError("Expected text values.")
            base = {key: data[key] for key in ("draft_id", "prompt", "points", "skill_id")}
            # Validate ordinary field bounds without MCQ choice validation.
            result = {key: self.fields[key].run_validation(value) for key, value in base.items()}
            if type(data["points"]) is not int or type(data["skill_id"]) is not int:
                raise serializers.ValidationError("Expected integer values.")
            result["choices"] = []
            result["question_data"] = validate_question_data(data["question_data"], points=result["points"])
            return result
        return super().to_internal_value(data)
    """Shape guard for the AI question-draft approval request body.

    ``draft_id`` is accepted for safe client correlation only — it is never
    read again by the view or persisted anywhere.
    """

    ALLOWED_FIELDS = frozenset(
        {"draft_id", "prompt", "points", "skill_id", "choices"}
    )

    draft_id = serializers.CharField(max_length=64)
    prompt = serializers.CharField(max_length=500)
    points = serializers.IntegerField(min_value=1, max_value=100)
    skill_id = serializers.IntegerField(min_value=1)
    choices = AiQuestionDraftChoiceInputSerializer(many=True)

    def validate_skill_id(self, value):
        if not Skill.objects.filter(pk=value, is_active=True).exists():
            raise serializers.ValidationError("Select an active skill.")
        return value

    def validate_choices(self, value):
        if len(value) != AI_QUESTION_DRAFT_REQUIRED_CHOICE_COUNT:
            raise serializers.ValidationError(
                "Exactly four choices are required."
            )
        correct_count = sum(1 for choice in value if choice["is_correct"])
        if correct_count != 1:
            raise serializers.ValidationError(
                "Exactly one choice must be marked correct."
            )
        seen = set()
        for choice in value:
            key = choice["text"].strip().casefold()
            if key in seen:
                raise serializers.ValidationError(
                    "Choices must not duplicate each other."
                )
            seen.add(key)
        return value

    def validate(self, attrs):
        unknown = set(self.initial_data.keys()) - (self.ALLOWED_FIELDS | {"question_data"})
        if unknown:
            raise serializers.ValidationError("This request has unknown fields.")
        return attrs


class AiQuestionBatchChoiceSerializer(IntegrityExactFieldsSerializer):
    text = serializers.CharField(max_length=200)
    is_correct = StrictBooleanField()


class AiQuestionBatchDraftSerializer(AiQuestionDraftApproveRequestSerializer):
    """Reuse single-approval content rules without its pre-lock Skill lookup."""

    points = StrictMultipartPositiveIntegerField(min_value=1, max_value=100)
    skill_id = StrictMultipartPositiveIntegerField(
        min_value=1, max_value=MAX_DATABASE_IDENTIFIER,
    )
    choices = AiQuestionBatchChoiceSerializer(many=True, min_length=4, max_length=4)

    def to_internal_value(self, data):
        if isinstance(data, dict) and "question_data" in data:
            return super().to_internal_value(data)
        if not isinstance(data, dict) or set(data) != self.ALLOWED_FIELDS:
            raise serializers.ValidationError({"detail": "Invalid draft fields."})
        # JSON integers only; do not normalize floats or booleans into scores/IDs.
        if any(type(data[key]) is not int for key in ("points", "skill_id")):
            raise serializers.ValidationError({"detail": "Expected integer values."})
        if not isinstance(data["draft_id"], str) or not isinstance(data["prompt"], str):
            raise serializers.ValidationError({"detail": "Expected text values."})
        choices = data["choices"]
        if isinstance(choices, list) and any(
            isinstance(choice, dict) and not isinstance(choice.get("text"), str)
            for choice in choices
        ):
            raise serializers.ValidationError({"detail": "Expected choice text."})
        return super().to_internal_value(data)

    def validate_skill_id(self, value):
        # The service checks all Skills together under locks before any insert.
        # A committed retry must still resolve after a Skill is deactivated.
        return value

    def validate(self, attrs):
        # Nested ListSerializer children do not have initial_data. Exact keys
        # were already checked in to_internal_value, unlike the single endpoint.
        return attrs


class AiQuestionBatchApproveRequestSerializer(IntegrityExactFieldsSerializer):
    operation_id = serializers.UUIDField()
    drafts = AiQuestionBatchDraftSerializer(many=True, min_length=1, max_length=3)

    def to_internal_value(self, data):
        if isinstance(data, dict) and "operation_id" in data and not isinstance(data["operation_id"], (str, UUID)):
            raise serializers.ValidationError({"detail": "Expected an operation UUID."})
        return super().to_internal_value(data)

    def validate_drafts(self, value):
        if len({item["draft_id"] for item in value}) != len(value):
            raise serializers.ValidationError("Draft IDs must be unique.")
        return value


class AiQuestionBatchApproveResponseSerializer(serializers.Serializer):
    operation_id = serializers.UUIDField()
    assessment_id = serializers.IntegerField()
    questions = QuestionReadSerializer(many=True)


class AiQuestionDraftSkillSerializer(serializers.Serializer):
    """The trusted skill identity attached to a generated draft.

    A plain ``Serializer``: the source is a small synthetic dict built by
    the view from the already-validated, active ``Skill`` — never from
    unvalidated provider output.
    """

    id = serializers.IntegerField()
    code = serializers.CharField()
    name = serializers.CharField()


class AiQuestionDraftChoiceOutputSerializer(serializers.Serializer):
    text = serializers.CharField()
    is_correct = serializers.BooleanField()


class AiQuestionDraftItemSerializer(serializers.Serializer):
    question_data = serializers.JSONField(required=False)
    source_quote = serializers.CharField(required=False)
    """One ephemeral generated question draft, as returned to the teacher.

    Never backed by a model: ``draft_id`` is a temporary, non-persisted
    identifier, and ``points``/``difficulty``/``skill`` are backend-trusted
    values, never taken verbatim from the provider.
    """

    draft_id = serializers.CharField()
    thinking_level = serializers.CharField(required=False)
    prompt = serializers.CharField()
    points = serializers.IntegerField()
    explanation = serializers.CharField()
    difficulty = serializers.CharField()
    skill = AiQuestionDraftSkillSerializer()
    choices = AiQuestionDraftChoiceOutputSerializer(many=True)


class AiQuestionDraftGenerateResponseSerializer(serializers.Serializer):
    source = serializers.ChoiceField(choices=("GEMINI", "GROQ", "CEREBRAS", "CLOUDFLARE", "RULE_BASED"))
    fallback_reason = serializers.CharField(allow_null=True)
    drafts = AiQuestionDraftItemSerializer(many=True)


class ClassAnalyticsSnapshotSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    name = serializers.CharField(read_only=True)


class ClassAnalyticsAssessmentSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    title = serializers.CharField(read_only=True)
    status = serializers.CharField(read_only=True)


class ClassAnalyticsContextSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    assessment = ClassAnalyticsAssessmentSerializer(read_only=True)
    teaching_class_id = serializers.IntegerField(read_only=True)
    academic_year = ClassAnalyticsSnapshotSerializer(read_only=True)
    section = ClassAnalyticsSnapshotSerializer(read_only=True)
    grade_level = ClassAnalyticsSnapshotSerializer(read_only=True)
    subject = ClassAnalyticsSnapshotSerializer(read_only=True)
    roster_reference_date = serializers.DateField(read_only=True)
    created_at = serializers.DateTimeField(read_only=True)


class ClassAnalyticsContextPageSerializer(serializers.Serializer):
    as_of = serializers.DateField(read_only=True)
    page = serializers.IntegerField(read_only=True)
    page_size = serializers.IntegerField(read_only=True)
    total = serializers.IntegerField(read_only=True)
    results = ClassAnalyticsContextSerializer(many=True, read_only=True)


class ClassSkillPerformanceSerializer(serializers.Serializer):
    as_of = serializers.DateField(read_only=True)
    context = ClassAnalyticsContextSerializer(read_only=True)
    assigned_recipients = serializers.IntegerField(read_only=True)
    submitted_recipients = serializers.IntegerField(read_only=True)
    eligible_scored_recipients = serializers.IntegerField(read_only=True)
    has_eligible_results = serializers.BooleanField(read_only=True)
    skill_performance = SkillBreakdownEntrySerializer(many=True, read_only=True)


class ClassSkillHistoryValueSerializer(serializers.Serializer):
    earned = serializers.IntegerField(read_only=True)
    possible = serializers.IntegerField(read_only=True)
    percentage = serializers.IntegerField(read_only=True)
    level = serializers.CharField(read_only=True)


class ClassSkillHistoryItemSerializer(serializers.Serializer):
    context = ClassAnalyticsContextSerializer(read_only=True)
    assigned_recipients = serializers.IntegerField(read_only=True)
    submitted_recipients = serializers.IntegerField(read_only=True)
    eligible_scored_recipients = serializers.IntegerField(read_only=True)
    skill_state = serializers.ChoiceField(choices=("NO_ELIGIBLE_RESULTS", "SKILL_NOT_COVERED", "PERFORMANCE_UNAVAILABLE", "AVAILABLE"), read_only=True)
    skill_performance = ClassSkillHistoryValueSerializer(read_only=True, allow_null=True)


class ClassSkillHistorySerializer(serializers.Serializer):
    as_of = serializers.DateTimeField(read_only=True)
    page = serializers.IntegerField(read_only=True)
    page_size = serializers.IntegerField(read_only=True)
    total = serializers.IntegerField(read_only=True)
    skill_id = serializers.IntegerField(read_only=True)
    calculation_mode = serializers.CharField(read_only=True)
    ordering = serializers.CharField(read_only=True)
    results = ClassSkillHistoryItemSerializer(many=True, read_only=True)
