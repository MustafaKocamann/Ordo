"""Signing in: local accounts, Supabase tokens, and the users row. Never reaches Supabase."""

import http.client
import time
import urllib.request
import uuid
from datetime import datetime

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jwt.algorithms import ECAlgorithm, RSAAlgorithm
from sqlalchemy import delete, select, update

from ordo import auth, db, errors

PUBLISHABLE_KEY = "sb_publishable_" + "k" * 32
KID = "ordo-test-key"
P256_KEY = ec.generate_private_key(ec.SECP256R1())
OTHER_P256_KEY = ec.generate_private_key(ec.SECP256R1())
RSA_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
RSA_KID = "ordo-test-rsa-key"


def _jwk(public_key, alg: str, kid: str) -> dict:
    algorithm = ECAlgorithm if alg == "ES256" else RSAAlgorithm
    jwk = algorithm.to_jwk(public_key, as_dict=True)
    return {**jwk, "kid": kid, "alg": alg, "use": "sig"}


JWKS = {
    "keys": [
        _jwk(P256_KEY.public_key(), "ES256", KID),
        _jwk(RSA_KEY.public_key(), "RS256", RSA_KID),
    ]
}


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """PyJWT fetches the keys with an opener, not urlopen, so both layers under it refuse."""

    def refuse(*args, **kwargs):
        raise AssertionError("A test tried to reach the network")

    monkeypatch.setattr(urllib.request.OpenerDirector, "open", refuse)
    monkeypatch.setattr(http.client.HTTPConnection, "connect", refuse)


@pytest.fixture
def outside_local_mode(monkeypatch):
    """The settings as Render sees them, with a project URL of this test's own, so no cached
    keys carry over. Gives the URL."""
    url = f"https://ordo-test-{uuid.uuid4().hex[:8]}.supabase.invalid"
    monkeypatch.setenv("ORDO_ENV", "")
    monkeypatch.delenv("ORDO_LOCAL", raising=False)
    monkeypatch.delenv("RENDER", raising=False)
    monkeypatch.setenv("SUPABASE_URL", url + "/")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", PUBLISHABLE_KEY)
    return url


@pytest.fixture
def supabase_mode(outside_local_mode, monkeypatch):
    """Outside local mode, with a JWKS endpoint that answers from memory. Gives the project URL
    and the list of JWKS fetches."""
    url = outside_local_mode
    fetches: list[str] = []

    def fetch(self):
        fetches.append(self.uri)
        return JWKS

    monkeypatch.setattr(jwt.PyJWKClient, "fetch_data", fetch)
    return url, fetches


def supabase_claims(url: str, **changes) -> dict:
    now = int(time.time())
    claims = {
        "iss": f"{url}/auth/v1",
        "aud": "authenticated",
        "role": "authenticated",
        "sub": "5b1f0c2e-0000-4000-8000-000000000001",
        "email": "cem@example.com",
        "iat": now,
        "exp": now + 3600,
        "user_metadata": {"display_name": "  Cem Yılmaz  "},
    }
    claims.update(changes)
    return {k: v for k, v in claims.items() if v is not None}


def es256(claims: dict, key=P256_KEY, kid: str = KID) -> str:
    return jwt.encode(claims, key, algorithm="ES256", headers={"kid": kid})


def assert_unauthorized(token: str) -> None:
    with pytest.raises(errors.ApiError) as caught:
        auth.verify(token)
    assert (caught.value.status, caught.value.code) == (401, "unauthorized")
    assert caught.value.message == "Sign in to continue."


@pytest.fixture
def app_client():
    """auth.router and one signed-in route on a small app, on an empty users table."""
    db.metadata.create_all(db.engine())
    with db.write() as conn:
        conn.execute(delete(db.users))
    auth.forget_users()
    app = FastAPI()
    errors.install(app)
    app.include_router(auth.router)

    @app.get("/api/me")
    def me(user: auth.CurrentUser):
        return {"id": user.id, "email": user.email, "name": user.name}

    with TestClient(app) as c:
        yield c


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def sign_in(c: TestClient, email: str, password: str):
    return c.post("/api/local/sign-in", json={"email": email, "password": password})


