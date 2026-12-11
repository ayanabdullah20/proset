/**
 * Decode a CS2 crosshair share code (CSGO-xxxxx-...) into its look, on this PC.
 * Same rules as backend\crosshair_code.py: 18 bytes in base 57, byte 0 is a
 * checksum of the rest, so a bad code gives null instead of garbage.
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

export function decodeShareCode(code: string): CrosshairLook | null {
  const chars = code.replace(/^CSGO/, '').replace(/-/g, '')
  if (chars.length !== 25) return null
  let n = 0n
  for (const ch of [...chars].reverse()) {
    const index = DICTIONARY.indexOf(ch)
    if (index < 0) return null
    n = n * 57n + BigInt(index)
  }
  const b = new Array<number>(18)
  for (let i = 17; i >= 0; i--) {
    b[i] = Number(n & 0xffn)
    n >>= 8n
  }
  if (n !== 0n) return null
  if (b.slice(1).reduce((sum, x) => sum + x, 0) % 256 !== b[0]) return null

  const color = b[10] & 7
  const [red, green, blue] = color >= 5 ? [b[4], b[5], b[6]] : PRESET_RGB[color]
  return {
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
