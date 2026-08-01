import importlib

from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import DateRangeField
from django.db import models
from django.db.migrations.operations import CreateModel
from django.db.migrations.operations import DeleteModel
from django.db.migrations.operations import RunPython
from django.db.migrations.operations import RunSQL
from django.db.migrations.operations import SeparateDatabaseAndState
from django.db.migrations.operations.fields import AddField
from django.db.migrations.operations.fields import AlterField
from django.db.migrations.operations.fields import RemoveField
from django.db.migrations.state import ProjectState
from django.db.models.functions import Lower
from django.test import SimpleTestCase


migration_module = importlib.import_module("academics.migrations.0001_initial")


class AcademicsInitialMigrationTests(SimpleTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.migration = migration_module.Migration("0001_initial", "academics")

    def test_migration_identity_and_create_model_operations(self):
        self.assertTrue(self.migration.initial)
        self.assertEqual(self.migration.dependencies, [])
        self.assertEqual(len(self.migration.operations), 2)
        self.assertTrue(all(isinstance(operation, CreateModel) for operation in self.migration.operations))
        self.assertEqual(
            [operation.name for operation in self.migration.operations],
            ["AcademicYear", "GradeLevel"],
        )

    def test_model_fields_and_ordering(self):
        academic_year, grade_level = self.migration.operations

        self.assertEqual(
            [name for name, _field in academic_year.fields],
            ["id", "name", "starts_on", "ends_on", "is_active"],
        )
        self.assertEqual(
            [name for name, _field in grade_level.fields],
            ["id", "name", "position", "is_active"],
        )
        self.assertEqual(academic_year.options["ordering"], ("-starts_on", "-id"))
        self.assertEqual(grade_level.options["ordering"], ("position", "id"))

    def test_constraint_names_and_types(self):
        academic_year, grade_level = self.migration.operations
        academic_year_constraints = {
            constraint.name: constraint for constraint in academic_year.options["constraints"]
        }
        grade_level_constraints = {
            constraint.name: constraint for constraint in grade_level.options["constraints"]
        }

        self.assertEqual(
            set(academic_year_constraints),
            {
                "academics_year_name_ci_uniq",
                "academics_year_name_trimmed",
                "academics_year_start_before_end",
                "academics_year_no_overlap",
                "academics_one_active_year",
            },
        )
        self.assertEqual(
            set(grade_level_constraints),
            {
                "academics_grade_name_ci_uniq",
                "academics_grade_name_trimmed",
                "academics_grade_position_gte_1",
                "academics_grade_position_uniq",
            },
        )

        self.assertIsInstance(
            academic_year_constraints["academics_year_name_ci_uniq"],
            models.UniqueConstraint,
        )
        self.assertIsInstance(
            grade_level_constraints["academics_grade_name_ci_uniq"],
            models.UniqueConstraint,
        )
        self.assertIsInstance(
            academic_year_constraints["academics_year_name_trimmed"],
            models.CheckConstraint,
        )
        self.assertIsInstance(
            grade_level_constraints["academics_grade_name_trimmed"],
            models.CheckConstraint,
        )
        self.assertIsInstance(
            academic_year_constraints["academics_year_start_before_end"],
            models.CheckConstraint,
        )
        self.assertIsInstance(
            grade_level_constraints["academics_grade_position_gte_1"],
            models.CheckConstraint,
        )
        self.assertIsInstance(
            grade_level_constraints["academics_grade_position_uniq"],
            models.UniqueConstraint,
        )
        self.assertIsInstance(
            academic_year_constraints["academics_one_active_year"],
            models.UniqueConstraint,
        )
        self.assertIsInstance(
            academic_year_constraints["academics_year_no_overlap"],
            ExclusionConstraint,
        )

    def test_constraint_semantics(self):
        academic_year, grade_level = self.migration.operations
        academic_year_constraints = {
            constraint.name: constraint for constraint in academic_year.options["constraints"]
        }
        grade_level_constraints = {
            constraint.name: constraint for constraint in grade_level.options["constraints"]
        }

        for constraint in (
            academic_year_constraints["academics_year_name_ci_uniq"],
            grade_level_constraints["academics_grade_name_ci_uniq"],
        ):
            self.assertEqual(constraint.fields, ())
            self.assertEqual(len(constraint.expressions), 1)
            expression = constraint.expressions[0]
            self.assertIsInstance(expression, Lower)
            self.assertEqual(expression.get_source_expressions()[0].name, "name")

        for name in (
            "academics_year_name_trimmed",
            "academics_grade_name_trimmed",
            "academics_year_start_before_end",
            "academics_grade_position_gte_1",
        ):
            self.assertIsInstance(
                academic_year_constraints.get(name, grade_level_constraints.get(name)),
                models.CheckConstraint,
            )

        position_constraint = grade_level_constraints["academics_grade_position_uniq"]
        self.assertEqual(position_constraint.fields, ("position",))

        active_constraint = academic_year_constraints["academics_one_active_year"]
        self.assertEqual(active_constraint.fields, ("is_active",))
        self.assertEqual(active_constraint.condition.children, [("is_active", True)])

        overlap_constraint = academic_year_constraints["academics_year_no_overlap"]
        self.assertEqual(len(overlap_constraint.expressions), 1)
        range_expression, operator = overlap_constraint.expressions[0]
        self.assertEqual(operator, "&&")
        self.assertIsInstance(range_expression, models.Func)
        self.assertEqual(range_expression.extra["function"], "DATERANGE")
        self.assertIsInstance(range_expression.output_field, DateRangeField)
        self.assertEqual(
            [expression.name for expression in range_expression.get_source_expressions()[:2]],
            ["starts_on", "ends_on"],
        )
        self.assertEqual(range_expression.get_source_expressions()[2].value, "[]")

    def test_migration_state_contains_only_expected_models(self):
        state = ProjectState()
        for operation in self.migration.operations:
            operation.state_forwards("academics", state)

        self.assertEqual(
            set(state.models),
            {("academics", "academicyear"), ("academics", "gradelevel")},
        )
        self.assertEqual(
            list(state.models[("academics", "academicyear")].fields),
            ["id", "name", "starts_on", "ends_on", "is_active"],
        )
        self.assertEqual(
            list(state.models[("academics", "gradelevel")].fields),
            ["id", "name", "position", "is_active"],
        )
        self.assertEqual(
            state.models[("academics", "academicyear")].options["ordering"],
            ("-starts_on", "-id"),
        )
        self.assertEqual(
            state.models[("academics", "gradelevel")].options["ordering"],
            ("position", "id"),
        )
        self.assertEqual(
            {constraint.name for constraint in state.models[("academics", "academicyear")].options["constraints"]},
            {
                "academics_year_name_ci_uniq",
                "academics_year_name_trimmed",
                "academics_year_start_before_end",
                "academics_year_no_overlap",
                "academics_one_active_year",
            },
        )
        self.assertEqual(
            {constraint.name for constraint in state.models[("academics", "gradelevel")].options["constraints"]},
            {
                "academics_grade_name_ci_uniq",
                "academics_grade_name_trimmed",
                "academics_grade_position_gte_1",
                "academics_grade_position_uniq",
            },
        )

    def test_migration_has_no_prohibited_operations_or_references(self):
        prohibited_types = {
            AddField,
            AlterField,
            DeleteModel,
            RemoveField,
            RunPython,
            RunSQL,
            SeparateDatabaseAndState,
        }
        self.assertFalse(any(type(operation) in prohibited_types for operation in self.migration.operations))
        self.assertFalse(
            any("Extension" in type(operation).__name__ for operation in self.migration.operations)
        )

        state = ProjectState()
        for operation in self.migration.operations:
            operation.state_forwards("academics", state)

        for model_state in state.models.values():
            for field_name, field in model_state.fields.items():
                self.assertFalse(field.is_relation, field_name)
                self.assertIsNone(field.remote_field, field_name)