# --- Local sign-in


def test_local_sign_in_gives_a_token_that_passes(app_client):
    r = sign_in(app_client, "ayse@ordo.local", "ordo-local")
    assert r.status_code == 200, r.text
    body = r.json()
    ayse = {"id": auth.AYSE.id, "email": "ayse@ordo.local", "name": "Ayşe Demir"}
    assert body["user"] == ayse
    assert auth.verify(body["access_token"]) == auth.AYSE
    me = app_client.get("/api/me", headers=bearer(body["access_token"]))
    assert me.status_code == 200 and me.json() == ayse


def test_local_sign_in_ignores_case_and_spaces_in_the_email(app_client):
    r = sign_in(app_client, "  Sam@Ordo.Local ", "ordo-local")
    assert r.status_code == 200, r.text
    assert r.json()["user"] == {"id": auth.SAM.id, "email": "sam@ordo.local", "name": None}


def test_local_token_lasts_twelve_hours():
    claims = jwt.decode(auth.local_token(auth.SAM), options={"verify_signature": False})
    assert claims["exp"] - claims["iat"] == 12 * 3600
    assert claims["aud"] == claims["role"] == "authenticated"
    assert (claims["sub"], claims["email"]) == (auth.SAM.id, "sam@ordo.local")


@pytest.mark.parametrize(
    "email, password",
    [
        ("ayse@ordo.local", "wrong"),
        ("ayse@ordo.local", ""),
        ("nobody@ordo.local", "ordo-local"),
        ("", ""),
    ],
)
def test_a_wrong_local_pair_is_wrong_password(app_client, email, password):
    r = sign_in(app_client, email, password)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "wrong_password"
    assert r.json()["error"]["message"] == "Wrong email or password."


def test_local_sign_in_is_404_outside_local_mode(app_client, supabase_mode):
    r = sign_in(app_client, "ayse@ordo.local", "ordo-local")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"


@pytest.mark.parametrize(
    "headers",
    [{}, {"Authorization": "Basic abc"}, {"Authorization": "Bearer "}, bearer("not-a-token")],
)
def test_a_missing_or_bad_header_is_unauthorized(app_client, headers):
    r = app_client.get("/api/me", headers=headers)
    assert r.status_code == 401
    assert r.json()["error"] == {
        "code": "unauthorized",
        "message": "Sign in to continue.",
        "fields": {},
    }


def test_the_token_is_read_from_the_header_only(app_client):
    token = auth.local_token(auth.AYSE)
    assert app_client.get(f"/api/me?access_token={token}").status_code == 401
    assert app_client.get("/api/me", headers={"Cookie": f"access_token={token}"}).status_code == 401


def test_a_local_token_signed_with_another_secret_is_refused():
    claims = jwt.decode(auth.local_token(auth.AYSE), options={"verify_signature": False})
    assert_unauthorized(jwt.encode(claims, "another-secret-" + "x" * 32, algorithm="HS256"))


def test_an_expired_local_token_is_refused(monkeypatch):
    real_time = time.time
    monkeypatch.setattr(time, "time", lambda: real_time() - 13 * 3600)
    token = auth.local_token(auth.AYSE)
    monkeypatch.setattr(time, "time", real_time)
    assert_unauthorized(token)


def test_local_tokens_are_refused_outside_local_mode(supabase_mode):
    assert_unauthorized(auth.local_token(auth.AYSE))


# --- Supabase tokens


