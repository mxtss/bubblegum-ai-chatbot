import unittest
import sys
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / "app" / "utils"))

from rate_limit import SlidingWindowRateLimiter
from timestamp import format_timestamp


class RateLimiterTests(unittest.TestCase):
    def test_allows_only_the_configured_number_of_requests(self):
        limiter = SlidingWindowRateLimiter()

        with patch("rate_limit.monotonic", side_effect=[0, 1, 2]):
            self.assertTrue(limiter.allow("user-1", 2, 60))
            self.assertTrue(limiter.allow("user-1", 2, 60))
            self.assertFalse(limiter.allow("user-1", 2, 60))

    def test_allows_requests_again_after_the_window_expires(self):
        limiter = SlidingWindowRateLimiter()

        with patch("rate_limit.monotonic", side_effect=[0, 61]):
            self.assertTrue(limiter.allow("user-1", 1, 60))
            self.assertTrue(limiter.allow("user-1", 1, 60))


class TimestampTests(unittest.TestCase):
    def test_adds_utc_timezone_to_legacy_naive_timestamps(self):
        timestamp = datetime(2026, 12, 6, 10, 22, 0)

        self.assertEqual(
            format_timestamp(timestamp),
            "2026-12-06T10:22:00+00:00",
        )

    def test_preserves_aware_timestamps(self):
        timestamp = datetime(2026, 12, 6, 10, 22, tzinfo=timezone.utc)

        self.assertEqual(
            format_timestamp(timestamp),
            "2026-12-06T10:22:00+00:00",
        )


if __name__ == "__main__":
    unittest.main()
