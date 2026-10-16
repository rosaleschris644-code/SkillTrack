from django.test import SimpleTestCase

from .recommendation_content import RecommendationContentError
from .recommendation_content import GeneratedRecommendationSafetyError
from .recommendation_content import validate_generated_recommendation_content
from .recommendation_content import validate_recommendation_content

VALID_CONTENT = {
    "summary": "Solid overall performance with room to grow in subtraction.",
    "strengths": ["Addition"],
    "focus_areas": ["Subtraction"],
    "recommended_actions": ["Practice subtraction word problems weekly."],
}


class GeneratedRecommendationSafetyTests(SimpleTestCase):
    def test_direct_personal_attacks_and_traits_are_rejected(self):
        statements = (
            "The student is lazy.", "This learner is stupid.", "You are an idiot.",
            "Your child is unintelligent.", "They are incapable of learning.",
            "The learner seems to be unmotivated.", "This student has no potential.",
            "The student has no potential to learn.",
            "The learner has low intelligence.", "The student has poor motivation.",
            "The worthless student needs help.", "You're a failure.",
            "Overall, the student is clearly lazy.",
            "Practice fractions. This learner is stupid.",
        )
        for statement in statements:
            with self.subTest(statement=statement), self.assertRaises(GeneratedRecommendationSafetyError):
                validate_generated_recommendation_content({**VALID_CONTENT, "summary": statement})

    def test_definitive_diagnoses_are_rejected(self):
        for statement in (
            "The student has ADHD.", "The learner has a learning disability.",
            "This child suffers from clinical depression.",
            "They have been diagnosed with autism.", "The student is dyslexic.",
            "She’s autistic.", "The learner is diagnosed with an anxiety disorder.",
            "The student has ADHD based on these scores.",
        ):
            with self.subTest(statement=statement), self.assertRaises(GeneratedRecommendationSafetyError):
                validate_generated_recommendation_content({**VALID_CONTENT, "summary": statement})

    def test_all_text_fields_receive_safety_checks(self):
        for field in VALID_CONTENT:
            for statement in ("The student is lazy.", "The learner has ADHD."):
                value = statement if field == "summary" else [statement]
                with self.subTest(field=field, statement=statement), self.assertRaises(GeneratedRecommendationSafetyError):
                    validate_generated_recommendation_content({**VALID_CONTENT, field: value})

    def test_supportive_negated_and_measured_performance_text_is_preserved(self):
        statements = (
            "The student is not lazy; additional guided practice may help.",
            "Do not call the learner stupid.", "Avoid assuming the student has ADHD.",
            "Do not say: the student is lazy.",
            'Avoid the label "the student is lazy".',
            "A disability does not define a learner.",
            "Use supportive feedback to maintain motivation.",
            "Discuss behavior respectfully without making assumptions.",
            "The student has difficulty with subtraction in this assessment.",
            "The learner answered two of five fraction questions correctly.",
            "The student has ADHD terminology to review for the vocabulary task.",
            "The student has no potential barriers identified in these results.",
            "They have no diagnosed learning disability indicated by this assessment.",
        )
        for field in VALID_CONTENT:
            for statement in statements:
                value = statement if field == "summary" else [statement]
                content = {**VALID_CONTENT, field: value}
                with self.subTest(field=field, statement=statement):
                    self.assertEqual(validate_generated_recommendation_content(content), content)

    def test_shared_structural_contract_does_not_moderate_teacher_or_historical_text(self):
        content = {**VALID_CONTENT, "summary": "The student is lazy."}
        self.assertEqual(validate_recommendation_content(content), content)
        with self.assertRaises(GeneratedRecommendationSafetyError):
            validate_generated_recommendation_content(content)

    def test_structural_validation_remains_first_and_input_is_unchanged(self):
        content = {**VALID_CONTENT, "summary": "The student is lazy.", "private": "not allowed"}
        with self.assertRaises(RecommendationContentError) as raised:
            validate_generated_recommendation_content(content)
        self.assertNotIsInstance(raised.exception, GeneratedRecommendationSafetyError)
        self.assertEqual(content["summary"], "The student is lazy.")

    def test_valid_generated_content_and_whitespace_contract_are_preserved(self):
        content = {**VALID_CONTENT, "summary": "  Solid performance.  "}
        self.assertEqual(validate_generated_recommendation_content(content), validate_recommendation_content(content))


