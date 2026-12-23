"""Peer discovery: directory, smart matches, connections, endorsements, insights."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..auth import current_user, student_only
from ..matching import norm_set, rank_peers
from ..store import db, new_id, now
from ..utils import endorsement_map, get_or_404, get_settings, notify, public_user, students_list

router = APIRouter(prefix="/api")


def _link_state(me_id: str) -> dict:
    """{other_user_id: (status, connection)} where status is
    connected | pending_out | pending_in"""
    state = {}
    for c in db.list("connections"):
        if me_id not in (c["from"], c["to"]) or c["status"] == "declined":
            continue
        other = c["to"] if c["from"] == me_id else c["from"]
        if c["status"] == "accepted":
            state[other] = ("connected", c)
        else:
            state[other] = ("pending_out" if c["from"] == me_id else "pending_in", c)
    return state


@router.get("/students")
def students(user: dict = Depends(current_user)):
    emap = endorsement_map()
    return [public_user(s, user, emap) for s in sorted(students_list(), key=lambda s: s.get("name", ""))]


@router.get("/matches")
def matches(user: dict = Depends(student_only)):
    """Every other student ranked by how well they fit the signed-in student."""
    settings = get_settings()
    emap = endorsement_map()
    links = _link_state(user["id"])
    rows = rank_peers(user, students_list(), settings["weights"])
    out = []
    for r in rows:
        status, conn = links.get(r["user"]["id"], ("none", None))
        out.append({
            "user": public_user(r["user"], user, emap),
            "score": r["score"], "breakdown": r["breakdown"], "reasons": r["reasons"],
            "link": status, "connectionId": conn["id"] if conn else None,
        })
    return out


@router.get("/connections")
def connections(user: dict = Depends(student_only)):
    emap = endorsement_map()
    result = {"incoming": [], "outgoing": [], "connected": []}
    for other_id, (status, conn) in _link_state(user["id"]).items():
        other = db.get("users", other_id)
        if not other:
            continue
        item = {"id": conn["id"], "user": public_user(other, user, emap), "time": conn.get("time")}
        key = {"pending_in": "incoming", "pending_out": "outgoing", "connected": "connected"}[status]
        result[key].append(item)
    return result


class ConnectIn(BaseModel):
    to: str
    message: str = Field(default="", max_length=300)


@router.post("/connections")
def send_request(body: ConnectIn, user: dict = Depends(student_only)):
    if body.to == user["id"]:
        raise HTTPException(400, "You cannot connect with yourself")
    target = get_or_404("users", body.to, "Student")
    if target["role"] != "student":
        raise HTTPException(400, "You can only connect with students")
    if body.to in _link_state(user["id"]):
        raise HTTPException(409, "You already have a request or connection with this student")
    cid = new_id()
    db.put("connections", cid, {"from": user["id"], "to": body.to, "status": "pending",
                                "message": body.message.strip(), "time": now()})
    notify(body.to, f"{user['name']} wants to connect with you on SkillSync.", "connection")
    return {"id": cid, "status": "pending"}


class RespondIn(BaseModel):
    accept: bool


@router.post("/connections/{cid}/respond")
def respond(cid: str, body: RespondIn, user: dict = Depends(student_only)):
    conn = get_or_404("connections", cid, "Request")
    if conn["to"] != user["id"] or conn["status"] != "pending":
        raise HTTPException(403, "This request is not waiting for your answer")
    status = "accepted" if body.accept else "declined"
    db.update("connections", cid, {"status": status})
    if body.accept:
        notify(conn["from"], f"{user['name']} accepted your connection request.", "connection")
    return {"status": status}


@router.delete("/connections/{cid}")
def remove_connection(cid: str, user: dict = Depends(student_only)):
    conn = get_or_404("connections", cid, "Connection")
    if user["id"] not in (conn["from"], conn["to"]):
        raise HTTPException(403, "Not your connection")
    db.delete("connections", cid)
    return {"ok": True}


class EndorseIn(BaseModel):
    to: str
    skill: str = Field(max_length=40)


@router.post("/endorsements")
def endorse(body: EndorseIn, user: dict = Depends(student_only)):
    """Peers vouch for a skill: +1 each, one per person per skill."""
    if body.to == user["id"]:
        raise HTTPException(400, "You cannot endorse yourself")
    target = get_or_404("users", body.to, "Student")
    skill = body.skill.strip().lower()
    if skill not in norm_set(target.get("skills")):
        raise HTTPException(400, "That skill is not on their profile")
    eid = f"{user['id']}_{target['id']}_{skill}".replace(" ", "-").replace("/", "-")
    if db.get("endorsements", eid):
        db.delete("endorsements", eid)           # click again to take it back
        return {"endorsed": False}
    db.put("endorsements", eid, {"from": user["id"], "to": target["id"], "skill": skill, "time": now()})
    notify(target["id"], f"{user['name']} endorsed your skill: {body.skill.strip()}", "endorsement")
    return {"endorsed": True}


@router.get("/insights/skills")
def skill_insights(user: dict = Depends(current_user)):
    """Which skills the class has, which ones people want, and where the gaps are."""
    have, want, label = {}, {}, {}
    for s in students_list():
        for x in s.get("skills") or []:
            have[x.lower()] = have.get(x.lower(), 0) + 1
            label.setdefault(x.lower(), x)
        for x in s.get("learn") or []:
            want[x.lower()] = want.get(x.lower(), 0) + 1
            label.setdefault(x.lower(), x)

    def top(d):
        return [{"skill": label[k], "count": v} for k, v in sorted(d.items(), key=lambda kv: -kv[1])[:12]]

    gaps = [{"skill": label[k], "wanted": want[k], "offered": have.get(k, 0)}
            for k in want if want[k] > have.get(k, 0)]
    gaps.sort(key=lambda g: g["offered"] - g["wanted"])
    return {"have": top(have), "want": top(want), "gaps": gaps[:10]}