def test_a_good_supabase_token_passes_and_the_keys_are_fetched_once(supabase_mode):
    url, fetches = supabase_mode
    user = auth.verify(es256(supabase_claims(url)))
    assert user == auth.User(
        id="5b1f0c2e-0000-4000-8000-000000000001", email="cem@example.com", name="Cem Yılmaz"
    )
    auth.verify(es256(supabase_claims(url, sub="another-user")))
    assert fetches == [f"{url}/auth/v1/.well-known/jwks.json"]


def test_an_rs256_supabase_token_passes(supabase_mode):
    url, _ = supabase_mode
    token = jwt.encode(supabase_claims(url), RSA_KEY, algorithm="RS256", headers={"kid": RSA_KID})
    assert auth.verify(token).email == "cem@example.com"


def _bad_tokens(url: str) -> dict[str, str]:
    past = int(time.time()) - 3600
    return {
        "expired": es256(supabase_claims(url, iat=past - 3600, exp=past)),
        "no exp": es256(supabase_claims(url, exp=None)),
        "wrong aud": es256(supabase_claims(url, aud="anon")),
        "wrong iss": es256(supabase_claims(url, iss="https://other.supabase.co/auth/v1")),
        "role anon": es256(supabase_claims(url, role="anon")),
        "no role": es256(supabase_claims(url, role=None)),
        "no sub": es256(supabase_claims(url, sub=None)),
        "no email": es256(supabase_claims(url, email=None)),
        "blank email": es256(supabase_claims(url, email=" ")),
        "alg none": jwt.encode(supabase_claims(url), "", algorithm="none"),
        "HS256 with the publishable key": jwt.encode(
            supabase_claims(url), PUBLISHABLE_KEY, algorithm="HS256", headers={"kid": KID}
        ),
        "another key, same kid": es256(supabase_claims(url), key=OTHER_P256_KEY),
        "another key, unknown kid": es256(supabase_claims(url), key=OTHER_P256_KEY, kid="nope"),
        "garbage": "not.a.token",
    }


@pytest.mark.parametrize("case", list(_bad_tokens("https://x")))
def test_a_bad_supabase_token_is_unauthorized(supabase_mode, case):
    url, _ = supabase_mode
    assert_unauthorized(_bad_tokens(url)[case])


def test_a_key_dropped_from_the_jwks_stops_passing_once_the_set_expires(supabase_mode, monkeypatch):
    url, fetches = supabase_mode
    token = es256(supabase_claims(url))
    assert auth.verify(token).email == "cem@example.com"

    rotated = {"keys": [k for k in JWKS["keys"] if k["kid"] != KID]}
    monkeypatch.setattr(jwt.PyJWKClient, "fetch_data", lambda self: rotated)
    assert auth.verify(token).email == "cem@example.com"  # the set is still cached

    started = time.monotonic()
    monkeypatch.setattr(time, "monotonic", lambda: started + 301)
    assert_unauthorized(token)
    assert fetches == [f"{url}/auth/v1/.well-known/jwks.json"]


def test_an_unstubbed_jwks_fetch_fails_loudly(outside_local_mode):
    with pytest.raises(AssertionError, match="tried to reach the network"):
        auth.verify(es256(supabase_claims(outside_local_mode)))


def test_keys_that_cannot_be_fetched_are_a_server_error_not_a_sign_out(supabase_mode, monkeypatch):
    def unreachable(self):
        raise jwt.PyJWKClientConnectionError("Supabase is down")

    monkeypatch.setattr(jwt.PyJWKClient, "fetch_data", unreachable)
    url, _ = supabase_mode
    with pytest.raises(jwt.PyJWKClientConnectionError):
        auth.verify(es256(supabase_claims(url)))


@pytest.mark.parametrize(
    "metadata, name",
    [
        ({"display_name": "  Cem Yılmaz  "}, "Cem Yılmaz"),
        ({"display_name": "   "}, None),
        ({"display_name": ""}, None),
        ({"display_name": 42}, None),
        ({}, None),
        (None, None),
    ],
)
def test_the_name_is_the_trimmed_display_name(supabase_mode, metadata, name):
    url, _ = supabase_mode
    assert auth.verify(es256(supabase_claims(url, user_metadata=metadata))).name == name


