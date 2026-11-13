from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from django.db import transaction
from rest_framework import serializers

from .models import AcademicYear
from .models import CurriculumFramework
from .models import CurriculumSubject
from .models import GradeLevel
from .models import Section
from .models import Skill
from .models import StudentEnrollment
from .models import Subject
from .models import TeachingClass
from .models import TeacherClassAssignment


class SkillListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Skill
        fields = ("id", "name")
        read_only_fields = fields


class AcademicYearSerializer(serializers.ModelSerializer):
    class Meta:
        model = AcademicYear
        fields = ("id", "name", "starts_on", "ends_on", "is_active")
        read_only_fields = fields


class TeacherClassNamedMetadataSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    name = serializers.CharField(read_only=True)


class TeacherClassAcademicYearSerializer(TeacherClassNamedMetadataSerializer):
    starts_on = serializers.DateField(read_only=True)
    ends_on = serializers.DateField(read_only=True)


class TeacherClassPeriodSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    role = serializers.ChoiceField(choices=TeacherClassAssignment.Role.choices, read_only=True)
    start_date = serializers.DateField(read_only=True)
    effective_end_date = serializers.DateField(read_only=True)
    status = serializers.ChoiceField(choices=("CURRENT", "UPCOMING"), read_only=True)


class TeacherMyClassSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    academic_year = TeacherClassAcademicYearSerializer(read_only=True)
    section = TeacherClassNamedMetadataSerializer(read_only=True)
    grade_level = TeacherClassNamedMetadataSerializer(read_only=True)
    subject = TeacherClassNamedMetadataSerializer(read_only=True)
    teacher_assignment = TeacherClassPeriodSerializer(read_only=True)
    roster_available = serializers.BooleanField(read_only=True)


class TeacherMyClassesPageSerializer(serializers.Serializer):
    as_of = serializers.DateField(read_only=True)
    page = serializers.IntegerField(read_only=True)
    page_size = serializers.IntegerField(read_only=True)
    total = serializers.IntegerField(read_only=True)
    results = TeacherMyClassSerializer(many=True, read_only=True)


class TeacherRosterStudentSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    username = serializers.CharField(read_only=True)
    first_name = serializers.CharField(read_only=True)
    last_name = serializers.CharField(read_only=True)


class TeacherClassRosterPageSerializer(TeacherMyClassesPageSerializer):
    teaching_class = TeacherMyClassSerializer(read_only=True)
    results = TeacherRosterStudentSerializer(many=True, read_only=True)


class AdminDashboardAcademicYearSerializer(serializers.Serializer):
    id = serializers.IntegerField(min_value=1, read_only=True)
    name = serializers.CharField(read_only=True)
    starts_on = serializers.DateField(read_only=True)
    ends_on = serializers.DateField(read_only=True)
    state = serializers.ChoiceField(
        choices=("UPCOMING", "CURRENT", "ENDED"),
        read_only=True,
    )


class AdminDashboardSchoolSetupSerializer(serializers.Serializer):
    sections_total = serializers.IntegerField(
        min_value=0,
        allow_null=True,
        read_only=True,
    )
    sections_without_active_classes = serializers.IntegerField(
        min_value=0,
        allow_null=True,
        read_only=True,
    )
    active_teaching_classes_total = serializers.IntegerField(
        min_value=0,
        allow_null=True,
        read_only=True,
    )
    active_teaching_classes_without_primary_teacher = serializers.IntegerField(
        min_value=0,
        allow_null=True,
        read_only=True,
    )
    active_students_total = serializers.IntegerField(
        min_value=0,
        read_only=True,
    )
    active_students_without_relevant_enrollment = serializers.IntegerField(
        min_value=0,
        allow_null=True,
        read_only=True,
    )


class AdminDashboardCurriculumSerializer(serializers.Serializer):
    effective_active_offerings_total = serializers.IntegerField(
        min_value=0,
        read_only=True,
    )
    effective_active_offerings_without_active_skills = serializers.IntegerField(
        min_value=0,
        read_only=True,
    )
    active_year_grade_levels_without_offerings = serializers.IntegerField(
        min_value=0,
        allow_null=True,
        read_only=True,
    )


class AdminDashboardAccountsSerializer(serializers.Serializer):
    managed_accounts_awaiting_setup = serializers.IntegerField(
        min_value=0,
        read_only=True,
    )


class AdminDashboardSummarySerializer(serializers.Serializer):
    active_academic_year = AdminDashboardAcademicYearSerializer(
        allow_null=True,
        read_only=True,
    )
    operational_reference_date = serializers.DateField(
        allow_null=True,
        read_only=True,
    )
    school_setup = AdminDashboardSchoolSetupSerializer(read_only=True)
    curriculum = AdminDashboardCurriculumSerializer(read_only=True)
    accounts = AdminDashboardAccountsSerializer(read_only=True)


CURRICULUM_CONFIG_CONFLICT_MESSAGE = (
    "The request conflicts with existing curriculum configuration data."
)


