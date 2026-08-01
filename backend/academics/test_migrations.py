import importlib

from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import DateRangeField
from django.db import models
from django.db.models import F
from django.db.models.deletion import PROTECT
from django.db.migrations.operations import CreateModel
from django.db.migrations.operations import DeleteModel
from django.db.migrations.operations import RenameModel
from django.db.migrations.operations import RunPython
from django.db.migrations.operations import RunSQL
from django.db.migrations.operations import SeparateDatabaseAndState
from django.db.migrations.operations.fields import AddField
from django.db.migrations.operations.fields import AlterField
from django.db.migrations.operations.fields import RemoveField
from django.db.migrations.state import ProjectState
from django.db.models.functions import Lower
from django.db.models.functions import Trim
from django.test import SimpleTestCase


migration_module = importlib.import_module("academics.migrations.0001_initial")
section_migration_module = importlib.import_module(
    "academics.migrations.0002_section"
)
subject_migration_module = importlib.import_module(
    "academics.migrations.0003_subject"
)
teaching_class_migration_module = importlib.import_module(
    "academics.migrations.0004_teachingclass"
)
teacher_assignment_migration_module = importlib.import_module(
    "academics.migrations.0005_teacherclassassignment"
)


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


class AcademicsSectionMigrationTests(SimpleTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.initial_migration = migration_module.Migration(
            "0001_initial",
            "academics",
        )
        cls.migration = section_migration_module.Migration(
            "0002_section",
            "academics",
        )

    def test_migration_identity_and_dependency(self):
        self.assertIsNot(getattr(self.migration, "initial", None), True)
        self.assertEqual(
            self.migration.dependencies,
            [("academics", "0001_initial")],
        )
        self.assertEqual(len(self.migration.operations), 1)
        operation = self.migration.operations[0]
        self.assertIsInstance(operation, CreateModel)
        self.assertEqual(operation.name, "Section")

    def test_section_has_exact_fields(self):
        fields = dict(self.migration.operations[0].fields)

        self.assertEqual(
            list(fields),
            ["id", "name", "academic_year", "grade_level"],
        )
        self.assertIsInstance(fields["name"], models.CharField)
        self.assertEqual(fields["name"].max_length, 100)
        self.assertNotIn("is_active", fields)

    def test_section_foreign_keys_are_required_and_protected(self):
        fields = dict(self.migration.operations[0].fields)

        for field_name, target in (
            ("academic_year", "academics.academicyear"),
            ("grade_level", "academics.gradelevel"),
        ):
            field = fields[field_name]
            self.assertIsInstance(field, models.ForeignKey)
            self.assertEqual(field.remote_field.model, target)
            self.assertIs(field.remote_field.on_delete, PROTECT)
            self.assertEqual(field.remote_field.related_name, "sections")
            self.assertFalse(field.null)
            self.assertFalse(field.blank)

    def test_section_ordering_and_constraints(self):
        operation = self.migration.operations[0]
        constraints = {
            constraint.name: constraint
            for constraint in operation.options["constraints"]
        }

        self.assertEqual(
            operation.options["ordering"],
            (
                "-academic_year__starts_on",
                "-academic_year__id",
                "grade_level__position",
                "grade_level__id",
                "name",
                "id",
            ),
        )
        self.assertEqual(
            set(constraints),
            {
                "academics_section_scope_name_ci_uniq",
                "academics_section_name_trimmed",
            },
        )

        unique = constraints["academics_section_scope_name_ci_uniq"]
        self.assertIsInstance(unique, models.UniqueConstraint)
        self.assertEqual(unique.fields, ())
        self.assertEqual(len(unique.expressions), 3)
        self.assertIsInstance(unique.expressions[0], F)
        self.assertEqual(unique.expressions[0].name, "academic_year")
        self.assertIsInstance(unique.expressions[1], F)
        self.assertEqual(unique.expressions[1].name, "grade_level")
        self.assertIsInstance(unique.expressions[2], Lower)
        self.assertIsInstance(
            unique.expressions[2].get_source_expressions()[0],
            F,
        )
        self.assertEqual(
            unique.expressions[2].get_source_expressions()[0].name,
            "name",
        )

        trimmed = constraints["academics_section_name_trimmed"]
        self.assertIsInstance(trimmed, models.CheckConstraint)
        self.assertEqual(trimmed.condition.connector, models.Q.AND)
        trimmed_name, nonblank_name = trimmed.condition.children
        self.assertEqual(trimmed_name[0], "name")
        self.assertIsInstance(trimmed_name[1], Trim)
        self.assertIsInstance(trimmed_name[1].get_source_expressions()[0], F)
        self.assertEqual(
            trimmed_name[1].get_source_expressions()[0].name,
            "name",
        )
        self.assertIsInstance(nonblank_name, models.Q)
        self.assertTrue(nonblank_name.negated)
        self.assertEqual(nonblank_name.children, [("name", "")])

    def test_section_migration_state(self):
        state = ProjectState()
        for operation in self.initial_migration.operations:
            operation.state_forwards("academics", state)
        self.migration.operations[0].state_forwards("academics", state)

        self.assertEqual(
            set(state.models),
            {
                ("academics", "academicyear"),
                ("academics", "gradelevel"),
                ("academics", "section"),
            },
        )
        section_state = state.models[("academics", "section")]
        self.assertEqual(
            list(section_state.fields),
            ["id", "name", "academic_year", "grade_level"],
        )
        self.assertEqual(
            section_state.options["ordering"],
            (
                "-academic_year__starts_on",
                "-academic_year__id",
                "grade_level__position",
                "grade_level__id",
                "name",
                "id",
            ),
        )
        self.assertEqual(
            {constraint.name for constraint in section_state.options["constraints"]},
            {
                "academics_section_scope_name_ci_uniq",
                "academics_section_name_trimmed",
            },
        )
        for field_name, target in (
            ("academic_year", "academics.academicyear"),
            ("grade_level", "academics.gradelevel"),
        ):
            field = section_state.fields[field_name]
            self.assertIs(field.remote_field.on_delete, PROTECT)
            self.assertEqual(field.remote_field.related_name, "sections")
            self.assertEqual(field.remote_field.model, target)

    def test_section_migration_has_no_prohibited_scope(self):
        operation = self.migration.operations[0]
        prohibited_types = {
            AddField,
            AlterField,
            DeleteModel,
            RemoveField,
            RunPython,
            RunSQL,
            SeparateDatabaseAndState,
        }

        self.assertEqual(len(self.migration.operations), 1)
        self.assertIsInstance(operation, CreateModel)
        self.assertFalse(
            any(type(item) in prohibited_types for item in self.migration.operations)
        )
        self.assertFalse(
            any(
                "Extension" in type(item).__name__
                for item in self.migration.operations
            )
        )
        fields = dict(operation.fields)
        self.assertEqual(
            {
                field.remote_field.model
                for field in fields.values()
                if field.is_relation
            },
            {"academics.academicyear", "academics.gradelevel"},
        )


class AcademicsSubjectMigrationTests(SimpleTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.initial_migration = migration_module.Migration(
            "0001_initial",
            "academics",
        )
        cls.section_migration = section_migration_module.Migration(
            "0002_section",
            "academics",
        )
        cls.migration = subject_migration_module.Migration(
            "0003_subject",
            "academics",
        )

    def test_subject_migration_identity_and_dependency(self):
        self.assertIsNot(getattr(self.migration, "initial", None), True)
        self.assertEqual(
            self.migration.dependencies,
            [("academics", "0002_section")],
        )
        self.assertEqual(len(self.migration.operations), 1)
        operation = self.migration.operations[0]
        self.assertIsInstance(operation, CreateModel)
        self.assertEqual(operation.name, "Subject")

    def test_subject_has_exact_fields(self):
        fields = dict(self.migration.operations[0].fields)

        self.assertEqual(list(fields), ["id", "name", "is_active"])
        self.assertIsInstance(fields["name"], models.CharField)
        self.assertEqual(fields["name"].max_length, 100)
        self.assertFalse(fields["name"].null)
        self.assertFalse(fields["name"].blank)
        self.assertIsInstance(fields["is_active"], models.BooleanField)
        self.assertIs(fields["is_active"].default, True)
        self.assertFalse(fields["is_active"].null)
        self.assertFalse(fields["is_active"].blank)
        self.assertFalse(
            any(field.is_relation for field in fields.values()),
        )

    def test_subject_ordering_and_constraint_inventory(self):
        operation = self.migration.operations[0]
        constraints = {
            constraint.name: constraint
            for constraint in operation.options["constraints"]
        }

        self.assertEqual(operation.options["ordering"], ("name", "id"))
        self.assertEqual(
            set(constraints),
            {
                "academics_subject_name_ci_uniq",
                "academics_subject_name_trimmed",
            },
        )
        self.assertEqual(len(constraints), 2)

    def test_subject_case_insensitive_unique_constraint(self):
        constraints = {
            constraint.name: constraint
            for constraint in self.migration.operations[0].options["constraints"]
        }
        unique = constraints["academics_subject_name_ci_uniq"]

        self.assertIsInstance(unique, models.UniqueConstraint)
        self.assertEqual(unique.fields, ())
        self.assertEqual(len(unique.expressions), 1)
        self.assertIsInstance(unique.expressions[0], Lower)
        self.assertIsInstance(
            unique.expressions[0].get_source_expressions()[0],
            F,
        )
        self.assertEqual(
            unique.expressions[0].get_source_expressions()[0].name,
            "name",
        )
        self.assertIsNone(unique.condition)
        self.assertEqual(unique.include, ())
        self.assertEqual(unique.opclasses, ())

    def test_subject_trimmed_nonblank_check_constraint(self):
        constraints = {
            constraint.name: constraint
            for constraint in self.migration.operations[0].options["constraints"]
        }
        trimmed = constraints["academics_subject_name_trimmed"]

        self.assertIsInstance(trimmed, models.CheckConstraint)
        self.assertEqual(trimmed.condition.connector, models.Q.AND)
        trimmed_name, nonblank_name = trimmed.condition.children
        self.assertEqual(trimmed_name[0], "name")
        self.assertIsInstance(trimmed_name[1], Trim)
        self.assertIsInstance(trimmed_name[1].get_source_expressions()[0], F)
        self.assertEqual(
            trimmed_name[1].get_source_expressions()[0].name,
            "name",
        )
        self.assertIsInstance(nonblank_name, models.Q)
        self.assertTrue(nonblank_name.negated)
        self.assertEqual(nonblank_name.children, [("name", "")])

    def test_subject_migration_state(self):
        state = ProjectState()
        for operation in self.initial_migration.operations:
            operation.state_forwards("academics", state)
        for operation in self.section_migration.operations:
            operation.state_forwards("academics", state)
        self.migration.operations[0].state_forwards("academics", state)

        self.assertEqual(
            set(state.models),
            {
                ("academics", "academicyear"),
                ("academics", "gradelevel"),
                ("academics", "section"),
                ("academics", "subject"),
            },
        )
        subject_state = state.models[("academics", "subject")]
        self.assertEqual(
            list(subject_state.fields),
            ["id", "name", "is_active"],
        )
        self.assertEqual(subject_state.options["ordering"], ("name", "id"))
        self.assertEqual(
            {constraint.name for constraint in subject_state.options["constraints"]},
            {
                "academics_subject_name_ci_uniq",
                "academics_subject_name_trimmed",
            },
        )
        self.assertEqual(subject_state.fields["name"].max_length, 100)
        self.assertIs(subject_state.fields["is_active"].default, True)

    def test_subject_has_no_relationships_or_out_of_scope_models(self):
        operation = self.migration.operations[0]
        fields = dict(operation.fields)

        for field_name, field in fields.items():
            self.assertFalse(field.is_relation, field_name)
            self.assertIsNone(field.remote_field, field_name)

        self.assertEqual(
            [item.name for item in self.migration.operations],
            ["Subject"],
        )

    def test_subject_migration_has_no_prohibited_scope(self):
        operation = self.migration.operations[0]
        prohibited_types = {
            AddField,
            AlterField,
            DeleteModel,
            RemoveField,
            RenameModel,
            RunPython,
            RunSQL,
            SeparateDatabaseAndState,
        }

        self.assertEqual(len(self.migration.operations), 1)
        self.assertIsInstance(operation, CreateModel)
        self.assertFalse(
            any(type(item) in prohibited_types for item in self.migration.operations)
        )
        self.assertFalse(
            any(
                "Extension" in type(item).__name__
                for item in self.migration.operations
            )
        )
        self.assertEqual(operation.name, "Subject")


class AcademicsTeachingClassMigrationTests(SimpleTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.initial_migration = migration_module.Migration("0001_initial", "academics")
        cls.section_migration = section_migration_module.Migration(
            "0002_section",
            "academics",
        )
        cls.subject_migration = subject_migration_module.Migration(
            "0003_subject",
            "academics",
        )
        cls.migration = teaching_class_migration_module.Migration(
            "0004_teachingclass",
            "academics",
        )

    def test_migration_identity_dependency_and_single_create_model(self):
        self.assertEqual(
            self.migration.dependencies,
            [("academics", "0003_subject")],
        )
        self.assertEqual(len(self.migration.operations), 1)
        self.assertIsInstance(self.migration.operations[0], CreateModel)
        self.assertEqual(self.migration.operations[0].name, "TeachingClass")

    def test_teaching_class_has_exact_fields(self):
        fields = dict(self.migration.operations[0].fields)

        self.assertEqual(list(fields), ["id", "is_active", "section", "subject"])
        self.assertIsInstance(fields["is_active"], models.BooleanField)
        self.assertIs(fields["is_active"].default, True)
        self.assertEqual(set(fields) - {"id", "is_active", "section", "subject"}, set())

    def test_teaching_class_has_exact_labels_and_ordering(self):
        options = self.migration.operations[0].options

        self.assertEqual(options["verbose_name"], "Class")
        self.assertEqual(options["verbose_name_plural"], "Classes")
        self.assertEqual(
            options["ordering"],
            (
                "-section__academic_year__starts_on",
                "-section__academic_year__id",
                "section__grade_level__position",
                "section__grade_level__id",
                "section__name",
                "section__id",
                "subject__name",
                "subject__id",
                "id",
            ),
        )

    def test_teaching_class_has_exact_unique_constraint(self):
        constraints = self.migration.operations[0].options["constraints"]

        self.assertEqual(len(constraints), 1)
        constraint = constraints[0]
        self.assertIsInstance(constraint, models.UniqueConstraint)
        self.assertEqual(constraint.fields, ("section", "subject"))
        self.assertEqual(
            constraint.name,
            "academics_teaching_class_section_subject_uniq",
        )
        self.assertIsNone(constraint.condition)

    def test_foreign_keys_use_protect_and_expected_related_names(self):
        fields = dict(self.migration.operations[0].fields)

        for field_name, target in (
            ("section", "academics.section"),
            ("subject", "academics.subject"),
        ):
            field = fields[field_name]
            self.assertIsInstance(field, models.ForeignKey)
            self.assertEqual(field.remote_field.model, target)
            self.assertIs(field.remote_field.on_delete, PROTECT)
            self.assertEqual(field.remote_field.related_name, "teaching_classes")
            self.assertFalse(field.null)
            self.assertFalse(field.blank)

    def test_migration_state_and_database_uniqueness_semantics(self):
        state = ProjectState()
        for migration in (
            self.initial_migration,
            self.section_migration,
            self.subject_migration,
        ):
            for operation in migration.operations:
                operation.state_forwards("academics", state)
        self.migration.operations[0].state_forwards("academics", state)

        teaching_class = state.models[("academics", "teachingclass")]
        self.assertEqual(
            list(teaching_class.fields),
            ["id", "is_active", "section", "subject"],
        )
        constraint = teaching_class.options["constraints"][0]
        self.assertEqual(constraint.fields, ("section", "subject"))
        self.assertIsNone(constraint.condition)

    def test_migration_has_no_unapproved_fields_or_models(self):
        fields = dict(self.migration.operations[0].fields)

        self.assertEqual(set(fields), {"id", "section", "subject", "is_active"})
        self.assertEqual([operation.name for operation in self.migration.operations], ["TeachingClass"])

    def test_migration_has_no_prohibited_or_unrelated_operations(self):
        prohibited_types = {
            AddField,
            AlterField,
            DeleteModel,
            RemoveField,
            RenameModel,
            RunPython,
            RunSQL,
            SeparateDatabaseAndState,
        }

        self.assertFalse(
            any(type(operation) in prohibited_types for operation in self.migration.operations)
        )
        self.assertFalse(
            any("Extension" in type(operation).__name__ for operation in self.migration.operations)
        )


class AcademicsTeacherClassAssignmentMigrationTests(SimpleTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.migration = teacher_assignment_migration_module.Migration("0005_teacherclassassignment", "academics")

    def fields(self): return dict(self.migration.operations[0].fields)
    def test_migration_identity_and_dependencies(self): self.assertEqual(self.migration.dependencies[0], ("academics", "0004_teachingclass")); self.assertEqual(len(self.migration.operations), 1)
    def test_has_exact_fields(self): self.assertEqual(list(self.fields()), ["id", "role", "start_date", "end_date", "teacher", "teaching_class"])
    def test_role_choices_and_no_default(self): field=self.fields()["role"]; self.assertEqual(field.choices, [("PRIMARY", "Primary Teacher"), ("CO_TEACHER", "Co-teacher")]); self.assertIs(field.default, models.NOT_PROVIDED)
    def test_labels_and_ordering(self): options=self.migration.operations[0].options; self.assertEqual(options["verbose_name"], "Teacher class assignment"); self.assertEqual(options["ordering"][-5:], ("-role", "teacher__last_name", "teacher__first_name", "teacher__username", "id"))
    def test_date_constraint(self): constraint=self.migration.operations[0].options["constraints"][0]; self.assertIsInstance(constraint, models.CheckConstraint); self.assertEqual(constraint.name, "academics_teacher_assignment_end_not_before_start")
    def test_foreign_key_targets(self): self.assertEqual(self.fields()["teaching_class"].remote_field.model, "academics.teachingclass"); self.assertEqual(self.fields()["teacher"].remote_field.model, "accounts.User")
    def test_foreign_keys_protect_and_related_names(self): self.assertIs(self.fields()["teaching_class"].remote_field.on_delete, PROTECT); self.assertEqual(self.fields()["teacher"].remote_field.related_name, "teaching_class_assignments")
    def test_has_no_status_or_is_active(self): self.assertFalse({"status", "is_active"} & set(self.fields()))
    def test_has_no_data_or_unrelated_operations(self): self.assertIsInstance(self.migration.operations[0], CreateModel); self.assertFalse(any(isinstance(operation, (RunPython, RunSQL, AddField, AlterField, DeleteModel, RemoveField)) for operation in self.migration.operations))
    def test_migration_state_contains_assignment(self): state=ProjectState(); [operation.state_forwards("academics", state) for operation in self.migration.operations]; self.assertIn(("academics", "teacherclassassignment"), state.models)
