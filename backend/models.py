"""Pydantic models for the API's requests and responses."""

from typing import Optional

from pydantic import BaseModel, Field

# CS2's share-code format since its September 2026 crosshair update.
CODE_PATTERN = r"^CS[A-Za-z0-9]{44}$"


# ---------- Crosshairs ----------


class CrosshairPixels(BaseModel):
    """The crosshair's size in screen pixels at 1080p."""

    length: int
    thickness: int
    gap: int
    outline: int


class CrosshairSettings(BaseModel):
    """The values as set in CS2's crosshair settings."""

    length: int
    thickness: int
    gap: int
    outline: str
    screen_height: int
    outline_color: list[int]


class CrosshairLook(BaseModel):
    """What the crosshair looks like, decoded from its share code.

    gap, size and thickness are in the units of the old crosshair system, so
    app versions from before the September 2026 update still draw it right;
    `pixels` and `settings` give the current values.
    """

    format: str = "cs2"
    style: str
    color: str
    red: int
    green: int
    blue: int
    alpha: int
    alpha_enabled: bool
    gap: float
    size: float
    thickness: float
    outline_enabled: bool
    outline_thickness: float
    center_dot: bool
    t_style: bool
    follow_recoil: bool
    pixels: Optional[CrosshairPixels] = None
    settings: Optional[CrosshairSettings] = None


class CrosshairOut(BaseModel):
    id: int
    name: str
    share_code: str = Field(pattern=CODE_PATTERN)
    player: Optional[str] = None
    team: Optional[str] = None
    source: str
    source_url: str
    created_at: str
    last_seen_at: str
    look: Optional[CrosshairLook] = None


# ---------- Shared base for settings ----------


class _ProSettingBase(BaseModel):
    """Fields every scraped pro preset has."""

    id: int
    name: str
    player: Optional[str] = None
    team: Optional[str] = None
    settings: dict[str, str]
    source: str
    source_url: str
    created_at: str
    last_seen_at: str


# ---------- Video settings ----------


class VideoSettingOut(_ProSettingBase):
    resolution: Optional[str] = None
    aspect_ratio: Optional[str] = None


# ---------- FOV / viewmodel settings ----------


class FovSettingOut(_ProSettingBase):
    fov: Optional[str] = None
    offset_x: Optional[str] = None
    offset_y: Optional[str] = None
    offset_z: Optional[str] = None


# ---------- Mouse settings ----------


class MouseSettingOut(_ProSettingBase):
    sensitivity: Optional[str] = None
    dpi: Optional[str] = None
    edpi: Optional[str] = None

