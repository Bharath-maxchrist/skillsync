"""Study groups, group chat and the project (task) board."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..auth import current_user, staff_only
from ..matching import generate_groups
from ..store import db, new_id, now
from ..utils import get_or_404, get_settings, notify, notify_many, students_list

router = APIRouter(prefix="/api")

STATUSES = ("To Do", "In Progress", "Completed")


def _can_access(user: dict, group: dict) -> bool:
    return user["role"] in ("teacher", "admin") or user["id"] in group.get("members", [])


def _group_or_403(group_id: str, user: dict) -> dict:
    group = get_or_404("groups", group_id, "Group")
    if not _can_access(user, group):
        raise HTTPException(403, "You are not a member of this group")
    return group


def _enrich(groups: list[dict]) -> list[dict]:
    users = {u["id"]: u for u in db.list("users")}
    tasks = db.list("tasks")
    out = []
    for g in groups:
        mine = [t for t in tasks if t["group"] == g["id"]]
        out.append({
            **g,
            "memberInfo": [{"id": m, "name": users[m]["name"], "skills": users[m].get("skills", [])}
                           for m in g.get("members", []) if m in users],
            "taskTotal": len(mine),
            "taskDone": len([t for t in mine if t.get("status") == "Completed"]),
        })
    return sorted(out, key=lambda g: g.get("name", ""))


@router.get("/groups")
def list_groups(user: dict = Depends(current_user)):
    groups = db.list("groups")
    if user["role"] == "student":
        groups = [g for g in groups if user["id"] in g.get("members", [])]
    return _enrich(groups)


@router.post("/groups/generate")
def generate(user: dict = Depends(staff_only)):
    """Build balanced groups from the filters saved in Settings / Group Formation."""
    s = get_settings()
    eligible = [u for u in students_list()
                if u.get("dept") == s["department"] and u.get("semester") == s["semester"]
                and (s["section"] == "All" or u.get("section") == s["section"])]
    if len(eligible) < 2:
        raise HTTPException(400, "Not enough eligible students for these filters")

    for col in ("groups", "tasks", "messages"):        # fresh start, like the original demo
        for row in db.list(col):
            db.delete(col, row["id"])

    created = []
    for i, g in enumerate(generate_groups(eligible, int(s["groupSize"]), s["weights"]), start=1):
        gid = new_id()
        low = g["avgScore"] < int(s["minScore"])
        doc = {
            "name": f"{s['subject']} Study Group {i}", "subject": s["subject"],
            "project": f"{s['subject']} mini-project", "members": g["members"],
            "avgScore": g["avgScore"], "skillCoverage": g["skillCoverage"],
            "status": "Pending teacher approval", "lowMatch": low,
            "created": now(), "createdBy": user["id"],
        }
        db.put("groups", gid, doc)
        created.append({**doc, "id": gid})
        notify_many(g["members"], f"You were placed in {doc['name']} (waiting for teacher approval).", "group")
    return {"created": len(created)}


class GroupEdit(BaseModel):
    name: Optional[str] = Field(default=None, max_length=80)
    project: Optional[str] = Field(default=None, max_length=120)
    members: Optional[list[str]] = None


@router.put("/groups/{group_id}")
def edit_group(group_id: str, body: GroupEdit, user: dict = Depends(staff_only)):
    group = get_or_404("groups", group_id, "Group")
    patch = body.model_dump(exclude_none=True)
    if "members" in patch:
        valid = {u["id"] for u in students_list()}
        patch["members"] = [m for m in dict.fromkeys(patch["members"]) if m in valid]
        added = set(patch["members"]) - set(group.get("members", []))
        notify_many(added, f"You were added to {patch.get('name') or group['name']}.", "group")
    db.update("groups", group_id, patch)
    return {"ok": True}


@router.post("/groups/{group_id}/approve")
def approve(group_id: str, user: dict = Depends(staff_only)):
    group = get_or_404("groups", group_id, "Group")
    db.update("groups", group_id, {"status": "Approved"})
    notify_many(group.get("members", []), f"{group['name']} was approved. Start chatting and plan your project!", "group")
    return {"ok": True}


@router.delete("/groups/{group_id}")
def delete_group(group_id: str, user: dict = Depends(staff_only)):
    get_or_404("groups", group_id, "Group")
    for col in ("tasks", "messages"):
        for row in db.list(col, group=group_id):
            db.delete(col, row["id"])
    for row in db.list("resources", group=group_id):
        db.delete("resources", row["id"])
    db.delete("groups", group_id)
    return {"ok": True}


# ---- chat (the browser polls this every few seconds) -----------------------
@router.get("/groups/{group_id}/messages")
def get_messages(group_id: str, user: dict = Depends(current_user)):
    _group_or_403(group_id, user)
    msgs = sorted(db.list("messages", group=group_id), key=lambda m: m["time"])
    return msgs[-200:]


class MessageIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000)


@router.post("/groups/{group_id}/messages")
def post_message(group_id: str, body: MessageIn, user: dict = Depends(current_user)):
    _group_or_403(group_id, user)
    text = body.text.strip()
    if not text:
        raise HTTPException(422, "Message is empty")
    msg = {"group": group_id, "user": user["id"], "name": user["name"], "text": text, "time": now()}
    mid = new_id()
    db.put("messages", mid, msg)
    return {**msg, "id": mid}


# ---- project board ----------------------------------------------------------
class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    desc: str = Field(default="", max_length=500)
    due: str = Field(default="", max_length=10)
    priority: str = "Medium"
    assignee: Optional[str] = None


@router.get("/groups/{group_id}/tasks")
def group_tasks(group_id: str, user: dict = Depends(current_user)):
    _group_or_403(group_id, user)
    return sorted(db.list("tasks", group=group_id), key=lambda t: t.get("created", ""))


@router.post("/groups/{group_id}/tasks")
def add_task(group_id: str, body: TaskIn, user: dict = Depends(current_user)):
    group = _group_or_403(group_id, user)
    assignee = body.assignee or user["id"]
    if assignee not in group.get("members", []) and user["role"] == "student":
        raise HTTPException(400, "Assign the task to a member of the group")
    if body.priority not in ("Low", "Medium", "High"):
        raise HTTPException(422, "Priority must be Low, Medium or High")
    task = {"group": group_id, "title": body.title.strip(), "desc": body.desc.strip(), "due": body.due,
            "priority": body.priority, "assignee": assignee, "status": "To Do", "done": False,
            "created": now(), "createdBy": user["id"]}
    tid = new_id()
    db.put("tasks", tid, task)
    if assignee != user["id"]:
        notify(assignee, f"{user['name']} assigned you a task: {task['title']}", "task")
    return {**task, "id": tid}


class TaskPatch(BaseModel):
    status: Optional[str] = None
    title: Optional[str] = Field(default=None, max_length=120)
    desc: Optional[str] = Field(default=None, max_length=500)
    due: Optional[str] = Field(default=None, max_length=10)
    priority: Optional[str] = None
    assignee: Optional[str] = None


@router.put("/tasks/{task_id}")
def update_task(task_id: str, body: TaskPatch, user: dict = Depends(current_user)):
    task = get_or_404("tasks", task_id, "Task")
    _group_or_403(task["group"], user)
    patch = body.model_dump(exclude_none=True)
    if "status" in patch:
        if patch["status"] not in STATUSES:
            raise HTTPException(422, "Unknown status")
        patch["done"] = patch["status"] == "Completed"
    db.update("tasks", task_id, patch)
    return {"ok": True}


@router.delete("/tasks/{task_id}")
def delete_task(task_id: str, user: dict = Depends(current_user)):
    task = get_or_404("tasks", task_id, "Task")
    _group_or_403(task["group"], user)
    db.delete("tasks", task_id)
    return {"ok": True}


@router.get("/tasks/mine")
def my_tasks(user: dict = Depends(current_user)):
    groups = {g["id"]: g for g in db.list("groups")}
    rows = [t for t in db.list("tasks", assignee=user["id"])]
    rows.sort(key=lambda t: (t.get("done", False), t.get("due") or "9999"))
    return [{**t, "groupName": groups.get(t["group"], {}).get("name", "")} for t in rows]
