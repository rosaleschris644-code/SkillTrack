from django.urls import reverse
from .models import Assessment, Submission, Question, QuestionRubricCriterion
from .services import grant_assessment_retake
from .test_api_student import StudentDeliveryAPITestCase


class AnswerReviewTests(StudentDeliveryAPITestCase):
    def prepare(self, policy="AFTER_CLOSE"):
        assessment, assignment = self.make_assigned_assessment()
        assessment.answer_review_policy = policy
        assessment.randomize_delivery_order = True
        assessment.save()
        self.authenticate()
        response = self.client.post(self.submit_url(assignment), {"answers": self.answers_for(assessment)}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("correct", response.data)
        return assessment, assignment

    def review(self, assignment):
        return self.client.get(reverse("assessments:assigned-answer-review", args=[assignment.pk]))

    def test_default_and_after_close_archive(self):
        self.assertEqual(Assessment().answer_review_policy, "AFTER_CLOSE")
        assessment, assignment = self.prepare()
        self.assertEqual(self.review(assignment).data["questions"], [])
        for state in ("CLOSED", "ARCHIVED"):
            assessment.status = state
            assessment.save()
            response = self.review(assignment)
            self.assertTrue(response.data["available"])
            self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_immediate_correct_canonical_ids_despite_randomized_delivery(self):
        assessment, assignment = self.prepare("IMMEDIATE")
        review = self.review(assignment).data
        self.assertTrue(review["available"])
        self.assertEqual([row["question_id"] for row in review["questions"]], list(assessment.questions.values_list("pk", flat=True)))
        for row in review["questions"]:
            self.assertEqual(row["submitted"], ["Right"])
            self.assertEqual(row["correct"], [["Right"]])
        detail = self.client.get(self.detail_url(assignment))
        self.assertNotIn("is_correct", str(detail.data))

    def test_hidden_never_returns_keys(self):
        assessment, assignment = self.prepare("HIDDEN")
        for state in ("PUBLISHED", "CLOSED", "ARCHIVED"):
            assessment.status = state
            assessment.save()
            self.assertFalse(self.review(assignment).data["available"])
            self.assertEqual(self.review(assignment).data["questions"], [])

    def test_non_delivery_lifecycle_fails_closed(self):
        assessment, assignment = self.prepare("IMMEDIATE")
        assessment.status = "DRAFT"
        assessment.save()
        self.assertFalse(self.review(assignment).data["available"])

    def test_unreleased_or_pending_subjective_grading_remains_hidden(self):
        assessment, assignment = self.prepare("IMMEDIATE")
        assessment.result_release_mode = "MANUAL"
        assessment.save()
        self.assertFalse(self.review(assignment).data["available"])
        assessment.result_release_mode = "IMMEDIATE"
        assessment.save()
        Submission.objects.filter(assignment=assignment).update(status="SUBMITTED")
        self.assertFalse(self.review(assignment).data["available"])

    def test_valid_retake_hides_key_until_no_longer_usable(self):
        assessment, assignment = self.prepare("IMMEDIATE")
        grant_assessment_retake(assessment.pk, self.teacher, assignment.pk)
        self.assertFalse(self.review(assignment).data["available"])
        assessment.status = "CLOSED"
        assessment.save()
        self.assertTrue(self.review(assignment).data["available"])

    def test_real_essay_submission_pending_grading_has_no_review(self):
        assessment = self.make_assessment(answer_review_policy="IMMEDIATE")
        question = Question.objects.create(assessment=assessment, question_type="ESSAY", prompt="Explain.", position=1, points=2)
        QuestionRubricCriterion.objects.create(question=question, position=1, title="Reasoning", description="Explain clearly.", max_points=2)
        assignment = self.assign(assessment)
        self.authenticate()
        self.client.post(self.submit_url(assignment), {"answers": [{"question_id": question.pk, "text_response": "My response"}]}, format="json")
        self.assertEqual(Submission.objects.get(assignment=assignment).status, "SUBMITTED")
        self.assertFalse(self.review(assignment).data["available"])
        self.assertEqual(self.review(assignment).data["questions"], [])

    def test_ownership_roles_and_read_only(self):
        _, assignment = self.prepare("IMMEDIATE")
        self.authenticate(self.other_student)
        self.assertEqual(self.review(assignment).status_code, 404)
        for actor in (self.teacher, self.parent, self.admin_user):
            self.authenticate(actor)
            self.assertEqual(self.review(assignment).status_code, 403)
        self.client.force_authenticate(None)
        self.assertEqual(self.review(assignment).status_code, 401)
        self.authenticate()
        self.assertEqual(self.client.post(reverse("assessments:assigned-answer-review", args=[assignment.pk]), {}).status_code, 405)

    def test_policy_only_editable_by_owner_on_drafts(self):
        assessment = self.make_assessment(status="DRAFT")
        url = reverse("assessments:detail", args=[assessment.pk])
        self.authenticate(self.student)
        self.assertEqual(self.client.patch(url, {"answer_review_policy": "IMMEDIATE"}, format="json").status_code, 403)
        self.authenticate(self.teacher)
        for policy in ("IMMEDIATE", "AFTER_CLOSE", "HIDDEN"):
            response = self.client.patch(url, {"answer_review_policy": policy}, format="json")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data["answer_review_policy"], policy)
        self.assertEqual(self.client.patch(url, {"answer_review_policy": "INVALID"}, format="json").status_code, 400)
        assessment.status = "PUBLISHED"
        assessment.save()
        self.assertEqual(self.client.patch(url, {"answer_review_policy": "IMMEDIATE"}, format="json").status_code, 404)
