"""Bounded synchronous execution, scoped exclusively to question generation.

OS DNS resolution cannot be interrupted reliably. A cancelled resolver retains
its permit until the OS call actually finishes. There is no waiting queue: at
most four generation calls and four DNS workers exist per application process.
Saturation fails closed rather than creating more workers or waiting for DNS.
"""

import asyncio
import socket
import threading


MAX_GENERATIONS = 4
MAX_DNS_RESOLVERS = 4


class GenerationCapacityUnavailable(Exception):
    def __init__(self):
        super().__init__("Question generation is temporarily unavailable.")


_generation_slots = threading.BoundedSemaphore(MAX_GENERATIONS)
_resolver_slots = threading.BoundedSemaphore(MAX_DNS_RESOLVERS)


async def _getaddrinfo(host, port, *, family=0, type=0, proto=0, flags=0):
    """Resolve without asyncio's shutdown-joined default executor.

    Only this generation loop uses this resolver. Workers hold no prompt or
    credentials and can only resolve a hostname, never continue provider work.
    Daemon workers are not joined at process exit if the OS resolver is stuck.
    Normal completion releases capacity; cancellation alone must not do so.
    """
    if not _resolver_slots.acquire(blocking=False):
        raise socket.gaierror(socket.EAI_AGAIN, "Generation resolver unavailable.")
    loop = asyncio.get_running_loop()
    future = loop.create_future()

    def deliver(result, error):
        if not future.done():
            if error is None:
                future.set_result(result)
            else:
                future.set_exception(error)

    def resolve():
        result, error = None, None
        try:
            try:
                result = socket.getaddrinfo(
                    host, port, family=family, type=type, proto=proto, flags=flags,
                )
            except Exception as exc:
                error = exc
            # The caller may already have cancelled and closed its private loop.
            # No completion callback can restart cancelled network work.
            try:
                loop.call_soon_threadsafe(deliver, result, error)
            except RuntimeError:
                pass  # Closed loop: discard the late DNS result.
        finally:
            _resolver_slots.release()

    worker = threading.Thread(
        target=resolve, name="question-generation-dns", daemon=True,
    )
    try:
        worker.start()
    except Exception as exc:
        _resolver_slots.release()
        # Only the known OS thread-creation failure is capacity exhaustion.
        # Do not hide invalid thread state or other programming errors, and do
        # not turn capacity exhaustion into another provider/DNS attempt.
        if isinstance(exc, RuntimeError) and str(exc) == "can't start new thread":
            raise GenerationCapacityUnavailable() from None
        raise
    return await future


def _generation_loop():
    loop = asyncio.new_event_loop()
    # Instance-local override: do not change policies, socket.getaddrinfo, or
    # executors used by legacy Gemini, Essay grading, or other application code.
    loop.getaddrinfo = _getaddrinfo
    return loop


def run_generation_sync(generate, request):
    """Run the existing cancellable coordinator with immediate bounded admission.

    Runner cancels/cleans up network coroutines before returning. Its executor
    shutdown cannot wait on DNS because DNS never enters that executor. There
    is no persistent event loop, generation worker thread, or background queue.
    """
    if not _generation_slots.acquire(blocking=False):
        raise GenerationCapacityUnavailable()
    try:
        with asyncio.Runner(loop_factory=_generation_loop) as runner:
            return runner.run(generate(request))
    finally:
        _generation_slots.release()
