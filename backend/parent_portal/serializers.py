from rest_framework import serializers

from assessments.models import Submission
from assessments.serializers import SkillBreakdownEntrySerializer
from .models import ParentReportRequest
from .models import ParentStudentLink


class UserIdentitySerializer(serializers.Serializer):
    """The minimal identity fields safe to expose across the Parent/Teacher
    report workflow — never anything else about the account."""

    id = serializers.IntegerField(read_only=True)
    username = serializers.CharField(read_only=True)
    first_name = serializers.CharField(read_only=True)
    last_name = serializers.CharField(read_only=True)


class ParentDashboardPendingRequestSerializer(serializers.Serializer):
    request_id = serializers.IntegerField(source="id", read_only=True)
    learner = UserIdentitySerializer(
        source="submission.assignment.student", read_only=True,
    )
    assessment_title = serializers.CharField(
        source="submission.assignment.assessment.title", read_only=True,
    )
    created_at = serializers.DateTimeField(read_only=True)


class ParentDashboardApprovedReportSerializer(serializers.Serializer):
    request_id = serializers.IntegerField(source="id", read_only=True)
    learner = UserIdentitySerializer(
        source="submission.assignment.student", read_only=True,
    )
    assessment_title = serializers.CharField(
        source="submission.assignment.assessment.title", read_only=True,
    )
    reviewed_at = serializers.DateTimeField(read_only=True)


class ParentDashboardSummarySerializer(serializers.Serializer):
    verified_learners_total = serializers.IntegerField(read_only=True)
    pending_requests_total = serializers.IntegerField(read_only=True)
    approved_reports_total = serializers.IntegerField(read_only=True)
    verified_learners = UserIdentitySerializer(many=True, read_only=True)
    pending_requests = ParentDashboardPendingRequestSerializer(
        many=True, read_only=True,
    )
    recent_approved_reports = ParentDashboardApprovedReportSerializer(
        many=True, read_only=True,
    )


class ParentPerformanceResultSerializer(serializers.Serializer):
    request_id = serializers.IntegerField(read_only=True)
    assessment_title = serializers.CharField(read_only=True)
    submitted_at = serializers.DateTimeField(read_only=True)
    earned_points = serializers.IntegerField(read_only=True)
    total_points = serializers.IntegerField(read_only=True)
    percentage = serializers.IntegerField(read_only=True)


class ParentPerformanceTrendSerializer(serializers.Serializer):
    results = ParentPerformanceResultSerializer(many=True, read_only=True)


class ParentDashboardRecommendationSerializer(serializers.Serializer):
    request_id = serializers.IntegerField(read_only=True)
    assessment_title = serializers.CharField(read_only=True)
    summary = serializers.CharField(read_only=True)


class ParentLearnerDashboardSerializer(ParentDashboardSummarySerializer):
    verified_learners_total = None
    verified_learners = None
    student_id = serializers.IntegerField(read_only=True)
    results = ParentPerformanceResultSerializer(many=True, read_only=True)
    skill_progress = SkillBreakdownEntrySerializer(many=True, read_only=True)
    recommendation = ParentDashboardRecommendationSerializer(allow_null=True, read_only=True)


class AdminLinkUserIdentitySerializer(UserIdentitySerializer):
    email = serializers.EmailField(read_only=True)
    is_active = serializers.BooleanField(read_only=True)


class AdminParentStudentLinkSerializer(serializers.ModelSerializer):
    parent = AdminLinkUserIdentitySerializer(read_only=True)
    student = AdminLinkUserIdentitySerializer(read_only=True)

    class Meta:
        model = ParentStudentLink
        fields = (
            "id", "parent", "student", "is_verified", "created_at", "updated_at",
        )
        read_only_fields = fields


class _ExactFieldsSerializer(serializers.Serializer):
    def validate(self, attrs):
        if set(self.initial_data) != set(self.fields):
            unknown = set(self.initial_data) - set(self.fields)
            if unknown:
                raise serializers.ValidationError({
                    "non_field_errors": ["This request has unknown fields."],
                })
        return attrs


