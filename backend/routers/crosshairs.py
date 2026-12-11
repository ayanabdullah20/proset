"""Public read-only endpoints for stored pro crosshair codes."""

from fastapi import APIRouter, Depends, HTTPException, Query

from crosshair_code import decode
from database import get_db
from models import CrosshairOut

router = APIRouter(prefix="/crosshairs", tags=["crosshairs"])


def with_look(row) -> dict:
    """Add the decoded look (None if the code can't be decoded)."""
    data = dict(row)
    try:
        data["look"] = decode(data["share_code"])
    except ValueError:
        data["look"] = None
    return data


@router.get("", response_model=list[CrosshairOut])
def latest_crosshairs(limit: int = Query(10, ge=1, le=200), conn=Depends(get_db)):
    """The most recently seen pro crosshair codes (10 by default)."""
    rows = conn.execute(
        "SELECT * FROM crosshairs ORDER BY last_seen_at DESC, id DESC LIMIT ?", (limit,)
    ).fetchall()
    return [with_look(row) for row in rows]


@router.get("/{crosshair_id}", response_model=CrosshairOut)
def get_crosshair(crosshair_id: int, conn=Depends(get_db)):
    row = conn.execute("SELECT * FROM crosshairs WHERE id = ?", (crosshair_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Crosshair not found")
    return with_look(row)
