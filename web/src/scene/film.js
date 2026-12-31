// The film set: a conveyor in a dark hall, a portal of light at each stop, and one parcel.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const GAP = 4.6 // distance between portals
const BOX = { w: 1.5, h: 1.02, d: 1.15 }
const FLOOR = -1.15
const WARM = 0xffd9a3, RED = 0xff2f12, NIGHT = 0x070708
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Where the camera stands, seen from the parcel. */
const SHOTS = {
  open: [3.5, 1.45, 5.6], follow: [-2.2, 1.0, 5.3], low: [3.6, 0.5, 4.6], high: [1, 2.9, 5.6], close: [2.3, 1.3, 4.9], page: [3, 1.25, 6],
}

function paint(w, h, draw, color = true) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
  draw(canvas.getContext('2d'))
  const texture = new THREE.CanvasTexture(canvas)
  if (color) texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** Kraft paper: long fibres over the faint lines of the fluting inside. `height` gives the relief. */
const kraft = (height) => paint(1024, 1024, (g) => {
  g.fillStyle = height ? '#808080' : '#a9784a'
  g.fillRect(0, 0, 1024, 1024)
  for (let x = 0; x < 1024; x += 9) {
    g.fillStyle = height ? 'rgba(0,0,0,.10)' : 'rgba(60,34,12,.045)'
    g.fillRect(x, 0, 4, 1024)
  }
  for (let i = 0; i < 9000; i++) {
    const light = Math.random() > 0.5
    g.fillStyle = height ? `rgba(${light ? '255,255,255' : '0,0,0'},.10)` : `rgba(${light ? '232,190,140' : '70,40,16'},${0.05 + Math.random() * 0.09})`
    g.fillRect(Math.random() * 1024, Math.random() * 1024, 2 + Math.random() * 34, 1 + Math.random())
  }
  for (let i = 0; i < 40; i++) { // scuffs from the road
    g.strokeStyle = height ? 'rgba(0,0,0,.22)' : 'rgba(225,180,130,.16)'
    g.lineWidth = 1 + Math.random() * 2
    g.beginPath()
    const x = Math.random() * 1024, y = Math.random() * 1024
    g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 160, y + (Math.random() - 0.5) * 50); g.stroke()
  }
}, !height)

const paperLabel = () => paint(640, 420, (g) => {
  g.fillStyle = '#ebe6db'; g.fillRect(0, 0, 640, 420)
  g.fillStyle = '#161513'
  g.font = '700 62px "Archivo Variable", Arial, sans-serif'; g.fillText('Handle with proof', 34, 86, 570)
  g.font = '500 25px "Archivo Variable", Arial, sans-serif'; g.fillText('Three signatures at every handover', 36, 132)
  g.fillRect(34, 158, 572, 3)
  for (let x = 36, i = 0; x < 600; i++) { const w = 2 + ((i * 7 + (i % 5) * 3) % 9); g.fillRect(x, 188, w, 150); x += w + 3 + ((i * 5) % 7) }
  g.font = '500 24px ui-monospace, monospace'; g.fillText('CUP AND SAUCER   820 g', 36, 384)
})

const glowDot = () => paint(64, 64, (g) => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, '#fff'); r.addColorStop(0.35, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r; g.fillRect(0, 0, 64, 64)
})

const haze = () => paint(512, 256, (g) => {
  const r = g.createRadialGradient(256, 150, 0, 256, 150, 250)
  r.addColorStop(0, 'rgba(255,205,150,.22)'); r.addColorStop(0.45, 'rgba(255,190,130,.06)'); r.addColorStop(1, 'rgba(255,190,130,0)')
  g.fillStyle = r; g.fillRect(0, 0, 512, 256)
})

/** Light spilling around a portal. */
const halo = () => paint(512, 512, (g) => {
  g.strokeStyle = '#fff'
  g.shadowColor = '#fff'
  for (const [blur, alpha] of [[90, 0.5], [40, 0.5], [14, 0.7]]) {
    g.shadowBlur = blur; g.globalAlpha = alpha; g.lineWidth = 5
    g.beginPath(); g.moveTo(120, 512); g.lineTo(120, 120); g.lineTo(392, 120); g.lineTo(392, 512); g.stroke()
  }
})

