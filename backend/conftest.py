"""Warn about tests that take a second or more, and fail the run when one takes five.

A test's time is its setup, call and teardown added together, because a slow fixture slows the
test as much as slow code does. A test should take under a second; one that takes longer is named
in a warning, and only one past five seconds fails the run, as a hang rather than a busy machine.
It sits above backend/tests/ so it applies to every test there.
"""

from collections import defaultdict

import pytest

SLOW_SECONDS = 1.0
LIMIT_SECONDS = 5.0

_seconds_by_test: defaultdict[str, float] = defaultdict(float)


def pytest_runtest_logreport(report: pytest.TestReport) -> None:
    _seconds_by_test[report.nodeid] += report.duration


def _tests_at(seconds: float) -> list[tuple[str, float]]:
    found = [(node, s) for node, s in _seconds_by_test.items() if s >= seconds]
    return sorted(found, key=lambda item: item[1], reverse=True)


def pytest_terminal_summary(terminalreporter: pytest.TerminalReporter) -> None:
    slow = _tests_at(SLOW_SECONDS)
    if not slow:
        return
    over = _tests_at(LIMIT_SECONDS)
    if over:
        terminalreporter.section("tests at 5 s or more: the run fails", red=True)
    else:
        terminalreporter.section("slow tests at 1 s or more (a warning)", yellow=True)
    for node, seconds in slow:
        terminalreporter.write_line(f"{seconds:6.2f} s  {node}  (setup + call + teardown)")


def pytest_sessionfinish(session: pytest.Session) -> None:
    if _tests_at(LIMIT_SECONDS) and session.exitstatus == pytest.ExitCode.OK:
        session.exitstatus = pytest.ExitCode.TESTS_FAILED
