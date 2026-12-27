"""The one client for OpenRouter, which Copilot and the import share. Every failure becomes one of
four reasons, and the key is in none of them. The requests go to the fake OpenRouter that
Copilot's tests use, on 127.0.0.1."""

import json

import pytest
from test_copilot import ANSWER, KEY, FakeOpenRouter

from ordo import openrouter, settings


@pytest.fixture
def fake():
    server = FakeOpenRouter()
    yield server
    server.close()


def config(fake: FakeOpenRouter) -> settings.OpenRouter:
    return settings.OpenRouter(key=KEY, model="some/model", base_url=fake.url)


def test_send_posts_the_body_to_chat_completions_with_the_key(fake):
    assert openrouter.send(config(fake), {"model": "some/model"}, timeout=5) == ANSWER
    request = fake.requests[0]
    assert request["path"] == "/api/v1/chat/completions"
    assert request["auth"] == f"Bearer {KEY}"
    assert request["body"] == {"model": "some/model"}


def _status(code: int):
    def set_up(fake: FakeOpenRouter) -> None:
        fake.status = code
        fake.body = json.dumps({"error": {"code": code, "message": f"{KEY} upstream"}}).encode()

    return set_up


def _body(body: bytes):
    def set_up(fake: FakeOpenRouter) -> None:
        fake.body = body

    return set_up


def _slow(fake: FakeOpenRouter) -> None:
    fake.delay = 1.0


def _hang_up(fake: FakeOpenRouter) -> None:
    fake.hang_up = True


CASES = [
    ("401", _status(401), "key_refused"),
    ("403", _status(403), "key_refused"),
    ("402", _status(402), "no_credit"),
    ("429", _status(429), "limit"),
    ("500", _status(500), "unreachable"),
    ("400", _status(400), "unreachable"),
    ("not JSON", _body(b"<html>Bad gateway</html>"), "unreachable"),
    ("JSON that isn't an object", _body(b"[1, 2]"), "unreachable"),
    ("timeout", _slow, "unreachable"),
    ("hang up", _hang_up, "unreachable"),
]


@pytest.mark.parametrize(("case", "set_up", "reason"), CASES, ids=[c[0] for c in CASES])
def test_every_failure_is_one_of_four_reasons_without_the_key(fake, case, set_up, reason):
    set_up(fake)
    with pytest.raises(openrouter.ModelFailure) as failure:
        openrouter.send(config(fake), {}, timeout=0.3)
    assert failure.value.reason == reason
    # No chained exception, which would carry the request and its headers into a traceback.
    assert failure.value.__cause__ is None
    assert failure.value.__context__ is None or failure.value.__suppress_context__
    assert KEY not in str(failure.value)
    assert KEY not in repr(failure.value)


@pytest.mark.parametrize(
    ("status", "reason"),
    [
        (401, "key_refused"),
        (403, "key_refused"),
        (402, "no_credit"),
        (429, "limit"),
        (500, "unreachable"),
    ],
)
def test_a_status_gives_its_reason(status, reason):
    assert openrouter.reason_for(status) == reason
