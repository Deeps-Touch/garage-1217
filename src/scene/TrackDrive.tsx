import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import type { Car } from '../cars'
import { asset, clamp, fmtTime } from '../lib/assets'
import { loadHuajing, prepareHuajing, type HuajingRig, type LiveryDef } from '../lib/huajing'
import { EngineAudio } from '../lib/audio'
import { createDrive, resetDrive, stepDrive, type DriveState } from '../drive'
import liveries from '../config/liveries.json'
import type { WrapStyle } from '../lib/wrap'

type Props = { car: Car; liveryId: string; onExit: () => void; onGarage: () => void; onSelect: () => void }

type PathData = {
  points: [number, number, number][]
  closed?: boolean
  lengthM?: number
  roadWidthM?: number
  name?: string
  source?: string
  confidence?: string
  start?: { index?: number; position?: number[]; heading?: number; tangent?: number[] }
  transform?: { scale?: number; rotation?: [number, number, number]; position?: [number, number, number] }
}

type Seg = { a: T.Vector3; b: T.Vector3; t: T.Vector3; len: number }

function buildPath(data: PathData) {
  const pts = data.points.map((p) => new T.Vector3(p[0], p[1], p[2]))
  const n = pts.length
  const segs: Seg[] = []
  let total = 0
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const a = pts[i], b = pts[j]
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 0.001
    segs.push({ a, b, t: new T.Vector3((b.x - a.x) / len, 0, (b.z - a.z) / len), len })
    total += len
  }
  const cum: number[] = []; let acc = 0
  for (const s of segs) { cum.push(acc); acc += s.len }
  function at(s: number) {
    s = ((s % total) + total) % total
    let lo = 0, hi = segs.length - 1
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cum[m] <= s) lo = m; else hi = m - 1 }
    const sg = segs[lo], f = (s - cum[lo]) / sg.len
    return { x: sg.a.x + (sg.b.x - sg.a.x) * f, z: sg.a.z + (sg.b.z - sg.a.z) * f, y: sg.a.y + (sg.b.y - sg.a.y) * f, tx: sg.t.x, tz: sg.t.z }
  }
  function nearest(x: number, z: number) {
    let best = Infinity, bi = 0, bf = 0, bd = 0
    for (let i = 0; i < segs.length; i++) {
      const sg = segs[i]; const dx = sg.b.x - sg.a.x, dz = sg.b.z - sg.a.z
      let t = ((x - sg.a.x) * dx + (z - sg.a.z) * dz) / (sg.len * sg.len)
      t = clamp(t, 0, 1)
      const px = sg.a.x + dx * t, pz = sg.a.z + dz * t
      const d = (x - px) ** 2 + (z - pz) ** 2
      if (d < best) { best = d; bi = i; bf = t; bd = (x - px) * sg.t.z - (z - pz) * sg.t.x }
    }
    const sg = segs[bi]
    return { s: cum[bi] + sg.len * bf, dist: Math.sqrt(best), signed: bd, tx: sg.t.x, tz: sg.t.z, px: sg.a.x + (sg.b.x - sg.a.x) * bf, pz: sg.a.z + (sg.b.z - sg.a.z) * bf }
  }
  return { pts, segs, cum, total, at, nearest }
}

function yawForForward(tx: number, tz: number) { return Math.atan2(tz, -tx) }

function wrapAngle(a: number) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a }

