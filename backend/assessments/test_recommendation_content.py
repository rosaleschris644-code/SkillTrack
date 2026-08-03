from django.test import SimpleTestCase

from .recommendation_content import RecommendationContentError
from .recommendation_content import validate_recommendation_content

VALID_CONTENT = {
    "summary": "Solid overall performance with room to grow in subtraction.",
    "strengths": ["Addition"],
    "focus_areas": ["Subtraction"],
    "recommended_actions": ["Practice subtraction word problems weekly."],
}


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
