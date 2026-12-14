"""CS2 crosshair share codes: build them from crosshair settings and read them back.

CS2's September 2026 update replaced the crosshair system and its codes.
Codes from before it (CSGO-xxxxx-xxxxx-xxxxx-xxxxx-xxxxx) no longer import.

The current format is "CS" plus 44 characters: a 32-byte value written in
base 57, lowest digit first. Byte 0 is a checksum (the sum of the other
bytes mod 256), so a wrong decode is detected instead of returning garbage.

    0      checksum          13     thickness (bits 0-5), outline 0/1/2 (bits 6-7)
    1      version (1)       14-15  gap, signed 16-bit little-endian
    2-3    screen height     16     length
    4      style (bits 0-4), 17     dynamic spread limit
           follow recoil 32,  18-21  split distance (7 bits), inner split alpha,
           dot 64, T 128             outer split alpha, split size ratio
    5-8    red green blue alpha      (7 bits each, x100), scope dot colour (bit 28)
    9-12   outline r g b a   22     scope dot scale (x100, from 0.1)

encode_settings() follows prosettings.net's own code builder (the "copy
crosshair code" button on its player pages), so a code made here matches the
one the site shows for the same settings, byte for byte.
"""

import math
import re

DICTIONARY = "ABCDEFGHJKLMNOPQRSTUVWXYZabcdefhijkmnopqrstuvwxyz23456789"
BASE = len(DICTIONARY)

CODE_RE = re.compile(r"^CS[A-Za-z0-9]{44}$")
LEGACY_CODE_RE = re.compile(r"^CSGO(-[A-Za-z0-9]{5}){5}$")

# Style index -> names the settings use for it (the first is what we show).
STYLES = [
    ["Dynamic Cross"],
    ["Dynamic Circle"],
    ["Dynamic Cross (Classic)", "Dynamic Cross (Legacy)"],
    ["Static Circle"],
    ["Static Cross"],
    ["Dynamic Cross (Legacy/Shot Feedback)", "Static Cross (Shot Feedback)"],
    ["Dot Only"],
    ["Dynamic Quadrant", "Dynamic Quad"],
    ["Static Square"],
    ["Static Quadrant"],
]
_STYLE_INDEX = {_name.lower().replace(" ", "_"): i for i, names in enumerate(STYLES) for _name in names}
_YES = ("yes", "true", "1")
_OUTLINE = {"no": 0, "false": 0, "0": 0, "yes": 1, "true": 1, "1": 1, "half": 2, "2": 2}
OUTLINES = ["No", "Yes", "Half"]

# A look's pixels are given as they appear at this screen height.
PREVIEW_HEIGHT = 1080

_JS_NUMBER_RE = re.compile(r"^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$")


# ---------- Small JavaScript equivalents ----------


def _js_number(text: str) -> float:
    """Number(text) for the decimal strings settings use; NaN if not a number."""
    text = text.strip()
    if text == "":
        return 0.0
    return float(text) if _JS_NUMBER_RE.match(text) else math.nan


def _js_round(x: float) -> int:
    """Math.round: halves go up (Python's round() goes to even)."""
    return math.floor(x + 0.5)


def _clamp_int(value: float, low: int, high: int) -> int:
    value = 0 if math.isnan(value) else value
    return max(low, min(high, _js_round(value)))


def _scaled(value: float, low: float, high: float) -> int:
    """A fraction stored as hundredths above `low`."""
    return _js_round(100 * (min(max(value, low), high) - low))


# ---------- Settings -> code ----------


