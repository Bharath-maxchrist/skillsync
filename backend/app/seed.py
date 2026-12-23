"""
Demo data (same people as the original HTML demo, plus "learn" goals).

  python -m app.seed             -> only needed to reset local demo data
  python -m app.seed --firebase  -> create the demo logins in Firebase Auth
                                    (needs USE_FIREBASE=true and your key)
"""
import sys

from . import config
from .store import db, now


def _p(id, username, role, name, **kw):
    base = {"username": username, "email": f"{username}@skillsync.demo", "role": role, "name": name}
    base.update(kw)
    return id, base


def _student(id, username, name, usn, skills, learn, subjects, interests, roles, avail, level, bio):
    return _p(id, username, "student", name, usn=usn, dept="CSE", semester="5", section="A",
              skills=skills, learn=learn, subjects=subjects, interests=interests, roles=roles,
              availability=avail, level=level, bio=bio)


DEMO_USERS = [
    _student("s1", "student1", "Aarav Kumar", "4CS001", ["Python", "AI", "Research"], ["UI Design", "SQL"],
             ["AI", "DBMS", "TOC"], ["AI", "Web Development"], ["Researcher", "Developer"],
             ["Evening", "Weekend"], "Intermediate", "Interested in AI projects and learning with peers."),
    _student("s2", "student2", "Diya Sharma", "4CS002", ["HTML", "CSS", "UI Design"], ["Python", "Testing"],
             ["Web", "DBMS"], ["Web Development", "UI"], ["Designer"],
             ["Evening"], "Intermediate", "Enjoys designing clear and friendly interfaces."),
    _student("s3", "student3", "Rohan Patil", "4CS003", ["Java", "SQL", "Database"], ["AI", "UI Design"],
             ["DBMS", "Java"], ["AI", "Web Development"], ["Developer"],
             ["Weekend", "Evening"], "Advanced", "Backend and database enthusiast."),
    _student("s4", "student4", "Meera N", "4CS004", ["Testing", "Communication", "Documentation"], ["Python", "Java"],
             ["AI", "TOC"], ["AI", "Web Development"], ["Tester", "Presenter"],
             ["Evening", "Weekend"], "Beginner", "Likes teamwork, testing and documentation."),
    _student("s5", "student5", "Kabir", "4CS005", ["Python", "Java", "Algorithms"], ["Database", "Communication"],
             ["TOC", "Java"], ["AI", "Data Science"], ["Developer"],
             ["Weekend"], "Advanced", "Algorithms and programming."),
    _p("t1", "teacher1", "teacher", "Dr. Suma G", dept="CSE"),
    _p("a1", "admin", "admin", "Administrator"),
]

DEFAULT_SETTINGS = {
    "groupSize": 4, "department": "CSE", "semester": "5", "section": "A",
    "subject": "AI", "minScore": 50,
    "weights": {"skills": 25, "exchange": 20, "subjects": 15, "interests": 15, "availability": 15, "roles": 10},
}


def seed_if_empty():
    if not db.list("users"):
        for uid, data in DEMO_USERS:
            db.put("users", uid, {**data, "createdAt": now()})
    if not db.get("settings", "main"):
        db.put("settings", "main", DEFAULT_SETTINGS)
    if not db.list("announcements"):
        db.put("announcements", "an1", {
            "text": "Welcome to SkillSync! Update your profile, add what you want to learn, and explore your matches.",
            "by": "Admin", "time": now(),
        })


def create_firebase_demo_accounts():
    """Creates Firebase Auth users with the SAME ids as the demo data."""
    from firebase_admin import auth

    for uid, data in DEMO_USERS:
        try:
            auth.get_user(uid)
            print("exists  ", data["email"])
        except auth.UserNotFoundError:
            auth.create_user(uid=uid, email=data["email"], password=config.DEMO_PASSWORD,
                             display_name=data["name"])
            print("created ", data["email"])


if __name__ == "__main__":
    if "--reset" in sys.argv and not config.USE_FIREBASE:
        db.clear()
    seed_if_empty()
    if "--firebase" in sys.argv:
        if not config.USE_FIREBASE:
            sys.exit("Set USE_FIREBASE=true in backend/.env first.")
        create_firebase_demo_accounts()
    print("Seed finished (", db.kind, ")")
