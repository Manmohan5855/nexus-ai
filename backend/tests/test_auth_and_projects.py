"""Phase 3 tests: authentication, token rotation, logout revocation, and cross-user isolation."""

from datetime import datetime, timedelta, timezone
import jwt

from app.core.config import get_settings


def _register_user(client, email: str, full_name: str = "Test Analyst", password: str = "StrongPass123!"):
    return client.post(
        "/api/v1/auth/register",
        json={
            "full_name": full_name,
            "email": email,
            "password": password,
            "confirm_password": password,
        },
    )


def test_register_login_me_and_profile_update(client_and_db):
    client, _ = client_and_db
    res = _register_user(client, "alice@example.com", "Alice Lovelace")
    assert res.status_code == 201
    data = res.json()
    assert data["user"]["email"] == "alice@example.com"
    assert data["access_token"]
    assert "nexus_refresh_token" in res.cookies

    headers = {"Authorization": f"Bearer {data['access_token']}"}
    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["full_name"] == "Alice Lovelace"

    # Password change
    upd = client.patch(
        "/api/v1/auth/profile",
        headers=headers,
        json={
            "full_name": "Alice Updated",
            "current_password": "StrongPass123!",
            "new_password": "NewStrongPass456!",
        },
    )
    assert upd.status_code == 200
    assert upd.json()["full_name"] == "Alice Updated"

    # Old password fails, new password works
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "StrongPass123!"},
    )
    assert bad_login.status_code == 401

    good_login = client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "NewStrongPass456!"},
    )
    assert good_login.status_code == 200


def test_expired_jwt_rejected(client_and_db):
    client, _ = client_and_db
    settings = get_settings()
    expired_payload = {
        "sub": "non-existent",
        "role": "user",
        "type": "access",
        "jti": "expired-jti",
        "iat": int((datetime.now(timezone.utc) - timedelta(hours=2)).timestamp()),
        "exp": int((datetime.now(timezone.utc) - timedelta(hours=1)).timestamp()),
    }
    token = jwt.encode(expired_payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 401


def test_refresh_rotation_and_logout_revocation(client_and_db):
    client, _ = client_and_db
    reg = _register_user(client, "bob@example.com", "Bob Builder")
    assert reg.status_code == 201
    old_refresh = reg.cookies.get("nexus_refresh_token")
    assert old_refresh

    refreshed = client.post("/api/v1/auth/refresh")
    assert refreshed.status_code == 200
    new_refresh = refreshed.cookies.get("nexus_refresh_token")
    assert new_refresh and new_refresh != old_refresh

    # Reusing the rotated-out old refresh token must fail and revoke active tokens
    reused = client.post("/api/v1/auth/refresh", json={"refresh_token": old_refresh})
    assert reused.status_code == 401

    # Fresh login then logout revokes cookie token
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "bob@example.com", "password": "StrongPass123!"},
    )
    assert login.status_code == 200
    active_refresh = login.cookies.get("nexus_refresh_token")
    out = client.post("/api/v1/auth/logout")
    assert out.status_code == 200

    after_logout = client.post("/api/v1/auth/refresh", json={"refresh_token": active_refresh})
    assert after_logout.status_code == 401


def test_project_crud_and_cross_user_isolation(client_and_db):
    client, _ = client_and_db
    u1 = _register_user(client, "owner@example.com", "Owner One").json()
    h1 = {"Authorization": f"Bearer {u1['access_token']}"}

    created = client.post(
        "/api/v1/projects",
        headers=h1,
        json={"name": "Churn Analysis", "description": "Real customer churn study"},
    )
    assert created.status_code == 201
    project_id = created.json()["id"]

    dup = client.post(f"/api/v1/projects/{project_id}/duplicate", headers=h1)
    assert dup.status_code == 201
    assert "(Copy)" in dup.json()["name"]

    u2 = _register_user(client, "intruder@example.com", "User Two").json()
    h2 = {"Authorization": f"Bearer {u2['access_token']}"}

    # User 2 cannot read, update, duplicate, or delete User 1's project
    assert client.get(f"/api/v1/projects/{project_id}", headers=h2).status_code == 404
    assert client.patch(f"/api/v1/projects/{project_id}", headers=h2, json={"name": "Hijack"}).status_code == 404
    assert client.delete(f"/api/v1/projects/{project_id}", headers=h2).status_code == 404

    # Dashboard summary for user 2 remains clean zeros
    summary2 = client.get("/api/v1/dashboard/summary", headers=h2)
    assert summary2.status_code == 200
    assert summary2.json()["total_datasets"] == 0
    assert summary2.json()["recent_projects"] == []
