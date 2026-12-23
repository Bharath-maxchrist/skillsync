"""Who is calling the API?  Firebase ID tokens (or demo tokens in demo mode)."""
from typing import Optional

from fastapi import Depends, Header, HTTPException

from . import config
from .store import db


def verify_token(authorization: Optional[str] = Header(default=None)) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Please sign in")
    token = authorization[7:].strip()

    if config.USE_FIREBASE:
        from firebase_admin import auth as fb_auth
        try:
            claims = fb_auth.verify_id_token(token, clock_skew_seconds=10)
        except Exception as e:
            import logging
            logging.exception("Firebase token verification failed")
            raise HTTPException(
                status_code=401,
                detail="Firebase token verification failed"
            )
        return {"uid": claims["uid"], "email": claims.get("email", ""), "name": claims.get("name", "")}

    # demo mode: "demo:<user id>"  (not secure - demo only)
    if token.startswith("demo:") and db.get("users", token[5:]):
        return {"uid": token[5:], "email": "", "name": ""}
    raise HTTPException(401, "Invalid demo session - please sign in again")


def current_user(claims: dict = Depends(verify_token)) -> dict:
    user = db.get("users", claims["uid"])
    if not user:
        raise HTTPException(404, "Profile not found")
    return user


def require_roles(*roles: str):
    def dependency(user: dict = Depends(current_user)) -> dict:
        if user["role"] not in roles:
            raise HTTPException(403, "Your role is not allowed to do this")
        return user
    return dependency


staff_only = require_roles("teacher", "admin")
admin_only = require_roles("admin")
student_only = require_roles("student")
