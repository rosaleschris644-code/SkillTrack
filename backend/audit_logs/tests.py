from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from types import SimpleNamespace
from unittest import skipUnless
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core import signing
from django.core.exceptions import ValidationError
from django.db import IntegrityError, close_old_connections, connection, transaction
from django.test import TestCase, TransactionTestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import AuditAction, AuditRecord, AuditResult, AuditTarget, SAFE_ID
from .services import CURSOR_SALT, record_audit_event


class Fixture:
    def prepare(self):
        User = get_user_model()
        self.admin = User.objects.create_user(username="audit-admin", role="ADMIN")
        self.teacher = User.objects.create_user(username="audit-teacher", role="TEACHER")

    def event(self, **changes):
        values = dict(actor=self.admin, action="USER_ACTIVATED", target_type="USER", target_id=71,
                      result="SUCCESS")
        values.update(changes)
        return record_audit_event(**values)


class WriterTests(Fixture, TestCase):
    def setUp(self):
        self.prepare()

    def test_server_timestamp_and_minimal_snapshots(self):
        before = timezone.now()
        item = self.event()
        self.assertEqual((item.actor_id, item.actor_role, item.target_type, item.target_id), (self.admin.pk, "ADMIN", "USER", 71))
        self.assertGreaterEqual(item.recorded_at, before)
        self.assertEqual(item.context, {})
        self.assertFalse(any(field.name in ("password", "email", "username", "request_body") for field in item._meta.fields))

    def test_snapshot_survives_actor_rename_role_change_and_deletion(self):
        item = self.event(target_type="ASSESSMENT", action="ASSESSMENT_PUBLISHED", target_id=1234)
        actor_id = self.admin.pk
        User = get_user_model()
        User.objects.filter(pk=actor_id).update(username="audit-renamed", role="TEACHER")
        User.objects.get(pk=actor_id).delete()
        item.refresh_from_db()
        self.assertEqual((item.actor_id, item.actor_role, item.target_id), (actor_id, "ADMIN", 1234))

    def test_actor_role_is_authoritative_not_stale_instance_value(self):
        self.admin.role = "PARENT"
        self.assertEqual(self.event().actor_role, "ADMIN")

    def test_target_snapshot_survives_target_deletion(self):
        target_id = self.teacher.pk
        item = self.event(target_id=target_id)
        self.teacher.delete()
        item.refresh_from_db()
        self.assertEqual((item.target_type, item.target_id), ("USER", target_id))

    def test_invalid_actor_rejected(self):
        for actor in (None, SimpleNamespace(pk=self.admin.pk), get_user_model()(pk=self.admin.pk, role="ADMIN")):
            with self.subTest(actor_type=type(actor).__name__), self.assertRaises(ValidationError):
                self.event(actor=actor)
        get_user_model().objects.filter(pk=self.admin.pk).update(is_active=False)
        with self.assertRaises(ValidationError):
            self.event()
        self.assertFalse(AuditRecord.objects.exists())

    def test_strict_ids_and_unhashable_classifications(self):
        cases = [dict(target_id=value) for value in (True, 0, -1, 1.2, "1", None, SAFE_ID + 1)]
        cases += [{field: value} for field in ("action", "target_type", "result") for value in ([], {}, None, "unknown")]
        cases += [dict(action="ASSESSMENT_PUBLISHED", target_type="USER")]
        for values in cases:
            with self.subTest(values=values), self.assertRaises(ValidationError):
                self.event(**values)
        self.assertEqual(AuditRecord.objects.count(), 0)

    def test_all_controlled_actions_have_valid_targets(self):
        from .models import ACTION_TARGETS
        for action, targets in ACTION_TARGETS.items():
            for target in targets:
                self.event(action=action, target_type=target)
        self.assertEqual(AuditRecord.objects.count(), sum(map(len, ACTION_TARGETS.values())))

    def test_context_is_small_closed_vocabulary_not_an_arbitrary_json_dump(self):
        for context in ({"password": "private"}, {"request_body": {}}, {"channel": "secret"},
                        {"reason_code": "private traceback"}, {"channel": []}, [], "secret", {"nested": {"token": "private"}}):
            with self.subTest(context=context), self.assertRaises(ValidationError):
                self.event(context=context)
        with self.assertRaises(ValidationError):
            self.event(context={"reason_code": "ACCESS_DENIED"})
        item = self.event(result="FAILURE", context={"channel": "INTERNAL", "reason_code": "STATE_CONFLICT"})
        self.assertEqual(item.context, {"channel": "INTERNAL", "reason_code": "STATE_CONFLICT"})

    def test_caller_context_cannot_mutate_persisted_facts(self):
        context = {"channel": "ADMIN_UI"}
        item = self.event(context=context)
        context["channel"] = "private"
        item.refresh_from_db()
        self.assertEqual(item.context, {"channel": "ADMIN_UI"})

    def test_retry_uuid_returns_original_id_and_time(self):
        identity = uuid4()
        first = self.event(event_id=identity)
        second = self.event(event_id=identity)
        self.assertEqual((first.pk, first.recorded_at), (second.pk, second.recorded_at))
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_repeated_real_operations_without_retry_uuid_are_distinct(self):
        first, second = self.event(), self.event()
        self.assertNotEqual(first.event_id, second.event_id)
        self.assertEqual(AuditRecord.objects.count(), 2)

    def test_conflicting_uuid_never_rewrites_facts(self):
        identity = uuid4()
        original = self.event(event_id=identity)
        for changes in ({"target_id": 72}, {"result": "FAILURE"}, {"actor": self.teacher}, {"context": {"channel": "INTERNAL"}}):
            with self.subTest(changes=changes), self.assertRaises(ValidationError):
                self.event(event_id=identity, **changes)
        original.refresh_from_db()
        self.assertEqual(original.target_id, 71)
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_uuid_type_is_explicit(self):
        for value in (str(uuid4()), [], {}, True):
            with self.subTest(value=value), self.assertRaises(ValidationError):
                self.event(event_id=value)

    def test_unrelated_storage_error_is_not_a_successful_retry(self):
        identity = uuid4()
        self.event(event_id=identity)
        with patch.object(AuditRecord.objects, "create", side_effect=IntegrityError("private")):
            with self.assertRaises(IntegrityError):
                self.event(event_id=identity)

    def test_model_and_queryset_updates_and_deletes_are_blocked(self):
        item = self.event()
        operations = [lambda: item.save(), lambda: item.save(update_fields=("result",)), lambda: item.delete(),
                      lambda: AuditRecord.objects.filter(pk=item.pk).update(result="FAILURE"),
                      lambda: AuditRecord.objects.all().delete(), lambda: AuditRecord._base_manager.all().delete(),
                      lambda: AuditRecord.objects.all()._raw_delete("default"),
                      lambda: AuditRecord.objects.bulk_update([item], ["result"]),
                      lambda: AuditRecord.objects.update_or_create(pk=item.pk, defaults={"result": "FAILURE"}),
                      lambda: AuditRecord.objects.bulk_create([AuditRecord()])]
        for operation in operations:
            with self.assertRaises(ValidationError):
                operation()
        item.refresh_from_db()
        self.assertEqual(item.result, "SUCCESS")

    def test_direct_insert_still_validates_safe_payload(self):
        with self.assertRaises(ValidationError):
            AuditRecord.objects.create(actor_id=self.admin.pk, actor_role="ADMIN", action="USER_ACTIVATED",
                                       target_type="USER", target_id=True, result="SUCCESS", context={"password": "private"})

    def test_database_constraints_reject_invalid_facts(self):
        item = self.event()
        # Deliberate out-of-band SQL only to verify database constraints; not an
        # application mutation path. Every failed statement has its own savepoint.
        for column, value in (("actor_id", 0), ("target_id", SAFE_ID + 1), ("actor_role", "UNKNOWN"),
                              ("action", "UNKNOWN"), ("target_type", "ASSESSMENT"), ("result", "UNKNOWN")):
            with self.subTest(column=column), self.assertRaises(IntegrityError), transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute(f'UPDATE audit_logs_auditrecord SET {column}=%s WHERE id=%s', [value, item.pk])

    def test_indexes_and_unique_constraint_exist(self):
        with connection.cursor() as cursor:
            constraints = connection.introspection.get_constraints(cursor, AuditRecord._meta.db_table)
        for name in ("audit_time_idx", "audit_actor_time_idx", "audit_target_time_idx", "audit_action_time_idx"):
            self.assertTrue(constraints[name]["index"])
        self.assertTrue(constraints["audit_event_uuid_uniq"]["unique"])


