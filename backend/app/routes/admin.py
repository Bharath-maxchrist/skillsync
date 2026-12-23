"""Admin tools: manage accounts, export a backup, reset the demo."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from .. import config
from ..auth import admin_only
from ..store import db, new_id, now
from ..utils import get_or_404, public_user

router = APIRouter(prefix="/api/admin")

COLLECTIONS = ("users", "groups", "tasks", "messages", "resources", "announcements",
               "notifications", "connections", "endorsements", "settings")


@router.get("/users")
def all_users(role: Optional[str] = None, user: dict = Depends(admin_only)):
    rows = db.list("users", role=role) if role else db.list("users")
    return [public_user(u, user) for u in sorted(rows, key=lambda u: u.get("name", ""))]


class NewUser(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    username: str = Field(min_length=2, max_length=30)
    email: str = Field(default="", max_length=120)
    role: str
    password: str = Field(default="", max_length=60)


@router.post("/users")
def create_user(body: NewUser, admin: dict = Depends(admin_only)):
    if body.role not in ("student", "teacher"):
        raise HTTPException(422, "Role must be student or teacher")
    if any(u.get("username") == body.username for u in db.list("users")):
        raise HTTPException(409, "That username already exists")

    email = body.email.strip().lower() or f"{body.username}@skillsync.demo"
    if config.USE_FIREBASE:
        if not body.email.strip() or len(body.password) < 6:
            raise HTTPException(422, "Firebase needs an e-mail and a password of at least 6 characters")
        from firebase_admin import auth as fb_auth
        try:
            uid = fb_auth.create_user(email=email, password=body.password, display_name=body.name).uid
        except Exception as e:
            raise HTTPException(400, f"Firebase could not create the account: {e}")
    else:
        uid = ("s" if body.role == "student" else "t") + new_id()[:8]

    settings = db.get("settings", "main") or {}
    doc = {"username": body.username, "email": email, "role": body.role, "name": body.name.strip(),
           "dept": settings.get("department", "CSE"), "createdAt": now()}
    if body.role == "student":
        doc.update({"usn": "", "semester": settings.get("semester", "5"),
                    "section": settings.get("section") if settings.get("section") not in (None, "All") else "A",
                    "skills": [], "learn": [], "subjects": [], "interests": [], "roles": [],
                    "availability": [], "level": "Beginner", "bio": ""})
    db.put("users", uid, doc)
    return public_user({**doc, "id": uid}, admin)


class RoleIn(BaseModel):
    role: str


@router.put("/users/{uid}/role")
def change_role(uid: str, body: RoleIn, admin: dict = Depends(admin_only)):
    if body.role not in ("student", "teacher", "admin"):
        raise HTTPException(422, "Unknown role")
    if uid == admin["id"]:
        raise HTTPException(400, "You cannot change your own role")
    get_or_404("users", uid, "User")
    db.update("users", uid, {"role": body.role})
    return {"ok": True}


@router.delete("/users/{uid}")
def delete_user(uid: str, admin: dict = Depends(admin_only)):
    if uid == admin["id"]:
        raise HTTPException(400, "You cannot delete your own account")
    get_or_404("users", uid, "User")
    for g in db.list("groups"):
        if uid in g.get("members", []):
            db.update("groups", g["id"], {"members": [m for m in g["members"] if m != uid]})
    for col, field in (("connections", "from"), ("connections", "to"), ("endorsements", "from"),
                       ("endorsements", "to"), ("notifications", "user")):
        for row in db.list(col, **{field: uid}):
            db.delete(col, row["id"])
    db.delete("users", uid)
    if config.USE_FIREBASE:
        from firebase_admin import auth as fb_auth
        try:
            fb_auth.delete_user(uid)
        except Exception:
            pass
    return {"ok": True}


@router.get("/export")
def export_backup(admin: dict = Depends(admin_only)):
    return {name: db.list(name) for name in COLLECTIONS}


@router.post("/reset-demo")
def reset_demo(admin: dict = Depends(admin_only)):
    if config.USE_FIREBASE:
        raise HTTPException(400, "Reset is only available in demo mode")
    from ..seed import seed_if_empty
    db.clear()
    seed_if_empty()
    return {"ok": True}
