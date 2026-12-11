/**
 * The 3D firing range behind the crosshair preview: a lit concrete wall, floor
 * and a few crates. The crosshair itself stays a pixel-exact SVG on top; this
 * scene only gives it a real, lit backdrop with depth.
 *
 * - Aiming moves the camera a little, so the range shifts with real parallax.
 * - Firing leaves a mark where the shot lands and kicks the camera up.
 * - Changing the backdrop glides the light, colours and camera to the new one
 *   (for "Sky", the camera tilts up over the wall).
 *
 * It draws only while something is moving and stops as soon as everything has
 * settled, so an idle preview costs nothing. With reduced motion turned on in
 * Windows, there is no parallax or kick and backdrop changes are instant.
 */
import * as THREE from 'three'
import type { Backdrop } from '../components/CrosshairPreview'

interface Look {
  background: THREE.Color
  wall: THREE.Color
  floor: THREE.Color
  hemi: number
  sun: number
  lamp: number
  lookY: number
}

const LOOKS: Record<Backdrop, { background: string; wall: string; floor: string; hemi: number; sun: number; lamp: number; lookY: number }> = {
  wall: { background: '#a9bccb', wall: '#d2cab9', floor: '#8f877a', hemi: 1.1, sun: 2.6, lamp: 0, lookY: 2.3 },
  dark: { background: '#101317', wall: '#3d434b', floor: '#24282d', hemi: 0.35, sun: 0.3, lamp: 70, lookY: 1.9 },
  sky: { background: '#8fb9da', wall: '#d2cab9', floor: '#8f877a', hemi: 1.25, sun: 2.8, lamp: 0, lookY: 6.4 }
}

const toLook = (b: Backdrop): Look => {
  const l = LOOKS[b]
  return { ...l, background: new THREE.Color(l.background), wall: new THREE.Color(l.wall), floor: new THREE.Color(l.floor) }
}

const CAMERA = new THREE.Vector3(0, 1.7, 8)
const WALL_TOP = 5.6