const nameplate = (text) => paint(512, 96, (g) => {
  g.fillStyle = '#fff'
  g.font = '600 50px "Archivo Variable", Arial, sans-serif'
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(text, 256, 50, 500)
})

/** A studio of soft boxes, only used for what metal and tape reflect. */
function reflections(renderer) {
  const room = new THREE.Scene()
  const panel = (w, h, power, position) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power * 0.93, power * 0.82), side: THREE.DoubleSide }))
    m.position.set(...position); m.lookAt(0, 0, 0); room.add(m)
  }
  room.add(new THREE.Mesh(new THREE.BoxGeometry(40, 40, 40), new THREE.MeshBasicMaterial({ color: 0x050506, side: THREE.BackSide })))
  panel(10, 2, 14, [0, 9, 4]); panel(2, 9, 7, [-11, 2, 5]); panel(3, 9, 5, [11, 3, -4]); panel(16, 1, 9, [0, 5, -11])
  const maker = new THREE.PMREMGenerator(renderer)
  const target = maker.fromScene(room, 0.03)
  maker.dispose()
  room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() })
  return target
}

/** Tears the six faces of the box into uneven pieces of card. */
function shardsOf(card, inside) {
  const faces = [
    [BOX.w, BOX.h, [0, BOX.h / 2, BOX.d / 2], [0, 0, 0]], [BOX.w, BOX.h, [0, BOX.h / 2, -BOX.d / 2], [0, Math.PI, 0]],
    [BOX.d, BOX.h, [BOX.w / 2, BOX.h / 2, 0], [0, Math.PI / 2, 0]], [BOX.d, BOX.h, [-BOX.w / 2, BOX.h / 2, 0], [0, -Math.PI / 2, 0]],
    [BOX.w, BOX.d, [0, BOX.h, 0], [-Math.PI / 2, 0, 0]],
  ]
  const shards = []
  const [nx, ny] = [5, 4]
  for (const [w, h, at, turn] of faces) {
    const place = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1))
    const points = Array.from({ length: ny + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_, i) => {
      const edgeX = i === 0 || i === nx, edgeY = j === 0 || j === ny
      return new THREE.Vector2((i / nx - 0.5) * w + (edgeX ? 0 : (Math.random() - 0.5) * w * 0.2), (j / ny - 0.5) * h + (edgeY ? 0 : (Math.random() - 0.5) * h * 0.26))
    }))
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const corners = [points[j][i], points[j][i + 1], points[j + 1][i + 1], points[j + 1][i]]
        const middle = corners.reduce((sum, p) => sum.add(p), new THREE.Vector2()).divideScalar(4)
        const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(corners.map((p) => p.clone().sub(middle))), { depth: 0.016, bevelEnabled: false })
        const uv = geometry.attributes.uv, pos = geometry.attributes.position
        for (let v = 0; v < pos.count; v++) uv.setXY(v, (pos.getX(v) + middle.x) / w + 0.5, (pos.getY(v) + middle.y) / h + 0.5)
        const mesh = new THREE.Mesh(geometry, [card, inside])
        mesh.castShadow = mesh.receiveShadow = true
        const home = new THREE.Vector3(middle.x, middle.y, -0.016).applyMatrix4(place)
        shards.push({ mesh, home, turn: new THREE.Quaternion().setFromRotationMatrix(place), speed: new THREE.Vector3(), axis: new THREE.Vector3(), spin: 0, down: false })
      }
    }
  }
  return shards
}

function makeCup() {
  const group = new THREE.Group()
  const glaze = new THREE.MeshPhysicalMaterial({ color: 0x9c1d10, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide })
  const lathe = (points) => new THREE.LatheGeometry(points.map(([a, b]) => new THREE.Vector2(a, b)), 64)
  const cup = new THREE.Mesh(lathe([[0, 0.02], [0.13, 0.02], [0.15, 0], [0.17, 0.03], [0.24, 0.11], [0.295, 0.23], [0.32, 0.38], [0.31, 0.39], [0.3, 0.38], [0.275, 0.24], [0.22, 0.13], [0.14, 0.07], [0, 0.06]]), glaze)
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.025, 14, 36, Math.PI * 1.25), glaze)
  handle.position.set(0.31, 0.22, 0); handle.rotation.z = -Math.PI * 0.62
  const saucer = new THREE.Mesh(lathe([[0, 0], [0.2, 0], [0.3, 0.03], [0.46, 0.075], [0.465, 0.09], [0.3, 0.05], [0, 0.025]]), glaze)
  const drink = new THREE.Group()
  drink.add(cup, handle)
  drink.position.y = 0.045
  group.add(drink, saucer)
  group.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true })
  return { group, drink }
}

