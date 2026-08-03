from django.core.management.base import BaseCommand
from django.core.management.base import CommandError
from django.db import transaction

from academics.curriculum_catalogs import deped_revised_k10 as catalog
from academics.models import CurriculumFramework
from academics.models import CurriculumSubject
from academics.models import GradeLevel
from academics.models import Subject


class Command(BaseCommand):
    help = (
        "Idempotently seed the reviewed DepEd Revised K to 10 curriculum "
        "catalog (framework, grade levels, subjects, and curriculum "
        "offerings). Never maps or touches Assessment or Skill records."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help=(
                "Run full validation and report what would be created or "
                "reused, without committing any database change."
            ),
        )

    def handle(self, *args, **options):
        dry_run = options["dry_run"]

        problems = catalog.validate_catalog()
        if problems:
            raise CommandError(
                "Reviewed catalog data module failed internal validation:\n"
                + "\n".join(f"- {problem}" for problem in problems)
            )

        with transaction.atomic():
            counts = self._seed()
            if dry_run:
                transaction.set_rollback(True)

        self._report(counts, dry_run=dry_run)

    def _seed(self):
        counts = {
            "frameworks_created": 0,
            "frameworks_reused": 0,
            "grade_levels_created": 0,
            "grade_levels_reused": 0,
            "subjects_created": 0,
            "subjects_reused": 0,
            "offerings_created": 0,
            "offerings_reused": 0,
        }

        framework = self._resolve_framework(counts)
        grade_by_name = self._resolve_grade_levels(counts)
        subject_by_name = self._resolve_subjects(counts)
        self._resolve_offerings(framework, grade_by_name, subject_by_name, counts)

        return counts

    def _resolve_framework(self, counts):
        existing = CurriculumFramework.objects.filter(
            code__iexact=catalog.FRAMEWORK_CODE,
        ).first()

        if existing is None:
            framework = CurriculumFramework(
                code=catalog.FRAMEWORK_CODE,
                name=catalog.FRAMEWORK_NAME,
                is_deped_standard=catalog.FRAMEWORK_IS_DEPED_STANDARD,
                is_active=catalog.FRAMEWORK_IS_ACTIVE,
            )
            framework.full_clean()
            framework.save()
            counts["frameworks_created"] += 1
            return framework

        mismatches = []
        if existing.name != catalog.FRAMEWORK_NAME:
            mismatches.append(
                f"name is {existing.name!r}, expected {catalog.FRAMEWORK_NAME!r}"
            )
        if existing.is_deped_standard != catalog.FRAMEWORK_IS_DEPED_STANDARD:
            mismatches.append(
                f"is_deped_standard is {existing.is_deped_standard!r}, "
                f"expected {catalog.FRAMEWORK_IS_DEPED_STANDARD!r}"
            )
        if mismatches:
            raise CommandError(
                f"Existing CurriculumFramework {catalog.FRAMEWORK_CODE!r} "
                f"conflicts with the reviewed catalog: {'; '.join(mismatches)}."
            )

        counts["frameworks_reused"] += 1
        return existing

    def _resolve_grade_levels(self, counts):
        grade_by_name = {}

        for name, position in catalog.GRADE_LEVELS:
            existing = GradeLevel.objects.filter(name__iexact=name).first()

            if existing is None:
                position_conflict = (
                    GradeLevel.objects.filter(position=position)
                    .exclude(name__iexact=name)
                    .first()
                )
                if position_conflict is not None:
                    raise CommandError(
                        f"Reviewed position {position} for GradeLevel {name!r} "
                        f"is already used by existing GradeLevel "
                        f"{position_conflict.name!r}."
                    )
                grade = GradeLevel(name=name, position=position, is_active=True)
                grade.full_clean()
                grade.save()
                counts["grade_levels_created"] += 1
                grade_by_name[name] = grade
                continue

            if existing.position != position:
                raise CommandError(
                    f"Existing GradeLevel {existing.name!r} has position "
                    f"{existing.position}, but the reviewed catalog expects "
                    f"position {position}."
                )

            counts["grade_levels_reused"] += 1
            grade_by_name[name] = existing

        return grade_by_name

    def _resolve_subjects(self, counts):
        subject_by_name = {}
        remaining = list(catalog.SUBJECTS)

        while remaining:
            still_remaining = []
            progressed = False

            for name, parent_name in remaining:
                if parent_name is not None and parent_name not in subject_by_name:
                    still_remaining.append((name, parent_name))
                    continue
                parent = subject_by_name.get(parent_name) if parent_name else None
                subject_by_name[name] = self._resolve_one_subject(
                    name, parent, counts,
                )
                progressed = True

            if not progressed:
                unresolved = ", ".join(name for name, _ in still_remaining)
                raise CommandError(
                    f"Unable to resolve parent references for subject(s): "
                    f"{unresolved}."
                )

            remaining = still_remaining

        return subject_by_name

    def _resolve_one_subject(self, name, parent, counts):
        existing = Subject.objects.filter(name__iexact=name).first()

        if existing is None:
            subject = Subject(name=name, is_active=True, parent_subject=parent)
            subject.full_clean()
            subject.save()
            counts["subjects_created"] += 1
            return subject

        expected_parent_id = parent.pk if parent is not None else None
        if existing.parent_subject_id != expected_parent_id:
            expected_label = parent.name if parent is not None else "no parent"
            existing_label = (
                existing.parent_subject.name
                if existing.parent_subject_id
                else "no parent"
            )
            raise CommandError(
                f"Existing Subject {existing.name!r} has parent "
                f"{existing_label!r}, but the reviewed catalog expects "
                f"parent {expected_label!r}."
            )

        counts["subjects_reused"] += 1
        return existing

    def _resolve_offerings(self, framework, grade_by_name, subject_by_name, counts):
        # CurriculumSubject's uniqueness is exactly the (framework, subject,
        # grade_level) triple, so a query filtered on all three either finds
        # the expected offering itself or nothing — there is no way for it to
        # return a record that "partially" matches, so no further wrong-
        # framework/subject/grade conflict check is needed here.
        for grade_name, subject_names in catalog.CURRICULUM_OFFERINGS.items():
            grade = grade_by_name[grade_name]
            for subject_name in subject_names:
                subject = subject_by_name[subject_name]
                existing = CurriculumSubject.objects.filter(
                    framework=framework,
                    subject=subject,
                    grade_level=grade,
                ).first()

                if existing is not None:
                    counts["offerings_reused"] += 1
                    continue

                offering = CurriculumSubject(
                    framework=framework,
                    subject=subject,
                    grade_level=grade,
                    is_active=True,
                )
                offering.full_clean()
                offering.save()
                counts["offerings_created"] += 1

    def _report(self, counts, *, dry_run):
        if dry_run:
            self.stdout.write(
                self.style.WARNING("DRY RUN — no changes were committed.")
            )
        else:
            self.stdout.write(self.style.SUCCESS("Committed."))

        self.stdout.write(
            f"Frameworks: {counts['frameworks_created']} created, "
            f"{counts['frameworks_reused']} reused"
        )
        self.stdout.write(
            f"Grade levels: {counts['grade_levels_created']} created, "
            f"{counts['grade_levels_reused']} reused"
        )
        self.stdout.write(
            f"Subjects: {counts['subjects_created']} created, "
            f"{counts['subjects_reused']} reused"
        )
        self.stdout.write(
            f"Curriculum offerings: {counts['offerings_created']} created, "
            f"{counts['offerings_reused']} reused"
        )
