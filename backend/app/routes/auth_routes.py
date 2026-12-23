from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from .. import config
from ..auth import current_user, verify_token
from ..store import db, now
from ..utils import LEVELS, LIST_FIELDS, clean_list, endorsement_map, public_user

router = APIRouter(prefix="/api")


@router.get("/config")
def get_config():
    """The browser calls this first to learn which mode the server runs in."""
    return {
        "mode": "firebase" if config.USE_FIREBASE else "demo",
        "firebase": config.FIREBASE_WEB_CONFIG if config.USE_FIREBASE else None,
    }


class DemoLogin(BaseModel):
    username: str
    password: str
    role: str


@router.post("/auth/demo-login")
def demo_login(body: DemoLogin):
    if config.USE_FIREBASE:
        raise HTTPException(404, "Demo login is disabled when Firebase is on")
    match = [u for u in db.list("users", username=body.username.strip()) if u["role"] == body.role]
    if not match or body.password != config.DEMO_PASSWORD:
        raise HTTPException(401, "Demo login not found. Use the listed demo accounts.")
    user = match[0]
    return {"token": "demo:" + user["id"], "user": public_user(user, user)}


class SessionIn(BaseModel):
    name: Optional[str] = Field(default=None, max_length=80)
    usn: Optional[str] = Field(default=None, max_length=30)
    dept: Optional[str] = Field(default=None, max_length=30)
    semester: Optional[str] = Field(default=None, max_length=5)
    section: Optional[str] = Field(default=None, max_length=5)


@router.post("/auth/session")
def firebase_session(body: Optional[SessionIn] = None, claims: dict = Depends(verify_token)):
    """
    Called right after a Firebase sign-in / sign-up.  Creates the Firestore
    profile the first time, and promotes ADMIN_EMAILS / TEACHER_EMAILS.
    """
    if not config.USE_FIREBASE:
        raise HTTPException(400, "Firebase mode is off")
    body = body or SessionIn()
    uid, email = claims["uid"], claims["email"].lower()
    wanted_role = "admin" if email in config.ADMIN_EMAILS else "teacher" if email in config.TEACHER_EMAILS else None

    user = db.get("users", uid)
    if not user:
        username = (email.split("@")[0] or uid)[:30]
        user = {
            "username": username, "email": email, "role": wanted_role or "student",
            "name": body.name or claims["name"] or username,
            "usn": body.usn or "", "dept": body.dept or "CSE",
            "semester": body.semester or "5", "section": body.section or "A",
            "skills": [], "learn": [], "subjects": [], "interests": [], "roles": [],
            "availability": [], "level": "Beginner", "bio": "", "createdAt": now(),
        }
        db.put("users", uid, user)
        user["id"] = uid
    elif wanted_role and user["role"] != wanted_role:
        db.update("users", uid, {"role": wanted_role})
        user["role"] = wanted_role
    return {"user": public_user(user, user, endorsement_map())}


@router.get("/me")
def me(user: dict = Depends(current_user)):
    return public_user(user, user, endorsement_map())


class ProfileIn(BaseModel):
    name: Optional[str] = Field(default=None, max_length=80)
    usn: Optional[str] = Field(default=None, max_length=30)
    dept: Optional[str] = Field(default=None, max_length=30)
    semester: Optional[str] = Field(default=None, max_length=5)
    section: Optional[str] = Field(default=None, max_length=5)
    level: Optional[str] = None
    bio: Optional[str] = Field(default=None, max_length=500)
    skills: Optional[list[str]] = None
    learn: Optional[list[str]] = None
    subjects: Optional[list[str]] = None
    interests: Optional[list[str]] = None
    roles: Optional[list[str]] = None
    availability: Optional[list[str]] = None


@router.put("/me")
def update_me(body: ProfileIn, user: dict = Depends(current_user)):
    patch = body.model_dump(exclude_none=True)
    if "level" in patch and patch["level"] not in LEVELS:
        raise HTTPException(422, "Level must be Beginner, Intermediate or Advanced")
    if "name" in patch and not patch["name"].strip():
        raise HTTPException(422, "Name cannot be empty")
    for key in LIST_FIELDS:
        if key in patch:
            patch[key] = clean_list(patch[key])
    db.update("users", user["id"], patch)
    return public_user({**user, **patch}, user, endorsement_map())