class TransactionTests(Fixture, TransactionTestCase):
    def setUp(self):
        self.prepare()

    def test_outside_transaction_rejected(self):
        with self.assertRaises(ValidationError):
            self.event()
        self.assertEqual(AuditRecord.objects.count(), 0)

    def test_outer_rollback_removes_event_and_source_change(self):
        with self.assertRaises(RuntimeError):
            with transaction.atomic():
                get_user_model().objects.filter(pk=self.teacher.pk).update(is_active=False)
                self.event(target_id=self.teacher.pk)
                raise RuntimeError("rollback synthetic source")
        self.teacher.refresh_from_db()
        self.assertTrue(self.teacher.is_active)
        self.assertFalse(AuditRecord.objects.exists())

    def test_nested_rollback_and_retry_uuid(self):
        identity = uuid4()
        with transaction.atomic():
            try:
                with transaction.atomic():
                    self.event(event_id=identity)
                    raise RuntimeError
            except RuntimeError:
                pass
            self.assertFalse(AuditRecord.objects.exists())
            item = self.event(event_id=identity)
        self.assertEqual(AuditRecord.objects.get().pk, item.pk)


class AuditAPITests(Fixture, APITestCase):
    def setUp(self):
        self.prepare()
        self.client.force_authenticate(self.admin)
        self.url = reverse("audit_logs:list")

    def test_empty_read_is_private_and_read_only(self):
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {"results": [], "next_cursor": None})
        self.assertEqual(response["Cache-Control"], "private, no-store")
        self.assertTrue(all(row["sql"].lstrip().upper().startswith("SELECT") for row in queries))

    def test_whitelisted_fields_and_filters(self):
        item = self.event()
        self.event(actor=self.teacher, action="ASSESSMENT_PUBLISHED", target_type="ASSESSMENT", target_id=91, result="FAILURE")
        response = self.client.get(self.url, {"action": "USER_ACTIVATED", "actor_id": self.admin.pk,
                                           "target_type": "USER", "target_id": 71, "result": "SUCCESS"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["results"]), 1)
        self.assertEqual(response.data["results"][0]["id"], item.pk)
        self.assertEqual(set(response.data["results"][0]), {"id", "event_id", "actor_id", "actor_role", "action",
            "target_type", "target_id", "recorded_at", "result", "context"})

    def test_only_active_admin_even_when_superuser(self):
        User = get_user_model()
        for role in ("TEACHER", "STUDENT", "PARENT"):
            for superuser in (False, True):
                actor = User.objects.create_user(username=f"audit-{role}-{superuser}", role=role, is_superuser=superuser)
                self.client.force_authenticate(actor)
                response = self.client.get(self.url)
                self.assertEqual(response.status_code, 403)
                self.assertEqual(response["Cache-Control"], "private, no-store")
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.client.force_authenticate(self.admin)
        User.objects.filter(pk=self.admin.pk).update(role="TEACHER")
        self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_inactive_admin_and_admin_superuser(self):
        self.admin.is_superuser = True
        self.admin.save()
        self.assertEqual(self.client.get(self.url).status_code, 200)
        get_user_model().objects.filter(pk=self.admin.pk).update(is_active=False)
        self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_no_write_or_detail_endpoints(self):
        item = self.event()
        for method in ("post", "put", "patch", "delete", "head"):
            response = getattr(self.client, method)(self.url, {}, format="json")
            self.assertEqual(response.status_code, 405)
            self.assertEqual(response["Cache-Control"], "private, no-store")
        self.assertEqual(self.client.get(self.url + str(item.pk) + "/").status_code, 404)
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_unknown_duplicate_and_malformed_queries(self):
        for query in ("unknown=x", "page_size=1&page_size=2", "cursor=x&cursor=y", "page_size=", "page_size=0",
                      "page_size=51", "page_size=1.0", "page_size=-1", "page_size=%D9%A1", "action=nope", "result=nope",
                      "target_type=nope", "actor_id=true", "target_id=0", "target_id=9007199254740992", "cursor=", "cursor=" + "a" * 2049):
            with self.subTest(query=query):
                response = self.client.get(self.url + "?" + query)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.data["code"], "audit.invalid_query")

    def test_default_and_maximum_page_size(self):
        for _ in range(51):
            self.event()
        self.assertEqual(len(self.client.get(self.url).data["results"]), 25)
        self.assertEqual(len(self.client.get(self.url, {"page_size": 50}).data["results"]), 50)

    def test_tied_timestamps_keyset_order_and_new_inserts_do_not_duplicate(self):
        items = [self.event() for _ in range(5)]
        at = timezone.now() - timedelta(days=1)
        with connection.cursor() as cursor:
            cursor.execute("UPDATE audit_logs_auditrecord SET recorded_at=%s",
                           [connection.ops.adapt_datetimefield_value(at)])
        page = self.client.get(self.url, {"page_size": 2}).data
        observed = [item["id"] for item in page["results"]]
        self.event()  # A new leading item must not shift the older page boundary.
        while page["next_cursor"]:
            page = self.client.get(self.url, {"page_size": 2, "cursor": page["next_cursor"]}).data
            observed += [item["id"] for item in page["results"]]
        self.assertEqual(observed, [item.pk for item in reversed(items)])

    def test_cursor_tampering_expiry_and_binding(self):
        for _ in range(3):
            self.event()
        token = self.client.get(self.url, {"page_size": 1}).data["next_cursor"]
        for params in ({"page_size": 1, "cursor": token + "bad"}, {"page_size": 2, "cursor": token},
                       {"page_size": 1, "cursor": token, "result": "SUCCESS"}):
            self.assertEqual(self.client.get(self.url, params).status_code, 400)
        with patch("django.core.signing.time.time", return_value=timezone.now().timestamp() + 3602):
            self.assertEqual(self.client.get(self.url, {"page_size": 1, "cursor": token}).status_code, 400)
        other = get_user_model().objects.create_user(username="audit-admin-two", role="ADMIN")
        self.client.force_authenticate(other)
        self.assertEqual(self.client.get(self.url, {"page_size": 1, "cursor": token}).status_code, 400)

    def test_validly_signed_but_malformed_cursor_fails_closed(self):
        payload = {"v": 1, "admin": self.admin.pk, "filters": {}, "size": 1,
                   "at": timezone.now().isoformat(), "id": 1}
        for change in ({"extra": 1}, {"id": True}, {"at": "bad"}, {"at": "2026-01-01T00:00:00"}, {"filters": []}, {"admin": True}):
            token = signing.dumps({**payload, **change}, salt=CURSOR_SALT)
            self.assertEqual(self.client.get(self.url, {"page_size": 1, "cursor": token}).status_code, 400)

    def test_storage_errors_and_out_of_band_private_context_are_sanitized(self):
        item = self.event()
        with patch("audit_logs.views.list_audit_events", side_effect=IntegrityError("private database detail")):
            response = self.client.get(self.url)
            self.assertEqual(response.status_code, 503)
            self.assertNotIn("private database", str(response.data))
        with connection.cursor() as cursor:
            cursor.execute("UPDATE audit_logs_auditrecord SET context=%s WHERE id=%s", ['{"password":"private"}', item.pk])
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("password", str(response.data))

    def test_list_has_bounded_query_count(self):
        for _ in range(50):
            self.event()
        with CaptureQueriesContext(connection) as queries:
            self.assertEqual(self.client.get(self.url, {"page_size": 50}).status_code, 200)
        self.assertLessEqual(len(queries), 3)


@skipUnless(connection.vendor == "postgresql", "UUID races require disposable PostgreSQL connections.")
class AuditConcurrencyTests(Fixture, TransactionTestCase):
    def setUp(self):
        self.prepare()

    def parallel(self, targets):
        barrier = Barrier(2)
        identity = uuid4()
        def run(target):
            close_old_connections()
            try:
                actor = get_user_model().objects.get(pk=self.admin.pk)
                barrier.wait(timeout=10)
                try:
                    with transaction.atomic():
                        return self.event(actor=actor, event_id=identity, target_id=target).pk
                except ValidationError:
                    return "conflict"
            finally:
                close_old_connections()
        with ThreadPoolExecutor(max_workers=2) as pool:
            jobs = [pool.submit(run, target) for target in targets]
            return [job.result(timeout=20) for job in jobs]

    def test_concurrent_retry_uuid_records_one_event(self):
        ids = self.parallel((71, 71))
        self.assertEqual(ids[0], ids[1])
        self.assertIsInstance(ids[0], int)
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_concurrent_conflicting_uuid_does_not_rewrite_event(self):
        ids = self.parallel((71, 72))
        self.assertEqual(ids.count("conflict"), 1)
        self.assertEqual(AuditRecord.objects.count(), 1)
