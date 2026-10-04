from django.contrib.auth import get_user_model
from django.test import SimpleTestCase
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Assessment
from .services import DELIVERY_ORDER_ALGORITHM_VERSION
from .services import choice_delivery_rank
from .services import deterministic_choice_order
from .services import deterministic_question_order
from .services import question_delivery_rank


class AssessmentRandomizationModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="randomization-model-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )

    def test_assessment_defaults_to_canonical_delivery_order(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Canonical assessment",
            subject="Science",
        )

        self.assertFalse(assessment.randomize_delivery_order)


class AssessmentRandomizationAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="randomization-api-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )

    def setUp(self):
        self.client.force_authenticate(user=self.teacher)

    def create_url(self):
        return reverse("assessments:list-create")

    def detail_url(self, assessment):
        return reverse(
            "assessments:detail",
            kwargs={"assessment_id": assessment.pk},
        )

    def make_assessment(self, **overrides):
        values = {
            "created_by": self.teacher,
            "title": "Randomization draft",
            "subject": "Science",
            "status": Assessment.Status.DRAFT,
        }
        values.update(overrides)
        return Assessment.objects.create(**values)

    def test_create_omitted_randomization_defaults_false(self):
        response = self.client.post(
            self.create_url(),
            {"title": "Canonical draft", "subject": "Science"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIs(response.data["randomize_delivery_order"], False)
        self.assertFalse(
            Assessment.objects.get(pk=response.data["id"]).randomize_delivery_order
        )

    def test_create_accepts_randomized_delivery_for_a_draft(self):
        response = self.client.post(
            self.create_url(),
            {
                "title": "Randomized draft",
                "subject": "Science",
                "randomize_delivery_order": True,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIs(response.data["randomize_delivery_order"], True)
        assessment = Assessment.objects.get(pk=response.data["id"])
        self.assertTrue(assessment.randomize_delivery_order)
        self.assertEqual(assessment.status, Assessment.Status.DRAFT)

    def test_draft_can_enable_randomized_delivery_without_changing_other_fields(self):
        assessment = self.make_assessment(randomize_delivery_order=False)

        response = self.client.patch(
            self.detail_url(assessment),
            {"randomize_delivery_order": True},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        assessment.refresh_from_db()
        self.assertTrue(assessment.randomize_delivery_order)
        self.assertEqual(assessment.title, "Randomization draft")
        self.assertEqual(assessment.status, Assessment.Status.DRAFT)

    def test_draft_can_disable_randomized_delivery(self):
        assessment = self.make_assessment(randomize_delivery_order=True)

        response = self.client.patch(
            self.detail_url(assessment),
            {"randomize_delivery_order": False},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        assessment.refresh_from_db()
        self.assertFalse(assessment.randomize_delivery_order)
        self.assertIs(response.data["randomize_delivery_order"], False)

    def test_teacher_lists_expose_randomization_boolean_with_stable_fields(self):
        canonical = self.make_assessment(
            title="Canonical list draft",
            randomize_delivery_order=False,
        )
        randomized = self.make_assessment(
            title="Randomized list draft",
            randomize_delivery_order=True,
        )
        expected_fields = {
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
        }

        for url in (self.create_url(), reverse("assessments:managed-list")):
            with self.subTest(url=url):
                response = self.client.get(url)

                self.assertEqual(response.status_code, status.HTTP_200_OK)
                records = {record["id"]: record for record in response.data}
                self.assertEqual(set(records[canonical.pk]), expected_fields)
                self.assertEqual(set(records[randomized.pk]), expected_fields)
                self.assertIs(records[canonical.pk]["randomize_delivery_order"], False)
                self.assertIs(records[randomized.pk]["randomize_delivery_order"], True)
                self.assertEqual(records[canonical.pk]["status"], Assessment.Status.DRAFT)
                self.assertEqual(records[randomized.pk]["status"], Assessment.Status.DRAFT)
                self.assertEqual(records[canonical.pk]["question_count"], 0)
                self.assertEqual(records[randomized.pk]["total_points"], 0)

    def test_non_draft_cannot_mutate_randomized_delivery_through_authoring_api(self):
        assessment = self.make_assessment(
            status=Assessment.Status.PUBLISHED,
            randomize_delivery_order=False,
        )

        response = self.client.patch(
            self.detail_url(assessment),
            {"randomize_delivery_order": True},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        assessment.refresh_from_db()
        self.assertFalse(assessment.randomize_delivery_order)
        self.assertEqual(assessment.status, Assessment.Status.PUBLISHED)


class DeterministicDeliveryOrderingTests(SimpleTestCase):
    question_ids = (101, 205, 309, 412, 518, 623)
    choice_ids = (701, 702, 703, 704, 705)

    def test_algorithm_has_an_explicit_immutable_version(self):
        self.assertEqual(
            DELIVERY_ORDER_ALGORITHM_VERSION,
            "skilltrack-delivery-order-v1",
        )

    def test_version_one_golden_vectors_lock_the_historical_algorithm(self):
        self.assertEqual(
            question_delivery_rank(attempt_id=17, question_id=101).hex(),
            "17c45f4687f635b399d7a420082df6d3eaf7ce4aef937d7f7bad58ead756ec61",
        )
        self.assertEqual(
            choice_delivery_rank(
                attempt_id=17,
                question_id=101,
                choice_id=701,
            ).hex(),
            "9ae522d091dacdf3131b0e3a65761e3b80c4417d04e0fbf34f08218ac0bdeb90",
        )

    def test_question_order_is_stable_and_independent_of_input_order(self):
        first = deterministic_question_order(self.question_ids, attempt_id=17)
        repeated = deterministic_question_order(self.question_ids, attempt_id=17)
        reversed_input = deterministic_question_order(
            reversed(self.question_ids),
            attempt_id=17,
        )

        self.assertEqual(first, repeated)
        self.assertEqual(first, reversed_input)
        self.assertCountEqual(first, self.question_ids)
        self.assertEqual(len(first), len(self.question_ids))

    def test_choice_order_is_stable_and_independent_of_input_order(self):
        first = deterministic_choice_order(
            self.choice_ids,
            attempt_id=17,
            question_id=101,
        )
        repeated = deterministic_choice_order(
            self.choice_ids,
            attempt_id=17,
            question_id=101,
        )
        reversed_input = deterministic_choice_order(
            reversed(self.choice_ids),
            attempt_id=17,
            question_id=101,
        )

        self.assertEqual(first, repeated)
        self.assertEqual(first, reversed_input)
        self.assertCountEqual(first, self.choice_ids)
        self.assertEqual(len(first), len(self.choice_ids))

    def test_one_item_orders_remain_stable(self):
        self.assertEqual(
            deterministic_question_order((101,), attempt_id=17),
            (101,),
        )
        self.assertEqual(
            deterministic_choice_order(
                (701,),
                attempt_id=17,
                question_id=101,
            ),
            (701,),
        )

    def test_attempt_identity_changes_the_derived_rank_without_brittle_order_assertions(self):
        self.assertNotEqual(
            question_delivery_rank(attempt_id=17, question_id=101),
            question_delivery_rank(attempt_id=18, question_id=101),
        )
        self.assertNotEqual(
            choice_delivery_rank(
                attempt_id=17,
                question_id=101,
                choice_id=701,
            ),
            choice_delivery_rank(
                attempt_id=18,
                question_id=101,
                choice_id=701,
            ),
        )

    def test_question_and_choice_domains_are_isolated(self):
        self.assertNotEqual(
            question_delivery_rank(attempt_id=17, question_id=101),
            choice_delivery_rank(
                attempt_id=17,
                question_id=101,
                choice_id=101,
            ),
        )

    def test_choice_ranks_are_isolated_per_question(self):
        self.assertNotEqual(
            choice_delivery_rank(
                attempt_id=17,
                question_id=101,
                choice_id=701,
            ),
            choice_delivery_rank(
                attempt_id=17,
                question_id=205,
                choice_id=701,
            ),
        )

    def test_external_question_metadata_cannot_affect_id_only_ordering(self):
        original = [
            {"id": 101, "text": "First", "correct": True, "skill": 1},
            {"id": 205, "text": "Second", "correct": False, "skill": 2},
            {"id": 309, "text": "Third", "correct": False, "skill": 3},
        ]
        changed = [
            {"id": 101, "text": "Changed", "correct": False, "skill": 99},
            {"id": 205, "text": "Changed again", "correct": True, "skill": 98},
            {"id": 309, "text": "Different", "correct": True, "skill": 97},
        ]

        self.assertEqual(
            deterministic_question_order(
                (item["id"] for item in original),
                attempt_id=17,
            ),
            deterministic_question_order(
                (item["id"] for item in changed),
                attempt_id=17,
            ),
        )