def config_from_settings(settings: dict[str, str]) -> dict:
    """Crosshair values from console-variable settings, with CS2's defaults
    for anything missing. Keys are console variables (cl_crosshair_length);
    values are as listed, e.g. "Static Cross", "Yes", "-2"."""
    s = {key.lower(): re.sub(r"\s+", "_", str(value).strip()).lower() for key, value in settings.items()}

    def number(key: str, default: float) -> float:
        value = _js_number(s[key]) if key in s else math.nan
        return value if math.isfinite(value) else default

    def yes(key: str) -> bool:
        return s.get(key) in _YES

    style = _STYLE_INDEX.get(s.get("cl_crosshairstyle", ""), -1)
    return {
        "style": number("cl_crosshairstyle", 7) if style < 0 else style,
        "follow_recoil": yes("cl_crosshair_recoil"),
        "outline": _OUTLINE.get(s.get("cl_crosshair_drawoutline", ""), 1),
        "center_dot": yes("cl_crosshairdot"),
        "t_style": yes("cl_crosshair_t"),
        "red": number("cl_crosshaircolor_r", 0),
        "green": number("cl_crosshaircolor_g", 255),
        "blue": number("cl_crosshaircolor_b", 0),
        "alpha": number("cl_crosshaircolor_a", 255),
        "gap": number("cl_crosshair_gap", 4),
        "length": number("cl_crosshair_length", 8),
        "thickness": number("cl_crosshair_thickness", 2),
        "spread_limit": number("cl_crosshair_dynamic_spread_limit", 255),
        "split_distance": number("cl_crosshair_dynamic_splitdist", 3),
        "inner_split_alpha": number("cl_crosshair_dynamic_splitalpha_innermod", 0),
        "outer_split_alpha": number("cl_crosshair_dynamic_splitalpha_outermod", 1),
        "split_size_ratio": number("cl_crosshair_dynamic_maxdist_splitratio", 1),
        "screen_height": number("cl_crosshair_screen_height", 1080),
        "outline_red": number("cl_crosshairoutline_r", 0),
        "outline_green": number("cl_crosshairoutline_g", 0),
        "outline_blue": number("cl_crosshairoutline_b", 0),
        "outline_alpha": number("cl_crosshairoutline_a", number("cl_crosshaircolor_a", 255)),
        "scope_dot_use_color": yes("cl_ironsight_usecrosshaircolor"),
        "scope_dot_scale": number("cl_ironsight_dot_scale", 1),
    }


def encode(c: dict) -> str:
    """A share code from config_from_settings() values."""
    gap = _clamp_int(c["gap"], -3840, 3840) & 0xFFFF
    height = _clamp_int(c["screen_height"], 240, 65535)
    split = (
        _clamp_int(c["split_distance"], 0, 127)
        | _scaled(c["inner_split_alpha"], 0, 1) << 7
        | _scaled(c["outer_split_alpha"], 0.3, 1) << 14
        | _scaled(c["split_size_ratio"], 0, 1) << 21
        | (1 << 28 if c["scope_dot_use_color"] else 0)
    )
    data = [
        0, 1,
        height & 0xFF, height >> 8,
        (int(c["style"]) & 31)
        | (32 if c["follow_recoil"] else 0)
        | (64 if c["center_dot"] else 0)
        | (128 if c["t_style"] else 0),
        *(_clamp_int(c[k], 0, 255) for k in ("red", "green", "blue", "alpha")),
        *(_clamp_int(c[k], 0, 255) for k in ("outline_red", "outline_green", "outline_blue", "outline_alpha")),
        _clamp_int(c["thickness"], 0, 32) | _clamp_int(c["outline"], 0, 2) << 6,
        gap & 0xFF, gap >> 8,
        _clamp_int(c["length"], 0, 255),
        _clamp_int(c["spread_limit"], 0, 255),
        split & 0xFF, (split >> 8) & 0xFF, (split >> 16) & 0xFF, (split >> 24) & 0xFF,
        _scaled(c["scope_dot_scale"], 0.1, 2),
        *([0] * 9),
    ]
    data[0] = sum(data[1:]) & 0xFF
    number = int.from_bytes(bytes(data), "big")
    chars = []
    for _ in range(44):
        number, digit = divmod(number, BASE)
        chars.append(DICTIONARY[digit])
    return "CS" + "".join(chars)


def encode_settings(settings: dict[str, str]) -> str:
    return encode(config_from_settings(settings))


# ---------- Code -> look ----------


