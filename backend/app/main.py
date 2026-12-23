"""
SkillSync API + website in one server.

Run from the `backend` folder:
    uvicorn app.main:app --reload
then open http://localhost:8000
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import config
from .routes import admin, auth_routes, content, groups, people
from .seed import seed_if_empty
from .store import db


@asynccontextmanager
async def lifespan(app: FastAPI):
    seed_if_empty()
    print(f"\n  SkillSync is using: {db.kind}")
    print("  Open http://localhost:8000\n")
    yield


app = FastAPI(title="SkillSync API", version="1.0", lifespan=lifespan)

if config.CORS_ORIGINS:
    app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS,
                       allow_methods=["*"], allow_headers=["*"])

for module in (auth_routes, people, groups, content, admin):
    app.include_router(module.router)


@app.get("/api/health")
def health():
    return {"status": "ok", "database": db.kind}


# The website (frontend folder) is served from "/" - must be mounted last.
app.mount("/", StaticFiles(directory=config.FRONTEND_DIR, html=True), name="frontend")
