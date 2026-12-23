# SkillSync – skill-based peer matching & project board

One folder, one command. FastAPI backend + plain HTML/JS frontend + Firebase.

```
skillsync1/
├── backend/
│   ├── .env.example        <- copy to .env
│   ├── requirements.txt
│   └── app/
│       ├── main.py         FastAPI app (also serves the website)
│       ├── config.py       reads .env
│       ├── store.py        Firestore  OR  local JSON file (same interface)
│       ├── auth.py         Firebase ID-token check + role guards
│       ├── matching.py     the peer-matching + group-building algorithm
│       ├── seed.py         demo users / settings
│       ├── utils.py
│       └── routes/         auth_routes, people, groups, content, admin
└── frontend/
    ├── index.html
    ├── css/styles.css
    └── js/                 app, router, pages, actions, api, auth, ui, state, config
```

## 1. Run it in VS Code (demo mode - no Firebase needed)

**Easiest (Windows):** in the VS Code terminal, from the folder that contains `backend` and `frontend`:

```
.\run.bat
```

(or double-click `run.bat` in File Explorer). It creates the virtual environment, installs the packages and starts the server.
**Mac / Linux:** `bash run.sh`

Then open **http://localhost:8000** and sign in with `student1` / `demo123` (also `teacher1`, `admin`; pick the role in the dropdown).

**Manual way** (same thing, step by step), from the `backend` folder:

```
python -m venv .venv
.venv\Scripts\activate            (Mac/Linux: source .venv/bin/activate)
pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```

If PowerShell says scripts are disabled, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or just use `run.bat`.
Demo data is saved in `backend/data/demo_db.json`; delete it (or use Admin > Settings > Reset) to start over.

## 2. Link Firebase (real database + real logins)

1. Go to <https://console.firebase.google.com> → **Add project**.
2. **Build → Authentication → Get started → Sign-in method → Email/Password → Enable.**
3. **Build → Firestore Database → Create database** (start in *production mode*; the backend uses the Admin SDK, so no rules are needed for it).
4. **Project settings (gear) → Service accounts → Generate new private key.**
   Save the file as `backend/serviceAccountKey.json`.
5. **Project settings → General → Your apps → Web app (`</>`)** → register an app and copy the config values.
6. Edit `backend/.env`:

```
USE_FIREBASE=true
FIREBASE_CREDENTIALS=serviceAccountKey.json
FIREBASE_API_KEY=...
FIREBASE_AUTH_DOMAIN=...
FIREBASE_PROJECT_ID=...
FIREBASE_STORAGE_BUCKET=...
FIREBASE_MESSAGING_SENDER_ID=...
FIREBASE_APP_ID=...
ADMIN_EMAILS=your-email@example.com
TEACHER_EMAILS=teacher@example.com
```

7. Install the Firebase package once (`pip install -r requirements-firebase.txt` inside the backend `.venv`), then restart the server. The login page now shows **Sign in / Create account**.
   Sign up with the e-mail you put in `ADMIN_EMAILS` to become admin; everyone else becomes a student.
   The admin can add teachers/students from the **Students** and **Teachers** pages.
8. *(Optional)* create the demo accounts in Firebase too (`student1@skillsync.demo` … password `demo123`):

```bash
cd backend
python -m app.seed --firebase
```

**How the link works:** the browser signs in with Firebase Auth and gets an ID token → every API call sends it as `Authorization: Bearer <token>` → the backend verifies it with `firebase_admin` → data is read/written in Firestore through `store.py`.
Never commit `.env` or `serviceAccountKey.json` (they are in `.gitignore`).

## 3. What was added to your original HTML demo

All original screens are kept (Dashboard, Profile, Find Peers, Groups, Group Chat, Project Board, Study Planner, Resources, Notifications, Group Formation, Announcements, Students, Teachers, Projects, Settings). New for skill-based matching:

| Feature | Where |
|---|---|
| **Skills I want to learn** + **skill exchange** score (who can teach whom) | My Profile, Find Peers |
| "Why this match?" – plain-English reasons and a score breakdown per factor | Find Peers |
| Search / filter peers by skill, subject, availability, minimum score | Find Peers |
| Connection requests (send / accept / decline / remove) | Find Peers, Connections |
| Peer **skill endorsements** (click a skill tag) | Find Peers, My Profile |
| **Skill Insights**: skills the class has, what people want, skill gaps | Skill Insights, Dashboard |
| Team skill coverage + average match + low-match warning on groups | My Groups |
| Real notifications (group assigned, task assigned, request, announcement) | Notifications |
| Group chat that refreshes by itself every 4 s | Group Chat |
| Resources shared with everyone or one group, clickable links | Resources |
| Admin-adjustable matching weights, role changes, JSON backup | Settings, Students |
| Real sign-in with Firebase, server-side role checks | everywhere |

## 4. How the match score works (`backend/app/matching.py`)

`score = weighted average of`

* **skills** – complementary skills (the original formula)
* **exchange** – share of each person's "want to learn" list the other can teach
* **subjects / interests / availability** – overlap
* **roles** – *different* preferred roles score higher (changed from the original, which rewarded identical roles; a team needs a mix)

Default weights 25 / 20 / 15 / 15 / 15 / 10, editable by the admin. Group generation starts each group with the student who has the most skills and adds whoever best fits the current members; a lone leftover student joins the smallest group, so a group can be one larger than the chosen size.

## 5. Troubleshooting

* **"Cannot reach the SkillSync server"** – the backend is not running; start `uvicorn` in `backend`.
* **"Firebase web settings are missing"** – fill the `FIREBASE_*` web values in `.env` and restart.
* **`auth/operation-not-allowed`** – enable Email/Password sign-in (step 2).
* **403 / "not allowed"** – your account role is `student`; add your e-mail to `ADMIN_EMAILS` and sign in again.
* Using VS Code **Live Server** (port 5500) also works: the frontend then calls the API on port 8000.
