"""
One tiny data-access layer with two interchangeable back ends:

  * FirestoreStore - real Firebase Firestore (USE_FIREBASE=true)
  * MemoryStore    - JSON file on disk, for running without Firebase

Every route talks to `db` only, so the rest of the code does not care which
one is active.  Documents are plain dicts; the document id is returned as "id".
"""
import json
import threading
import uuid
from datetime import datetime, timezone

from . import config


def new_id() -> str:
    return uuid.uuid4().hex[:20]


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _strip(data: dict) -> dict:
    return {k: v for k, v in data.items() if k != "id"}


class MemoryStore:
    kind = "demo (local JSON file)"

    def __init__(self):
        self.path = config.DATA_DIR / "demo_db.json"
        self.lock = threading.RLock()
        self.data: dict[str, dict[str, dict]] = {}
        if self.path.exists():
            try:
                self.data = json.loads(self.path.read_text(encoding="utf-8"))
            except Exception:
                self.data = {}

    def _save(self):
        config.DATA_DIR.mkdir(exist_ok=True)
        self.path.write_text(json.dumps(self.data, indent=1), encoding="utf-8")

    def list(self, col, **filters):
        with self.lock:
            rows = [{**v, "id": k} for k, v in self.data.get(col, {}).items()]
        return [r for r in rows if all(r.get(k) == v for k, v in filters.items())]

    def get(self, col, doc_id):
        with self.lock:
            row = self.data.get(col, {}).get(doc_id)
            return {**row, "id": doc_id} if row is not None else None

    def put(self, col, doc_id, data):
        with self.lock:
            self.data.setdefault(col, {})[doc_id] = _strip(json.loads(json.dumps(data)))
            self._save()

    def update(self, col, doc_id, patch):
        with self.lock:
            row = self.data.setdefault(col, {}).setdefault(doc_id, {})
            row.update(_strip(json.loads(json.dumps(patch))))
            self._save()

    def delete(self, col, doc_id):
        with self.lock:
            self.data.get(col, {}).pop(doc_id, None)
            self._save()

    def clear(self):
        with self.lock:
            self.data = {}
            self._save()


class FirestoreStore:
    kind = "Firebase Firestore"

    def __init__(self):
        import firebase_admin
        from firebase_admin import credentials, firestore

        if not config.FIREBASE_CREDENTIALS.exists():
            raise RuntimeError(
                f"USE_FIREBASE=true but the service-account key was not found at "
                f"{config.FIREBASE_CREDENTIALS}. Download it from Firebase Console > "
                f"Project settings > Service accounts."
            )
        if not firebase_admin._apps:
            firebase_admin.initialize_app(credentials.Certificate(str(config.FIREBASE_CREDENTIALS)))
        self.client = firestore.client()

    def list(self, col, **filters):
        from google.cloud.firestore_v1.base_query import FieldFilter

        q = self.client.collection(col)
        for k, v in filters.items():
            q = q.where(filter=FieldFilter(k, "==", v))
        return [{**d.to_dict(), "id": d.id} for d in q.stream()]

    def get(self, col, doc_id):
        snap = self.client.collection(col).document(doc_id).get()
        return {**snap.to_dict(), "id": snap.id} if snap.exists else None

    def put(self, col, doc_id, data):
        self.client.collection(col).document(doc_id).set(_strip(data))

    def update(self, col, doc_id, patch):
        self.client.collection(col).document(doc_id).set(_strip(patch), merge=True)

    def delete(self, col, doc_id):
        self.client.collection(col).document(doc_id).delete()

    def clear(self):
        raise RuntimeError("clear() is only available in demo mode")


db = FirestoreStore() if config.USE_FIREBASE else MemoryStore()
