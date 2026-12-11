/**
 * The Proset logo in 3D, for the screen shown while the app connects: the P
 * turns into view, the four crosshair arms fly in and lock onto the centre,
 * then the brass mark drops into its corner. Afterwards the mark sways slowly
 * until the server answers (it is a "still working" signal). Same outline as
 * build/icon.svg. Reduced motion shows it assembled and still.
 */
import * as THREE from 'three'

/** The P outline and its bowl, in the icon's coordinates (y down). */
const OUTER: [number, number][] = [
  [583, 502], [1180, 502], [1348, 670], [1348, 1066], [1180, 1235], [745, 1235], [745, 1428], [583, 1428]
]
const BOWL: [number, number][] = [
  [745, 663], [745, 1073], [1115, 1073], [1187, 1001], [1187, 735], [1115, 663]
]
const ARMS: [number, number, number, number][] = [
  [936, 718, 60, 100],
  [936, 918, 60, 100],
  [816, 838, 100, 60],
  [1016, 838, 100, 60]
]
const CENTRE = { x: 966, y: 965 }
const SCALE = 1 / 300
const at = (x: number, y: number) => new THREE.Vector2((x - CENTRE.x) * SCALE, -(y - CENTRE.y) * SCALE)

const cssColor = (name: string, fallback: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback

const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 4)

export class Logo3D {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50)
  private timer = new THREE.Timer()
  private letter: THREE.Mesh
  private arms: { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3 }[] = []
  private brass: THREE.Mesh
  private brassTo: THREE.Vector3
  private group = new THREE.Group()
  private elapsed = 0
  private frame = 0
  private still: boolean

  constructor(canvas: HTMLCanvasElement, size: number) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(size, size, false)
    this.still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const shape = new THREE.Shape(OUTER.map(([x, y]) => at(x, y)))
    shape.holes.push(new THREE.Path(BOWL.map(([x, y]) => at(x, y))))
    const letterGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.32, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 })
    letterGeo.translate(0, 0, -0.16)
    this.letter = new THREE.Mesh(letterGeo, new THREE.MeshStandardMaterial({ color: cssColor('--color-ink', '#e6eaee'), metalness: 0.35, roughness: 0.35 }))
    this.group.add(this.letter)

    const armMat = new THREE.MeshStandardMaterial({ color: cssColor('--color-sight', '#8cc4e8'), emissive: cssColor('--color-sight', '#8cc4e8'), emissiveIntensity: 0.35, roughness: 0.4 })
    ARMS.forEach(([x, y, w, h], i) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w * SCALE, h * SCALE, 0.2), armMat)
      const to = new THREE.Vector3(...at(x + w / 2, y + h / 2).toArray(), 0)
      // Each arm starts further out along its own direction (up, down, left, right) and nearer the camera.
      const dir = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0)][i]
      const from = to.clone().addScaledVector(dir, 1.2).add(new THREE.Vector3(0, 0, 1.5))
      mesh.position.copy(this.still ? to : from)
      this.arms.push({ mesh, from, to })
      this.group.add(mesh)
    })

    this.brass = new THREE.Mesh(
      new THREE.BoxGeometry(84 * SCALE, 84 * SCALE, 0.2),
      new THREE.MeshStandardMaterial({ color: cssColor('--color-sand', '#d9c28e'), metalness: 0.15, roughness: 0.45 })
    )
    this.brassTo = new THREE.Vector3(...at(1314, 516).toArray(), 0)
    this.brass.position.copy(this.still ? this.brassTo : this.brassTo.clone().add(new THREE.Vector3(0, 1.4, 0)))
    this.group.add(this.brass)
    this.scene.add(this.group)

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#30363f', 1.4))
    const key = new THREE.DirectionalLight('#ffffff', 2.4)
    key.position.set(-3, 4, 6)
    this.scene.add(key)
    const rim = new THREE.DirectionalLight(cssColor('--color-sight', '#8cc4e8'), 1.6)
    rim.position.set(4, -2, -3)
    this.scene.add(rim)

    this.camera.position.set(0, 0, 9)
    this.camera.lookAt(0, 0, 0)
    this.timer.connect(document)

    if (this.still) this.renderer.render(this.scene, this.camera)
    else this.frame = requestAnimationFrame(this.tick)
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.timer.dispose()
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose()
        ;(o.material as THREE.Material).dispose()
      }
    })
    this.renderer.dispose()
  }

  private tick = (time: number) => {
    this.timer.update(time)
    this.elapsed += Math.min(this.timer.getDelta(), 0.05)
    const t = this.elapsed

    // 0-0.9 s: the P turns to face you. 0.35-1.25 s: arms lock in, one after another. 1.1-1.6 s: brass drops in.
    const turn = easeOut(t / 0.9)
    this.letter.rotation.y = (1 - turn) * -1.1
    this.letter.position.z = (1 - turn) * -1.5
    this.arms.forEach((a, i) => a.mesh.position.lerpVectors(a.from, a.to, easeOut((t - 0.35 - i * 0.1) / 0.6)))
    this.brass.position.lerpVectors(this.brassTo.clone().add(new THREE.Vector3(0, 1.4, 0)), this.brassTo, easeOut((t - 1.1) / 0.5))

    // Then a slow sway while waiting.
    const sway = Math.max(0, t - 1.6)
    this.group.rotation.y = Math.sin(sway * 0.9) * 0.22 * Math.min(1, sway)
    this.group.rotation.x = Math.sin(sway * 0.6) * 0.08 * Math.min(1, sway)

    this.renderer.render(this.scene, this.camera)
    this.frame = requestAnimationFrame(this.tick)
  }
}
