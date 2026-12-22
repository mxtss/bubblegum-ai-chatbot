from collections import defaultdict, deque
from threading import Lock
from time import monotonic


class SlidingWindowRateLimiter:
    def __init__(self):
        self._requests = defaultdict(deque)
        self._lock = Lock()

    def allow(self, key, limit, window_seconds):
        now = monotonic()
        cutoff = now - window_seconds

        with self._lock:
            request_times = self._requests[key]
            while request_times and request_times[0] <= cutoff:
                request_times.popleft()

            if len(request_times) >= limit:
                return False

            request_times.append(now)
            return True


chat_rate_limiter = SlidingWindowRateLimiter()
