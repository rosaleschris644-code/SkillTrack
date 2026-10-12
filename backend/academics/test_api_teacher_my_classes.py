from datetime import date, datetime, timedelta, timezone as dt_timezone
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import AcademicYear, GradeLevel, Section, Subject
from .models import StudentEnrollment, TeacherClassAssignment, TeachingClass
from .services import _teacher_class_metadata


class TeacherMyClassesAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.users = {role: get_user_model().objects.create_user(username=f"my-classes-{role}", role=role)
                     for role in ("TEACHER", "ADMIN", "STUDENT", "PARENT")}
        cls.teacher = cls.users["TEACHER"]
        cls.other_teacher = get_user_model().objects.create_user(username="other-teacher", role="TEACHER")
        cls.year = AcademicYear.objects.create(name="2026", starts_on=date(2026, 1, 1), ends_on=date(2026, 12, 31), is_active=True)
        cls.grade = GradeLevel.objects.create(name="Grade 7", position=7)
        cls.subject = Subject.objects.create(name="Mathematics")
        cls.url = reverse("academics:teacher-my-classes")

    def setUp(self):
        self.today = date(2026, 10, 13)
        self.clock = patch("academics.views.timezone.localdate", return_value=self.today)
        self.localdate = self.clock.start()
        self.addCleanup(self.clock.stop)
        self.client.force_authenticate(self.teacher)

    def teaching_class(self, *, name=None, year=None, teacher=None, start=None, end=None, role="PRIMARY"):
        year = year or self.year
        section = Section.objects.create(academic_year=year, grade_level=self.grade,
                                         name=name or f"Section {Section.objects.count():03}")
        item = TeachingClass.objects.create(section=section, subject=self.subject)
        assignment = TeacherClassAssignment.objects.create(teaching_class=item, teacher=teacher or self.teacher,
            role=role, start_date=start or year.starts_on, end_date=end)
        return item, assignment

    def roster_url(self, item):
        return reverse("academics:teacher-class-roster", args=[item.pk if hasattr(item, "pk") else item])

    def student(self, username, **values):
        return get_user_model().objects.create_user(username=username, role="STUDENT", email="PRIVATE@example.test", **values)

    def enrollment(self, item, student=None, *, start=None, end=None):
        return StudentEnrollment.objects.create(student=student or self.users["STUDENT"], section=item.section,
            start_date=start or item.section.academic_year.starts_on, end_date=end)

    def get(self, url=None, params=None):
        response = self.client.get(url or self.url, params or {})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Cache-Control"], "no-store")
        return response.data

    def test_empty_list_exact_contract_and_defaults(self):
        self.assertEqual(self.get(), {"as_of": "2026-10-13", "page": 1, "page_size": 25, "total": 0, "results": []})

    def test_current_class_exact_minimal_metadata(self):
        item, assignment = self.teaching_class()
        data = self.get()
        self.assertEqual(data["total"], 1)
        self.assertEqual(data["results"], [{
            "id": item.pk,
            "academic_year": {"id": self.year.pk, "name": "2026", "starts_on": "2026-01-01", "ends_on": "2026-12-31"},
            "section": {"id": item.section_id, "name": item.section.name},
            "grade_level": {"id": self.grade.pk, "name": "Grade 7"},
            "subject": {"id": self.subject.pk, "name": "Mathematics"},
            "teacher_assignment": {"id": assignment.pk, "role": "PRIMARY", "start_date": "2026-01-01",
                                   "effective_end_date": "2026-12-31", "status": "CURRENT"},
            "roster_available": True,
        }])

    def test_role_permissions_and_anonymous_requests(self):
        item, _ = self.teaching_class()
        for url in (self.url, self.roster_url(item)):
            for role in ("ADMIN", "STUDENT", "PARENT"):
                self.client.force_authenticate(self.users[role])
                self.assertEqual(self.client.get(url).status_code, 403)
            self.client.force_authenticate(None)
            self.assertEqual(self.client.get(url).status_code, 401)

    def test_inactive_and_changed_role_teacher_are_denied_from_authoritative_account(self):
        item, _ = self.teaching_class()
        for values in ({"is_active": False}, {"is_active": True, "role": "PARENT"}):
            get_user_model().objects.filter(pk=self.teacher.pk).update(**values)
            for url in (self.url, self.roster_url(item)):
                self.assertEqual(self.client.get(url).status_code, 403)

    def test_other_teachers_classes_and_guessed_ids_have_indistinguishable_404(self):
        other, _ = self.teaching_class(teacher=self.other_teacher)
        self.enrollment(other)
        self.assertEqual(self.get()["total"], 0)
        bodies = []
        for class_id in (other.pk, 999999, 0, 9_007_199_254_740_992):
            response = self.client.get(self.roster_url(class_id))
            self.assertEqual(response.status_code, 404)
            bodies.append(response.data)
        self.assertTrue(all(body == bodies[0] for body in bodies))

    def test_no_mutation_methods_can_change_records(self):
        item, _ = self.teaching_class()
        before = (TeachingClass.objects.count(), TeacherClassAssignment.objects.count(), StudentEnrollment.objects.count())
        for url in (self.url, self.roster_url(item)):
            for method in ("post", "patch", "put", "delete"):
                self.assertEqual(getattr(self.client, method)(url, {"teacher": self.other_teacher.pk}, format="json").status_code, 405)
        self.assertEqual(before, (TeachingClass.objects.count(), TeacherClassAssignment.objects.count(), StudentEnrollment.objects.count()))

    def test_admin_staffing_and_enrollment_permissions_are_unchanged(self):
        self.teaching_class()
        for name in ("teacher-class-assignment-list", "student-enrollment-list", "teaching-class-list"):
            url = reverse(f"academics:{name}")
            self.assertEqual(self.client.get(url).status_code, 403)
            self.client.force_authenticate(self.users["ADMIN"])
            self.assertEqual(self.client.get(url).status_code, 200)
            self.client.force_authenticate(self.teacher)

    def test_upcoming_assignment_is_listed_without_roster_until_start(self):
        start = self.today + timedelta(days=1)
        item, _ = self.teaching_class(start=start)
        entry = self.get()["results"][0]
        self.assertEqual(entry["teacher_assignment"]["status"], "UPCOMING")
        self.assertFalse(entry["roster_available"])
        self.assertEqual(self.client.get(self.roster_url(item)).status_code, 404)
        self.localdate.return_value = start
        self.assertEqual(self.get(self.roster_url(item))["total"], 0)

    def test_inclusive_assignment_start_end_and_expiration(self):
        item, _ = self.teaching_class(start=self.today, end=self.today)
        self.assertTrue(self.get()["results"][0]["roster_available"])
        self.get(self.roster_url(item))
        self.localdate.return_value = self.today + timedelta(days=1)
        self.assertEqual(self.get()["total"], 0)
        self.assertEqual(self.client.get(self.roster_url(item)).status_code, 404)

    def test_null_end_uses_year_end_and_ended_year_never_grants_access(self):
        item, _ = self.teaching_class()
        self.localdate.return_value = self.year.ends_on
        self.get(self.roster_url(item))
        self.localdate.return_value = self.year.ends_on + timedelta(days=1)
        self.assertEqual(self.get()["total"], 0)
        self.assertEqual(self.client.get(self.roster_url(item)).status_code, 404)

    def test_upcoming_active_year_is_not_current(self):
        AcademicYear.objects.filter(pk=self.year.pk).update(is_active=False)
        future = AcademicYear.objects.create(name="2027", starts_on=date(2027, 1, 1), ends_on=date(2027, 12, 31), is_active=True)
        item, _ = self.teaching_class(year=future)
        self.assertFalse(self.get()["results"][0]["roster_available"])
        self.assertEqual(self.client.get(self.roster_url(item)).status_code, 404)
        self.localdate.return_value = future.starts_on
        self.get(self.roster_url(item))

    def test_each_inactive_reference_excludes_class_and_roster(self):
        item, _ = self.teaching_class()
        for model, pk in ((TeachingClass, item.pk), (Subject, self.subject.pk),
                          (GradeLevel, self.grade.pk), (AcademicYear, self.year.pk)):
            with self.subTest(model=model.__name__):
                model.objects.filter(pk=pk).update(is_active=False)
                self.assertEqual(self.get()["total"], 0)
                self.assertEqual(self.client.get(self.roster_url(item)).status_code, 404)
                model.objects.filter(pk=pk).update(is_active=True)

    def test_one_local_date_per_request_and_manila_midnight(self):
        item, _ = self.teaching_class(start=self.today)
        for url in (self.url, self.roster_url(item)):
            self.localdate.reset_mock()
            self.get(url)
            self.localdate.assert_called_once_with()
        self.clock.stop()
        with patch("django.utils.timezone.now", return_value=datetime(2026, 10, 12, 16, 30, tzinfo=dt_timezone.utc)):
            self.assertEqual(self.get()["as_of"], "2026-10-13")

    def test_current_period_precedes_future_and_ended_periods_without_duplicates(self):
        item, ended = self.teaching_class(end=self.today - timedelta(days=1))
        current = TeacherClassAssignment.objects.create(teaching_class=item, teacher=self.teacher,
            role="PRIMARY", start_date=self.today, end_date=self.today + timedelta(days=2))
        TeacherClassAssignment.objects.create(teaching_class=item, teacher=self.teacher,
            role="PRIMARY", start_date=self.today + timedelta(days=10))
        data = self.get()
        self.assertEqual(data["total"], 1)
        self.assertEqual(data["results"][0]["teacher_assignment"]["id"], current.pk)
        TeacherClassAssignment.objects.filter(pk=current.pk).delete()
        entry = self.get()["results"][0]
        self.assertEqual(entry["teacher_assignment"]["start_date"], "2026-10-23")
        self.assertFalse(entry["roster_available"])
        self.assertTrue(TeacherClassAssignment.objects.filter(pk=ended.pk).exists())

    def test_nearest_future_period_and_pk_tie_break(self):
        item, nearest = self.teaching_class(start=self.today + timedelta(days=1), end=self.today + timedelta(days=2))
        TeacherClassAssignment.objects.create(teaching_class=item, teacher=self.teacher,
            role="PRIMARY", start_date=self.today + timedelta(days=10))
        # Deliberately malformed historical duplicate: selection still stays deterministic.
        TeacherClassAssignment.objects.bulk_create([TeacherClassAssignment(teaching_class=item, teacher=self.teacher,
            role="PRIMARY", start_date=nearest.start_date, end_date=nearest.end_date)])
        self.assertEqual(self.get()["results"][0]["teacher_assignment"]["id"], nearest.pk)

    def test_primary_and_co_teacher_can_read_same_current_section_roster(self):
        item, _ = self.teaching_class(teacher=self.other_teacher)
        TeacherClassAssignment.objects.create(teaching_class=item, teacher=self.teacher, role="CO_TEACHER", start_date=self.year.starts_on)
        self.enrollment(item)
        for actor in (self.teacher, self.other_teacher):
            self.client.force_authenticate(actor)
            self.assertEqual(self.get(self.roster_url(item))["total"], 1)

    def test_roster_exact_identity_only_and_empty_shape(self):
        item, _ = self.teaching_class()
        empty = self.get(self.roster_url(item))
        self.assertEqual(set(empty), {"as_of", "page", "page_size", "total", "teaching_class", "results"})
        self.assertEqual(empty["results"], [])
        self.enrollment(item)
        data = self.get(self.roster_url(item))
        student = self.users["STUDENT"]
        self.assertEqual(data["results"], [{"id": student.pk, "username": student.username, "first_name": "", "last_name": ""}])
        self.assertNotIn("email", str(data))
        self.assertEqual(data["teaching_class"]["id"], item.pk)

    def test_roster_filters_dates_roles_accounts_and_unrelated_sections(self):
        item, _ = self.teaching_class()
        other, _ = self.teaching_class(teacher=self.other_teacher)
        current = self.student("current", first_name="Valid", last_name="Student")
        self.enrollment(item, current)
        self.enrollment(item, self.student("future"), start=self.today + timedelta(days=1))
        self.enrollment(item, self.student("ended"), end=self.today - timedelta(days=1))
        inactive = self.student("inactive")
        self.enrollment(item, inactive)
        non_student = self.student("changed-role")
        self.enrollment(item, non_student)
        get_user_model().objects.filter(pk=inactive.pk).update(is_active=False)
        get_user_model().objects.filter(pk=non_student.pk).update(role="PARENT")
        self.enrollment(other, self.student("unrelated"))
        self.assertEqual([row["id"] for row in self.get(self.roster_url(item))["results"]], [current.pk])

    def test_transfer_removes_student_and_does_not_reveal_history(self):
        item, _ = self.teaching_class()
        other, _ = self.teaching_class(teacher=self.other_teacher)
        previous = self.enrollment(item)
        self.assertEqual(self.get(self.roster_url(item))["total"], 1)
        previous.end_date = self.today - timedelta(days=1)
        previous.save(update_fields=("end_date",))
        self.enrollment(other, start=self.today)
        self.assertEqual(self.get(self.roster_url(item))["total"], 0)
        self.assertTrue(StudentEnrollment.objects.filter(pk=previous.pk).exists())

    def test_enrollment_boundary_and_duplicate_prevention(self):
        item, _ = self.teaching_class()
        enrollment = self.enrollment(item, start=self.today, end=self.today)
        StudentEnrollment.objects.bulk_create([StudentEnrollment(student=enrollment.student, section=item.section,
            start_date=enrollment.start_date, end_date=enrollment.end_date)])
        self.assertEqual(self.get(self.roster_url(item))["total"], 1)
        self.localdate.return_value = self.today + timedelta(days=1)
        self.assertEqual(self.get(self.roster_url(item))["total"], 0)

    def test_roster_order_uses_name_username_and_student_id(self):
        item, _ = self.teaching_class()
        students = [self.student("zeta", first_name="Ada", last_name="B"),
                    self.student("alpha", first_name="Ada", last_name="B"),
                    self.student("first", first_name="Z", last_name="A")]
        for student in students:
            self.enrollment(item, student)
        self.assertEqual([row["username"] for row in self.get(self.roster_url(item))["results"]], ["first", "alpha", "zeta"])

    def test_roster_access_is_revoked_on_subsequent_request(self):
        item, assignment = self.teaching_class()
        self.enrollment(item)
        self.assertEqual(self.get(self.roster_url(item))["total"], 1)
        TeacherClassAssignment.objects.filter(pk=assignment.pk).delete()
        self.assertEqual(self.client.get(self.roster_url(item)).status_code, 404)

    def test_roster_query_remains_authorized_after_metadata_lookup(self):
        item, assignment = self.teaching_class()
        self.enrollment(item)

        def revoke_after_lookup(value, as_of):
            metadata = _teacher_class_metadata(value, as_of)
            TeacherClassAssignment.objects.filter(pk=assignment.pk).delete()
            return metadata

        with patch("academics.services._teacher_class_metadata", side_effect=revoke_after_lookup):
            response = self.client.get(self.roster_url(item))
        self.assertEqual(response.status_code, 404)
        self.assertNotIn(self.users["STUDENT"].username, str(response.data))

    def test_assignment_reassignment_revokes_original_teacher(self):
        item, assignment = self.teaching_class()
        self.enrollment(item)
        self.get(self.roster_url(item))
        assignment.teacher = self.other_teacher
        assignment.save(update_fields=("teacher",))
        self.assertEqual(self.client.get(self.roster_url(item)).status_code, 404)
        self.client.force_authenticate(self.other_teacher)
        self.assertEqual(self.get(self.roster_url(item))["total"], 1)

    def test_class_move_after_metadata_lookup_cannot_mix_section_rosters(self):
        item, _ = self.teaching_class()
        target = Section.objects.create(academic_year=self.year, grade_level=self.grade, name="Other Section")
        StudentEnrollment.objects.create(section=target, student=self.student("PRIVATE-other-section"), start_date=self.year.starts_on)

        def move_after_lookup(value, as_of):
            metadata = _teacher_class_metadata(value, as_of)
            TeachingClass.objects.filter(pk=value.pk).update(section_id=target.pk)
            return metadata

        # Same Subject and year; only the Section identity changes.
        with patch("academics.services._teacher_class_metadata", side_effect=move_after_lookup):
            response = self.client.get(self.roster_url(item))
        self.assertEqual(response.status_code, 404)
        self.assertNotIn("PRIVATE-other-section", str(response.data))

    def test_real_roster_queries_compile_for_postgresql_without_connecting(self):
        from django.db import connections
        from django.db.backends.postgresql.base import DatabaseWrapper
        from django.db.models.sql.query import Query

        item, _ = self.teaching_class()
        self.enrollment(item)
        pg = DatabaseWrapper({"ENGINE": "django.db.backends.postgresql", "NAME": "compile_only", "OPTIONS": {}}, alias="compile_only")
        original = Query.get_compiler
        compiled = []

        def forbid_connection(*args, **kwargs):
            raise AssertionError("SQL compilation must not open a PostgreSQL connection")

        def compile_both(query, using=None, connection=None, elide_empty=True):
            if query.model in (TeachingClass, StudentEnrollment) and using != pg.alias and getattr(connection, "alias", None) != pg.alias:
                compiler = original(query, using=pg.alias, connection=pg, elide_empty=elide_empty)
                sql, params = compiler.as_sql()
                self.assertTrue(sql)
                compiled.append(query.model)
            return original(query, using=using, connection=connection, elide_empty=elide_empty)

        pg.ensure_connection = forbid_connection
        connections[pg.alias] = pg
        self.addCleanup(lambda: connections.__delitem__(pg.alias))
        with patch.object(Query, "get_compiler", compile_both):
            self.get(self.roster_url(item))
        self.assertIn(TeachingClass, compiled)
        self.assertIn(StudentEnrollment, compiled)

    def test_query_parameters_fail_closed_on_both_endpoints(self):
        item, _ = self.teaching_class()
        invalid = ("0", "-1", "1.5", "1e3", " 1", "+1", "", "True", "١", "9007199254740992", "9" * 100)
        for url in (self.url, self.roster_url(item)):
            for key in ("page", "page_size"):
                for value in invalid:
                    with self.subTest(url=url, key=key, value=value):
                        self.assertEqual(self.client.get(url, {key: value}).status_code, 400)
                self.assertEqual(self.client.get(f"{url}?{key}=1&{key}=2").status_code, 400)
            self.assertEqual(self.client.get(url, {"page_size": 51}).status_code, 400)
            for key in ("teacher", "teacher_id", "section", "section_id", "as_of", "unknown"):
                self.assertEqual(self.client.get(url, {key: "1"}).status_code, 400)

    def test_class_pagination_and_canonical_order(self):
        for name in reversed([f"Section {i:02}" for i in range(31)]):
            self.teaching_class(name=name)
        first = self.get()
        second = self.get(params={"page": 2})
        self.assertEqual((first["total"], len(first["results"]), len(second["results"])), (31, 25, 6))
        self.assertEqual([row["section"]["name"] for row in first["results"] + second["results"]], [f"Section {i:02}" for i in range(31)])
        self.assertEqual(len(self.get(params={"page_size": 50})["results"]), 31)
        self.assertEqual(self.get(params={"page": 999})["results"], [])
        self.assertEqual(self.get(params={"page": "9007199254740991"})["results"], [])

    def test_roster_pagination(self):
        item, _ = self.teaching_class()
        for i in range(31):
            self.enrollment(item, self.student(f"learner-{i:02}"))
        first = self.get(self.roster_url(item))
        second = self.get(self.roster_url(item), {"page": 2})
        self.assertEqual((first["total"], len(first["results"]), len(second["results"])), (31, 25, 6))
        self.assertEqual(len(self.get(self.roster_url(item), {"page_size": 50})["results"]), 31)
        self.assertEqual(self.get(self.roster_url(item), {"page": 3})["results"], [])

    def test_query_counts_are_bounded_and_reads_have_no_writes(self):
        item, _ = self.teaching_class()
        self.enrollment(item)
        with CaptureQueriesContext(connection) as small_list:
            self.get()
        with CaptureQueriesContext(connection) as small_roster:
            self.get(self.roster_url(item))
        for i in range(5):
            self.teaching_class()
            self.enrollment(item, self.student(f"more-{i}"))
        with CaptureQueriesContext(connection) as large_list:
            self.get()
        with CaptureQueriesContext(connection) as large_roster:
            self.get(self.roster_url(item))
        self.assertEqual(len(small_list), len(large_list))
        self.assertEqual(len(small_roster), len(large_roster))
        self.assertLessEqual(len(large_list), 3)
        self.assertLessEqual(len(large_roster), 5)
        for captured in (large_list, large_roster):
            self.assertFalse(any(row["sql"].lstrip().upper().startswith(("INSERT", "UPDATE", "DELETE")) for row in captured))
