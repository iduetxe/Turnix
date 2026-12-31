"""`GET /api/v1/me` through the real app and the local `db-test` PostgreSQL.

router -> get_current_user -> service -> repository -> PostgreSQL. Only the token
verifier is fake (no Firebase); the session is the test's rolled-back one.
"""

import json
from collections.abc import AsyncIterator, Iterator
from pathlib import Path

import httpx
import pytest
from sqlalchemy.orm import Session

from tests.factories import ANA_TOKEN, ANA_UID, UNKNOWN_TOKEN, FakeTokenVerifier
from turnix_back.core.database import get_session
from turnix_back.core.security import get_token_verifier
from turnix_back.main import create_app
from turnix_back.users._models import User

pytestmark = pytest.mark.integration

# back/tests/integration/users/test_router.py -> parents[4] is the repo root
ME_EXAMPLE = Path(__file__).resolve().parents[4] / "docs/contracts/examples/me-response.json"
ANA = {"Authorization": f"Bearer {ANA_TOKEN}"}


@pytest.fixture
async def client(db_session: Session) -> AsyncIterator[httpx.AsyncClient]:
    app = create_app()

    def test_session() -> Iterator[Session]:
        yield db_session

    app.dependency_overrides[get_session] = test_session
    app.dependency_overrides[get_token_verifier] = FakeTokenVerifier
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client


def _add_ana(session: Session, *, is_active: bool = True, is_super_admin: bool = True) -> User:
    user = User(
        firebase_uid=ANA_UID,
        email="ana.perez@example.com",
        name="Ana Pérez Ficticia",
        is_active=is_active,
        is_super_admin=is_super_admin,
    )
    session.add(user)
    session.flush()
    return user


async def test_super_admin_gets_contract_example(
    client: httpx.AsyncClient, db_session: Session
) -> None:
    _add_ana(db_session)

    response = await client.get("/api/v1/me", headers=ANA)

    assert response.status_code == 200
    assert response.json() == json.loads(ME_EXAMPLE.read_text(encoding="utf-8"))


async def test_firebase_user_missing_in_database_is_403(
    client: httpx.AsyncClient, db_session: Session
) -> None:
    _add_ana(db_session)

    response = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {UNKNOWN_TOKEN}"})

    assert response.status_code == 403


async def test_deactivated_user_is_403(client: httpx.AsyncClient, db_session: Session) -> None:
    _add_ana(db_session, is_active=False)

    response = await client.get("/api/v1/me", headers=ANA)

    assert response.status_code == 403


async def test_deactivation_takes_effect_with_the_same_token(
    client: httpx.AsyncClient, db_session: Session
) -> None:
    user = _add_ana(db_session)
    before = await client.get("/api/v1/me", headers=ANA)

    user.is_active = False
    db_session.flush()
    after = await client.get("/api/v1/me", headers=ANA)

    assert (before.status_code, after.status_code) == (200, 403)


async def test_without_token_is_401(client: httpx.AsyncClient, db_session: Session) -> None:
    _add_ana(db_session)

    response = await client.get("/api/v1/me")

    assert (response.status_code, response.headers["www-authenticate"]) == (401, "Bearer")


async def test_invalid_token_is_401(client: httpx.AsyncClient, db_session: Session) -> None:
    _add_ana(db_session)

    response = await client.get("/api/v1/me", headers={"Authorization": "Bearer no-es-un-jwt"})

    assert response.status_code == 401


@pytest.mark.parametrize("path", ["/health", "/api/v1/ping"])
async def test_public_endpoints_answer_without_token(client: httpx.AsyncClient, path: str) -> None:
    response = await client.get(path)

    assert response.status_code == 200
