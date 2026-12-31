// The conveyor belt: one gate per person, and a parcel that can really fall apart.
import * as THREE from 'three'

const TAPE = 0xffc400
const RED = 0xff3b1d
const GAP = 3.2 // distance between gates
const PARTS = [4, 3, 3] // the parcel is built from these pieces, so that it can break
const BOX = { w: 1.35, h: 1, d: 1.1 }

function paint(w, h, draw) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
  draw(canvas.getContext('2d'))
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

const cardboard = () =>
  paint(512, 512, (g) => {
    g.fillStyle = '#b5834c'
    g.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = i % 2 ? 'rgba(70,40,15,.10)' : 'rgba(255,225,175,.09)'
      g.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 26, 1)
    }
    g.fillStyle = '#ffc400' // packing tape down the middle
    g.fillRect(206, 0, 100, 512)
    g.fillStyle = '#161310'
    for (let y = -40; y < 560; y += 44) {
      g.beginPath()
      g.moveTo(206, y); g.lineTo(306, y - 34); g.lineTo(306, y - 16); g.lineTo(206, y + 18)
      g.fill()
    }
  })

const chevrons = () => {
  const t = paint(256, 256, (g) => {
    g.fillStyle = '#171411'
    g.fillRect(0, 0, 256, 256)
    g.strokeStyle = '#2b2620'
    g.lineWidth = 30
    g.beginPath()
    g.moveTo(60, -10); g.lineTo(180, 128); g.lineTo(60, 266)
    g.stroke()
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

const sign = (text, color) =>
  paint(512, 128, (g) => {
    g.fillStyle = color
    g.fillRect(0, 0, 512, 128)
    g.fillStyle = '#12100e'
    g.font = '800 92px "Big Shoulders Display Variable", "Arial Narrow", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(text, 256, 70, 480)
  })

/**
 * @param names one label per gate
 * @param flat  true for the strip above an order, where gate i must sit over column i
 */
export function createBelt(canvas, { names, flat = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
  renderer.shadowMap.enabled = true
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

  const scene = new THREE.Scene()
  if (!flat) scene.fog = new THREE.Fog(0x0b0a09, 9, 24)
  const camera = flat ? new THREE.OrthographicCamera() : new THREE.PerspectiveCamera(34, 1, 0.1, 60)
  const length = names.length * GAP

  scene.add(new THREE.HemisphereLight(0xfff1d8, 0x1a1410, 0.9))
  const key = new THREE.SpotLight(0xffe2b0, 160, 30, 0.6, 0.6)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  scene.add(key, key.target)
  const alarm = new THREE.PointLight(RED, 0, 12)
  scene.add(alarm)

  const beltMap = chevrons()
  beltMap.repeat.set(length * 1.4, 1.5)
  const belt = new THREE.Mesh(
    new THREE.BoxGeometry(length * 2 + 20, 0.22, 2.1),
    new THREE.MeshStandardMaterial({ map: beltMap, roughness: 0.8 }),
  )
  belt.position.y = -0.11
  belt.receiveShadow = true
  scene.add(belt)
  for (const z of [-1.16, 1.16]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(length * 2 + 20, 0.34, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x3a342c, metalness: 0.8, roughness: 0.35 }),
    )
    rail.position.set(0, -0.08, z)
    scene.add(rail)
  }

  const x = (i) => (i - (names.length - 1) / 2) * GAP
  const signs = new Map()
  const signFor = (name, bad) => {
    const id = `${name}:${bad}`
    if (!signs.has(id)) signs.set(id, sign(name, bad ? '#ff3b1d' : '#ffc400'))
    return signs.get(id)
  }
  const gates = names.map((name, i) => {
    const bar = new THREE.MeshStandardMaterial({ color: TAPE, emissive: TAPE, emissiveIntensity: 0.25, roughness: 0.4 })
    const group = new THREE.Group()
    for (const z of [-1.3, 1.3]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.3, 0.1), bar)
      post.position.set(0, 1, z)
      group.add(post)
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 2.7), bar)
    top.position.y = 2.1
    group.add(top)
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 0.42),
      new THREE.MeshBasicMaterial({ map: signFor(name, false), toneMapped: false }),
    )
    board.position.set(0, 2.42, 1.3)
    if (!flat) group.add(board)
    group.position.x = x(i) + (flat ? 0.95 : 0)
    scene.add(group)
    return { bar, board, name }
  })

  // ---------------------------------------------------------------- parcel
  const parcel = new THREE.Group()
  const skin = new THREE.MeshStandardMaterial({ map: cardboard(), roughness: 0.85 })
  const pieces = []
  const [nx, ny, nz] = PARTS
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      for (let k = 0; k < nz; k++) {
        const [w, h, d] = [BOX.w / nx, BOX.h / ny, BOX.d / nz]
        const geometry = new THREE.BoxGeometry(w, h, d)
        const home = new THREE.Vector3((i + 0.5) * w - BOX.w / 2, (j + 0.5) * h, (k + 0.5) * d - BOX.d / 2)
        // Give every piece its own part of the box texture, so the seams vanish until it breaks.
        const pos = geometry.attributes.position, uv = geometry.attributes.uv, normal = geometry.attributes.normal
        for (let v = 0; v < pos.count; v++) {
          const px = (pos.getX(v) + home.x) / BOX.w + 0.5
          const py = (pos.getY(v) + home.y) / BOX.h
          const pz = (pos.getZ(v) + home.z) / BOX.d + 0.5
          if (Math.abs(normal.getX(v)) > 0.5) uv.setXY(v, py * 0.35, pz)
          else if (Math.abs(normal.getY(v)) > 0.5) uv.setXY(v, px, pz)
          else uv.setXY(v, px, py)
        }
        const mesh = new THREE.Mesh(geometry, skin)
        mesh.position.copy(home)
        mesh.castShadow = true
        parcel.add(mesh)
        pieces.push({ mesh, home, speed: new THREE.Vector3(), spin: new THREE.Vector3() })
      }
    }
  }
  // The cup inside, only seen once the box is open.
  const profile = [[0, 0], [0.16, 0], [0.18, 0.05], [0.27, 0.2], [0.32, 0.42], [0.29, 0.42], [0.24, 0.2], [0, 0.08]]
  const cup = new THREE.Mesh(
    new THREE.LatheGeometry(profile.map(([a, b]) => new THREE.Vector2(a, b)), 40),
    new THREE.MeshStandardMaterial({ color: 0xc8321a, roughness: 0.25, side: THREE.DoubleSide }),
  )
  cup.castShadow = true
  cup.visible = false
  parcel.add(cup)
  scene.add(parcel)

  let state = { at: 0, bad: [], mode: 'whole' }
  let shake = 0
  const pointer = new THREE.Vector2()

  function shatter() {
    shake = 1
    cup.visible = true
    for (const p of pieces) {
      const out = p.home.clone().sub(new THREE.Vector3(0, 0.35, 0))
      p.speed.copy(out).multiplyScalar(4 + Math.random() * 4)
      p.speed.y += 2.5 + Math.random() * 3
      p.spin.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14)
    }
  }

  function set(next) {
    const before = state
    state = { ...state, ...next }
    gates.forEach(({ bar, board, name }, i) => {
      const bad = state.bad.includes(i)
      const reached = flat ? i <= state.at : true
      bar.color.set(bad ? RED : reached ? TAPE : 0x4a443b)
      bar.emissive.set(bad ? RED : reached ? TAPE : 0x000000)
      bar.emissiveIntensity = bad ? 1.4 : 0.25
      board.material.map = signFor(name, bad)
    })
    if (before.mode === 'whole' && state.mode === 'broken') {
      if (calm) cup.visible = true
      else shatter()
    }
    if (state.mode !== 'broken') cup.visible = false
    parcel.visible = state.mode !== 'gone' || !calm
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    renderer.setSize(w, h, false)
    if (flat) {
      // Column i of the text below is exactly GAP wide, whatever the screen size.
      const half = length / 2
      const tall = (half * h) / w
      Object.assign(camera, { left: -half, right: half, top: tall, bottom: -tall, near: 0.1, far: 60 })
      camera.position.set(0, 7, 14)
      camera.lookAt(0, 0.75, 0)
    } else camera.aspect = w / h
    camera.updateProjectionMatrix()
  }

  const clock = new THREE.Clock()
  let frame = 0
  let running = false
  let first = true
  function tick() {
    frame = requestAnimationFrame(tick)
    const dt = Math.min(clock.getDelta(), 0.05)
    const t = clock.elapsedTime
    const goal = x(state.at)
    if (first || calm) { parcel.position.x = goal; first = false }
    const gap = goal - parcel.position.x
    const step = gap * Math.min(1, dt * 3.2)
    parcel.position.x += step
    beltMap.offset.x -= flat ? step * 0.7 : dt * 0.12 + step * 0.7

    for (const p of pieces) {
      const m = p.mesh
      if (state.mode === 'broken') {
        if (calm) continue
        p.speed.y -= 12 * dt
        m.position.addScaledVector(p.speed, dt)
        m.rotation.x += p.spin.x * dt; m.rotation.y += p.spin.y * dt; m.rotation.z += p.spin.z * dt
        const onBelt = Math.abs(m.position.z) < 1.05
        const floor = onBelt ? 0.14 : -3
        if (m.position.y < floor && p.speed.y < 0) {
          m.position.y = floor
          p.speed.set(p.speed.x * 0.5, -p.speed.y * 0.3, p.speed.z * 0.5)
          p.spin.multiplyScalar(0.45)
        }
      } else {
        const k = Math.min(1, dt * 7)
        m.position.lerp(p.home, k)
        m.rotation.x *= 1 - k; m.rotation.y *= 1 - k; m.rotation.z *= 1 - k
      }
    }
    if (state.mode === 'gone') parcel.position.y = Math.max(-6, parcel.position.y - dt * 4)
    else parcel.position.y = 0
    cup.rotation.z = Math.sin(t * 2) * 0.12

    shake = Math.max(0, shake - dt * 1.8)
    alarm.position.set(parcel.position.x, 1.6, 1.2)
    alarm.intensity = state.mode === 'broken' ? 18 + Math.sin(t * 5) * 8 : 0
    key.position.set(parcel.position.x + 2, 6, 5)
    key.target.position.set(parcel.position.x, 0, 0)

    if (!flat) {
      const wide = camera.aspect > 1.2
      const eye = new THREE.Vector3(parcel.position.x + 3.6 + pointer.x * 1.2, 2.7 - pointer.y * 0.8, wide ? 7.6 : 10.5)
      camera.position.lerp(eye, calm ? 1 : Math.min(1, dt * 2.5))
      camera.position.x += (Math.random() - 0.5) * shake * 0.25
      camera.position.y += (Math.random() - 0.5) * shake * 0.25
      camera.lookAt(camera.position.x - 3.6 - (wide ? 1.4 : -0.2), 0.85, 0)
      parcel.rotation.y = calm ? -0.3 : -0.3 + pointer.x * 0.35
    } else parcel.rotation.y = -0.35
    renderer.render(scene, camera)
  }
  const start = () => { if (!running) { running = true; clock.getDelta(); tick() } }
  const stop = () => { running = false; cancelAnimationFrame(frame) }

  const sizes = new ResizeObserver(resize)
  sizes.observe(canvas)
  const views = new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop()))
  views.observe(canvas)
  const follow = (e) => pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1)
  if (!flat && !calm) addEventListener('pointermove', follow)
  resize()
  set({})

  return {
    set,
    dispose() {
      stop()
      sizes.disconnect()
      views.disconnect()
      removeEventListener('pointermove', follow)
      scene.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose() } })
      signs.forEach((s) => s.dispose())
      renderer.dispose()
    },
  }
}
