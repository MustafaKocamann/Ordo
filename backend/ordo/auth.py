"""Who is signed in: checking tokens, the users row, who added what, and local sign-in."""

import hmac
import time
from dataclasses import dataclass
from datetime import datetime, timedelta
from functools import cache
from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel
from sqlalchemy import insert, select, update

from ordo import db, errors, settings

AUDIENCE = "authenticated"
SUPABASE_ALGORITHMS = ["ES256", "RS256"]
REQUIRED_CLAIMS = ["exp", "iss", "aud", "sub", "email"]
# Clocks on Supabase and the server can differ by a few seconds; a fresh token must still pass.
LEEWAY = timedelta(seconds=30)

LOCAL_ISSUER = "ordo-local"
LOCAL_ALGORITHM = "HS256"
# Signs local tokens only. They're accepted in local mode, which refuses to start on Render.
LOCAL_SIGNING_KEY = "ordo local mode only, refused outside local mode"
LOCAL_PASSWORD = "ordo-local"
LOCAL_TOKEN_LIFETIME = timedelta(hours=12)


@dataclass(frozen=True)
class User:
    id: str
    email: str
    name: str | None


AYSE = User(id="local-ayse", email="ayse@ordo.local", name="Ayşe Demir")
SAM = User(id="local-sam", email="sam@ordo.local", name=None)
# Lale belongs to no company after a reset, so the setup screen can be tried locally.
LALE = User(id="local-lale", email="lale@ordo.local", name="Lale Kaya")
LOCAL_ACCOUNTS = (AYSE, SAM, LALE)


# --- Tokens


def local_token(user: User) -> str:
    """A token for local mode, with the same claims as Supabase's."""
    issued = int(time.time())
    claims = {
        "iss": LOCAL_ISSUER,
        "aud": AUDIENCE,
        "role": AUDIENCE,
        "sub": user.id,
        "email": user.email,
        "iat": issued,
        "exp": issued + int(LOCAL_TOKEN_LIFETIME.total_seconds()),
        "user_metadata": {"display_name": user.name},
    }
    return jwt.encode(claims, LOCAL_SIGNING_KEY, algorithm=LOCAL_ALGORITHM)


@cache
def _jwks_client(supabase_url: str) -> jwt.PyJWKClient:
    """One client per project. It caches the key set for five minutes (PyJWT's default), so a
    key Supabase revokes stops passing then. Its per-key cache would keep one until a restart."""
    return jwt.PyJWKClient(f"{supabase_url}/auth/v1/.well-known/jwks.json")


def _local_claims(token: str) -> dict:
    return jwt.decode(
        token,
        LOCAL_SIGNING_KEY,
        algorithms=[LOCAL_ALGORITHM],
        audience=AUDIENCE,
        issuer=LOCAL_ISSUER,
        options={"require": REQUIRED_CLAIMS},
    )


def _supabase_claims(token: str) -> dict:
    # The algorithm is checked before the keys are looked up, so an unsigned or HS256 token
    # (signed with the public key, say) is refused without a trip to Supabase.
    if jwt.get_unverified_header(token).get("alg") not in SUPABASE_ALGORITHMS:
        raise jwt.InvalidAlgorithmError("Only asymmetric signatures are accepted")
    url, _ = settings.supabase()
    key = _jwks_client(url).get_signing_key_from_jwt(token)
    return jwt.decode(
        token,
        key,
        algorithms=SUPABASE_ALGORITHMS,
        audience=AUDIENCE,
        issuer=f"{url}/auth/v1",
        leeway=LEEWAY,
        options={"require": REQUIRED_CLAIMS},
    )


def _display_name(claims: dict) -> str | None:
    metadata = claims.get("user_metadata")
    name = metadata.get("display_name") if isinstance(metadata, dict) else None
    return (name.strip() or None) if isinstance(name, str) else None


def verify(token: str) -> User:
    """The person a token belongs to, or 401 unauthorized if it doesn't pass.

    Local mode accepts only Ordo's own local tokens; otherwise only Supabase's, checked against
    the project's public keys. Keys that can't be fetched are a server error, not a sign-out.
    """
    try:
        claims = _local_claims(token) if settings.is_local() else _supabase_claims(token)
    except jwt.PyJWKClientConnectionError:
        raise
    except jwt.PyJWTError as exc:
        raise errors.unauthorized() from exc
    email = claims["email"]
    if claims.get("role") != AUDIENCE or not isinstance(email, str) or not email.strip():
        raise errors.unauthorized()
    return User(id=claims["sub"], email=email, name=_display_name(claims))


# --- The users row

# Whom this process has written a row for, as last written, so most requests don't write.
_seen: dict[str, User] = {}


def forget_users() -> None:
    """Forget whom this process has seen, for when the users table was emptied (the tests)."""
    _seen.clear()


def _remember(user: User) -> None:
    if _seen.get(user.id) == user:
        return
    now = settings.now().isoformat()
    users = db.users
    # write() makes writes take turns, so two first requests at once can't both insert.
    with db.write() as conn:
        row = conn.execute(select(users.c.email, users.c.name).where(users.c.id == user.id)).first()
        if row is None:
            conn.execute(
                insert(users).values(
                    id=user.id, email=user.email, name=user.name, created_at=now, updated_at=now
                )
            )
        elif (row.email, row.name) != (user.email, user.name):
            conn.execute(
                update(users)
                .where(users.c.id == user.id)
                .values(email=user.email, name=user.name, updated_at=now)
            )
    _seen[user.id] = user


_bearer = HTTPBearer(auto_error=False)


def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> User:
    """The signed-in person, from the Authorization header only, with their users row written."""
    if credentials is None:
        raise errors.unauthorized()
    user = verify(credentials.credentials)
    _remember(user)
    return user


CurrentUser = Annotated[User, Depends(current_user)]


def created(user: User, now: datetime) -> dict[str, str]:
    """The column values for a record this person adds."""
    at = now.isoformat()
    return {"created_at": at, "updated_at": at, "created_by": user.id, "updated_by": user.id}


def changed(user: User, now: datetime) -> dict[str, str]:
    """The column values for a change this person makes."""
    return {"updated_at": now.isoformat(), "updated_by": user.id}


def health_auth() -> dict[str, str]:
    """How the browser signs in, for /api/health."""
    if settings.is_local():
        return {"mode": "local"}
    url, key = settings.supabase()
    return {"mode": "supabase", "url": url, "key": key}


# --- Local sign-in

router = APIRouter(prefix="/api")


class LocalSignIn(BaseModel):
    email: str = ""
    password: str = ""


def _local_account(email: str, password: str) -> User | None:
    wanted = email.strip().lower()
    account = next((a for a in LOCAL_ACCOUNTS if a.email == wanted), None)
    password_ok = hmac.compare_digest(password.encode(), LOCAL_PASSWORD.encode())
    return account if account and password_ok else None


@router.post("/local/sign-in")
def local_sign_in(body: LocalSignIn):
    if not settings.is_local():
        raise HTTPException(status_code=404)
    account = _local_account(body.email, body.password)
    if account is None:
        raise errors.wrong_password()
    return {
        "access_token": local_token(account),
        "user": {"id": account.id, "email": account.email, "name": account.name},
    }
