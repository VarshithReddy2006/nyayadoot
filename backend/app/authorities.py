"""Independent Authority Registry loader and query helpers (Stage 2B)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parents[2] / "data"


def _load_authorities() -> list[dict[str, Any]]:
    path = DATA_DIR / "kb_authorities.json"
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


AUTHORITIES: list[dict[str, Any]] = _load_authorities()
_AUTHORITIES_BY_ID: dict[str, dict[str, Any]] = {a["authority_id"]: a for a in AUTHORITIES}


def list_authorities() -> list[dict[str, Any]]:
    """Return all registered authorities as shallow-copied dicts."""
    return [dict(a) for a in AUTHORITIES]


def get_authority_by_id(authority_id: str | None) -> dict[str, Any] | None:
    """Validate and return an authority record by exact authority_id, rejecting invalid IDs."""
    if not authority_id or not isinstance(authority_id, str):
        return None
    rec = _AUTHORITIES_BY_ID.get(authority_id.strip())
    return dict(rec) if rec else None


def get_authorities_for_category(category_id: str | None) -> list[dict[str, Any]]:
    """Return all registered authorities whose supported_categories includes category_id."""
    if not category_id:
        return []
    return [dict(a) for a in AUTHORITIES if category_id in (a.get("supported_categories") or [])]
