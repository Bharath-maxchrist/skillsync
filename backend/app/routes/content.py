"""Announcements, notifications, shared resources, settings and dashboard stats."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..auth import current_user, staff_only
from ..store import db, new_id, now
from ..utils import get_or_404, get_settings, notify_many

router = APIRouter(prefix="/api")


# ---- announcements ----------------------------------------------------------
@router.get("/announcements")
def list_announcements(user: dict = Depends(current_user)):
    return sorted(db.list("announcements"), key=lambda a: a["time"], reverse=True)[:50]


class AnnouncementIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000)


@router.post("/announcements")
def post_announcement(body: AnnouncementIn, user: dict = Depends(staff_only)):
    aid = new_id()
    db.put("announcements", aid, {"text": body.text.strip(), "by": user["name"], "time": now()})
    notify_many([u["id"] for u in db.list("users") if u["id"] != user["id"]],
                f"New announcement: {body.text.strip()[:80]}", "announcement")
    return {"id": aid}


@router.delete("/announcements/{aid}")
def delete_announcement(aid: str, user: dict = Depends(staff_only)):
    get_or_404("announcements", aid, "Announcement")
    db.delete("announcements", aid)
    return {"ok": True}


# ---- notifications ----------------------------------------------------------
@router.get("/notifications")
def my_notifications(user: dict = Depends(current_user)):
    rows = db.list("notifications", user=user["id"])
    return sorted(rows, key=lambda n: n["time"], reverse=True)[:50]


@router.post("/notifications/read")
def mark_read(user: dict = Depends(current_user)):
    for n in db.list("notifications", user=user["id"]):
        if not n.get("read"):
            db.update("notifications", n["id"], {"read": True})
    return {"ok": True}


# ---- resources --------------------------------------------------------------
class ResourceIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    group: Optional[str] = None


@router.get("/resources")
def list_resources(user: dict = Depends(current_user)):
    """Public resources + resources of groups you belong to (staff see all)."""
    my_groups = {g["id"] for g in db.list("groups") if user["id"] in g.get("members", [])}
    rows = [r for r in db.list("resources")
            if not r.get("group") or user["role"] != "student" or r["group"] in my_groups]
    groups = {g["id"]: g["name"] for g in db.list("groups")}
    rows.sort(key=lambda r: r["time"], reverse=True)
    return [{**r, "groupName": groups.get(r.get("group"), "")} for r in rows]


@router.post("/resources")
def add_resource(body: ResourceIn, user: dict = Depends(current_user)):
    if body.group:
        group = get_or_404("groups", body.group, "Group")
        if user["role"] == "student" and user["id"] not in group.get("members", []):
            raise HTTPException(403, "You are not a member of that group")
    rid = new_id()
    db.put("resources", rid, {"text": body.text.strip(), "group": body.group or "",
                              "by": user["name"], "byId": user["id"], "time": now()})
    return {"id": rid}


@router.delete("/resources/{rid}")
def delete_resource(rid: str, user: dict = Depends(current_user)):
    row = get_or_404("resources", rid, "Resource")
    if row.get("byId") != user["id"] and user["role"] == "student":
        raise HTTPException(403, "Only the author can delete this")
    db.delete("resources", rid)
    return {"ok": True}


# ---- settings ---------------------------------------------------------------
@router.get("/settings")
def read_settings(user: dict = Depends(current_user)):
    return get_settings()


class SettingsIn(BaseModel):
    groupSize: Optional[int] = Field(default=None, ge=2, le=10)
    department: Optional[str] = Field(default=None, max_length=30)
    semester: Optional[str] = Field(default=None, max_length=5)
    section: Optional[str] = Field(default=None, max_length=5)
    subject: Optional[str] = Field(default=None, max_length=60)
    minScore: Optional[int] = Field(default=None, ge=0, le=100)
    weights: Optional[dict[str, int]] = None


@router.put("/settings")
def save_settings(body: SettingsIn, user: dict = Depends(staff_only)):
    patch = body.model_dump(exclude_none=True)
    if "weights" in patch:
        if user["role"] != "admin":
            raise HTTPException(403, "Only the admin can change matching weights")
        known = get_settings()["weights"]
        weights = {k: max(0, min(100, int(v))) for k, v in patch["weights"].items() if k in known}
        patch["weights"] = {**known, **weights}
    db.put("settings", "main", {**get_settings(), **patch})
    return get_settings()


# ---- dashboard numbers ------------------------------------------------------
@router.get("/stats")
def stats(user: dict = Depends(current_user)):
    groups = db.list("groups")
    mine = [t for t in db.list("tasks", assignee=user["id"]) if not t.get("done")]
    unread = [n for n in db.list("notifications", user=user["id"]) if not n.get("read")]
    return {
        "students": len(db.list("users", role="student")),
        "groups": len(groups),
        "projects": len([g for g in groups if g.get("project")]),
        "pendingGroups": len([g for g in groups if g.get("status") != "Approved"]),
        "myPendingTasks": len(mine),
        "unread": len(unread),
    }
