"""Decode a CS2 crosshair share code (CSGO-xxxxx-...) into its settings.

A share code is an 18-byte value written in base 57. Byte 0 is a checksum
(sum of the other bytes mod 256), so a wrong decode is detected instead of
returning garbage. Used to draw crosshair previews in the UI.
"""

DICTIONARY = "ABCDEFGHJKLMNOPQRSTUVWXYZabcdefhijkmnopqrstuvwxyz23456789"
STYLES = ["Default", "Default Static", "Classic", "Classic Dynamic", "Classic Static"]
COLORS = ["Red", "Green", "Yellow", "Blue", "Cyan", "Custom"]
# RGB used by the game for the preset colours (index 5 = custom r/g/b).
PRESET_RGB = [(250, 50, 50), (50, 250, 50), (250, 250, 50), (50, 50, 250), (50, 250, 250)]


def _to_bytes(code: str) -> bytes:
    chars = code.removeprefix("CSGO").replace("-", "")
    if len(chars) != 25:
        raise ValueError("share code must have 25 characters after CSGO")
    number = 0
    for ch in reversed(chars):
        index = DICTIONARY.find(ch)
        if index < 0:
            raise ValueError(f"invalid character {ch!r}")
        number = number * len(DICTIONARY) + index
    return number.to_bytes(18, "big")


def _signed(byte: int) -> int:
    return byte - 256 if byte > 127 else byte


def decode(code: str) -> dict:
    """Return the crosshair settings stored in a share code."""
    b = _to_bytes(code)
    if sum(b[1:]) % 256 != b[0]:
        raise ValueError("share code checksum does not match")
    color = b[10] & 7
    red, green, blue = (b[4], b[5], b[6]) if color >= 5 else PRESET_RGB[color]
    return {
        "style": STYLES[min((b[13] & 0xF) >> 1, len(STYLES) - 1)],
        "color": COLORS[min(color, len(COLORS) - 1)],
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
    }