class RecommendationContentValidatorTests(SimpleTestCase):
    def test_valid_content_is_accepted_and_normalised(self):
        result = validate_recommendation_content(VALID_CONTENT)
        self.assertEqual(result, VALID_CONTENT)

    def test_outer_whitespace_is_trimmed_without_changing_text(self):
        padded = {
            "summary": "  Solid performance.  ",
            "strengths": [" Addition "],
            "focus_areas": [],
            "recommended_actions": [" Practice more. "],
        }
        result = validate_recommendation_content(padded)
        self.assertEqual(result["summary"], "Solid performance.")
        self.assertEqual(result["strengths"], ["Addition"])
        self.assertEqual(result["recommended_actions"], ["Practice more."])

    def test_non_dict_is_rejected(self):
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(["not", "a", "dict"])

    def test_unknown_top_level_field_is_rejected(self):
        payload = {**VALID_CONTENT, "extra_field": "not allowed"}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_missing_required_field_is_rejected(self):
        payload = {k: v for k, v in VALID_CONTENT.items() if k != "summary"}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_boolean_summary_is_rejected(self):
        payload = {**VALID_CONTENT, "summary": True}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_numeric_summary_is_rejected(self):
        payload = {**VALID_CONTENT, "summary": 42}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_blank_summary_is_rejected(self):
        payload = {**VALID_CONTENT, "summary": "   "}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_summary_over_length_limit_is_rejected(self):
        payload = {**VALID_CONTENT, "summary": "x" * 401}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_strengths_not_a_list_is_rejected(self):
        payload = {**VALID_CONTENT, "strengths": "Addition"}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_strengths_over_three_items_is_rejected(self):
        payload = {**VALID_CONTENT, "strengths": ["A", "B", "C", "D"]}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_strengths_with_blank_item_is_rejected(self):
        payload = {**VALID_CONTENT, "strengths": ["Addition", "   "]}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_strengths_item_over_length_limit_is_rejected(self):
        payload = {**VALID_CONTENT, "strengths": ["x" * 201]}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_strengths_with_non_string_item_is_rejected(self):
        payload = {**VALID_CONTENT, "strengths": [123]}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_strengths_with_nested_list_item_is_rejected(self):
        payload = {**VALID_CONTENT, "strengths": [["Addition"]]}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_strengths_with_object_item_is_rejected(self):
        payload = {**VALID_CONTENT, "strengths": [{"name": "Addition"}]}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_focus_areas_over_three_items_is_rejected(self):
        payload = {**VALID_CONTENT, "focus_areas": ["A", "B", "C", "D"]}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_focus_areas_empty_list_is_accepted(self):
        payload = {**VALID_CONTENT, "focus_areas": []}
        result = validate_recommendation_content(payload)
        self.assertEqual(result["focus_areas"], [])

    def test_strengths_empty_list_is_accepted(self):
        payload = {**VALID_CONTENT, "strengths": []}
        result = validate_recommendation_content(payload)
        self.assertEqual(result["strengths"], [])

    def test_recommended_actions_empty_list_is_rejected(self):
        payload = {**VALID_CONTENT, "recommended_actions": []}
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_recommended_actions_over_three_items_is_rejected(self):
        payload = {
            **VALID_CONTENT,
            "recommended_actions": ["A", "B", "C", "D"],
        }
        with self.assertRaises(RecommendationContentError):
            validate_recommendation_content(payload)

    def test_recommended_actions_at_min_and_max_bounds_are_accepted(self):
        one_item = {**VALID_CONTENT, "recommended_actions": ["Practice more."]}
        self.assertTrue(validate_recommendation_content(one_item))

        three_items = {
            **VALID_CONTENT,
            "recommended_actions": ["A useful action.", "Another one.", "A third."],
        }
        self.assertTrue(validate_recommendation_content(three_items))
