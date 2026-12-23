"""Small helpers shared by the route files."""
from typing import Optional

from fastapi import HTTPException

from .store import db, new_id, now

LEVELS = ("Beginner", "Intermediate", "Advanced")
LIST_FIELDS = ("skills", "learn", "subjects", "interests", "roles", "availability")


def clean_list(items, limit=30):
    """Trim, drop blanks, remove duplicates (case-insensitive), cap length."""
    seen, out = set(), []
    for x in items or []:
        s = str(x).strip()[:40]
        if s and s.lower() not in seen:
            seen.add(s.lower())
            out.append(s)
    return out[:limit]


def endorsement_map() -> dict:
    """{user_id: {skill_lower: count}}"""
    result: dict = {}
    for e in db.list("endorsements"):
        bucket = result.setdefault(e["to"], {})
        bucket[e["skill"]] = bucket.get(e["skill"], 0) + 1
    return result


def public_user(u: dict, viewer: Optional[dict] = None, endorsements: Optional[dict] = None) -> dict:
    """What other people may see about a user (e-mail only for self/staff)."""
    out = {k: v for k, v in u.items() if k not in ("email", "password")}
    if viewer and (viewer["id"] == u["id"] or viewer["role"] in ("teacher", "admin")):
        out["email"] = u.get("email", "")
    if endorsements is not None:
        out["endorsements"] = endorsements.get(u["id"], {})
    return out


def notify(user_id: str, text: str, kind: str = "info"):
    db.put("notifications", new_id(), {"user": user_id, "text": text, "kind": kind, "read": False, "time": now()})


def notify_many(user_ids, text: str, kind: str = "info"):
    for uid in set(user_ids):
        notify(uid, text, kind)


def get_or_404(col: str, doc_id: str, label: str = "Item") -> dict:
    row = db.get(col, doc_id)
    if not row:
        raise HTTPException(404, f"{label} not found")
    return row


def students_list() -> list[dict]:
    return db.list("users", role="student")


def get_settings() -> dict:
    from .seed import DEFAULT_SETTINGS
    saved = db.get("settings", "main") or {}
    return {**DEFAULT_SETTINGS, **saved, "weights": {**DEFAULT_SETTINGS["weights"], **saved.get("weights", {})}}
