/**
 * Decode a CS2 crosshair share code into its look, on this PC. Same rules as
 * backend\crosshair_code.py, which also lists the byte layout.
 *
 * Since CS2's September 2026 update a code is "CS" + 44 characters (32 bytes
 * in base 57). Older codes, CSGO-xxxxx-... (18 bytes), are still read for a
 * preview, though CS2 no longer imports them. In both, byte 0 is a checksum
 * of the rest, so a bad code gives null instead of garbage.
 */
import type { CrosshairLook } from './api'

const DICTIONARY = 'ABCDEFGHJKLMNOPQRSTUVWXYZabcdefhijkmnopqrstuvwxyz23456789'
const STYLES = ['Default', 'Default Static', 'Classic', 'Classic Dynamic', 'Classic Static']
const COLORS = ['Red', 'Green', 'Yellow', 'Blue', 'Cyan', 'Custom']
const PRESET_RGB = [
  [250, 50, 50],
  [50, 250, 50],
  [250, 250, 50],
  [50, 50, 250],
  [50, 250, 250]
]

const signed = (byte: number) => (byte > 127 ? byte - 256 : byte)

const STYLES_CS2 = [
  'Dynamic Cross',
  'Dynamic Circle',
  'Dynamic Cross (Classic)',
  'Static Circle',
  'Static Cross',
  'Dynamic Cross (Legacy/Shot Feedback)',
  'Dot Only',
  'Dynamic Quadrant',
  'Static Square',
  'Static Quadrant'
]
const OUTLINES = ['No', 'Yes', 'Half']
const CODE_RE = /^CS[A-Za-z0-9]{44}$/
const LEGACY_CODE_RE = /^CSGO(-[A-Za-z0-9]{5}){5}$/

/** The code's bytes, or null if a character or the checksum is wrong. */
function toBytes(chars: string, size: number): number[] | null {
  let n = 0n
  for (const ch of [...chars].reverse()) {
    const index = DICTIONARY.indexOf(ch)
    if (index < 0) return null
    n = n * 57n + BigInt(index)
  }
  const b = new Array<number>(size)
  for (let i = size - 1; i >= 0; i--) {
    b[i] = Number(n & 0xffn)
    n >>= 8n
  }
  if (n !== 0n) return null
  if (b.slice(1).reduce((sum, x) => sum + x, 0) % 256 !== b[0]) return null
  return b
}

export function decodeShareCode(code: string): CrosshairLook | null {
  if (CODE_RE.test(code)) return decodeCurrent(code)
  if (LEGACY_CODE_RE.test(code)) return decodeLegacy(code)
  return null
}

function decodeCurrent(code: string): CrosshairLook | null {
  const b = toBytes(code.slice(2), 32)
  if (!b) return null
  const height = b[2] | (b[3] << 8)
  let gap = b[14] | (b[15] << 8)
  if (gap & 0x8000) gap -= 0x10000
  const length = b[16]
  const thickness = b[13] & 63
  const outline = b[13] >> 6
  const style = b[4] & 31

  // Pixels at 1080p, which the preview draws one grid square per pixel.
  const scale = height ? 1080 / height : 1
  const round = (x: number) => Math.floor(x + 0.5)
  const pixels = {
    length: length ? Math.max(1, round(length * scale)) : 0,
    thickness: thickness ? Math.max(1, round(thickness * scale)) : 0,
    gap: round(gap * scale),
    outline: outline ? 1 : 0
  }
  return {
    format: 'cs2',
    style: STYLES_CS2[style] ?? `Style ${style}`,
    color: 'Custom',
    red: b[5],
    green: b[6],
    blue: b[7],
    alpha: b[8],
    alpha_enabled: true,
    gap: pixels.gap - 5,
    size: pixels.length / 2,
    thickness: pixels.thickness / 2,
    outline_enabled: outline > 0,
    outline_thickness: outline === 2 ? 0.5 : outline,
    center_dot: Boolean(b[4] & 64),
    t_style: Boolean(b[4] & 128),
    follow_recoil: Boolean(b[4] & 32),
    pixels,
    settings: {
      length,
      thickness,
      gap,
      outline: OUTLINES[outline] ?? String(outline),
      screen_height: height,
      outline_color: [b[9], b[10], b[11], b[12]]
    }
  }
}

function decodeLegacy(code: string): CrosshairLook | null {
  const b = toBytes(code.replace(/^CSGO/, '').replace(/-/g, ''), 18)
  if (!b) return null
  const color = b[10] & 7
  const [red, green, blue] = color >= 5 ? [b[4], b[5], b[6]] : PRESET_RGB[color]
  return {
    format: 'legacy',
    style: STYLES[Math.min((b[13] & 0xf) >> 1, STYLES.length - 1)],
    color: COLORS[Math.min(color, COLORS.length - 1)],
    red,
    green,
    blue,
    alpha: b[7],
    alpha_enabled: Boolean((b[13] >> 4) & 4),
    gap: signed(b[2]) / 10,
    size: (b[14] | ((b[15] & 0x1f) << 8)) / 10,
    thickness: b[12] / 10,
    outline_enabled: Boolean(b[10] & 8),
    outline_thickness: b[3] / 2,
    center_dot: Boolean((b[13] >> 4) & 1),
    t_style: Boolean((b[13] >> 4) & 8),
    follow_recoil: Boolean(b[8] & 0x80)
  }
}