let known = Infinity // the sharpness this device could keep up with, so that the next page starts with it

/** @param names one per portal */
export function createFilm(canvas, { names }) {
  const still = calm()
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setClearColor(NIGHT)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  let sharpness = Math.min(devicePixelRatio, 1.6, known)

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(NIGHT, 7, 25)
  const studio = reflections(renderer)
  scene.environment = studio.texture
  scene.environmentIntensity = 0.42
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60)
  const x = (i) => i * GAP
  const from = -14, length = x(names.length - 1) + 30

  const key = new THREE.SpotLight(0xffe6c4, 190, 18, 0.42, 0.75, 2)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.02
  key.shadow.radius = 5
  const rim = new THREE.SpotLight(0xfff1dc, 95, 16, 0.5, 0.9, 2)
  scene.add(key, key.target, rim, rim.target)

  // ---------------------------------------------------------------- hall and conveyor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(length * 2 + 60, 60), new THREE.MeshStandardMaterial({ color: 0x131315, roughness: 0.38, metalness: 0.5 }))
  floor.rotation.x = -Math.PI / 2
  floor.position.set(length / 2, FLOOR, 0)
  scene.add(floor)

  const steel = new THREE.MeshStandardMaterial({ color: 0x8b8d90, roughness: 0.3, metalness: 1 })
  const black = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.42, metalness: 0.85 })
  const step = 0.25, count = Math.ceil(length / step)
  const rollers = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.095, 0.095, 1.62, 20), steel, count)
  const matrix = new THREE.Matrix4(), lying = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), one = new THREE.Vector3(1, 1, 1)
  for (let i = 0; i < count; i++) rollers.setMatrixAt(i, matrix.compose(new THREE.Vector3(from + i * step, -0.095, 0), lying, one))
  rollers.receiveShadow = true
  scene.add(rollers)
  for (const z of [-0.9, 0.9]) {
    const rail = new THREE.Mesh(new RoundedBoxGeometry(length, 0.3, 0.12, 2, 0.03), black)
    rail.position.set(from + length / 2, -0.1, z)
    rail.receiveShadow = true
    scene.add(rail)
  }
  const legs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 1, 0.1), black, Math.ceil(length / 2.3) * 2)
  for (let i = 0; i < legs.count; i++) legs.setMatrixAt(i, matrix.makeTranslation(from + (i >> 1) * 2.3, -0.65, i % 2 ? 0.88 : -0.88))
  scene.add(legs)

  // ---------------------------------------------------------------- portals of light
  const haloMap = halo()
  const plates = []
  const portals = names.map((name, i) => {
    const group = new THREE.Group()
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 2.72), black)
    frame.position.y = 2.16
    group.add(frame)
    const light = new THREE.MeshBasicMaterial({ color: WARM, toneMapped: false })
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 3.3, 0.12), black)
      post.position.set(0, 0.52, side * 1.3)
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 3.2, 0.02), light)
      strip.position.set(0, 0.5, side * 1.225)
      group.add(post, strip)
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 2.44), light)
    bar.position.y = 2.09
    const spill = new THREE.MeshBasicMaterial({ map: haloMap, color: WARM, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), spill)
    glow.rotation.y = Math.PI / 2
    glow.position.y = 0.87
    const map = nameplate(name)
    plates.push(map)
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.28), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }))
    plate.position.set(0, 2.44, 1.3)
    group.add(bar, glow, plate)
    group.position.x = x(i) + 1.55
    scene.add(group)
    return { light, spill, plate: plate.material, level: 0, flash: 0, tint: new THREE.Color(WARM) }
  })
  const lamps = [0, 1].map(() => { const l = new THREE.PointLight(WARM, 0, 7, 1.8); scene.add(l); return l })

  const back = new THREE.Mesh(new THREE.PlaneGeometry(22, 9), new THREE.MeshBasicMaterial({ map: haze(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
  back.position.set(0, 1.4, -7)
  scene.add(back)

  const motes = 240
  const spots = new Float32Array(motes * 3).map((_, i) => (i % 3 === 0 ? Math.random() * 14 - 7 : i % 3 === 1 ? Math.random() * 4 - 0.9 : Math.random() * 7 - 3))
  const dust = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(spots, 3)),
    new THREE.PointsMaterial({ map: glowDot(), size: 0.045, color: 0xffe9cc, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
  )
  scene.add(dust)

  // ---------------------------------------------------------------- parcel
  const parcel = new THREE.Group()
  const relief = kraft(true)
  const card = new THREE.MeshStandardMaterial({ map: kraft(false), bumpMap: relief, bumpScale: 1.1, roughness: 0.86, envMapIntensity: 0.45 })
  const inside = new THREE.MeshStandardMaterial({ color: 0x8d6339, roughness: 0.95 })
  const whole = new THREE.Group()
  const body = new THREE.Mesh(new RoundedBoxGeometry(BOX.w, BOX.h, BOX.d, 5, 0.028), card)
  body.position.y = BOX.h / 2
  const film = new THREE.MeshPhysicalMaterial({ color: 0xe8a400, roughness: 0.34, envMapIntensity: 0.5, clearcoat: 0.9, clearcoatRoughness: 0.22, emissive: 0xffa300, emissiveIntensity: 0, bumpMap: relief, bumpScale: 0.35 })
  const strip = (w, h, d, at) => { const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.002), film); m.position.set(...at); m.receiveShadow = true; whole.add(m) }
  strip(BOX.w + 0.008, 0.006, 0.2, [0, BOX.h + 0.001, 0])
  for (const side of [-1, 1]) strip(0.006, 0.3, 0.2, [side * (BOX.w / 2 + 0.001), BOX.h - 0.15, 0])
  const sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.43), new THREE.MeshStandardMaterial({ map: paperLabel(), roughness: 0.62 }))
  sticker.position.set(0.26, 0.5, BOX.d / 2 + 0.003)
  whole.add(body, sticker)
  whole.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
  const shards = shardsOf(card, inside)
  const remains = new THREE.Group()
  for (const s of shards) remains.add(s.mesh)
  const { group: china, drink } = makeCup()
  remains.add(china)
  remains.visible = false
  parcel.add(whole, remains)
  parcel.rotation.y = -0.24
  scene.add(parcel)

  // A sheet of light that passes through the parcel while a scan is being signed.
  const laser = new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(BOX.w + 0.06, 0.012, BOX.d + 0.06), laser)
  const wash = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.6), new THREE.MeshBasicMaterial({ map: haloMap, color: 0xffc46a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }))
  wash.rotation.x = -Math.PI / 2
  sheet.add(wash)
  parcel.add(sheet)

  let scan = 0, stamp = 0
  let state = { at: 0, bad: [], mode: 'whole', shot: 'page', shift: 0.17 }
  let shake = 0, slow = 1, drop = 0, age = 0, power = still ? 1 : 0
  const pointer = new THREE.Vector2(), sway = new THREE.Vector2()

  const flat = new THREE.Quaternion(), up = new THREE.Vector3(0, 0, 1), sky = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3()
  function fall(dt) {
    age += dt
    for (const s of shards) {
      if (s.down) continue
      const m = s.mesh
      s.speed.y -= 7.5 * dt
      m.position.addScaledVector(s.speed, dt)
      m.quaternion.premultiply(flat.setFromAxisAngle(s.axis, s.spin * dt))
      // The group is turned, so the belt is found in the room's own directions.
      v.copy(m.position).applyAxisAngle(sky, parcel.rotation.y)
      const ground = Math.abs(v.z) < 0.85 ? 0.02 : FLOOR + 0.02
      if (m.position.y < ground && s.speed.y < 0) {
        m.position.y = ground
        s.speed.set(s.speed.x * 0.45, -s.speed.y * 0.22, s.speed.z * 0.45)
        s.spin *= 0.3
        v.copy(up).applyQuaternion(m.quaternion)
        flat.setFromUnitVectors(v, v.y < 0 ? new THREE.Vector3(0, -1, 0) : sky).multiply(m.quaternion)
        m.quaternion.slerp(flat, 0.75)
        if (s.speed.length() < 0.5) { m.quaternion.copy(flat); s.down = true }
      }
    }
    const tip = Math.min(1, age / 0.9)
    drink.rotation.z = -1.42 * (1 - (1 - tip) ** 3)
    drink.position.set(0.3 * tip, 0.045 + Math.sin(tip * Math.PI) * 0.24 + 0.24 * tip, 0.12 * tip)
    china.rotation.x = 0
  }
  function shatter() {
    age = 0
    whole.visible = false
    remains.visible = true
    for (const s of shards) {
      s.mesh.position.copy(s.home)
      s.mesh.quaternion.copy(s.turn)
      const out = s.home.clone().sub(v.set(0, 0.35, 0)).normalize()
      s.speed.copy(out).multiplyScalar(1.6 + Math.random() * 3.2)
      s.speed.y += 1 + Math.random() * 2.2
      s.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
      s.spin = (Math.random() - 0.5) * 12
      s.down = false
    }
    if (still) for (let i = 0; i < 200; i++) fall(1 / 50)
    else { shake = 1; slow = 1 }
  }

  function set(next) {
    const before = state.mode
    if (next.at !== undefined && next.at !== state.at) stamp = 1
    state = { ...state, ...next }
    if (state.mode === 'broken' && !remains.visible) shatter()
    if (state.mode !== 'broken' && before === 'broken') { remains.visible = false; whole.visible = true; drop = still ? 0 : 1.6 }
    if (still) draw(0, true)
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    renderer.setPixelRatio(sharpness)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    if (still) draw(0, true)
  }

  let px = null
  const eye = new THREE.Vector3(), aim = new THREE.Vector3()
  let shifted = 0
  function draw(dt, jump = false) {
    const t = clock.elapsedTime
    const goal = x(state.at) - 0.55 // clear of the next gate, which would hide it
    if (px === null || jump) px = goal
    const was = px
    px += (goal - px) * Math.min(1, dt * 3)
    parcel.rotation.z = (px - was) / (dt || 1) * -0.006 // it leans back as it speeds up
    portals.forEach((p, i) => { const gate = x(i) + 1.55; if ((was < gate) !== (px < gate)) p.flash = 1 })
    // Freshly signed: the tape lights up.
    stamp = Math.max(0, stamp - dt * 0.8)
    film.emissiveIntensity = stamp * stamp * 1.6
    scan += ((state.scan && whole.visible ? 1 : 0) - scan) * Math.min(1, dt * 7)
    sheet.visible = scan > 0.02 && !still
    laser.opacity = scan * 0.95
    wash.material.opacity = scan * 0.5
    sheet.position.y = BOX.h * (0.5 - 0.5 * Math.cos(t * 3.4))
    parcel.position.x = px
    drop = Math.max(0, drop - dt * 4.2)
    parcel.position.y = state.mode === 'gone' ? Math.max(-4, parcel.position.y - dt * 3) : drop * drop * 0.5
    parcel.visible = !(still && state.mode === 'gone')

    power = Math.min(1, power + dt / 1.5)
    portals.forEach((p, i) => {
      const bad = state.bad.includes(i)
      const lit = bad ? 1 : i <= Math.round(state.at) ? 0.85 : 0.16
      const on = Math.min(1, Math.max(0, power * (names.length + 1) - i)) // the hall lights up gate by gate
      p.flash = Math.max(0, p.flash - dt * 1.5)
      p.level += (lit * on + p.flash * 1.3 - p.level) * (jump ? 1 : Math.min(1, dt * 7))
      p.tint.lerp(v2(bad ? RED : WARM), jump ? 1 : Math.min(1, dt * 6))
      p.light.color.copy(p.tint).multiplyScalar(0.05 + p.level * 1.02)
      p.spill.color.copy(p.tint).multiplyScalar(p.level * 0.55)
      p.plate.color.copy(p.tint).multiplyScalar(0.25 + p.level * 0.75)
    })
    const near = Math.min(names.length - 1, Math.max(0, Math.round((px - 1.2) / GAP)))
    ;[near, near + 1].forEach((i, k) => {
      const p = portals[i]
      lamps[k].intensity = p ? p.level * 11 : 0
      if (p) { lamps[k].color.copy(p.tint); lamps[k].position.set(x(i) + 1.55, 1.7, 0) }
    })

    if (state.mode === 'broken' && !still) {
      slow += ((age < 0.12 ? 1 : age < 0.75 ? 0.24 : 1) - slow) * Math.min(1, dt * 14)
      fall(dt * slow)
    }

    const wide = camera.aspect > 1.15
    sway.lerp(pointer, Math.min(1, dt * 2))
    const [a, b, c] = SHOTS[state.shot]
    const far = wide ? 1 : 1.35
    eye.set(px + a * far + sway.x * 0.45, b * (wide ? 1 : 1.15) - sway.y * 0.25 + Math.sin(t * 0.35) * 0.03, c * far)
    aim.set(px, 0.62, 0)
    if (jump || camera.position.lengthSq() === 0) { camera.position.copy(eye); look.copy(aim) }
    camera.position.lerp(eye, Math.min(1, dt * 5))
    look.lerp(aim, Math.min(1, dt * 6))
    shake = Math.max(0, shake - dt * 2.4)
    const rough = shake * shake * 0.05
    camera.position.x += (Math.random() - 0.5) * rough
    camera.position.y += (Math.random() - 0.5) * rough
    camera.lookAt(look)
    // Moves the picture inside the frame, so that text has room without bending the view.
    shifted += (state.shift - shifted) * (jump ? 1 : Math.min(1, dt * 3))
    const { clientWidth: w, clientHeight: h } = canvas
    if (w && h) { if (wide) camera.setViewOffset(w, h, -shifted * w, 0, w, h); else camera.setViewOffset(w, h, 0, h * (state.shift ? 0.15 : 0), w, h) }

    key.position.set(px + 2.6, 5.4, 3.4); key.target.position.set(px, 0.3, 0)
    rim.position.set(px - 3.2, 3, -4.4); rim.target.position.set(px, 0.5, 0)
    back.position.x = px - 1
    if (!still) { dust.position.set(px, Math.sin(t * 0.13) * 0.25, 0); dust.rotation.y = t * 0.012 }
    renderer.render(scene, camera)
  }
  const look = new THREE.Vector3()
  const tone = new THREE.Color()
  const v2 = (hex) => tone.set(hex)

  // ---------------------------------------------------------------- clock
  const clock = new THREE.Clock()
  let frame = 0, running = false, seen = 0, spent = 0
  function tick() {
    frame = requestAnimationFrame(tick)
    const raw = clock.getDelta()
    // Too slow on this device: give up some sharpness, then shadows, before smoothness.
    if (raw < 0.5) { seen++; spent += raw }
    if (seen === 45) {
      if (spent / seen > 0.026) {
        if (sharpness > 1) { sharpness = 1; resize() }
        else if (sharpness > 0.75) { sharpness = 0.75; resize() }
        else if (key.castShadow) key.castShadow = false
        known = sharpness
      }
      seen = spent = 0
    }
    draw(Math.min(raw, 0.05))
  }
  const start = () => { if (!running && !still) { running = true; clock.getDelta(); tick() } }
  const stop = () => { running = false; cancelAnimationFrame(frame) }
  const sizes = new ResizeObserver(resize)
  sizes.observe(canvas)
  const views = new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop()))
  views.observe(canvas)
  const follow = (e) => pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1)
  if (!still) addEventListener('pointermove', follow, { passive: true })
  resize()

  return {
    set,
    /** Puts the parcel at a stop at once, so that it can travel from there. */
    place(at) { px = x(Math.min(at, names.length - 1)) - 0.55 },
    /** Skips the moment in which the lights come on gate by gate. */
    lit() { power = 1 },
    dispose() {
      stop()
      sizes.disconnect()
      views.disconnect()
      removeEventListener('pointermove', follow)
      scene.traverse((o) => {
        o.geometry?.dispose()
        for (const m of [o.material].flat().filter(Boolean)) { m.map?.dispose(); m.bumpMap?.dispose(); m.dispose() }
      })
      plates.forEach((p) => p.dispose())
      studio.dispose()
      renderer.dispose()
    },
  }
}