# --- The users row


def _users_rows() -> list[tuple]:
    with db.engine().connect() as conn:
        return [
            tuple(r) for r in conn.execute(select(db.users.c.id, db.users.c.email, db.users.c.name))
        ]


def test_a_persons_row_is_written_once_and_again_when_they_change(app_client):
    ayse = bearer(auth.local_token(auth.AYSE))
    assert app_client.get("/api/me", headers=ayse).status_code == 200
    assert _users_rows() == [(auth.AYSE.id, "ayse@ordo.local", "Ayşe Demir")]

    # A second request from the same person doesn't write the row again.
    with db.write() as conn:
        conn.execute(update(db.users).values(name="Changed elsewhere"))
    assert app_client.get("/api/me", headers=ayse).status_code == 200
    assert _users_rows() == [(auth.AYSE.id, "ayse@ordo.local", "Changed elsewhere")]

    renamed = auth.User(id=auth.AYSE.id, email="ayse@ordo.local", name="Ayşe Kaya")
    assert app_client.get("/api/me", headers=bearer(auth.local_token(renamed))).status_code == 200
    assert _users_rows() == [(auth.AYSE.id, "ayse@ordo.local", "Ayşe Kaya")]

    moved = auth.User(id=auth.AYSE.id, email="ayse@example.com", name="Ayşe Kaya")
    assert app_client.get("/api/me", headers=bearer(auth.local_token(moved))).status_code == 200
    assert _users_rows() == [(auth.AYSE.id, "ayse@example.com", "Ayşe Kaya")]


def test_the_row_keeps_when_it_was_first_written(app_client):
    app_client.get("/api/me", headers=bearer(auth.local_token(auth.SAM)))
    with db.write() as conn:
        conn.execute(update(db.users).values(created_at="2026-01-01T09:00:00"))
    renamed = auth.User(id=auth.SAM.id, email="sam@ordo.local", name="Sam Öztürk")
    app_client.get("/api/me", headers=bearer(auth.local_token(renamed)))
    with db.engine().connect() as conn:
        row = conn.execute(select(db.users)).one()
    assert row.created_at == "2026-01-01T09:00:00"
    assert row.updated_at > row.created_at


def test_created_and_changed_give_the_column_values():
    now = datetime(2026, 11, 18, 14, 30, 5)
    assert auth.created(auth.SAM, now) == {
        "created_at": "2026-11-18T14:30:05",
        "updated_at": "2026-11-18T14:30:05",
        "created_by": auth.SAM.id,
        "updated_by": auth.SAM.id,
    }
    assert auth.changed(auth.SAM, now) == {
        "updated_at": "2026-11-18T14:30:05",
        "updated_by": auth.SAM.id,
    }


# --- Health and the test fixtures


def test_health_auth_names_the_sign_in_mode(supabase_mode, monkeypatch):
    url, fetches = supabase_mode
    assert auth.health_auth() == {"mode": "supabase", "url": url, "key": PUBLISHABLE_KEY}
    assert fetches == []
    monkeypatch.setenv("ORDO_ENV", "test")
    assert auth.health_auth() == {"mode": "local"}


def _token_of(c: TestClient) -> str:
    scheme, _, token = c.headers["Authorization"].partition(" ")
    assert scheme == "Bearer"
    return token


def test_the_client_fixture_is_ayse_and_as_user_switches(client, as_user):
    assert auth.verify(_token_of(client)) == auth.AYSE
    assert as_user(client, auth.SAM.id) is client
    assert auth.verify(_token_of(client)) == auth.SAM


def test_the_anon_client_sends_no_token_and_leaves_client_signed_in(client, anon_client):
    assert "Authorization" not in anon_client.headers
    assert auth.verify(_token_of(client)) == auth.AYSE
