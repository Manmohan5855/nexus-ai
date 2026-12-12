"""Authentication API endpoints with Argon2id and rotating HTTP-only refresh tokens."""

from datetime import datetime, timezone
from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
import jwt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.deps import get_current_user
from app.core.limiter import limiter
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.database.session import get_db
from app.models.entities import RefreshToken, User, UserSetting
from app.schemas.auth import (
    AuthTokenResponse,
    LoginRequest,
    ProfileUpdateRequest,
    RefreshRequest,
    RegisterRequest,
    SessionResponse,
    UserResponse,
)
from app.services.activity_service import log_activity

router = APIRouter(prefix="/auth", tags=["Authentication"])
REFRESH_COOKIE_NAME = "nexus_refresh_token"


def _set_refresh_cookie(response: Response, raw_token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 3600,
        path="/api/v1/auth",
    )


def _issue_session_tokens(
    db: Session, user: User, request: Request, response: Response
) -> AuthTokenResponse:
    settings = get_settings()
    access_token = create_access_token(user.id, user.role)
    refresh_token, jti, expires_at = create_refresh_token(user.id)

    db_refresh = RefreshToken(
        user_id=user.id,
        token_hash=hash_token(refresh_token),
        jti=jti,
        expires_at=expires_at,
        user_agent=(request.headers.get("user-agent") or "")[:250] or None,
        ip_address=request.client.host if request.client else None,
    )
    db.add(db_refresh)
    db.commit()

    _set_refresh_cookie(response, refresh_token)
    return AuthTokenResponse(
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserResponse.model_validate(user),
    )


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    normalized_email = payload.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    user = User(
        full_name=payload.full_name.strip(),
        email=normalized_email,
        hashed_password=hash_password(payload.password),
        role="user",
    )
    db.add(user)
    db.flush()

    db.add(UserSetting(user_id=user.id))
    log_activity(
        db,
        user_id=user.id,
        action="user_registered",
        resource_type="user",
        resource_id=user.id,
    )
    db.commit()
    db.refresh(user)

    return _issue_session_tokens(db, user, request, response)


@router.post("/login", response_model=AuthTokenResponse)
@limiter.limit("15/minute")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    normalized_email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == normalized_email))
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email address or password.",
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled.")

    log_activity(
        db,
        user_id=user.id,
        action="user_logged_in",
        resource_type="user",
        resource_id=user.id,
    )
    return _issue_session_tokens(db, user, request, response)


@router.post("/refresh", response_model=AuthTokenResponse)
def refresh_session(
    request: Request,
    response: Response,
    body: RefreshRequest | None = None,
    nexus_refresh_token: str | None = Cookie(default=None),
    db: Session = Depends(get_db),
):
    raw_token = (body.refresh_token if body and body.refresh_token else None) or nexus_refresh_token
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token missing.",
        )

    try:
        payload = decode_token(raw_token, expected_type="refresh")
        user_id = payload.get("sub")
        jti = payload.get("jti")
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired.")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token.")

    token_row = db.scalar(
        select(RefreshToken).where(
            RefreshToken.token_hash == hash_token(raw_token),
            RefreshToken.jti == jti,
        )
    )
    if not token_row:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh session not found.")

    now = datetime.now(timezone.utc)
    if token_row.revoked_at is not None:
        # Token reuse detected: revoke all active sessions for this user
        active_tokens = db.scalars(
            select(RefreshToken).where(
                RefreshToken.user_id == token_row.user_id,
                RefreshToken.revoked_at.is_(None),
            )
        ).all()
        for t in active_tokens:
            t.revoked_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token already used or revoked. Please log in again.",
        )

    expires_at = token_row.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= now:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired.")

    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive.")

    token_row.revoked_at = now
    db.flush()
    return _issue_session_tokens(db, user, request, response)


@router.post("/logout")
def logout(
    response: Response,
    body: RefreshRequest | None = None,
    nexus_refresh_token: str | None = Cookie(default=None),
    db: Session = Depends(get_db),
):
    raw_token = (body.refresh_token if body and body.refresh_token else None) or nexus_refresh_token
    if raw_token:
        token_row = db.scalar(
            select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw_token))
        )
        if token_row and token_row.revoked_at is None:
            token_row.revoked_at = datetime.now(timezone.utc)
            db.commit()

    response.delete_cookie(key=REFRESH_COOKIE_NAME, path="/api/v1/auth")
    return {"message": "Logged out successfully."}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.patch("/profile", response_model=UserResponse)
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.full_name:
        current_user.full_name = payload.full_name.strip()

    if payload.new_password:
        if not payload.current_password or not verify_password(
            payload.current_password, current_user.hashed_password
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect.",
            )
        current_user.hashed_password = hash_password(payload.new_password)

    log_activity(
        db,
        user_id=current_user.id,
        action="profile_updated",
        resource_type="user",
        resource_id=current_user.id,
    )
    db.commit()
    db.refresh(current_user)
    return current_user


@router.get("/sessions", response_model=list[SessionResponse])
def list_sessions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(RefreshToken)
        .where(RefreshToken.user_id == current_user.id)
        .order_by(RefreshToken.created_at.desc())
        .limit(20)
    ).all()
    return rows


@router.delete("/sessions/{session_id}")
def revoke_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    token_row = db.get(RefreshToken, session_id)
    if not token_row or token_row.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found.")
    token_row.revoked_at = datetime.now(timezone.utc)
    db.commit()
    return {"message": "Session revoked."}
