from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
from datetime import timedelta
from threading import Barrier, Event, get_ident
from unittest import skipUnless
from unittest.mock import Mock, patch
from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import close_old_connections, connection, transaction
from django.http import Http404
from django.contrib import admin
from django.test import RequestFactory, SimpleTestCase
from django.test import TransactionTestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from academics.models import AcademicYear, CurriculumFramework, CurriculumSubject, GradeLevel, Section, Skill, Subject, TeachingClass, TeacherClassAssignment
from assessments.models import Assessment, Choice, Question, QuestionSkill, ResultRecommendation
from assessments.services import approve_recommendation, publish_assessment
from parent_portal.models import ParentReportRequest
from parent_portal.services import approve_report_request, reject_report_request, set_parent_student_link_verified
from parent_portal.test_api_parent import ParentPortalAPITestsMixin
from .models import AuditRecord
from .services import AuditWriteError


CONTENT = {"summary": "Practice assessed skills.", "strengths": [], "focus_areas": [], "recommended_actions": ["Review the lesson."]}


class AdminCorrectionBoundaryTests(SimpleTestCase):
    """Database-free hook checks; transaction/locking proof belongs to PostgreSQL."""

    def test_user_scope_drift_rejects_before_nested_save_or_success_event(self):
        from accounts.admin import SkillTrackUserAdmin
        User = get_user_model()
        before, current = Mock(), Mock()
        before.values_list.return_value = [1]
        current.values_list.return_value = [1, 2]
        obj = User(pk=10, role="TEACHER", is_active=False)
        with patch("accounts.admin.transaction.atomic", side_effect=lambda: nullcontext()), \
                patch.object(TeacherClassAssignment.objects, "filter", side_effect=[before, current]), \
                patch("academics.services.lock_teacher_assignment_scope") as scope, \
                patch.object(User.objects, "select_for_update") as users, \
                patch("django.contrib.auth.admin.UserAdmin.save_model") as save, \
                patch("accounts.admin.record_success") as writer:
            users.return_value.get.return_value = User(pk=10, role="TEACHER", is_active=True)
            with self.assertRaisesMessage(ValidationError, "Teaching assignments changed"):
                SkillTrackUserAdmin(User, admin.site).save_model(SimpleNamespace(user=object()), obj, None, True)
        scope.assert_called_once_with(teaching_class_ids={1}, teacher_ids=(10,))
        save.assert_not_called()
        writer.assert_not_called()

    def test_user_unchanged_or_reduced_scope_preserves_normal_save(self):
        from accounts.admin import SkillTrackUserAdmin
        User = get_user_model()
        for current_ids in ([1, 2], [1], []):
            with self.subTest(current_ids=current_ids):
                before, current = Mock(), Mock()
                before.values_list.return_value = [1, 2]
                current.values_list.return_value = current_ids
                obj = User(pk=10, role="TEACHER", is_active=True)
                with patch("accounts.admin.transaction.atomic", side_effect=lambda: nullcontext()), \
                        patch.object(TeacherClassAssignment.objects, "filter", side_effect=[before, current]), \
                        patch("academics.services.lock_teacher_assignment_scope") as scope, \
                        patch.object(User.objects, "select_for_update") as users, \
                        patch("django.contrib.auth.admin.UserAdmin.save_model") as save, \
                        patch("accounts.admin.record_success") as writer:
                    users.return_value.get.return_value = User(pk=10, role="TEACHER", is_active=True)
                    SkillTrackUserAdmin(User, admin.site).save_model(SimpleNamespace(user=object()), obj, None, True)
                scope.assert_called_once_with(teaching_class_ids={1, 2}, teacher_ids=(10,))
                save.assert_called_once()
                writer.assert_not_called()

    def test_reviewed_report_identity_changes_call_the_existing_decision_writer(self):
        from parent_portal.admin import ParentReportRequestAdmin
        actor = object()
        for status in ("APPROVED", "REJECTED"):
            for field in ("parent_id", "submission_id"):
                with self.subTest(status=status, field=field):
                    old = ParentReportRequest(pk=10, status=status, parent_id=1, submission_id=11)
                    obj = ParentReportRequest(pk=10, status=status, parent_id=1, submission_id=11)
                    setattr(obj, field, 22)
                    with patch.object(ParentReportRequest.objects, "select_for_update") as rows, \
                            patch("django.contrib.admin.ModelAdmin.save_model") as save, \
                            patch("audit_logs.admin_support.record_success") as writer:
                        rows.return_value.filter.return_value.first.return_value = old
                        ParentReportRequestAdmin(ParentReportRequest, admin.site).save_model(SimpleNamespace(user=actor), obj, None, True)
                    save.assert_called_once()
                    writer.assert_called_once_with(actor=actor, action=f"REPORT_{status}",
                                                   target_type="PARENT_REPORT_REQUEST", target_id=10, channel="INTERNAL")

    def test_reviewed_report_unchanged_identity_does_not_call_writer(self):
        from parent_portal.admin import ParentReportRequestAdmin
        for status in ("APPROVED", "REJECTED"):
            with self.subTest(status=status):
                old = ParentReportRequest(pk=10, status=status, parent_id=1, submission_id=11)
                obj = ParentReportRequest(pk=10, status=status, parent_id=1, submission_id=11)
                with patch.object(ParentReportRequest.objects, "select_for_update") as rows, \
                        patch("django.contrib.admin.ModelAdmin.save_model"), \
                        patch("audit_logs.admin_support.record_success") as writer:
                    rows.return_value.filter.return_value.first.return_value = old
                    ParentReportRequestAdmin(ParentReportRequest, admin.site).save_model(SimpleNamespace(user=object()), obj, None, True)
                writer.assert_not_called()