class FullCleanWriteMixin:
    """Runs full_clean() then validate_constraints() before persisting, in
    that order, so trimming, blank checks, and each model's own business
    rules stay the single source of truth instead of being reimplemented
    as serializer validators.

    The two steps run sequentially, not together: validate_constraints()
    only runs if full_clean(validate_constraints=False) — clean_fields()
    and clean() — already passed. This way invalid metadata caught by
    clean()'s friendly, field-specific message (e.g. a duplicate
    framework code, or an inconsistent CurriculumSubject course_type/
    track/cluster combination) stops the request before it ever reaches
    a constraint's generic message, so no field surfaces both a friendly
    and a generic error for the same violation.

    validate_unique() (still run as part of the first step, since only
    validate_constraints is disabled there) does not itself validate
    Meta.constraints in this project's Django version — only
    field(unique=True) and unique_together. The plain-field and
    expression-based UniqueConstraints declared in Meta.constraints
    (GradeLevel.position; CurriculumSubject's framework/subject/
    grade_level combination; the Lower(name)/Lower(code) constraints)
    are validated exclusively by validate_constraints(), which is why it
    must be called explicitly as its own, later step.

    The IntegrityError backstop below remains for genuine races — two
    concurrent requests both passing validation before either commits —
    and should not, in ordinary single-request use, ever be the first
    responder to a duplicate.
    """

    def create(self, validated_data):
        # Create-only: is_active must default to True when omitted from a
        # POST body, but PATCH must never implicitly reactivate or
        # deactivate a record it wasn't asked to touch, so this default is
        # applied here and nowhere near update(). setdefault() doesn't
        # work for this: DRF's ModelSerializer already copies the model
        # field's own default (False, for CurriculumSubject's course_type/
        # track-driven records) into validated_data even when the client
        # omitted the key, so the key is never actually absent by the time
        # create() sees it. Checking initial_data — the raw request body —
        # is what tells us whether the client actually supplied the field.
        if "is_active" not in self.initial_data:
            validated_data["is_active"] = True
        instance = self.Meta.model(**validated_data)
        return self._full_clean_and_save(instance)

    def update(self, instance, validated_data):
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        return self._full_clean_and_save(instance)

    @staticmethod
    def _full_clean_and_save(instance):
        try:
            instance.full_clean(validate_constraints=False)
            instance.validate_constraints()
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.message_dict) from exc
        try:
            with transaction.atomic():
                instance.save()
        except IntegrityError as exc:
            raise serializers.ValidationError(
                {"non_field_errors": [CURRICULUM_CONFIG_CONFLICT_MESSAGE]}
            ) from exc
        return instance


class AcademicYearWriteSerializer(
    FullCleanWriteMixin, serializers.ModelSerializer
):
    """Writes metadata while reserving is_active for the activation action."""

    class Meta:
        model = AcademicYear
        fields = ("name", "starts_on", "ends_on")

    def create(self, validated_data):
        # Academic years are inactive until explicitly activated through
        # activate_academic_year(); unlike curriculum reference rows, they
        # must not inherit FullCleanWriteMixin's active-on-create default.
        instance = self.Meta.model(**validated_data)
        return self._full_clean_and_save(instance)


class GradeLevelConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = GradeLevel
        fields = ("id", "name", "position", "is_active")
        read_only_fields = fields


class SectionSerializer(serializers.ModelSerializer):
    academic_year = AcademicYearSerializer(read_only=True)
    grade_level = GradeLevelConfigSerializer(read_only=True)

    class Meta:
        model = Section
        fields = ("id", "name", "academic_year", "grade_level")
        read_only_fields = fields


class SectionWriteSerializer(FullCleanWriteMixin, serializers.ModelSerializer):
    class Meta:
        model = Section
        fields = ("name", "academic_year", "grade_level")

    def create(self, validated_data):
        # Section has no is_active field, so it must not inherit the
        # curriculum-reference create default from FullCleanWriteMixin.
        instance = self.Meta.model(**validated_data)
        return self._full_clean_and_save(instance)


class TeachingClassSubjectSerializer(serializers.ModelSerializer):
    class Meta:
        model = Subject
        fields = ("id", "name", "is_active")
        read_only_fields = fields


class TeachingClassSerializer(serializers.ModelSerializer):
    section = SectionSerializer(read_only=True)
    subject = TeachingClassSubjectSerializer(read_only=True)

    class Meta:
        model = TeachingClass
        fields = ("id", "section", "subject", "is_active")
        read_only_fields = fields


class TeachingClassWriteSerializer(
    FullCleanWriteMixin, serializers.ModelSerializer
):
    class Meta:
        model = TeachingClass
        fields = ("section", "subject", "is_active")
        validators = []


class TeacherClassAssignmentTeacherSerializer(serializers.ModelSerializer):
    class Meta:
        model = get_user_model()
        fields = ("id", "username", "first_name", "last_name", "is_active")
        read_only_fields = fields


class TeacherClassAssignmentSerializer(serializers.ModelSerializer):
    teaching_class = TeachingClassSerializer(read_only=True)
    teacher = TeacherClassAssignmentTeacherSerializer(read_only=True)
    effective_end_date = serializers.DateField(read_only=True)
    status = serializers.CharField(read_only=True)

    class Meta:
        model = TeacherClassAssignment
        fields = (
            "id",
            "teaching_class",
            "teacher",
            "role",
            "start_date",
            "end_date",
            "effective_end_date",
            "status",
        )
        read_only_fields = fields