class AdminParentStudentLinkCreateSerializer(_ExactFieldsSerializer):
    parent_id = serializers.IntegerField(min_value=1)
    student_id = serializers.IntegerField(min_value=1)


class AdminParentStudentLinkVerificationSerializer(_ExactFieldsSerializer):
    is_verified = serializers.BooleanField()


class ParentReportableSubmissionSerializer(serializers.ModelSerializer):
    """One submitted result a Parent may request, plus any existing request.

    This list intentionally contains identity and request-status metadata only.
    Protected result data is available solely through an APPROVED request
    detail.
    """

    assignment_id = serializers.IntegerField(read_only=True)
    assessment_id = serializers.IntegerField(
        source="assignment.assessment_id", read_only=True,
    )
    assessment_title = serializers.CharField(
        source="assignment.assessment.title", read_only=True,
    )
    student = serializers.SerializerMethodField()
    request_id = serializers.SerializerMethodField()
    request_status = serializers.SerializerMethodField()

    class Meta:
        model = Submission
        fields = (
            "id",
            "assignment_id",
            "assessment_id",
            "assessment_title",
            "student",
            "submitted_at",
            "request_id",
            "request_status",
        )
        read_only_fields = fields

    def get_student(self, obj):
        return UserIdentitySerializer(obj.assignment.student).data

    def _existing_request(self, obj):
        return self.context.get("requests_by_submission", {}).get(obj.id)

    def get_request_id(self, obj):
        existing = self._existing_request(obj)
        return existing.id if existing else None

    def get_request_status(self, obj):
        existing = self._existing_request(obj)
        return existing.status if existing else None


class ParentReportRequestSerializer(serializers.ModelSerializer):
    """A parent's own request — status metadata only, never report contents.

    Approved report contents are attached separately by the detail view,
    which only does so once ``status == APPROVED``.
    """

    submission_id = serializers.IntegerField(read_only=True)
    assessment_id = serializers.IntegerField(
        source="submission.assignment.assessment_id", read_only=True,
    )
    assessment_title = serializers.CharField(
        source="submission.assignment.assessment.title", read_only=True,
    )
    submitted_at = serializers.DateTimeField(
        source="submission.submitted_at", read_only=True,
    )

    class Meta:
        model = ParentReportRequest
        fields = (
            "id",
            "status",
            "submission_id",
            "assessment_id",
            "assessment_title",
            "submitted_at",
            "created_at",
            "reviewed_at",
        )
        read_only_fields = fields


class ParentReportRequestCreateSerializer(serializers.Serializer):
    """Shape guard only — ownership/verification is proven in the service."""

    submission_id = serializers.IntegerField(min_value=1)


class TeacherParentReportRequestSerializer(serializers.ModelSerializer):
    """A teacher/admin's own-assessment view of one Parent report request."""

    parent = serializers.SerializerMethodField()
    student = serializers.SerializerMethodField()
    submission_id = serializers.IntegerField(read_only=True)
    assessment_id = serializers.IntegerField(
        source="submission.assignment.assessment_id", read_only=True,
    )
    assessment_title = serializers.CharField(
        source="submission.assignment.assessment.title", read_only=True,
    )
    submitted_at = serializers.DateTimeField(
        source="submission.submitted_at", read_only=True,
    )

    class Meta:
        model = ParentReportRequest
        fields = (
            "id",
            "status",
            "parent",
            "student",
            "submission_id",
            "assessment_id",
            "assessment_title",
            "submitted_at",
            "created_at",
            "reviewed_at",
        )
        read_only_fields = fields

    def get_parent(self, obj):
        return UserIdentitySerializer(obj.parent).data

    def get_student(self, obj):
        return UserIdentitySerializer(obj.submission.assignment.student).data