def _to_bytes(chars: str, size: int) -> bytes:
    number = 0
    for ch in reversed(chars):
        index = DICTIONARY.find(ch)
        if index < 0:
            raise ValueError(f"invalid character {ch!r}")
        number = number * BASE + index
    try:
        b = number.to_bytes(size, "big")
    except OverflowError:
        raise ValueError("share code is out of range") from None
    if sum(b[1:]) % 256 != b[0]:
        raise ValueError("share code checksum does not match")
    return b


def _decode_current(code: str) -> dict:
    b = _to_bytes(code[2:], 32)
    height = b[2] | b[3] << 8
    gap = b[14] | b[15] << 8
    gap = gap - 0x10000 if gap & 0x8000 else gap
    length, thickness, outline = b[16], b[13] & 63, b[13] >> 6
    style = b[4] & 31

    # Pixels at 1080p, which the app draws one grid square per pixel.
    scale = PREVIEW_HEIGHT / height if height else 1
    px = {
        "length": max(1, _js_round(length * scale)) if length else 0,
        "thickness": max(1, _js_round(thickness * scale)) if thickness else 0,
        "gap": _js_round(gap * scale),
        "outline": 1 if outline else 0,
    }
    return {
        "format": "cs2",
        "style": STYLES[style][0] if style < len(STYLES) else f"Style {style}",
        "color": "Custom",
        "red": b[5],
        "green": b[6],
        "blue": b[7],
        "alpha": b[8],
        "alpha_enabled": True,
        # The same pixels in the old units, for app versions that only know them.
        "gap": px["gap"] - 5,
        "size": px["length"] / 2,
        "thickness": px["thickness"] / 2,
        "outline_enabled": outline > 0,
        "outline_thickness": 0.5 if outline == 2 else float(outline),
        "center_dot": bool(b[4] & 64),
        "t_style": bool(b[4] & 128),
        "follow_recoil": bool(b[4] & 32),
        "pixels": px,
        # As set in the game.
        "settings": {
            "length": length,
            "thickness": thickness,
            "gap": gap,
            "outline": OUTLINES[outline] if outline < len(OUTLINES) else str(outline),
            "screen_height": height,
            "outline_color": [b[9], b[10], b[11], b[12]],
        },
    }


# Legacy (before September 2026): 18 bytes, CSGO-xxxxx-... Still read so
# older saved codes get a preview, though CS2 no longer imports them.
LEGACY_STYLES = ["Default", "Default Static", "Classic", "Classic Dynamic", "Classic Static"]
LEGACY_COLORS = ["Red", "Green", "Yellow", "Blue", "Cyan", "Custom"]
LEGACY_RGB = [(250, 50, 50), (50, 250, 50), (250, 250, 50), (50, 50, 250), (50, 250, 250)]


def _signed(byte: int) -> int:
    return byte - 256 if byte > 127 else byte


def _decode_legacy(code: str) -> dict:
    b = _to_bytes(code.removeprefix("CSGO").replace("-", ""), 18)
    color = b[10] & 7
    red, green, blue = (b[4], b[5], b[6]) if color >= 5 else LEGACY_RGB[color]
    return {
        "format": "legacy",
        "style": LEGACY_STYLES[min((b[13] & 0xF) >> 1, len(LEGACY_STYLES) - 1)],
        "color": LEGACY_COLORS[min(color, len(LEGACY_COLORS) - 1)],
        "red": red,
        "green": green,
        "blue": blue,
        "alpha": b[7],
        "alpha_enabled": bool((b[13] >> 4) & 4),
        "gap": _signed(b[2]) / 10,
        "size": (b[14] | ((b[15] & 0x1F) << 8)) / 10,
        "thickness": b[12] / 10,
        "outline_enabled": bool(b[10] & 8),
        "outline_thickness": b[3] / 2,
        "center_dot": bool((b[13] >> 4) & 1),
        "t_style": bool((b[13] >> 4) & 8),
        "follow_recoil": bool(b[8] & 0x80),
        "pixels": None,
        "settings": None,
    }


def decode(code: str) -> dict:
    """The crosshair stored in a share code, in either format."""
    if CODE_RE.fullmatch(code):
        return _decode_current(code)
    if LEGACY_CODE_RE.fullmatch(code):
        return _decode_legacy(code)
    raise ValueError("not a CS2 crosshair share code")