class TeacherClassAssignmentWriteSerializer(serializers.ModelSerializer):
    """Performs transport validation; assignment services own domain rules."""

    class Meta:
        model = TeacherClassAssignment
        fields = (
            "teaching_class",
            "teacher",
            "role",
            "start_date",
            "end_date",
        )
        validators = []


class StudentEnrollmentStudentSerializer(serializers.ModelSerializer):
    class Meta:
        model = get_user_model()
        fields = ("id", "username", "first_name", "last_name", "is_active")
        read_only_fields = fields


class StudentEnrollmentSerializer(serializers.ModelSerializer):
    student = StudentEnrollmentStudentSerializer(read_only=True)
    section = SectionSerializer(read_only=True)
    effective_end_date = serializers.DateField(read_only=True)
    status = serializers.CharField(read_only=True)

    class Meta:
        model = StudentEnrollment
        fields = (
            "id",
            "student",
            "section",
            "start_date",
            "end_date",
            "effective_end_date",
            "status",
        )
        read_only_fields = fields


class StudentEnrollmentWriteSerializer(serializers.ModelSerializer):
    """Performs transport validation; enrollment services own domain rules."""

    class Meta:
        model = StudentEnrollment
        fields = ("student", "section", "start_date", "end_date")
        validators = []

    def validate(self, attrs):
        unexpected_fields = sorted(set(self.initial_data) - set(self.fields))
        if unexpected_fields:
            raise serializers.ValidationError(
                {
                    field_name: ["This field is not allowed."]
                    for field_name in unexpected_fields
                }
            )
        return attrs


class GradeLevelWriteSerializer(FullCleanWriteMixin, serializers.ModelSerializer):
    class Meta:
        model = GradeLevel
        fields = ("name", "position", "is_active")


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


class SubjectWriteSerializer(FullCleanWriteMixin, serializers.ModelSerializer):
    class Meta:
        model = Subject
        fields = ("name", "parent_subject", "is_active")


class CurriculumFrameworkConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = CurriculumFramework
        fields = ("id", "code", "name", "is_active", "version", "effective_from")
        read_only_fields = fields


class CurriculumFrameworkWriteSerializer(
    FullCleanWriteMixin, serializers.ModelSerializer
):
    class Meta:
        model = CurriculumFramework
        fields = ("code", "name", "is_active", "version", "effective_from")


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


class SkillConfigSerializer(serializers.ModelSerializer):
    curriculum_subjects = CurriculumSubjectConfigSerializer(
        many=True,
        read_only=True,
    )

    class Meta:
        model = Skill
        fields = ("id", "name", "is_active", "curriculum_subjects")
        read_only_fields = fields


class SkillConfigWriteSerializer(serializers.ModelSerializer):
    curriculum_subjects = serializers.PrimaryKeyRelatedField(
        many=True,
        queryset=CurriculumSubject.objects.all(),
        required=False,
    )

    class Meta:
        model = Skill
        fields = ("name", "is_active", "curriculum_subjects")
        validators = []

    def validate(self, attrs):
        unexpected_fields = sorted(set(self.initial_data) - set(self.fields))
        if unexpected_fields:
            raise serializers.ValidationError(
                {
                    field_name: ["This field is not allowed."]
                    for field_name in unexpected_fields
                }
            )
        return attrs

    @staticmethod
    def _validate_skill(instance):
        try:
            instance.full_clean(validate_constraints=False)
            instance.validate_constraints()
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.message_dict) from exc

    def create(self, validated_data):
        curriculum_subjects = validated_data.pop("curriculum_subjects", None)
        if "is_active" not in self.initial_data:
            validated_data["is_active"] = True
        instance = Skill(**validated_data)
        try:
            with transaction.atomic():
                self._validate_skill(instance)
                instance.save()
                if curriculum_subjects is not None:
                    instance.curriculum_subjects.set(curriculum_subjects)
        except IntegrityError as exc:
            raise serializers.ValidationError(
                {"non_field_errors": [CURRICULUM_CONFIG_CONFLICT_MESSAGE]}
            ) from exc
        return instance

    def update(self, instance, validated_data):
        links_supplied = "curriculum_subjects" in validated_data
        curriculum_subjects = validated_data.pop("curriculum_subjects", None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        try:
            with transaction.atomic():
                self._validate_skill(instance)
                instance.save()
                if links_supplied:
                    instance.curriculum_subjects.set(curriculum_subjects)
        except IntegrityError as exc:
            raise serializers.ValidationError(
                {"non_field_errors": [CURRICULUM_CONFIG_CONFLICT_MESSAGE]}
            ) from exc
        return instance


class CurriculumSubjectWriteSerializer(
    FullCleanWriteMixin, serializers.ModelSerializer
):
    class Meta:
        model = CurriculumSubject
        fields = (
            "framework",
            "subject",
            "grade_level",
            "course_type",
            "track",
            "cluster",
            "is_active",
        )
