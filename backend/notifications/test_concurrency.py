"""Separate-connection checks: explicitly skipped on SQLite, never claimed passed."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest import skipUnless
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.db import close_old_connections, connection
from django.test import TransactionTestCase
from django.utils import timezone

from .models import Notification
from .services import create_notification, mark_read


@skipUnless(connection.vendor == "postgresql", "Separate-connection uniqueness/read receipts require PostgreSQL.")
class NotificationConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username="notification-concurrency", role="ADMIN")

    def parallel(self, action):
        barrier = Barrier(2)

        def run(_):
            close_old_connections()
            try:
                user = get_user_model().objects.get(pk=self.user.pk)
                barrier.wait(timeout=10)
                return action(user)
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as pool:
            return list(pool.map(run, range(2)))

    def test_duplicate_event_race_returns_one_record(self):
        operation = uuid4()
        now = timezone.now()
        identifiers = self.parallel(lambda user: create_notification(recipient=user,
            kind=Notification.Kind.ADMIN_IMPORT_FAILED, occurred_at=now, operation_id=operation).pk)
        self.assertEqual(identifiers[0], identifiers[1])
        self.assertEqual(Notification.objects.count(), 1)

    def test_concurrent_mark_read_preserves_one_original_timestamp(self):
        row = create_notification(recipient=self.user, kind=Notification.Kind.ADMIN_IMPORT_FAILED,
                                  occurred_at=timezone.now(), operation_id=uuid4())
        receipts = self.parallel(lambda user: mark_read(user, row.pk).read_at)
        self.assertIsNotNone(receipts[0])
        self.assertEqual(receipts[0], receipts[1])
        row.refresh_from_db()
        self.assertEqual(row.read_at, receipts[0])