/** A plain grey concrete texture with faint formwork seams, drawn once. */
function concrete(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  const img = g.createImageData(256, 256)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 200 + Math.random() * 40
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v
    img.data[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  // Formwork seams, faint so they never read as the pixel grid.
  g.fillStyle = 'rgba(0,0,0,0.07)'
  g.fillRect(0, 0, 256, 1)
  g.fillRect(0, 0, 1, 256)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

interface Mark {
  mesh: THREE.Mesh
  age: number
}

export class Range {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60)
  private timer = new THREE.Timer()
  private hemi: THREE.HemisphereLight
  private sun: THREE.DirectionalLight
  private lamp: THREE.SpotLight
  private wallMat: THREE.MeshStandardMaterial
  private floorMat: THREE.MeshStandardMaterial
  private wall: THREE.Mesh
  private texture = concrete()
  private markGeo = new THREE.CircleGeometry(0.035, 16)
  private marks: Mark[] = []
  private ray = new THREE.Raycaster()
  /** What a shot can hit: the wall, floor and crates (not earlier marks). */
  private solids: THREE.Object3D[] = []

  private look: Look
  private target: Look
  private aim = new THREE.Vector2()
  private aimTarget = new THREE.Vector2()
  private recoil = 0
  private frame = 0
  private running = false
  private reducedMotion: MediaQueryList
  private disposed = false

  constructor(canvas: HTMLCanvasElement, size: number, backdrop: Backdrop) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(size, size, false)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

    this.look = toLook(backdrop)
    this.target = toLook(backdrop)

    // Wall and floor.
    this.texture.repeat.set(3, 1.5)
    this.wallMat = new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.92 })
    this.wall = new THREE.Mesh(new THREE.PlaneGeometry(16, WALL_TOP + 1), this.wallMat)
    this.wall.position.set(0, (WALL_TOP - 1) / 2, 0)
    this.wall.receiveShadow = true
    this.scene.add(this.wall)
    this.solids.push(this.wall)

    const floorTex = this.texture.clone()
    floorTex.repeat.set(6, 4)
    this.floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.96 })
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), this.floorMat)
    floor.rotation.x = -Math.PI / 2
    floor.position.set(0, 0, 6)
    floor.receiveShadow = true
    this.scene.add(floor)
    this.solids.push(floor)

    // A few crates, so the parallax has something at different depths.
    const crateMat = new THREE.MeshStandardMaterial({ color: '#6f5a3e', roughness: 0.8 })
    const crates: [number, number, number, number][] = [
      [-1.95, 0.55, 1.6, 1.1],
      [-1.0, 0.4, 2.3, 0.8],
      [-1.9, 1.55, 1.55, 0.9],
      [2.05, 0.6, 1.3, 1.2]
    ]
    for (const [x, y, z, s] of crates) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMat)
      box.position.set(x, y, z)
      box.rotation.y = (x * 0.37) % 0.4
      box.castShadow = box.receiveShadow = true
      this.scene.add(box)
      this.solids.push(box)
    }

    // Light: sky fill, a low sun, and a work lamp for the dark corner.
    this.hemi = new THREE.HemisphereLight('#dfe9f2', '#4a4238', this.look.hemi)
    this.scene.add(this.hemi)
    this.sun = new THREE.DirectionalLight('#fff3dc', this.look.sun)
    this.sun.position.set(-5, 8, 6)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1024, 1024)
    this.sun.shadow.camera.left = -8
    this.sun.shadow.camera.right = 8
    this.sun.shadow.camera.top = 8
    this.sun.shadow.camera.bottom = -2
    this.scene.add(this.sun)
    this.lamp = new THREE.SpotLight('#ffd9a0', this.look.lamp, 16, 0.55, 0.65, 1.2)
    this.lamp.position.set(1.5, 4.8, 4)
    this.lamp.target.position.set(0, 1.8, 0)
    this.lamp.castShadow = true
    this.scene.add(this.lamp, this.lamp.target)

    this.timer.connect(document)
    this.apply()
    this.render()
    this.reducedMotion.addEventListener('change', this.onMotionChange)
  }

  /** Glide to another backdrop's light and camera. */
  setBackdrop(backdrop: Backdrop) {
    this.target = toLook(backdrop)
    if (this.reducedMotion.matches) {
      this.look = toLook(backdrop)
      this.apply()
      this.render()
    } else this.wake()
  }

  /** Where the crosshair is, from -1 to 1 on each axis (null when not aiming). */
  setAim(x: number | null, y = 0) {
    if (this.reducedMotion.matches) return
    this.aimTarget.set(x ?? 0, y)
    this.wake()
  }

  /** A shot at the crosshair's position (-1 to 1 on each axis): a mark on what it hits, and a kick. */
  fire(x: number, y: number) {
    this.ray.setFromCamera(new THREE.Vector2(x, -y), this.camera)
    const hit = this.ray.intersectObjects(this.solids, false).find((h) => h.face)
    if (hit && hit.face) {
      const mat = new THREE.MeshBasicMaterial({ color: '#111', transparent: true, opacity: 0.85, depthWrite: false })
      const mark = new THREE.Mesh(this.markGeo, mat)
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
      mark.position.copy(hit.point).addScaledVector(normal, 0.004)
      mark.lookAt(hit.point.clone().add(normal))
      this.scene.add(mark)
      this.marks.push({ mesh: mark, age: 0 })
      if (this.marks.length > 8) this.removeMark(this.marks.shift()!)
    }
    if (!this.reducedMotion.matches) this.recoil = 1
    this.wake()
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.frame)
    this.reducedMotion.removeEventListener('change', this.onMotionChange)
    this.timer.dispose()
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose()
        ;(Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
          ;(m as THREE.MeshStandardMaterial).map?.dispose()
          m.dispose()
        })
      }
    })
    this.renderer.dispose()
  }

  private onMotionChange = () => {
    this.aimTarget.set(0, 0)
    this.wake()
  }

  private removeMark(m: Mark) {
    this.scene.remove(m.mesh)
    ;(m.mesh.material as THREE.Material).dispose()
  }

  private wake() {
    if (this.running || this.disposed) return
    this.running = true
    this.timer.reset()
    this.frame = requestAnimationFrame(this.tick)
  }

  private tick = (time: number) => {
    this.timer.update(time)
    const dt = Math.min(this.timer.getDelta(), 0.05)
    const ease = (rate: number) => 1 - Math.exp(-dt * rate)

    // Light and colours glide to the picked backdrop.
    const k = ease(5)
    const l = this.look
    const t = this.target
    l.background.lerp(t.background, k)
    l.wall.lerp(t.wall, k)
    l.floor.lerp(t.floor, k)
    l.hemi += (t.hemi - l.hemi) * k
    l.sun += (t.sun - l.sun) * k
    l.lamp += (t.lamp - l.lamp) * k
    l.lookY += (t.lookY - l.lookY) * k

    this.aim.lerp(this.aimTarget, ease(10))
    this.recoil += (0 - this.recoil) * ease(9)

    for (const m of [...this.marks]) {
      m.age += dt
      const mat = m.mesh.material as THREE.MeshBasicMaterial
      mat.opacity = 0.85 * Math.max(0, 1 - Math.max(0, m.age - 2) / 1)
      if (m.age > 3) {
        this.removeMark(m)
        this.marks.splice(this.marks.indexOf(m), 1)
      }
    }

    this.apply()
    this.render()

    const near = (a: number, b: number, eps: number) => Math.abs(a - b) < eps
    const nearColor = (a: THREE.Color, b: THREE.Color) => near(a.r, b.r, 0.002) && near(a.g, b.g, 0.002) && near(a.b, b.b, 0.002)
    const lightSettled =
      near(l.lookY, t.lookY, 0.002) &&
      near(l.hemi, t.hemi, 0.003) &&
      near(l.sun, t.sun, 0.003) &&
      near(l.lamp, t.lamp, 0.05) &&
      nearColor(l.background, t.background) &&
      nearColor(l.wall, t.wall) &&
      nearColor(l.floor, t.floor)
    if (lightSettled && this.aim.distanceTo(this.aimTarget) < 0.001 && this.recoil < 0.002 && this.marks.length === 0) {
      // Land exactly on the target, draw once more, and stop drawing.
      this.look = { ...t, background: t.background.clone(), wall: t.wall.clone(), floor: t.floor.clone() }
      this.aim.copy(this.aimTarget)
      this.recoil = 0
      this.apply()
      this.render()
      this.running = false
      return
    }
    this.frame = requestAnimationFrame(this.tick)
  }

  private apply() {
    const l = this.look
    this.scene.background = l.background
    this.wallMat.color.copy(l.wall)
    this.floorMat.color.copy(l.floor)
    this.hemi.intensity = l.hemi
    this.sun.intensity = l.sun
    this.lamp.intensity = l.lamp
    // Aiming right moves the camera a little right, so near crates slide against the wall.
    this.camera.position.set(CAMERA.x + this.aim.x * 0.45, CAMERA.y + l.lookY - 2.3 - this.aim.y * 0.25 + this.recoil * 0.02, CAMERA.z)
    this.camera.lookAt(this.aim.x * 0.15, l.lookY + this.recoil * 0.09, 0)
  }

  private render() {
    this.renderer.render(this.scene, this.camera)
  }
}
