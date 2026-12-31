from uuid import UUID

import httpx
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ValidationError

from app.core.config import get_settings

bearer = HTTPBearer(auto_error=False)


class CurrentUser(BaseModel):
    id: UUID
    email: str
    email_confirmed_at: str | None = None


async def get_auth_client(request: Request) -> httpx.AsyncClient:
    return request.app.state.auth_client


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    client: httpx.AsyncClient = Depends(get_auth_client),
) -> CurrentUser:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Ungültige oder unbestätigte Anmeldung",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if not credentials or not credentials.credentials:
        raise unauthorized
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_anon_key:
        raise HTTPException(
            status_code=503, detail="Authentifizierungsdienst ist nicht konfiguriert"
        )
    try:
        response = await client.get(
            f"{settings.supabase_url.rstrip('/')}/auth/v1/user",
            headers={
                "Authorization": f"Bearer {credentials.credentials}",
                "apikey": settings.supabase_anon_key,
            },
        )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=503, detail="Authentifizierungsdienst nicht erreichbar"
        ) from exc
    if response.status_code in (400, 401, 403):
        raise unauthorized
    if response.status_code != 200:
        raise HTTPException(status_code=503, detail="Authentifizierungsdienst nicht verfügbar")
    try:
        payload = response.json()
    except ValueError as exc:
        raise HTTPException(
            status_code=503, detail="Ungültige Antwort des Authentifizierungsdienstes"
        ) from exc
    try:
        user = CurrentUser.model_validate(payload)
    except ValidationError as exc:
        raise HTTPException(
            status_code=503, detail="Ungültige Antwort des Authentifizierungsdienstes"
        ) from exc
    if not user.email_confirmed_at or not user.email:
        raise unauthorized
    return user