export function TrackDrive({ car, liveryId, onExit, onGarage, onSelect }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const mini = useRef<HTMLCanvasElement>(null)
  const [loading, setLoading] = useState('正在铺开 Monza 赛道…')
  const [error, setError] = useState('')
  const [auto, setAuto] = useState(false)
  const [muted, setMuted] = useState(false)
  const [camName, setCamName] = useState<'chase' | 'hood' | 'cockpit'>('chase')
  const [audioOn, setAudioOn] = useState(false)
  const [lap, setLap] = useState({ count: 0, last: null as number | null, best: null as number | null })
  const refs = { speed: useRef<HTMLSpanElement>(null), gear: useRef<HTMLSpanElement>(null), rpm: useRef<HTMLDivElement>(null), time: useRef<HTMLSpanElement>(null), prog: useRef<HTMLDivElement>(null), hint: useRef<HTMLDivElement>(null) }
  const ctl = useRef<{ setAuto: (v: boolean) => void; setMuted: (v: boolean) => void; setCam: (c: 'chase' | 'hood' | 'cockpit') => void; reset: () => void; startAudio: () => void } | null>(null)
  const input = useRef({ throttle: false, brake: false, steerLeft: false, steerRight: false, handbrake: false })
  const ev = useRef({ lapCount: 0, last: null as number | null, best: null as number | null })
  const flags = useRef({ auto: false, muted: false, cam: 'chase' as 'chase' | 'hood' | 'cockpit' })

  // reset state when livery changes
  useEffect(() => { ctl.current?.setAuto(false) }, [])
  useEffect(() => { ev.current = { lapCount: 0, last: null, best: null }; setLap({ count: 0, last: null, best: null }) }, [car.id, liveryId])

  // NOTE: on mount do all GL work.
  useEffect(() => {
    const el = host.current!, hudMini = mini.current
    let renderer: T.WebGLRenderer
    try { renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false }) }
    catch { setError('这台设备的浏览器无法启动 WebGL 2。请用 Chrome / Edge 打开。'); return }
    renderer.outputColorSpace = T.SRGBColorSpace
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.06
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7))
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap
    el.appendChild(renderer.domElement)
    const scene = new T.Scene()
    const camera = new T.PerspectiveCamera(56, el.clientWidth / el.clientHeight, 0.12, 9000)
    scene.fog = new T.Fog(0xb9c8d5, 520, 5200)
    // sky dome
    const skyGeo = new T.SphereGeometry(6000, 32, 16)
    const skyMat = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new T.Color(0x3c638f) }, horizon: { value: new T.Color(0xd8dfe3) } },
      vertexShader: 'varying vec3 vp; void main(){ vp=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec3 vp; uniform vec3 top; uniform vec3 horizon; void main(){ float h=normalize(vp).y; gl_FragColor=vec4(mix(horizon, top, pow(max(h,0.0),0.55)),1.0); }',
    })
    scene.add(new T.Mesh(skyGeo, skyMat))
    const hemi = new T.HemisphereLight(0xdde8ff, 0x4a4337, 1.25); scene.add(hemi)
    const sun = new T.DirectionalLight(0xfff1dc, 2.9); sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.near = 1; sun.shadow.camera.far = 120
    sun.shadow.camera.left = -18; sun.shadow.camera.right = 18; sun.shadow.camera.top = 18; sun.shadow.camera.bottom = -18; sun.shadow.bias = -0.0004
    scene.add(sun); scene.add(sun.target)
    let disposed = false
    let death: (() => void) | undefined

    ;(async () => {
      try {
        const [pathRes, trackGltf] = await Promise.all([
          fetch(asset('models/tracks/track-path.json')).then((r) => { if (!r.ok) throw new Error('路径未就绪'); return r.json() as Promise<PathData> }),
          new GLTFLoader().loadAsync(asset('models/tracks/monza-1998.glb'), (e) => { if (e.total) setLoading('正在铺开 Monza 赛道 · ' + Math.min(99, Math.round(e.loaded / e.total * 100)) + '%') }),
        ])
        if (disposed) return
        const path = buildPath(pathRes)
        const L = path.total
        // Audit measured 7.2–11.9 m depending on section; use 9 m as the hard
        // boundary so the wide straights do not allow cutting across grass.
        const width = 9.0
        setLoading('正在调出华境 S…')
        const group = await loadHuajing(false, () => {})
        if (disposed) return
        const rig: HuajingRig = prepareHuajing(group)
        const l = (liveries as LiveryDef[]).find((x) => x.id === liveryId) || (liveries as LiveryDef[])[0]
        await rig.apply(l)
        // The track + shadow ground: the GLB is y-up, 1 unit = 1 m per audit.
        const track = trackGltf.scene
        track.traverse((o) => { const m = o as T.Mesh; if (m.isMesh) { m.frustumCulled = false; m.receiveShadow = false; m.castShadow = false } })
        scene.add(track)
        // car root: model is oriented nose -X; rotation.y = yaw makes it face tangent.
        const carRoot = new T.Group(); carRoot.add(group)
        scene.add(carRoot)
        group.traverse((o) => { const m = o as T.Mesh; if (m.isMesh && !/glass|Windscreen|glazing|Cockpit LCD|Optical housing/i.test((m.material as T.Material).name)) { m.castShadow = true; m.receiveShadow = true } })

        // --- driving state ---
        const s: DriveState = createDrive()
        const startS = 4 // metres along the main straight (start line is path s=0)
        const p0 = path.at(startS)
        resetDrive(s, p0.x, p0.z, p0.y, yawForForward(p0.tx, p0.tz))
        s.gear = 1
        group.rotation.set(0, 0, 0)
        let lastS = startS, prevS = startS, lapStartedAt: number | null = null, bestLap: number | null = null
        let hitFlash = 0, offTrack = 0, shake = 0
        let timeSinceMove = 0
        const audio = new EngineAudio()
        let startedSound = false
        let last = performance.now(), acc = 0
        let camPos = new T.Vector3(), camLook = new T.Vector3(), camInited = false
        let frame = 0
        let stopped = false
        const keyHandlers: Array<[string, (e: KeyboardEvent) => void]> = []

        function resetCar() {
          const pp = path.at(startS)
          resetDrive(s, pp.x, pp.z, pp.y, yawForForward(pp.tx, pp.tz))
          lastS = startS; prevS = startS; lapStartedAt = null; camInited = false
          input.current = { throttle: false, brake: false, steerLeft: false, steerRight: false, handbrake: false }
        }
        ctl.current = {
          setAuto: (v) => { flags.current.auto = v },
          setMuted: (v) => { flags.current.muted = v; audio.setMuted(v) },
          setCam: (c) => { flags.current.cam = c; camInited = false },
          reset: resetCar,
          startAudio: () => { if (!startedSound) { startedSound = true; audio.start().then(() => setAudioOn(true)).catch(() => null) } },
        }

        const keydown = (e: KeyboardEvent) => {
          if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
          const k = e.code
          if (['KeyW', 'ArrowUp'].includes(k)) { input.current.throttle = true; e.preventDefault() }
          if (['KeyS', 'ArrowDown'].includes(k)) { input.current.brake = true; e.preventDefault() }
          if (['KeyA', 'ArrowLeft'].includes(k)) { input.current.steerLeft = true; e.preventDefault() }
          if (['KeyD', 'ArrowRight'].includes(k)) { input.current.steerRight = true; e.preventDefault() }
          if (k === 'Space') { input.current.handbrake = true; e.preventDefault() }
          if (k === 'KeyR') resetCar()
          if (k === 'KeyC') { const next = flags.current.cam === 'chase' ? 'hood' : flags.current.cam === 'hood' ? 'cockpit' : 'chase'; refs2Cam(next) }
          if ((k === 'KeyW' || k === 'ArrowUp') && !startedSound) { startedSound = true; audio.start().then(() => setAudioOn(true)).catch(() => null) }
        }
        function refs2Cam(c: 'chase' | 'hood' | 'cockpit') { flags.current.cam = c; setCamName(c); camInited = false }
        const keyup = (e: KeyboardEvent) => {
          const k = e.code
          if (['KeyW', 'ArrowUp'].includes(k)) input.current.throttle = false
          if (['KeyS', 'ArrowDown'].includes(k)) input.current.brake = false
          if (['KeyA', 'ArrowLeft'].includes(k)) input.current.steerLeft = false
          if (['KeyD', 'ArrowRight'].includes(k)) input.current.steerRight = false
          if (k === 'Space') input.current.handbrake = false
        }
        const blur = () => { input.current = { throttle: false, brake: false, steerLeft: false, steerRight: false, handbrake: false } }
        window.addEventListener('keydown', keydown); window.addEventListener('keyup', keyup); window.addEventListener('blur', blur)

        // --- HUD mini map setup ---
        const mc = hudMini?.getContext('2d')
        let bounds = { minx: Infinity, maxx: -Infinity, minz: Infinity, maxz: -Infinity }
        for (const p of path.pts) { bounds.minx = Math.min(bounds.minx, p.x); bounds.maxx = Math.max(bounds.maxx, p.x); bounds.minz = Math.min(bounds.minz, p.z); bounds.maxz = Math.max(bounds.maxz, p.z) }
        function drawMini() {
          if (!hudMini || !mc) return
          const cw = hudMini.width, ch = hudMini.height, pad = 14
          const w = bounds.maxx - bounds.minx, h = bounds.maxz - bounds.minz
          const sc = Math.min((cw - pad * 2) / w, (ch - pad * 2) / h)
          const ox = pad + ((cw - pad * 2) - w * sc) / 2, oz = pad + ((ch - pad * 2) - h * sc) / 2
          const X = (x: number) => ox + (x - bounds.minx) * sc, Z = (z: number) => oz + (ch - pad * 2 - (z - bounds.minz) * sc) * 1 + ((ch - pad * 2) - h * sc) / 2
          mc.clearRect(0, 0, cw, ch)
          mc.lineJoin = 'round'; mc.lineCap = 'round'
          mc.strokeStyle = 'rgba(226,235,244,0.23)'; mc.lineWidth = 7; mc.beginPath()
          path.pts.forEach((p, i) => i === 0 ? mc.moveTo(X(p.x), Z(p.z)) : mc.lineTo(X(p.x), Z(p.z))); mc.closePath(); mc.stroke()
          mc.strokeStyle = 'rgba(226,235,244,0.92)'; mc.lineWidth = 2.2; mc.stroke()
          // progress tail
          mc.strokeStyle = '#e3ff6a'; mc.lineWidth = 2.6; mc.beginPath()
          const N = Math.max(2, Math.round((lastS / L) * path.pts.length))
          for (let i = 0; i < N; i++) { const p = path.pts[i % path.pts.length]; i === 0 ? mc.moveTo(X(p.x), Z(p.z)) : mc.lineTo(X(p.x), Z(p.z)) }
          mc.lineTo(X(s.x), Z(s.z)); mc.stroke()
          mc.fillStyle = '#e3ff6a'; mc.beginPath(); mc.arc(X(s.x), Z(s.z), 4.2, 0, Math.PI * 2); mc.fill()
          mc.fillStyle = '#0d1116'; mc.beginPath(); mc.arc(X(s.x), Z(s.z), 1.7, 0, Math.PI * 2); mc.fill()
        }
        drawMini()

        const autoIn = { throttle: false, brake: false, steerLeft: false, steerRight: false, handbrake: false }
        function computeAuto(cur: DriveState) {
          const look = clamp(9 + Math.abs(cur.speed) * 0.75, 9, 46)
          const tgt = path.at(lastS + look)
          const want = Math.atan2(tgt.z - cur.z, -(tgt.x - cur.x))
          const err = wrapAngle(want - cur.yaw)
          autoIn.steerLeft = err > 0.035
          autoIn.steerRight = err < -0.035
          // corner speed: look at curvature about 50 m ahead
          const a = path.at(lastS + 12), c = path.at(lastS + 64)
          const h1 = Math.atan2(a.tz, a.tx), h2 = Math.atan2(c.tz, c.tx)
          const maxCurv = Math.abs(wrapAngle(h2 - h1)) / 52
          const vt = Math.min(48, Math.sqrt(5.2 / Math.max(maxCurv, 1e-4)))
          const targetSpeed = clamp(vt, 11, 46)
          autoIn.throttle = cur.speed < targetSpeed
          autoIn.brake = cur.speed > targetSpeed + 3.5
          autoIn.handbrake = false
        }
        const keys = new Set<string>()
        const keydownTrack = (e: KeyboardEvent) => keys.add(e.code)
        const keyupTrack = (e: KeyboardEvent) => keys.delete(e.code)
        window.addEventListener('keydown', keydownTrack); window.addEventListener('keyup', keyupTrack)

        function update(now: number) {
          if (stopped) return
          const dt = Math.min(0.05, (now - last) / 1000); last = now
          acc += dt
          const step = 1 / 120
          const playerInput = {
            throttle: input.current.throttle, brake: input.current.brake,
            steerLeft: input.current.steerLeft, steerRight: input.current.steerRight, handbrake: input.current.handbrake,
          }
          while (acc >= step) {
            if (flags.current.auto) computeAuto(s)
            stepDrive(s, flags.current.auto ? autoIn : playerInput, step, 1)
            acc -= step
          }
          // Track corridor: keep on/near road. Path is approximate; be forgiving.
          const n = path.nearest(s.x, s.z)
          lastS = n.s
          const halfLimit = width / 2 + 0.9
          if (Math.abs(n.signed) > halfLimit) {
            // push back inside using the path tangent normal
            const sign = Math.sign(n.signed)
            const over = Math.abs(n.signed) - halfLimit
            s.x -= sign * n.tx * 0 + 0 // (placeholder to keep mutation simple)
            // signed = (dx)*tz - (dz)*tx, so normal = (tz, -tx)
            s.x -= sign * n.tz * over; s.z += sign * n.tx * over
            s.speed *= 0.965
            s.hit = Math.max(s.hit, 3)
            offTrack = 0.5
          }
          if (s.speed > 1) timeSinceMove += dt
          if (s.speed > 2 && lapStartedAt == null) lapStartedAt = performance.now()
          // lap crossing detection
          if (prevS > L * 0.78 && lastS < L * 0.22 && s.speed > 3) {
            if (lapStartedAt != null) {
              const t = (performance.now() - lapStartedAt) / 1000
              ev.current.lapCount++
              ev.current.last = t
              if (bestLap == null || t < bestLap) bestLap = t
              ev.current.best = bestLap
              setLap({ count: ev.current.lapCount, last: t, best: bestLap })
              lapStartedAt = performance.now()
            }
          }
          prevS = lastS
          // --- transform & visual feedback ---
          const fb = path.nearest(s.x, s.z)
          s.y = path.at(lastS).y
          carRoot.position.set(s.x, s.y, s.z)
          carRoot.rotation.y = s.yaw
          group.rotation.x = clamp(-s.lateralG * 0.017, -0.055, 0.055)
          group.rotation.z = clamp((s.throttle - s.brake) * -0.008 + Math.sin(s.distance * 0.9) * 0.0015 * Math.min(1, Math.abs(s.speed) / 20), -0.03, 0.03)
          group.position.y = 0
          // sun follows the car so the 2048 shadow map stays crisp
          sun.position.set(s.x - 26, 38, s.z + 18); sun.target.position.set(s.x, 0, s.z); sun.target.updateMatrixWorld()
          // camera
          const fwd = new T.Vector3(-Math.cos(s.yaw), 0, Math.sin(s.yaw))
          const cp = flags.current.cam
          let desiredPos: T.Vector3, desiredLook: T.Vector3
          if (cp === 'chase') {
            desiredPos = new T.Vector3(s.x - fwd.x * 8.4, s.y + 3.15, s.z - fwd.z * 8.4)
            desiredLook = new T.Vector3(s.x + fwd.x * 8.5, s.y + 1.05, s.z + fwd.z * 8.5)
            camera.fov = 55 + Math.min(10, Math.abs(s.speed) * 0.14)
          } else if (cp === 'hood') {
            // Bonnet cam: just above the nose, looking forward; without any
            // interior geometry in the way it is the cleanest driving view.
            desiredPos = new T.Vector3(s.x + fwd.x * 2.72, s.y + 1.18, s.z + fwd.z * 2.72)
            desiredLook = new T.Vector3(s.x + fwd.x * 19, s.y + 0.95, s.z + fwd.z * 19)
            camera.fov = 63
          } else {
            // Driver's eye. The headliner/seat/rear-view mirror sit around this
            // point in the interior model, so keep the camera slightly lower and
            // a little further back than the old static viewer for a clear road.
            const yaw = s.yaw
            const lx = -0.154, ly = 1.45, lz = 0.433
            const wx = s.x + lx * Math.cos(yaw) + lz * Math.sin(yaw)
            const wz = s.z - lx * Math.sin(yaw) + lz * Math.cos(yaw)
            desiredPos = new T.Vector3(wx, s.y + ly, wz)
            desiredLook = new T.Vector3(s.x - 20 * Math.cos(yaw), s.y + 1.04, s.z + 20 * Math.sin(yaw))
            camera.fov = 76
          }
          camera.updateProjectionMatrix()
          if (!camInited) { camPos.copy(desiredPos); camLook.copy(desiredLook); camInited = true }
          const k1 = cp === 'chase' ? 1 - Math.exp(-dt * 5.2) : 1
          camPos.lerp(desiredPos, k1); camLook.lerp(desiredLook, 1 - Math.exp(-dt * 7))
          camera.position.copy(camPos); camera.lookAt(camLook)
          // HUD (direct DOM updates) at ~15Hz
          frame++
          if (frame % 4 === 0) {
            if (refs.speed.current) refs.speed.current.textContent = String(Math.round(Math.abs(s.speed) * 3.6))
            if (refs.gear.current) refs.gear.current.textContent = String(s.gear)
            if (refs.rpm.current) refs.rpm.current.style.width = Math.min(100, ((s.rpm - 700) / 6400) * 100).toFixed(1) + '%'
            if (refs.time.current) refs.time.current.textContent = lapStartedAt != null ? fmtTime((now - lapStartedAt) / 1000) : '0:00.000'
            if (refs.prog.current) refs.prog.current.style.width = ((lastS / L) * 100).toFixed(1) + '%'
            drawMini()
            if (refs.hint.current) {
              const msg = flags.current.auto ? '自动巡游中 · 按 P 接管方向盘' : (Math.abs(s.speed) < 0.5 ? 'W / ↑ 起步 · 或按 P 自动巡游看一圈' : '')
              refs.hint.current.textContent = msg
            }
          }
          audio.update(s.rpm, s.throttle, s.speed, dt, startedSound && !flags.current.muted)
          renderer.render(scene, camera)
          requestAnimationFrame(update)
        }
        requestAnimationFrame(update)

        // keys for pause / autopilot / reset
        const extraKey = (e: KeyboardEvent) => {
          const k = e.code
          if (k === 'KeyP') { flags.current.auto = !flags.current.auto; setAuto(flags.current.auto); if (flags.current.auto) { if (!startedSound) { startedSound = true; audio.start().then(() => setAudioOn(true)).catch(() => null) } else audio.start() } }
          if (k === 'KeyM') { flags.current.muted = !flags.current.muted; audio.setMuted(flags.current.muted); setMuted(flags.current.muted) }
          if (k === 'KeyR') resetCar()
        }
        window.addEventListener('keydown', extraKey)

        const ro2 = new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix() })
        const ro = { disconnect: () => ro2.disconnect() }
        ro2.observe(el)
        death = () => {
          stopped = true
          window.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup); window.removeEventListener('blur', blur); window.removeEventListener('keydown', keydownTrack); window.removeEventListener('keyup', keyupTrack); window.removeEventListener('keydown', extraKey)
          audio.dispose(); rig.dispose(); ctl.current = null
          ro.disconnect()
          scene.traverse((o) => { const m = o as T.Mesh; if (m.isMesh) { m.geometry?.dispose(); const mats = Array.isArray(m.material) ? m.material : [m.material]; mats.forEach((mm) => mm?.dispose?.()) } })
          renderer.dispose(); renderer.domElement.remove()
        }
        setLoading('')
      } catch (e) {
        console.error(e); setLoading(''); setError('赛道或车辆载入失败：' + (e as Error).message + '。请检查网络后重试，或回到选车。')
      }
    })()
    return () => { disposed = true; death?.() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => { ctl.current?.setMuted(muted) }, [muted])
  useEffect(() => { ctl.current?.setAuto(auto) }, [auto])
  useEffect(() => { ctl.current?.setCam(camName) }, [camName])

  if (error) return (
    <div className="drive-error">
      <h2>赛道场景未就绪</h2><p>{error}</p>
      <div><button onClick={onSelect}>回选车</button><button onClick={onGarage}>去车库</button></div>
    </div>
  )

  return (
    <div className="drive-page">
      <div className="drive-stage" ref={host} />
      {loading && <div className="drive-loading"><span className="spinner" />{loading}</div>}
      <header className="drive-top">
        <button className="ghost" onClick={onExit}>← 选车</button>
        <div className="drive-title"><small>MONZA 1998 · 原型试驾</small><strong>{car.name}<span> / {liveryId === 'BASE' ? '原厂漆' : (liveries as LiveryDef[]).find((l) => l.id === liveryId)?.name || '涂装'}</span></strong></div>
        <div className="drive-actions">
          <button className={auto ? 'on' : ''} onClick={() => { setAuto(!auto); ctl.current?.startAudio() }} title="P">自动巡游 {auto ? 'ON' : 'OFF'}</button>
          <button onClick={() => { setMuted(!muted); ctl.current?.startAudio() }} title="M">{muted || !audioOn ? '引擎声 OFF' : '引擎声 ON'}</button>
          <button onClick={() => { const n = camName === 'chase' ? 'hood' : camName === 'hood' ? 'cockpit' : 'chase'; setCamName(n) }} title="C">视角 {camName === 'chase' ? '跟车' : camName === 'hood' ? '车头' : '主驾'}</button>
        </div>
      </header>
      <div className="drive-hud">
        <div className="drive-map"><canvas ref={mini} width={260} height={176} /><div className="map-label">MONZA / 1998 · 近似中心线</div><div className="map-progress"><div ref={refs.prog} /></div></div>
        <div className="dash">
          <div className="dash-speed"><span ref={refs.speed}>0</span><small>KM/H</small></div>
          <div className="dash-gear">档 <b ref={refs.gear}>1</b></div>
          <div className="dash-rpm"><div className="rpm-label">转速</div><div className="rpm-track"><div ref={refs.rpm} className="rpm-fill" /></div></div>
          <div className="dash-time"><small>本圈计时</small><span ref={refs.time}>0:00.000</span></div>
        </div>
      </div>
      {lap.best != null && <div className="drive-laps"><span>最佳 {fmtTime(lap.best)}</span><span>上一圈 {fmtTime(lap.last)}</span><span>完成 {lap.count} 圈</span></div>}
      <div className="drive-help">
        <div ref={refs.hint} className="drive-hint" />
        <div className="key-help"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 油门 / 转向 / 刹车 <i /> <kbd>空格</kbd> 手刹 <i /><kbd>C</kbd> 视角 <i /><kbd>P</kbd> 自动巡游 <i /><kbd>R</kbd> 回到起点 <i /><kbd>M</kbd> 静音</div>
        <div className="drive-disclaimer">赛道：Monza 1998 模型 · 近似中心线为原型驾驶辅助，不保证与原始真实赛道线形一致。当前仅华境 S 可驾驶；车轮、转向运动暂为静态。</div>
      </div>
      <div className="drive-buttons"><button onClick={onGarage}>← 回到车库</button><button onClick={onSelect}>换车 / 换涂装</button><button onClick={() => ctl.current?.reset()}>回到起点 R</button></div>
    </div>
  )
}