class ProducerFixture(ParentPortalAPITestsMixin):
    def teaching_class(self):
        today = timezone.localdate()
        year = AcademicYear.objects.create(name="Admin audit year", starts_on=today - timedelta(days=60),
                                           ends_on=today + timedelta(days=60), is_active=True)
        grade = GradeLevel.objects.create(name="Admin audit grade", position=7)
        section = Section.objects.create(name="Admin audit section", academic_year=year, grade_level=grade)
        subject = Subject.objects.create(name="Admin audit subject")
        return TeachingClass.objects.create(section=section, subject=subject)

    def draft(self):
        assessment = self.make_assessment(status="DRAFT")
        question = Question.objects.create(assessment=assessment, prompt="Which is two?", position=1, points=1)
        Choice.objects.create(question=question, text="Two", position=1, is_correct=True)
        Choice.objects.create(question=question, text="Three", position=2, is_correct=False)
        skill, _ = Skill.objects.get_or_create(name="Numbers")
        QuestionSkill.objects.create(question=question, skill=skill)
        return assessment

    def pending(self):
        self.link(verified=True)
        assessment = self.make_assessment()
        assignment, submission = self.submit(assessment, self.student)
        request = ParentReportRequest.objects.create(parent=self.parent, submission=submission)
        return assessment, assignment, submission, request

    def assert_event(self, action, target, actor, target_type):
        event = AuditRecord.objects.get(action=action)
        self.assertEqual((event.target_id, event.target_type, event.actor_id, event.actor_role, event.result),
                         (target.pk, target_type, actor.pk, actor.role, "SUCCESS"))
        self.assertEqual(set(event.context), {"channel"})


