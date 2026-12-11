// Builds the app icons from build/icon.svg and build/icon-small.svg:
//   build/icon.ico  Windows icon (16-256 px), used for the exe, installer and shortcuts
//   build/icon.png  512 px, used as the window icon
// Run with `npm run icons` (it runs under Electron, which renders the SVGs).
import { app, BrowserWindow } from 'electron'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const build = join(dirname(fileURLToPath(import.meta.url)), '..', 'build')
const RENDER = 1024
const SMALL = [16, 24, 32, 48] // drawn from icon-small.svg (thicker crosshair)
const LARGE = [64, 128, 256]

let win = null

/** Draw an SVG at RENDER x RENDER on a transparent page and return the image. */
async function render(svgFile) {
  const svg = readFileSync(join(build, svgFile), 'utf8')
  // One offscreen window for every render (a second one fails to load).
  win ??= new BrowserWindow({
    width: RENDER,
    height: RENDER,
    show: false,
    frame: false,
    transparent: true,
    useContentSize: true,
    webPreferences: { offscreen: true }
  })
  // The image fills the window whatever its size, so nothing is cropped.
  const html = `<html><body style="margin:0;overflow:hidden;background:transparent">
    <img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" style="display:block;width:100vw;height:100vh"></body></html>`
  const page = join(tmpdir(), `proset-icon-${process.pid}-${svgFile}.html`)
  writeFileSync(page, html)
  try {
    await win.loadFile(page)
  } finally {
    rmSync(page, { force: true })
  }
  await new Promise((r) => setTimeout(r, 300))
  let image = await win.webContents.capturePage()
  const { width, height } = image.getSize()
  if (width !== height) throw new Error(`Render came out ${width}x${height}, not square`)
  if (width !== RENDER) image = image.resize({ width: RENDER, height: RENDER, quality: 'best' })
  return image
}

/** An .ico holding PNG images (supported since Windows Vista). */
function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2) // 1 = icon
  header.writeUInt16LE(pngs.length, 4)
  let offset = header.length
  pngs.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i
    header.writeUInt8(size >= 256 ? 0 : size, at) // 0 means 256
    header.writeUInt8(size >= 256 ? 0 : size, at + 1)
    header.writeUInt8(0, at + 2) // no palette
    header.writeUInt8(0, at + 3)
    header.writeUInt16LE(1, at + 4) // colour planes
    header.writeUInt16LE(32, at + 6) // bits per pixel
    header.writeUInt32LE(data.length, at + 8)
    header.writeUInt32LE(offset, at + 12)
    offset += data.length
  })
  return Buffer.concat([header, ...pngs.map((p) => p.data)])
}

// Render at exactly 1 pixel per CSS pixel, whatever the display scaling.
app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  try {
    const large = await render('icon.svg')
    const small = await render('icon-small.svg')
    const at = (img, size) => ({ size, data: img.resize({ width: size, height: size, quality: 'best' }).toPNG() })
    const pngs = [...SMALL.map((s) => at(small, s)), ...LARGE.map((s) => at(large, s))]
    writeFileSync(join(build, 'icon.ico'), ico(pngs))
    writeFileSync(join(build, 'icon.png'), at(large, 512).data)
    // ICON_PREVIEW_DIR=<folder> also saves some sizes as PNGs to look at.
    const previews = process.env.ICON_PREVIEW_DIR
    if (previews) for (const p of pngs) writeFileSync(join(previews, `icon-${p.size}.png`), p.data)
    console.log(`Wrote build/icon.ico (${pngs.map((p) => p.size).join(', ')} px) and build/icon.png (512 px)`)
  } catch (err) {
    console.error(err)
    process.exitCode = 1
  } finally {
    app.quit()
  }
})
