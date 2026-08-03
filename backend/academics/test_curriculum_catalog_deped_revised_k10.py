from django.test import SimpleTestCase

from .curriculum_catalogs import deped_revised_k10 as catalog


class DepedRevisedK10CatalogTests(SimpleTestCase):
    """Pure data-module tests: no database access anywhere in this class."""

    def test_validate_catalog_reports_no_problems(self):
        self.assertEqual(catalog.validate_catalog(), [])

    def test_no_duplicate_subject_names(self):
        names = [name for name, _ in catalog.SUBJECTS]

        self.assertEqual(len(names), len(set(names)))

    def test_no_duplicate_offering_per_grade(self):
        for grade_name, subject_names in catalog.CURRICULUM_OFFERINGS.items():
            with self.subTest(grade=grade_name):
                self.assertEqual(len(subject_names), len(set(subject_names)))

    def test_no_duplicate_framework_subject_grade_triples(self):
        triples = [
            (grade_name, subject_name)
            for grade_name, subject_names in catalog.CURRICULUM_OFFERINGS.items()
            for subject_name in subject_names
        ]

        self.assertEqual(len(triples), len(set(triples)))

    def test_all_offering_grade_names_exist_in_grade_levels(self):
        grade_names = {name for name, _ in catalog.GRADE_LEVELS}

        for grade_name in catalog.CURRICULUM_OFFERINGS:
            with self.subTest(grade=grade_name):
                self.assertIn(grade_name, grade_names)

    def test_all_offering_subject_names_exist_in_subjects(self):
        subject_names = {name for name, _ in catalog.SUBJECTS}

        for grade_name, offering_names in catalog.CURRICULUM_OFFERINGS.items():
            for subject_name in offering_names:
                with self.subTest(grade=grade_name, subject=subject_name):
                    self.assertIn(subject_name, subject_names)

    def test_all_parent_subject_references_exist(self):
        subject_names = {name for name, _ in catalog.SUBJECTS}

        for name, parent_name in catalog.SUBJECTS:
            if parent_name is not None:
                with self.subTest(subject=name):
                    self.assertIn(parent_name, subject_names)

    def test_no_circular_parent_subject_reference(self):
        parent_by_name = dict(catalog.SUBJECTS)

        for name in parent_by_name:
            with self.subTest(subject=name):
                visited = set()
                current = name
                depth = 0
                while True:
                    parent_name = parent_by_name.get(current)
                    if parent_name is None:
                        break
                    self.assertNotIn(parent_name, visited)
                    self.assertNotEqual(parent_name, name)
                    visited.add(parent_name)
                    current = parent_name
                    depth += 1
                    # The catalog is only two levels deep; guard against an
                    # infinite loop if this assumption is ever broken.
                    self.assertLess(depth, len(parent_by_name))

    def test_no_grade_11_or_grade_12(self):
        grade_names = {name for name, _ in catalog.GRADE_LEVELS}

        self.assertNotIn("Grade 11", grade_names)
        self.assertNotIn("Grade 12", grade_names)
        self.assertEqual(len(catalog.GRADE_LEVELS), 11)

    def test_grade_level_positions_are_unique_and_positive(self):
        positions = [position for _, position in catalog.GRADE_LEVELS]

        self.assertEqual(len(positions), len(set(positions)))
        self.assertTrue(all(position >= 1 for position in positions))

    def test_mapeh_hierarchy(self):
        parent_by_name = dict(catalog.SUBJECTS)

        self.assertIn("MAPEH", parent_by_name)
        self.assertIsNone(parent_by_name["MAPEH"])
        self.assertEqual(parent_by_name["Music and Arts"], "MAPEH")
        self.assertEqual(parent_by_name["Physical Education and Health"], "MAPEH")

    def test_epp_hierarchy(self):
        parent_by_name = dict(catalog.SUBJECTS)
        epp = catalog.EPP_PARENT

        self.assertIn(epp, parent_by_name)
        self.assertIsNone(parent_by_name[epp])
        self.assertEqual(
            parent_by_name["EPP – Agri-Fishery Arts"],
            epp,
        )
        self.assertEqual(
            parent_by_name["EPP – Family and Consumer Science"],
            epp,
        )
        self.assertEqual(parent_by_name["EPP – Industrial Arts"], epp)
        self.assertEqual(
            parent_by_name["EPP – Information and Communications Technology"],
            epp,
        )

    def test_tle_hierarchy_broad_categories(self):
        parent_by_name = dict(catalog.SUBJECTS)
        tle = catalog.TLE_PARENT

        self.assertIn(tle, parent_by_name)
        self.assertIsNone(parent_by_name[tle])
        self.assertEqual(parent_by_name["TLE – Agri-Fishery Arts"], tle)
        self.assertEqual(parent_by_name["TLE – Family and Consumer Science"], tle)
        self.assertEqual(parent_by_name["TLE – Industrial Arts"], tle)
        self.assertEqual(
            parent_by_name["TLE – Information and Communications Technology"],
            tle,
        )

    def test_tle_specializations_all_point_directly_at_tle_parent(self):
        parent_by_name = dict(catalog.SUBJECTS)
        tle = catalog.TLE_PARENT

        for members in catalog.TLE_SPECIALIZATION_CATEGORIES.values():
            for name in members:
                with self.subTest(subject=name):
                    self.assertEqual(parent_by_name[name], tle)

    def test_tle_specialization_categories_reference_known_subjects(self):
        subject_names = {name for name, _ in catalog.SUBJECTS}

        for category, members in catalog.TLE_SPECIALIZATION_CATEGORIES.items():
            for member in members:
                with self.subTest(category=category, subject=member):
                    self.assertIn(member, subject_names)

    def test_grade_9_and_10_receive_all_tle_specializations(self):
        specializations = {
            name
            for members in catalog.TLE_SPECIALIZATION_CATEGORIES.values()
            for name in members
        }

        self.assertEqual(len(specializations), 23)
        for grade_name in ("Grade 9", "Grade 10"):
            with self.subTest(grade=grade_name):
                offered = set(catalog.CURRICULUM_OFFERINGS[grade_name])
                self.assertTrue(specializations.issubset(offered))

    def test_specializations_are_not_offered_outside_grades_9_and_10(self):
        specializations = {
            name
            for members in catalog.TLE_SPECIALIZATION_CATEGORIES.values()
            for name in members
        }

        for grade_name, offering_names in catalog.CURRICULUM_OFFERINGS.items():
            if grade_name in ("Grade 9", "Grade 10"):
                continue
            with self.subTest(grade=grade_name):
                self.assertTrue(specializations.isdisjoint(set(offering_names)))

    def test_exact_reviewed_offering_set_per_grade(self):
        gmrc = "Good Manners and Right Conduct (GMRC)"
        expected = {
            "Kindergarten": {"Kindergarten"},
            "Grade 1": {
                "Language",
                "Reading and Literacy",
                "Makabansa",
                "Mathematics",
                gmrc,
            },
            "Grade 2": {
                "English",
                "Literacy",
                "Makabansa",
                "Mathematics",
                gmrc,
            },
            "Grade 3": {
                "English",
                "Filipino",
                "Makabansa",
                "Mathematics",
                "Science",
                gmrc,
            },
        }

        for grade_name, expected_names in expected.items():
            with self.subTest(grade=grade_name):
                self.assertEqual(
                    set(catalog.CURRICULUM_OFFERINGS[grade_name]),
                    expected_names,
                )

        grades_4_5_expected = {
            "Araling Panlipunan",
            "English",
            "Filipino",
            "Mathematics",
            "Science",
            gmrc,
            "MAPEH",
            "Music and Arts",
            "Physical Education and Health",
            "Edukasyong Pantahanan at Pangkabuhayan (EPP)",
            "EPP – Agri-Fishery Arts",
            "EPP – Family and Consumer Science",
            "EPP – Industrial Arts",
            "EPP – Information and Communications Technology",
        }
        for grade_name in ("Grade 4", "Grade 5"):
            with self.subTest(grade=grade_name):
                self.assertEqual(
                    set(catalog.CURRICULUM_OFFERINGS[grade_name]),
                    grades_4_5_expected,
                )

        grade_6_expected = {
            "Araling Panlipunan",
            "English",
            "Filipino",
            "Mathematics",
            "Science",
            gmrc,
            "MAPEH",
            "Music and Arts",
            "Physical Education and Health",
            "Technology and Livelihood Education (TLE)",
            "TLE – Agri-Fishery Arts",
            "TLE – Family and Consumer Science",
            "TLE – Industrial Arts",
            "TLE – Information and Communications Technology",
        }
        self.assertEqual(
            set(catalog.CURRICULUM_OFFERINGS["Grade 6"]),
            grade_6_expected,
        )

        grades_7_8_expected = {
            "Araling Panlipunan",
            "English",
            "Filipino",
            "Mathematics",
            "Science",
            "Values Education",
            "MAPEH",
            "Music and Arts",
            "Physical Education and Health",
            "Technology and Livelihood Education (TLE)",
            "TLE – Agri-Fishery Arts",
            "TLE – Family and Consumer Science",
            "TLE – Industrial Arts",
            "TLE – Information and Communications Technology",
        }
        for grade_name in ("Grade 7", "Grade 8"):
            with self.subTest(grade=grade_name):
                self.assertEqual(
                    set(catalog.CURRICULUM_OFFERINGS[grade_name]),
                    grades_7_8_expected,
                )

        grades_9_10_base = {
            "Araling Panlipunan",
            "English",
            "Filipino",
            "Mathematics",
            "Science",
            "Values Education",
            "MAPEH",
            "Music and Arts",
            "Physical Education and Health",
            "Technology and Livelihood Education (TLE)",
        }
        specializations = {
            name
            for members in catalog.TLE_SPECIALIZATION_CATEGORIES.values()
            for name in members
        }
        for grade_name in ("Grade 9", "Grade 10"):
            with self.subTest(grade=grade_name):
                self.assertEqual(
                    set(catalog.CURRICULUM_OFFERINGS[grade_name]),
                    grades_9_10_base | specializations,
                )

    def test_source_traceability_metadata_present(self):
        self.assertEqual(catalog.FRAMEWORK_CODE, "DEPED_REVISED_K10")
        self.assertTrue(catalog.SOURCE_URL.startswith("https://www.deped.gov.ph/"))
        self.assertEqual(catalog.REVIEWED_DATE, "2026-08-03")
        self.assertIn("not", catalog.CATALOG_NOTE.lower())

    def test_no_network_or_database_access_at_import_time(self):
        # Re-importing the module must not require the database: this test
        # runs under SimpleTestCase, which forbids ORM queries outright.
        import importlib

        from academics.curriculum_catalogs import deped_revised_k10 as reloaded

        importlib.reload(reloaded)

        self.assertEqual(reloaded.validate_catalog(), [])
