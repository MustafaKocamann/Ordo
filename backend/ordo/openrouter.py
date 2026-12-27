"""The one request to OpenRouter, shared by Copilot and the import. Each caller turns a failure's
reason into its own message."""

import json
import urllib.error
import urllib.request
from typing import Literal

from ordo import settings

Reason = Literal["key_refused", "no_credit", "limit", "unreachable"]


class ModelFailure(Exception):
    """OpenRouter didn't answer with a reply. Holds only the reason: never the request, its
    headers or the key."""

    def __init__(self, reason: Reason):
        super().__init__(reason)
        self.reason: Reason = reason


def reason_for(status: int) -> Reason:
    if status in (401, 403):
        return "key_refused"
    if status == 402:
        return "no_credit"
    if status == 429:
        return "limit"
    return "unreachable"


def send(config: settings.OpenRouter, body: dict, timeout: float) -> dict:
    """POST the body to chat/completions and return the reply. Every failure is a ModelFailure,
    raised from None, so neither the request, its headers nor the key can reach a response or a
    log line."""
    request = urllib.request.Request(
        f"{config.base_url}/chat/completions",
        data=json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {config.key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            reply = json.loads(response.read())
    except urllib.error.HTTPError as exc:
        raise ModelFailure(reason_for(exc.code)) from None
    except (OSError, ValueError):
        # URLError, a refused connection and a timeout are OSErrors; a body that isn't JSON is a
        # ValueError.
        raise ModelFailure("unreachable") from None
    if not isinstance(reply, dict):
        raise ModelFailure("unreachable")
    return reply
