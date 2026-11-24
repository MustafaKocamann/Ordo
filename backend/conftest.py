"""Fail the run when any test takes a second or more.

A test's time is its setup, call and teardown added together, because a slow fixture slows the
test as much as slow code does. It sits above backend/tests/ so it applies to every test there.
"""

from collections import defaultdict

import pytest

LIMIT_SECONDS = 1.0

_seconds_by_test: defaultdict[str, float] = defaultdict(float)


def pytest_runtest_logreport(report: pytest.TestReport) -> None:
    _seconds_by_test[report.nodeid] += report.duration


def _slow_tests() -> list[tuple[str, float]]:
    slow = [(node, s) for node, s in _seconds_by_test.items() if s >= LIMIT_SECONDS]
    return sorted(slow, key=lambda item: item[1], reverse=True)


def pytest_terminal_summary(terminalreporter: pytest.TerminalReporter) -> None:
    slow = _slow_tests()
    if not slow:
        return
    terminalreporter.section("tests at 1 s or more", red=True)
    for node, seconds in slow:
        terminalreporter.write_line(f"{seconds:6.2f} s  {node}  (setup + call + teardown)")


def pytest_sessionfinish(session: pytest.Session) -> None:
    if _slow_tests() and session.exitstatus == pytest.ExitCode.OK:
        session.exitstatus = pytest.ExitCode.TESTS_FAILED