class ProducerTests(ProducerFixture, APITestCase):
    def admin_save(self, obj, *, change=True, related=None):
        request = RequestFactory().post("/admin/")
        request.user = self.admin_user
        model_admin = admin.site._registry[type(obj)]
        form = SimpleNamespace(instance=obj, save_m2m=related or (lambda: None))
        with transaction.atomic():
            model_admin.save_model(request, obj, form, change)
            model_admin.save_related(request, form, [], change)

    def test_admin_curriculum_save_noop_m2m_and_delete_are_audited(self):
        subject = Subject(name="Admin subject")
        self.admin_save(subject, change=False)
        self.admin_save(subject)
        self.assertEqual(AuditRecord.objects.count(), 1)
        subject.is_active = False
        self.admin_save(subject)
        request = RequestFactory().post("/admin/")
        request.user = self.admin_user
        admin.site._registry[Subject].delete_model(request, subject)
        self.assertEqual(AuditRecord.objects.filter(target_type="SUBJECT").count(), 3)

    def test_admin_transition_paths_keep_the_authenticated_actor(self):
        link = self.link(verified=False)
        link.is_verified = True
        self.admin_save(link)
        self.admin_save(link)
        self.assert_event("PARENT_LINK_VERIFIED", link, self.admin_user, "PARENT_STUDENT_LINK")
        assessment = self.draft()
        assessment.status = "PUBLISHED"
        self.admin_save(assessment)
        self.assert_event("ASSESSMENT_PUBLISHED", assessment, self.admin_user, "ASSESSMENT")
        self.student.is_active = False
        self.admin_save(self.student)
        self.admin_save(self.student)
        self.assert_event("USER_DEACTIVATED", self.student, self.admin_user, "USER")

    def test_admin_audit_failure_rolls_back_source(self):
        subject = Subject.objects.create(name="Original")
        subject.name = "Changed"
        with patch("audit_logs.services.record_audit_event", side_effect=RuntimeError("private")):
            with self.assertRaises(AuditWriteError):
                self.admin_save(subject)
        subject.refresh_from_db()
        self.assertEqual(subject.name, "Original")
        self.assertFalse(AuditRecord.objects.exists())

    def test_admin_bulk_delete_only_removes_the_locked_audited_selection(self):
        from audit_logs.services import record_audit_event
        subject = Subject.objects.create(name="Selected", is_active=False)
        request = RequestFactory().post("/admin/")
        request.user = self.admin_user
        def record_and_add(**values):
            event = record_audit_event(**values)
            Subject.objects.create(name="New matching record", is_active=False)
            return event
        with patch("audit_logs.services.record_audit_event", side_effect=record_and_add):
            admin.site._registry[Subject].delete_queryset(request, Subject.objects.filter(is_active=False))
        self.assertFalse(Subject.objects.filter(pk=subject.pk).exists())
        self.assertTrue(Subject.objects.filter(name="New matching record").exists())
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_admin_self_deactivation_is_atomic_without_fabricating_an_actor(self):
        self.admin_user.is_active = False
        self.admin_save(self.admin_user)
        self.admin_user.refresh_from_db()
        self.assertFalse(self.admin_user.is_active)
        self.assert_event("USER_DEACTIVATED", self.admin_user, self.admin_user, "USER")

    def test_admin_user_profile_edit_preserves_unchanged_staffing_without_status_event(self):
        from academics.services import create_teacher_class_assignment
        assignment = create_teacher_class_assignment(teaching_class=self.teaching_class(), teacher=self.teacher,
                                                     role="PRIMARY", start_date=timezone.localdate())
        self.teacher.first_name = "Updated"
        self.admin_save(self.teacher)
        self.teacher.refresh_from_db()
        assignment.refresh_from_db()
        self.assertEqual(self.teacher.first_name, "Updated")
        self.assertTrue(self.teacher.is_active)
        self.assertEqual(assignment.teacher_id, self.teacher.pk)
        self.assertFalse(AuditRecord.objects.exists())

    def test_admin_user_new_staffing_scope_rejects_before_save_or_audit(self):
        from academics.services import create_teacher_class_assignment
        assignment = create_teacher_class_assignment(teaching_class=self.teaching_class(), teacher=self.teacher,
                                                     role="PRIMARY", start_date=timezone.localdate())
        # Simulate the stale pre-lock snapshot; the PostgreSQL case below uses
        # separate connections and a real intervening staffing commit.
        initial = TeacherClassAssignment.objects.none()
        current = TeacherClassAssignment.objects.filter(teacher_id=self.teacher.pk)
        self.teacher.is_active = False
        self.teacher.first_name = "Must not save"
        with patch.object(TeacherClassAssignment.objects, "filter", side_effect=[initial, current]), \
                patch.object(type(self.teacher), "save") as save, \
                patch("accounts.admin.record_success") as writer:
            with self.assertRaisesMessage(ValidationError, "Teaching assignments changed"):
                self.admin_save(self.teacher)
        save.assert_not_called()
        writer.assert_not_called()
        self.teacher.refresh_from_db()
        self.assertTrue(self.teacher.is_active)
        self.assertEqual(self.teacher.first_name, "")
        self.assertTrue(TeacherClassAssignment.objects.filter(pk=assignment.pk).exists())
        self.assertFalse(AuditRecord.objects.exists())

    def test_admin_user_audit_failure_rolls_back_status_change(self):
        self.student.is_active = False
        with patch("audit_logs.services.record_audit_event", side_effect=RuntimeError("private")) as writer:
            with self.assertRaises(AuditWriteError):
                self.admin_save(self.student)
        writer.assert_called_once()
        self.student.refresh_from_db()
        self.assertTrue(self.student.is_active)
        self.assertFalse(AuditRecord.objects.exists())

    def test_admin_user_save_failure_rolls_back_early_success_event(self):
        def reject_save(*args, **kwargs):
            self.assertTrue(AuditRecord.objects.filter(action="USER_DEACTIVATED", target_id=self.student.pk).exists())
            raise ValidationError("Rejected source change")
        self.student.is_active = False
        with patch.object(type(self.student), "save", side_effect=reject_save):
            with self.assertRaisesMessage(ValidationError, "Rejected source change"):
                self.admin_save(self.student)
        self.student.refresh_from_db()
        self.assertTrue(self.student.is_active)
        self.assertFalse(AuditRecord.objects.exists())

    def test_admin_user_related_failure_rolls_back_source_and_event(self):
        def fail_related():
            self.assertFalse(type(self.student).objects.get(pk=self.student.pk).is_active)
            self.assertTrue(AuditRecord.objects.filter(action="USER_DEACTIVATED", target_id=self.student.pk).exists())
            raise RuntimeError("Rejected related change")
        self.student.is_active = False
        with self.assertRaisesMessage(RuntimeError, "Rejected related change"):
            self.admin_save(self.student, related=fail_related)
        self.student.refresh_from_db()
        self.assertTrue(self.student.is_active)
        self.assertFalse(AuditRecord.objects.exists())

    def reviewed_request(self, status):
        _, submission = self.submit(self.make_assessment(), self.student)
        return ParentReportRequest.objects.create(parent=self.parent, submission=submission, status=status,
                                                  reviewed_by=self.teacher, reviewed_at=timezone.now())

    def test_admin_reviewed_report_identity_changes_record_the_effective_decision_once(self):
        self.link(verified=True)
        self.link(parent=self.other_parent, verified=True)
        for status in ("APPROVED", "REJECTED"):
            for field in ("parent_id", "submission_id"):
                with self.subTest(status=status, field=field):
                    report = self.reviewed_request(status)
                    reviewed_at = report.reviewed_at
                    _, other_submission = self.submit(self.make_assessment(), self.student)
                    target = self.other_parent.pk if field == "parent_id" else other_submission.pk
                    setattr(report, field, target)
                    report.full_clean()
                    before = AuditRecord.objects.count()
                    self.admin_save(report)
                    self.admin_save(report)  # The identical relationship is not another decision.
                    report.refresh_from_db()
                    self.assertEqual((getattr(report, field), report.status, report.reviewed_at),
                                     (target, status, reviewed_at))
                    self.assertEqual(AuditRecord.objects.count(), before + 1)
                    event = AuditRecord.objects.get(target_type="PARENT_REPORT_REQUEST", target_id=report.pk)
                    self.assertEqual((event.action, event.actor_id, event.actor_role, event.result, event.context),
                                     (f"REPORT_{status}", self.admin_user.pk, "ADMIN", "SUCCESS", {"channel": "INTERNAL"}))

    def test_admin_unchanged_reviewed_report_edits_do_not_record_events(self):
        for status in ("APPROVED", "REJECTED"):
            with self.subTest(status=status):
                report = self.reviewed_request(status)
                with patch("audit_logs.admin_support.record_success") as writer:
                    self.admin_save(report)
                writer.assert_not_called()
        self.assertFalse(AuditRecord.objects.exists())

    def test_admin_reviewed_report_identity_audit_failure_rolls_back(self):
        self.link(verified=True)
        self.link(parent=self.other_parent, verified=True)
        for status in ("APPROVED", "REJECTED"):
            for field in ("parent_id", "submission_id"):
                with self.subTest(status=status, field=field):
                    report = self.reviewed_request(status)
                    original = (report.parent_id, report.submission_id, report.status, report.reviewed_at)
                    _, other_submission = self.submit(self.make_assessment(), self.student)
                    setattr(report, field, self.other_parent.pk if field == "parent_id" else other_submission.pk)
                    with patch("audit_logs.services.record_audit_event", side_effect=RuntimeError("private")) as writer:
                        with self.assertRaises(AuditWriteError):
                            self.admin_save(report)
                    writer.assert_called_once()
                    report.refresh_from_db()
                    self.assertEqual((report.parent_id, report.submission_id, report.status, report.reviewed_at), original)
                    self.assertFalse(AuditRecord.objects.exists())

    def test_link_verification_records_once_and_unverify_is_not_mislabeled(self):
        link = self.link(verified=False)
        self.client.force_authenticate(self.admin_user)
        url = f"/api/parent/admin/links/{link.pk}/verification/"
        for _ in range(2):
            self.assertEqual(self.client.patch(url, {"is_verified": True}).status_code, 200)
        self.assert_event("PARENT_LINK_VERIFIED", link, self.admin_user, "PARENT_STUDENT_LINK")
        self.assertEqual(self.client.patch(url, {"is_verified": False}).status_code, 200)
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_link_failures_and_permissions_do_not_record_events(self):
        link = self.link(verified=False)
        url = f"/api/parent/admin/links/{link.pk}/verification/"
        for actor in (None, self.teacher, self.student, self.parent):
            self.client.force_authenticate(actor)
            self.assertIn(self.client.patch(url, {"is_verified": True}).status_code, (401, 403))
        self.client.force_authenticate(self.admin_user)
        self.student.is_active = False
        self.student.save(update_fields=("is_active",))
        self.assertEqual(self.client.patch(url, {"is_verified": True}).status_code, 400)
        self.assertFalse(AuditRecord.objects.exists())

    def test_link_audit_failure_rolls_back_and_has_safe_api_error(self):
        link = self.link(verified=False)
        self.client.force_authenticate(self.admin_user)
        with patch("audit_logs.services.record_audit_event", side_effect=RuntimeError("private storage details")):
            response = self.client.patch(f"/api/parent/admin/links/{link.pk}/verification/", {"is_verified": True})
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("private", str(response.data))
        link.refresh_from_db()
        self.assertFalse(link.is_verified)
        self.assertFalse(AuditRecord.objects.exists())

    def test_publication_records_only_after_valid_owned_transition(self):
        assessment = self.draft()
        self.client.force_authenticate(self.parent)
        url = f"/api/assessments/{assessment.pk}/publish/"
        self.assertEqual(self.client.post(url).status_code, 403)
        self.client.force_authenticate(self.teacher)
        self.assertEqual(self.client.post(url).status_code, 200)
        self.assert_event("ASSESSMENT_PUBLISHED", assessment, self.teacher, "ASSESSMENT")
        self.assertEqual(self.client.post(url).status_code, 404)
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_invalid_publication_and_audit_failure_do_not_commit(self):
        invalid = self.make_assessment(status="DRAFT")
        self.assertFalse(publish_assessment(invalid.pk, self.teacher).valid)
        self.assertFalse(AuditRecord.objects.exists())
        assessment = self.draft()
        with patch("audit_logs.services.record_audit_event", side_effect=RuntimeError("private")):
            with self.assertRaises(AuditWriteError):
                publish_assessment(assessment.pk, self.teacher)
        assessment.refresh_from_db()
        self.assertEqual(assessment.status, "DRAFT")
        self.assertFalse(AuditRecord.objects.exists())

    def test_report_decisions_have_exact_actor_target_and_no_repeat(self):
        for decision, action in ((approve_report_request, "REPORT_APPROVED"), (reject_report_request, "REPORT_REJECTED")):
            with self.subTest(action=action):
                # Each subcase uses a separate Parent to avoid duplicate links.
                if AuditRecord.objects.exists():
                    self.parent = self.other_parent
                _, _, _, request = self.pending()
                decision(request.pk, self.teacher)
                self.assert_event(action, request, self.teacher, "PARENT_REPORT_REQUEST")
                count = AuditRecord.objects.count()
                with self.assertRaises(ValidationError):
                    decision(request.pk, self.teacher)
                self.assertEqual(AuditRecord.objects.count(), count)

    def test_report_decisions_roll_back_notifications_and_source_on_audit_failure(self):
        from notifications.models import Notification
        for decision in (approve_report_request, reject_report_request):
            with self.subTest(decision=decision.__name__):
                _, _, _, request = self.pending()
                before = Notification.objects.count()
                with patch("audit_logs.services.record_audit_event", side_effect=RuntimeError("private")):
                    with self.assertRaises(AuditWriteError):
                        decision(request.pk, self.teacher)
                request.refresh_from_db()
                self.assertEqual(request.status, "PENDING")
                self.assertEqual(Notification.objects.count(), before)
                self.assertFalse(AuditRecord.objects.exists())
                self.parent = self.other_parent

    def test_wrong_owner_cannot_record_decision_or_recommendation(self):
        assessment, assignment, submission, request = self.pending()
        recommendation = ResultRecommendation.objects.create(submission=submission, source="RULE_BASED", generated_content=CONTENT)
        for operation in (lambda: approve_report_request(request.pk, self.admin_user),
                          lambda: reject_report_request(request.pk, self.admin_user),
                          lambda: approve_recommendation(assessment.pk, assignment.pk, self.admin_user)):
            with self.assertRaises(Http404):
                operation()
        self.assertFalse(AuditRecord.objects.exists())
        recommendation.refresh_from_db()
        self.assertEqual(recommendation.status, "PENDING_TEACHER_REVIEW")

    def test_recommendation_both_routes_record_and_audit_failure_rolls_back(self):
        assessment, assignment, submission, _ = self.pending()
        recommendation = ResultRecommendation.objects.create(submission=submission, source="RULE_BASED", generated_content=CONTENT)
        self.client.force_authenticate(self.teacher)
        url = f"/api/assessments/{assessment.pk}/submissions/{submission.pk}/recommendation/"
        with patch("audit_logs.services.record_audit_event", side_effect=RuntimeError("private")):
            response = self.client.patch(url, {"action": "approve"}, format="json")
        self.assertEqual(response.status_code, 503)
        recommendation.refresh_from_db()
        self.assertEqual(recommendation.status, "PENDING_TEACHER_REVIEW")
        response = self.client.patch(f"/api/assessments/{assessment.pk}/assignments/{assignment.pk}/recommendation/", {"action": "approve"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assert_event("RECOMMENDATION_APPROVED", recommendation, self.teacher, "RESULT_RECOMMENDATION")
        self.assertEqual(self.client.patch(url, {"action": "approve"}, format="json").status_code, 409)
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_curriculum_create_noop_update_status_and_delete_for_all_targets(self):
        self.client.force_authenticate(self.admin_user)
        framework = CurriculumFramework.objects.create(code="reference", name="Reference")
        grade = GradeLevel.objects.create(name="Reference grade", position=99)
        subject = Subject.objects.create(name="Reference subject")
        cases = [
            ("grade-levels", {"name": "Grade One", "position": 1}, "GRADE_LEVEL"),
            ("subjects", {"name": "New subject"}, "SUBJECT"),
            ("frameworks", {"code": "new", "name": "New curriculum"}, "CURRICULUM_FRAMEWORK"),
            ("skills", {"name": "New skill"}, "SKILL"),
            ("curriculum-subjects", {"framework": framework.pk, "grade_level": grade.pk, "subject": subject.pk}, "CURRICULUM_SUBJECT"),
        ]
        for resource, payload, target in cases:
            with self.subTest(resource=resource):
                base = f"/api/academics/config/{resource}/"
                count = AuditRecord.objects.count()
                response = self.client.post(base, payload, format="json")
                self.assertEqual(response.status_code, 201, response.data)
                target_id = response.data["id"]
                url = f"{base}{target_id}/"
                self.assertEqual(self.client.patch(url, {}, format="json").status_code, 200)
                self.assertEqual(AuditRecord.objects.count(), count + 1)
                self.assertEqual(self.client.patch(url, {"is_active": False}, format="json").status_code, 200)
                self.assertEqual(self.client.delete(url).status_code, 204)
                self.assertEqual(AuditRecord.objects.filter(action="CURRICULUM_CHANGED", target_type=target, target_id=target_id).count(), 3)

    def test_curriculum_audit_failure_rolls_back_create_patch_and_delete(self):
        self.client.force_authenticate(self.admin_user)
        subject = Subject.objects.create(name="Original", is_active=False)
        base = "/api/academics/config/subjects/"
        with patch("audit_logs.services.record_audit_event", side_effect=RuntimeError("private")):
            for method, path, data in (("post", base, {"name": "New"}),
                                       ("patch", f"{base}{subject.pk}/", {"name": "Changed"}),
                                       ("delete", f"{base}{subject.pk}/", None)):
                response = getattr(self.client, method)(path, data, format="json")
                self.assertEqual(response.status_code, 503)
        subject.refresh_from_db()
        self.assertEqual(subject.name, "Original")
        self.assertEqual(Subject.objects.count(), 1)
        self.assertFalse(AuditRecord.objects.exists())

    def test_skill_relationship_changes_are_audited_but_same_set_is_not(self):
        framework = CurriculumFramework.objects.create(code="one", name="One")
        grade = GradeLevel.objects.create(name="One", position=1)
        subject = Subject.objects.create(name="One")
        offering = CurriculumSubject.objects.create(framework=framework, grade_level=grade, subject=subject)
        skill = Skill.objects.create(name="One")
        self.client.force_authenticate(self.admin_user)
        url = f"/api/academics/config/skills/{skill.pk}/"
        for _ in range(2):
            self.assertEqual(self.client.patch(url, {"curriculum_subjects": [offering.pk]}, format="json").status_code, 200)
        self.assertEqual(AuditRecord.objects.count(), 1)
        with patch("audit_logs.services.record_audit_event", side_effect=RuntimeError()):
            self.assertEqual(self.client.patch(url, {"curriculum_subjects": []}, format="json").status_code, 503)
        self.assertEqual(list(skill.curriculum_subjects.values_list("pk", flat=True)), [offering.pk])

    def test_curriculum_permissions_and_invalid_changes_have_no_audit(self):
        for actor in (None, self.teacher, self.student, self.parent):
            self.client.force_authenticate(actor)
            self.assertIn(self.client.post("/api/academics/config/subjects/", {"name": "No"}).status_code, (401, 403))
        self.client.force_authenticate(self.admin_user)
        self.assertEqual(self.client.post("/api/academics/config/subjects/", {"name": ""}).status_code, 400)
        self.assertFalse(AuditRecord.objects.exists())


@skipUnless(connection.vendor == "postgresql", "Requires separate PostgreSQL connections")
class ProducerConcurrencyTests(ProducerFixture, TransactionTestCase):
    def setUp(self):
        User = get_user_model()
        for name, role in (("teacher", "TEACHER"), ("admin_user", "ADMIN"), ("parent", "PARENT"),
                           ("other_parent", "PARENT"), ("student", "STUDENT"), ("other_student", "STUDENT")):
            setattr(self, name, User.objects.create_user(username=f"race-{name}", role=role))

    def race(self, operation):
        barrier = Barrier(2)
        def worker():
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                try:
                    operation()
                    return "success"
                except (ValidationError, Http404):
                    return "conflict"
            finally:
                close_old_connections()
        with ThreadPoolExecutor(max_workers=2) as pool:
            return list(pool.map(lambda _: worker(), range(2)))

    def test_duplicate_verification_creates_one_event(self):
        link = self.link(verified=False)
        self.assertEqual(self.race(lambda: set_parent_student_link_verified(link.pk, True, actor=self.admin_user)), ["success", "success"])
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_publication_race_records_one_transition(self):
        assessment = self.draft()
        self.assertCountEqual(self.race(lambda: publish_assessment(assessment.pk, self.teacher)), ["success", "conflict"])
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_report_decision_race_records_one_transition(self):
        _, _, _, request = self.pending()
        self.assertCountEqual(self.race(lambda: approve_report_request(request.pk, self.teacher)), ["success", "conflict"])
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_recommendation_race_records_one_transition(self):
        assessment, assignment, submission, _ = self.pending()
        ResultRecommendation.objects.create(submission=submission, source="RULE_BASED", generated_content=CONTENT)
        self.assertCountEqual(self.race(lambda: approve_recommendation(assessment.pk, assignment.pk, self.teacher)), ["success", "conflict"])
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_identical_curriculum_updates_record_one_change(self):
        from academics.serializers import SubjectWriteSerializer
        from academics.views import _save_curriculum
        subject = Subject.objects.create(name="Before")
        def update():
            serializer = SubjectWriteSerializer(Subject.objects.get(pk=subject.pk), data={"name": "After"}, partial=True)
            serializer.is_valid(raise_exception=True)
            _save_curriculum(serializer, self.admin_user)
        self.assertEqual(self.race(update), ["success", "success"])
        self.assertEqual(AuditRecord.objects.filter(action="CURRICULUM_CHANGED").count(), 1)

    def test_admin_rejects_new_staffing_scope_without_inverting_class_user_locks(self):
        from academics.services import create_teacher_class_assignment, lock_teacher_assignment_scope, update_teacher_class_assignment
        teaching_class = self.teaching_class()
        today = timezone.localdate()
        snapshot_taken, resume_admin, user_locked, class_locked = Event(), Event(), Event(), Event()
        admin_thread, requested_scopes = {}, []

        def coordinated_scope(*, teaching_class_ids, teacher_ids):
            class_ids = set(teaching_class_ids)
            if get_ident() == admin_thread.get("id"):
                requested_scopes.append(class_ids)
                if len(requested_scopes) == 1:
                    snapshot_taken.set()
                    if not resume_admin.wait(timeout=10):
                        raise AssertionError("Staffing creation did not release Admin")
                    result = lock_teacher_assignment_scope(teaching_class_ids=class_ids, teacher_ids=teacher_ids)
                    user_locked.set()
                    if not class_locked.wait(timeout=10):
                        raise AssertionError("Staffing update did not acquire its Class lock")
                    return result
            return lock_teacher_assignment_scope(teaching_class_ids=class_ids, teacher_ids=teacher_ids)

        def configure_worker():
            close_old_connections()
            with connection.cursor() as cursor:
                cursor.execute("SET statement_timeout = '15000ms'")
                cursor.execute("SET lock_timeout = '5000ms'")

        def edit_user():
            try:
                configure_worker()
                admin_thread["id"] = get_ident()
                request = RequestFactory().post("/admin/")
                request.user = get_user_model().objects.get(pk=self.admin_user.pk)
                teacher = get_user_model().objects.get(pk=self.teacher.pk)
                teacher.first_name = "Must not save"
                try:
                    admin.site._registry[type(teacher)].save_model(request, teacher, None, True)
                except ValidationError as exc:
                    return exc.messages
                self.fail("The stale Admin edit should have been rejected")
            finally:
                connection.close()

        def change_staffing(assignment_id):
            try:
                configure_worker()
                with transaction.atomic():
                    # Hold B while the Admin owns U. An old nested User.save()
                    # would request B, while this staffing save requests U.
                    TeachingClass.objects.select_for_update().get(pk=teaching_class.pk)
                    class_locked.set()
                    return update_teacher_class_assignment(assignment_id=assignment_id,
                                                           start_date=today + timedelta(days=1)).pk
            finally:
                class_locked.set()
                connection.close()

        with patch("academics.services.lock_teacher_assignment_scope", side_effect=coordinated_scope), \
                ThreadPoolExecutor(max_workers=2) as pool:
            admin_job = pool.submit(edit_user)
            try:
                self.assertTrue(snapshot_taken.wait(timeout=10), "Admin did not snapshot its original scope")
                assignment = create_teacher_class_assignment(teaching_class=teaching_class, teacher=self.teacher,
                                                             role="PRIMARY", start_date=today)
                resume_admin.set()  # The new assignment is already committed on this connection.
                self.assertTrue(user_locked.wait(timeout=10), "Admin did not acquire its User lock")
                staffing_job = pool.submit(change_staffing, assignment.pk)
                self.assertEqual(admin_job.result(timeout=20), ["Teaching assignments changed. Please try again."])
                self.assertEqual(staffing_job.result(timeout=20), assignment.pk)
            finally:
                resume_admin.set()
                class_locked.set()
        self.assertEqual(requested_scopes, [set()], "Admin must not request a new Class after locking User")
        self.teacher.refresh_from_db()
        assignment.refresh_from_db()
        self.assertEqual(self.teacher.first_name, "")
        self.assertEqual(assignment.start_date, today + timedelta(days=1))
        self.assertFalse(AuditRecord.objects.exists())
