"""
Skill-based peer matching.

Every pair of students gets a 0-100 score built from six parts:

  skills        complementary skills (the original SkillSync formula)
  exchange      skill swap: can A teach what B wants to learn, and vice versa?
  subjects      shared subjects
  interests     shared project interests
  availability  overlapping study time
  roles         DIFFERENT preferred team roles (a team needs a mix)

The admin can change the weights in Settings.
"""

DEFAULT_WEIGHTS = {
    "skills": 25, "exchange": 20, "subjects": 15,
    "interests": 15, "availability": 15, "roles": 10,
}


def norm_set(items):
    return {str(x).strip().lower() for x in (items or []) if str(x).strip()}


def _pretty(keys, *lists):
    """Turn lower-case keys back into the spelling the students typed."""
    original = {}
    for lst in lists:
        for x in lst or []:
            original.setdefault(str(x).strip().lower(), str(x).strip())
    return sorted(original.get(k, k) for k in keys)


def _jaccard(a, b):
    union = a | b
    return 100 * len(a & b) / len(union) if union else 0


def merged_weights(weights=None):
    return {**DEFAULT_WEIGHTS, **(weights or {})}


def pair_score(a: dict, b: dict, weights=None) -> dict:
    """Score student `a` against student `b` (from a's point of view)."""
    w = merged_weights(weights)

    sa, sb = norm_set(a.get("skills")), norm_set(b.get("skills"))
    la, lb = norm_set(a.get("learn")), norm_set(b.get("learn"))

    # 1. complementary skills: fewer overlaps = more to learn from each other
    union = sa | sb
    diversity = 100 * (1 - len(sa & sb) / len(union)) if union else 0
    skills = min(100, 55 + diversity * 0.45)

    # 2. skill exchange: share of each person's learning goals the other covers
    parts = []
    if la:
        parts.append(len(la & sb) / len(la))
    if lb:
        parts.append(len(lb & sa) / len(lb))
    exchange = 100 * sum(parts) / len(parts) if parts else 0

    subjects = _jaccard(norm_set(a.get("subjects")), norm_set(b.get("subjects")))
    interests = _jaccard(norm_set(a.get("interests")), norm_set(b.get("interests")))
    availability = _jaccard(norm_set(a.get("availability")), norm_set(b.get("availability")))

    ra, rb = norm_set(a.get("roles")), norm_set(b.get("roles"))
    roles = 100 - _jaccard(ra, rb) if (ra and rb) else 50

    breakdown = {
        "skills": skills, "exchange": exchange, "subjects": subjects,
        "interests": interests, "availability": availability, "roles": roles,
    }
    total_w = sum(w[k] for k in breakdown) or 1
    score = round(sum(breakdown[k] * w[k] for k in breakdown) / total_w)

    # human-readable reasons
    reasons = []
    name = b.get("name", "They")
    if la & sb:
        reasons.append(f"{name} can help you with: " + ", ".join(_pretty(la & sb, a.get("learn"), b.get("skills"))))
    if lb & sa:
        reasons.append("You can help them with: " + ", ".join(_pretty(lb & sa, b.get("learn"), a.get("skills"))))
    new = sb - sa
    if new:
        reasons.append("Brings new skills: " + ", ".join(_pretty(new, b.get("skills"))[:5]))
    for key, label in (("subjects", "Shared subjects"), ("interests", "Shared interests"),
                       ("availability", "Both free")):
        common = norm_set(a.get(key)) & norm_set(b.get(key))
        if common:
            reasons.append(f"{label}: " + ", ".join(_pretty(common, a.get(key), b.get(key))))
    if ra and rb and not (ra & rb):
        reasons.append("Complementary team roles")

    return {
        "score": score,
        "breakdown": {k: round(v) for k, v in breakdown.items()},
        "reasons": reasons,
    }


def rank_peers(me: dict, others: list[dict], weights=None) -> list[dict]:
    rows = []
    for o in others:
        if o["id"] == me["id"]:
            continue
        rows.append({"user": o, **pair_score(me, o, weights)})
    rows.sort(key=lambda r: (-r["score"], r["user"].get("name", "")))
    return rows


def generate_groups(students: list[dict], size: int, weights=None) -> list[dict]:
    """
    Greedy team builder.  Start each group with the student who has the most
    skills, then keep adding whoever scores best against the current members
    (average pair score + a bonus for every new skill the group would gain).
    A lone leftover student is merged into the smallest existing group.
    """
    size = max(2, size)
    remaining = sorted(students, key=lambda s: (-len(s.get("skills") or []), s.get("name", "")))
    groups: list[list[dict]] = []

    while remaining:
        members = [remaining.pop(0)]
        while len(members) < size and remaining:
            known = {x for m in members for x in norm_set(m.get("skills"))}

            def candidate_score(c):
                pair_avg = sum(pair_score(m, c, weights)["score"] for m in members) / len(members)
                new_skills = len(norm_set(c.get("skills")) - known)
                return pair_avg + min(20, new_skills * 5)

            best = max(range(len(remaining)), key=lambda i: candidate_score(remaining[i]))
            members.append(remaining.pop(best))
        groups.append(members)

    if len(groups) > 1 and len(groups[-1]) == 1:
        lone = groups.pop()[0]
        min(groups, key=len).append(lone)

    result = []
    for members in groups:
        pairs = [pair_score(members[i], members[j], weights)["score"]
                 for i in range(len(members)) for j in range(i + 1, len(members))]
        coverage = sorted({str(x).strip() for m in members for x in (m.get("skills") or [])})
        result.append({
            "members": [m["id"] for m in members],
            "avgScore": round(sum(pairs) / len(pairs)) if pairs else 0,
            "skillCoverage": coverage,
        })
    return result
