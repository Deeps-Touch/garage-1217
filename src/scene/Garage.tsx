import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { asset } from '../lib/assets'
import { loadGltf } from '../lib/wrap'
import { loadHuajing, prepareHuajing, type HuajingRig } from '../lib/huajing'
import liveries from '../config/liveries.json'
import type { LiveryDef } from '../lib/huajing'
import type { Car } from '../cars'
import { carById } from '../cars'

export type GarageResult = { garageCar: string | null; seat: string | null }
type Props = { car: Car; liveryId: string; onExit: () => void; onDrive: (lid: string) => void }

const SLOTS: Array<{ id: string; x: number; z: number; yaw: number }> = [
  { id: 'huajing', x: -3.25, z: 0, yaw: 0 },
  { id: 'aito-m9', x: 3.35, z: 0.2, yaw: 0 },
  { id: 'aito-m7', x: -3.25, z: 4.9, yaw: 0 },
  { id: 'maextro-s800', x: 3.35, z: 5.0, yaw: 0 },
]
// hero car slot is always huajing in garage; other slots are posters or low-cost text labels
export function Garage({ car, liveryId, onExit, onDrive }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState('正在第一次启动引擎，布置车库…')
  const [err, setErr] = useState('')
  const [mode, setMode] = useState<'walk' | 'seat'>('walk')
  const state = useRef({ mode: 'walk' as 'walk' | 'seat', seat: '', seatYaw: 0, yaw: 0, pitch: 0, x: -3.3, z: 3.3, keys: new Set<string>(), dragging: false, dragX: 0, dragY: 0 })
  const prompt = useRef<HTMLDivElement>(null)
  const modeLabel = useRef<HTMLSpanElement>(null)
  const api = useRef<{ enterSeat: (id: string) => void; leaveSeat: () => void; onExit: () => void; requestLock: () => void; startSound: () => void } | null>(null)
  const [sound, setSound] = useState(false)

  useEffect(() => {
    const el = host.current!
    let renderer: T.WebGLRenderer
    try { renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }) }
    catch { setErr('WebGL 2 不可用，请换 Chrome / Edge。'); return }
    renderer.outputColorSpace = T.SRGBColorSpace; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.14
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6))
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap
    renderer.domElement.className = 'garage-canvas'
    el.appendChild(renderer.domElement)
    const scene = new T.Scene()
    scene.background = new T.Color(0x12161c)
    const camera = new T.PerspectiveCamera(68, el.clientWidth / el.clientHeight, 0.06, 90)
    camera.rotation.order = 'YXZ'

    // ---------- material helpers ----------
    const concrete = new T.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.72, metalness: 0.16 })
    const wallMat = new T.MeshStandardMaterial({ color: 0x2a3039, roughness: 0.8, metalness: 0.2 })
    const darkMetal = new T.MeshStandardMaterial({ color: 0x101318, roughness: 0.38, metalness: 0.8 })
    const steel = new T.MeshStandardMaterial({ color: 0x4b5059, roughness: 0.36, metalness: 0.82 })
    const carPaint = new T.MeshPhysicalMaterial({ color: 0x0d1016, roughness: 0.28, metalness: 0.65, clearcoat: 0.9, clearcoatRoughness: 0.12 })

    // Floor with expansion joints and parking-bay paint.
    const floor = new T.Mesh(new T.PlaneGeometry(34, 34), concrete)
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor)
    const tex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d')!
      x.fillStyle = '#3a3f47'; x.fillRect(0, 0, 1024, 1024)
      for (let i = 0; i < 4500; i++) { x.fillStyle = `rgba(${Math.random() > .5 ? 255 : 0},${Math.random() > .5 ? 255 : 0},${Math.random() > .5 ? 255 : 0},${Math.random() * 0.035})`; x.fillRect(Math.random() * 1024, Math.random() * 1024, Math.random() * 2.5, Math.random() * 2.5) }
      x.strokeStyle = 'rgba(0,0,0,0.5)'; x.lineWidth = 2
      for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 256, 0); x.lineTo(i * 256, 1024); x.stroke(); x.beginPath(); x.moveTo(0, i * 256); x.lineTo(1024, i * 256); x.stroke() }
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3.2, 3.2); t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t
    })()
    concrete.map = tex; concrete.needsUpdate = true

    // Lane markings: bay boxes, central lane, posts.
    const markMat = new T.MeshBasicMaterial({ color: 0xd4d5cf, transparent: true, opacity: 0.72 })
    function line(x: number, z: number, w: number, d: number, y = 0.012, mat: T.Material = markMat) { const m = new T.Mesh(new T.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); scene.add(m); return m }
    for (const sx of [-5.48, 5.48]) line(sx, 2.4, 0.055, 9.4)
    for (const zz of [-2.35, 2.42, 2.48, 7.25]) for (const sx of [-3.25, 3.35]) line(sx, zz, 4.2, 0.055)
    for (const sx of [-1.05, 1.05]) { for (let i = 0; i < 12; i++) line(sx, -1.7 + 0.75 + i * 0.86, 0.065, 0.44) }
    const accent = new T.MeshBasicMaterial({ color: 0xd8ff62, transparent: true, opacity: 0.8 })
    line(-3.25, -2.35, 3.35, 0.038, 0.016, accent); line(3.35, -2.35, 3.35, 0.038, 0.016, accent)

    // Walls + ribbed dark slats along far side
    const back = new T.Mesh(new T.BoxGeometry(36, 8.6, 0.35), wallMat); back.position.set(0, 4.3, -10.8); back.receiveShadow = true; scene.add(back)
    const sideL = new T.Mesh(new T.BoxGeometry(0.35, 8.6, 30), wallMat); sideL.position.set(-14, 4.3, 2); scene.add(sideL)
    const sideR = sideL.clone(); sideR.position.x = 14; scene.add(sideR)
    const ceil = new T.Mesh(new T.BoxGeometry(36, 0.3, 30), wallMat); ceil.position.set(0, 8.4, 2); scene.add(ceil)
    // ceiling beams
    for (let i = 0; i < 10; i++) { const beam = new T.Mesh(new T.BoxGeometry(0.16, 0.34, 28), darkMetal); beam.position.set(-13.5 + i * 3.0, 8.0, 2); scene.add(beam) }
    const beam2 = new T.Mesh(new T.BoxGeometry(28, 0.18, 0.2), darkMetal); beam2.position.set(0, 7.85, 1.5); scene.add(beam2)

    // Back-wall livery stripes & big "GARAGE 1217" sign (canvas texture, no external image).
    const signTex = (() => {
      const c = document.createElement('canvas'); c.width = 4096; c.height = 512; const x = c.getContext('2d')!
      x.clearRect(0, 0, c.width, c.height)
      x.fillStyle = '#e3ff6a'; x.fillRect(0, 0, 120, 6)
      x.font = '900 270px "Arial Narrow", "Arial", sans-serif'; x.fillStyle = '#eff3f7'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('GARAGE 1217', 2048, 235)
      x.font = '500 52px "Microsoft YaHei", sans-serif'; x.fillStyle = '#b3c1d2'; x.fillText('痛 车 设 计 实 验 室   /   LIVERY DESIGN LAB', 2048, 432)
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t
    })()
    const sign = new T.Mesh(new T.PlaneGeometry(12.8, 1.6), new T.MeshBasicMaterial({ map: signTex, transparent: true }))
    sign.position.set(0, 6.25, -10.59); scene.add(sign)

    // LED strips on back wall (soft emissive planes) — vertical bars that look good in reflection.
    const led = new T.MeshBasicMaterial({ color: 0xa8c8ff, transparent: true, opacity: 0.55 })
    for (let i = 0; i < 26; i++) { const p = new T.Mesh(new T.PlaneGeometry(0.04, 6.6), led); p.position.set(-12.4 + i * 1.0, 3.3, -10.60); scene.add(p) }
    const led2 = new T.MeshBasicMaterial({ color: 0xe3ff6a, transparent: true, opacity: 0.42 })
    for (const z of [-3.5, 1.5, 6.5]) { const p = new T.Mesh(new T.PlaneGeometry(0.06, 5.4), led2); p.position.set(-13.79, 3.5, z); scene.add(p) }

    // Ceiling light boxes: emissive panels + real SpotLights (only a few for perf).
    const tube = new T.MeshBasicMaterial({ color: 0xe8efff })
    for (let i = 0; i < 5; i++) {
      const strip = new T.Mesh(new T.BoxGeometry(2.7, 0.07, 0.22), tube); strip.position.set(-1.6 + i * 3.4, 7.7, -0.6 + (i % 2) * 2.2); scene.add(strip)
    }
    const spots: T.SpotLight[] = []
    const lights: T.Light[] = []
    const spotDefs: Array<[number, number, number, number, number, number, number, string]> = [
      [-3.25, 0, 0, 4.2, 6.2, 3.2, 2.5, '#fff2df'],
      [3.35, 0.2, 0, 4.2, 6.2, 3.2, 2.5, '#eef2ff'],
      [-3.25, 4.9, 0, 4.2, 6.2, 3.2, 2.1, '#fff2df'],
      [3.35, 5.0, 0, 4.2, 6.2, 3.2, 2.1, '#eef2ff'],
      [0, 2.5, 0, 0.1, 6.4, 0.2, 1.45, '#ffe6c2'],
    ]
    for (const [x, z, tx, px, py, pz, intensity, col] of spotDefs) {
      const sp = new T.SpotLight(new T.Color(col), intensity * 45, 26, 0.72, 0.65, 1.25)
      sp.position.set(px, 7.4, pz); sp.target.position.set(x, 0.4, z); scene.add(sp, sp.target); spots.push(sp); lights.push(sp)
      sp.userData.base = sp.intensity
      sp.castShadow = (z === 0 || z === 0.2); if (sp.castShadow) { sp.shadow.mapSize.set(1024, 1024); sp.shadow.bias = -0.0008; sp.shadow.normalBias = 0.03; sp.shadow.camera.near = 0.6; sp.shadow.camera.far = 16 }
    }
    const hemi = new T.HemisphereLight(0xd7e2f4, 0x3d4046, 1.15); scene.add(hemi)
    // broad soft fill from the open front side so walls and props read clearly
    const fill = new T.DirectionalLight(0xfff1de, 1.05); fill.position.set(2, 6.5, 12); scene.add(fill)
    const fill2 = new T.DirectionalLight(0x8ea9d8, 0.5); fill2.position.set(-8, 5, 3); scene.add(fill2)
    // Extra soft lights reserved for the indoor cabin camera (opened up when seated).
    const cabinFill = new T.HemisphereLight(0xffefdd, 0x4b4b48, 0.6); cabinFill.userData.base = 0.6; scene.add(cabinFill)
    cabinFill.position.set(-0.5, 1.9, 0)
    // subtle point lights on pillars for warm rim
    for (const [x, z, col, i] of [[-5.45, -2.2, 0xffd1a1, 1.1], [5.45, 6.8, 0x9fb8ff, 1.0], [-5.45, 6.8, 0xe3ff6a, 0.3]] as Array<[number, number, number, number]>) { const p = new T.PointLight(col, i * 7, 8, 2); p.position.set(x, 2.4, z); scene.add(p) }

    // Pillars: dark boxes with thin yellow edge stripe.
    for (const px of [-5.95, 6.05]) for (const pz of [-2.7, 7.4]) {
      const p = new T.Mesh(new T.BoxGeometry(0.5, 7.2, 0.5), darkMetal); p.position.set(px, 3.6, pz); scene.add(p)
      const band = new T.Mesh(new T.BoxGeometry(0.505, 0.07, 0.505), accent); band.position.set(px, 0.78, pz); scene.add(band)
      const band2 = band.clone(); band2.position.y = 2.28; scene.add(band2)
    }

    // Props: tool cabinet, tyre stack, desk/lamp, shelves, traffic cones. All built from primitives.
    const cab = new T.Group()
    { const body = new T.Mesh(new T.BoxGeometry(1.7, 1.25, 0.55), new T.MeshStandardMaterial({ color: 0xb7352f, roughness: 0.42, metalness: 0.38 })); body.position.y = 0.625; body.castShadow = true; cab.add(body)
      const top = new T.Mesh(new T.BoxGeometry(1.78, 0.055, 0.62), steel); top.position.y = 1.28; cab.add(top)
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const d = new T.Mesh(new T.BoxGeometry(0.74, 0.24, 0.02), new T.MeshStandardMaterial({ color: i === 0 ? 0x9c2925 : 0xa3312c, roughness: 0.34, metalness: 0.5 })); d.position.set(-0.39 + j * 0.78, 0.22 + i * 0.275, 0.287); cab.add(d); const h = new T.Mesh(new T.BoxGeometry(0.26, 0.025, 0.035), steel); h.position.set(d.position.x, d.position.y + 0.05, 0.305); cab.add(h) }
      cab.position.set(-9.6, 0, -10.15); cab.rotation.y = 0.12; scene.add(cab) }
    // tyre stack near bays
    const tyreMat = new T.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.9 })
    for (let k = 0; k < 3; k++) { const ty = new T.Mesh(new T.TorusGeometry(0.38, 0.15, 14, 32), tyreMat); ty.rotation.x = Math.PI / 2; ty.position.set(6.15 + (k % 2) * 0.7, 0.16 + k * 0.30, 2.9 + (k % 2) * 0.22); ty.castShadow = true; scene.add(ty); const hub = new T.Mesh(new T.CylinderGeometry(0.22, 0.22, 0.2, 24), new T.MeshStandardMaterial({ color: 0x7e8187, roughness: 0.3, metalness: 0.9, map: null })); hub.position.copy(ty.position); scene.add(hub) }

    // Workbench with warm lamp: the visual anchor on the right wall
    const desk = new T.Group()
    { const tabletop = new T.Mesh(new T.BoxGeometry(2.8, 0.07, 0.85), new T.MeshStandardMaterial({ color: 0x5a4634, roughness: 0.68 })); tabletop.position.y = 0.93; tabletop.castShadow = true; tabletop.receiveShadow = true; desk.add(tabletop)
      for (const dx of [-1.2, 1.2]) for (const dz of [-0.34, 0.34]) { const leg = new T.Mesh(new T.BoxGeometry(0.07, 0.92, 0.07), darkMetal); leg.position.set(dx, 0.46, dz); desk.add(leg) }
      for (const dx of [-0.8, -0.35]) { const b = new T.Mesh(new T.BoxGeometry(0.36, 0.38, 0.5), new T.MeshStandardMaterial({ color: 0x1d2229, roughness: 0.55 })); b.position.set(dx, 0.68, 0); desk.add(b) }
      // desk lamp
      const lp = new T.Mesh(new T.CylinderGeometry(0.035, 0.055, 0.42, 16), steel); lp.position.set(1.05, 1.16, 0); desk.add(lp)
      const shade = new T.Mesh(new T.CylinderGeometry(0.09, 0.2, 0.2, 24, 1, true), new T.MeshStandardMaterial({ color: 0x191b1e, roughness: 0.4, metalness: 0.7, side: T.DoubleSide })); shade.position.set(0.93, 1.43, 0.04); shade.rotation.z = 0.5; desk.add(shade)
      const bulb = new T.Mesh(new T.SphereGeometry(0.055, 12, 8), new T.MeshBasicMaterial({ color: 0xffe3b0 })); bulb.position.set(0.86, 1.39, 0.04); desk.add(bulb)
      const pl = new T.PointLight(0xffd29d, 4.5, 5, 2); pl.position.set(0.78, 1.3, 0.12); desk.add(pl)
      // monitor
      const mon = new T.Mesh(new T.BoxGeometry(0.65, 0.38, 0.035), new T.MeshStandardMaterial({ color: 0x080a0d })); mon.position.set(-0.65, 1.24, -0.1); mon.rotation.x = -0.08; desk.add(mon)
      const mscr = new T.Mesh(new T.PlaneGeometry(0.61, 0.34), new T.MeshBasicMaterial({ color: 0x192b37 })); mscr.position.set(-0.65, 1.24, -0.078); mscr.rotation.x = -0.08; desk.add(mscr)
      desk.position.set(7.6, 0, 4.2); desk.rotation.y = -Math.PI / 2 + 0.25; scene.add(desk) }
    // small shelves on right wall
    for (let i = 0; i < 3; i++) { const shelf = new T.Mesh(new T.BoxGeometry(0.24, 0.05, 4.4), steel); shelf.position.set(8.6, 2.0 + i * 0.72, -1.1); scene.add(shelf)
      for (let j = 0; j < 7; j++) { const b = new T.Mesh(new T.BoxGeometry(0.23, 0.22 + ((i * 7 + j) % 3) * 0.07, 0.4), new T.MeshStandardMaterial({ color: [0x52453a, 0x2b3e50, 0x3e423f, 0x681f22, 0x776e5e][j % 5], roughness: 0.7 })); b.position.set(8.6, 2.15 + i * 0.72, -2.8 + j * 0.52); scene.add(b) } }
    // cones near left corner
    for (const [x, z] of [[-7.2, 6.3], [-6.55, 6.7]]) { const c = new T.Mesh(new T.ConeGeometry(0.18, 0.52, 20), new T.MeshStandardMaterial({ color: 0xff6b2a, roughness: 0.5 })); c.position.set(x, 0.26, z); c.castShadow = true; scene.add(c); const b = new T.Mesh(new T.CylinderGeometry(0.24, 0.24, 0.035, 20), tyreMat); b.position.set(x, 0.02, z); scene.add(b) }

    // ---------- hero car + one static neighbour ----------
    let rig: HuajingRig | null = null, carRoot: T.Group | null = null
    const hud = { notice: prompt.current }
    ;(async () => {
      try {
        const g = await loadHuajing(false, (p) => setStatus('正在调出华境 S · ' + p + '%'))
        rig = prepareHuajing(g)
        const l = (liveries as LiveryDef[]).find((x) => x.id === liveryId) || (liveries as LiveryDef[])[0]
        await rig.apply(l)
        carRoot = new T.Group(); carRoot.add(g); const sl = SLOTS[0]; carRoot.position.set(sl.x, 0, sl.z); carRoot.rotation.y = sl.yaw
        scene.add(carRoot)
        // drop real shadow casting on car; glass not shadow
        g.traverse((o) => { const m = o as T.Mesh; if (m.isMesh) { m.receiveShadow = true; if (!/glass|Windscreen|glazing|Cockpit LCD/i.test((m.material as T.Material).name)) m.castShadow = true } })
        setStatus('')
      } catch (e) { console.error(e); setStatus(''); setErr('华境 S 没有载入成功。请刷新或回到选车后重试。') }
    })()
    // Second bay: AITO M9 as a real static display car (no driving/rigging).
    ;(async () => {
      try {
        const g2 = await loadGltf('models/cars/aito-m9.glb')
        const sl = SLOTS[1]
        g2.position.set(sl.x, 0, sl.z); g2.rotation.y = sl.yaw
        g2.traverse((o) => { const m = o as T.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true } })
        scene.add(g2)
      } catch (e) { console.warn('M9 static bay skipped', e) }
    })()

    // ---------- simple generated engine ambience for garage (very quiet idle) ----------
    void asset

    // ---------- controls ----------
    const S = state.current
    S.x = -0.35; S.z = 5.95; S.yaw = 0.0; S.pitch = -0.04; S.mode = 'walk'; S.seat = ''
    // seat definitions in car-root local space (forward -X; left +Z)
    const seats: Record<string, { pos: [number, number, number]; look: [number, number, number] }> = {
      driver: { pos: [-0.15, 1.43, 0.432], look: [-2.2, 1.04, 0.28] },
      passenger: { pos: [-0.16, 1.42, -0.433], look: [-2.0, 1.08, -0.16] },
      rearL: { pos: [0.69, 1.41, 0.405], look: [-1.6, 1.08, 0.1] },
      rearR: { pos: [0.69, 1.41, -0.405], look: [-1.6, 1.08, -0.1] },
      thirdL: { pos: [1.46, 1.35, 0.29], look: [-0.9, 1.08, 0.05] },
      thirdR: { pos: [1.46, 1.35, -0.29], look: [-0.9, 1.08, -0.05] },
    }
    const seatNames: Record<string, string> = { driver: '主驾驶', passenger: '副驾驶', rearL: '二排左', rearR: '二排右', thirdL: '三排左', thirdR: '三排右' }

    function enterSeat(id: string) {
      if (!rig || !carRoot) return
      S.mode = 'seat'; S.seat = id; S.seatYaw = 0
      if (modeLabel.current) modeLabel.current.textContent = '● 车内 · ' + seatNames[id]
      if (prompt.current) prompt.current.classList.remove('show')
      const seat = seats[id]
      const sl = SLOTS[0]
      camera.position.set(sl.x + seat.pos[0], seat.pos[1], sl.z + seat.pos[2])
      const dx = seat.look[0] - seat.pos[0], dy = seat.look[1] - seat.pos[1], dz = seat.look[2] - seat.pos[2]
      S.yaw = Math.atan2(-dx, -dz) // camera looks -Z at yaw 0
      S.pitch = Math.atan2(dy, Math.hypot(dx, dz))
      const g = rig.model
      // hide glass/door objects that would block the near seat view by lifting windscreen opacity handled in prepareHuajing; nothing else
      g.traverse((o) => { const m = o as T.Mesh; if (m.isMesh && /^(Door_FL|Door_FR|Door_RL|Door_RR)$/.test(o.parent?.name || '')) void 0 })
    }
    function leaveSeat() {
      S.mode = 'walk'; S.seat = ''
      if (modeLabel.current) modeLabel.current.textContent = '● 步行'
      // put player just behind-left so they see the car after exiting
      S.x = 0.35; S.z = 4.25; S.yaw = 0.0; S.pitch = -0.045
    }
    void leaveSeat

    // keys
    const requestLock = () => { /* drag-to-look only: buttons stay clickable and no cursor capture */ }
    const keydown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      S.keys.add(e.code)
      if (e.code === 'Escape' || e.code === 'KeyE') { if (S.mode === 'seat') leaveSeat() }
      if (e.code === 'KeyF' && S.mode === 'walk') {
        // interact with nearest car when close; for non-hosting cars show info
        const d = Math.hypot(S.x - SLOTS[0].x, S.z - SLOTS[0].z)
        if (d < 4.4) enterSeat('driver')
      }
      if (S.mode === 'seat' && ['KeyC', 'Tab', 'KeyV'].includes(e.code)) {
        const order = ['driver', 'passenger', 'rearL', 'rearR', 'thirdL', 'thirdR']; const i = order.indexOf(S.seat); if (e.code === 'Tab') e.preventDefault(); enterSeat(order[(i + 1) % order.length])
      }
      if (/^Digit[1-6]$/.test(e.code) && S.mode === 'walk') {
        const order = ['driver', 'passenger', 'rearL', 'rearR', 'thirdL', 'thirdR']; const d = Math.hypot(S.x - SLOTS[0].x, S.z - SLOTS[0].z)
        if (d < 4.9 && rig) enterSeat(order[Number(e.code.slice(-1)) - 1])
      }
      if (['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault()
    }
    const keyup = (e: KeyboardEvent) => S.keys.delete(e.code)
    const blur = () => S.keys.clear()
    window.addEventListener('keydown', keydown); window.addEventListener('keyup', keyup); window.addEventListener('blur', blur)
    const pointerdown = (e: PointerEvent) => { S.dragging = true; S.dragX = e.clientX; S.dragY = e.clientY; el.focus() }
    const pointerup = () => { S.dragging = false }
    const pointermove = (e: PointerEvent) => {
      if (S.dragging) { S.yaw -= (e.clientX - S.dragX) * 0.004; S.pitch -= (e.clientY - S.dragY) * 0.003; S.dragX = e.clientX; S.dragY = e.clientY }
      S.pitch = Math.max(-1.05, Math.min(1.05, S.pitch))
    }
    renderer.domElement.addEventListener('pointerdown', pointerdown)
    window.addEventListener('pointerup', pointerup)
    window.addEventListener('pointermove', pointermove)

    // clicking a non-hero bay is handled by HTML labels overlay, not raycast.
    api.current = {
      enterSeat, leaveSeat, onExit: () => {}, requestLock,
      startSound: () => { void asset },
    }

    // resize
    const ro = new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix() })
    ro.observe(el)

    // main loop
    let dead = false, last = performance.now(), lastPrompt = ''
    let bobbing = 0, lastLivery = liveryId
    const update = (now: number) => {
      if (dead) return
      const dt = Math.min(0.05, (now - last) / 1000); last = now
      // camera modes
      if (S.mode === 'walk') {
        const sp = S.keys.has('ShiftLeft') || S.keys.has('ShiftRight') ? 5.2 : 2.8
        const f = (S.keys.has('KeyW') || S.keys.has('ArrowUp') ? 1 : 0) - (S.keys.has('KeyS') || S.keys.has('ArrowDown') ? 1 : 0)
        const r = (S.keys.has('KeyD') || S.keys.has('ArrowRight') ? 1 : 0) - (S.keys.has('KeyA') || S.keys.has('ArrowLeft') ? 1 : 0)
        const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw), rx = Math.cos(S.yaw), rz = -Math.sin(S.yaw)
        const nx = S.x + (fx * f + rx * r) * sp * dt, nz = S.z + (fz * f + rz * r) * sp * dt
        // collider: car rectangular OBB (hero) approx: local x in [-2.9,2.8] + z in [-1.35,1.35] around slot, plus walls + props roughness
        const lx = nx - SLOTS[0].x, lz = nz - SLOTS[0].z
        // Collision: hero car OBB in slot 0 + M9 OBB in slot 1 + cabinets/desk.
        const inCar = (Math.abs(lx) < 2.95 && Math.abs(lz) < 1.45) || (Math.abs(nx - SLOTS[1].x) < 2.85 && Math.abs(nz - SLOTS[1].z) < 1.4) || (nx < -8.7 && nz < -9.2) || (nx > 6.9 && Math.abs(nz - 4.25) < 1.25)
        const inCar2 = Math.abs((nx + 1) / 2.1 - 0.5) * 2 < 1 && false
        if (!inCar && Math.abs(nx) < 13.2 && nz > -10.1 && nz < 9.2) { S.x = nx; S.z = nz }
        // simple collision for M9 bay (poster) keep out
        void inCar2
        bobbing += dt * (Math.abs(f) + Math.abs(r)) > 0 ? dt * 11 : 0
        const bob = Math.sin(bobbing * 4.3) * 0.018 * (Math.abs(f) + Math.abs(r) ? 1 : 0)
        camera.position.set(S.x, 1.66 + bob, S.z)
        camera.rotation.set(S.pitch, S.yaw, 0, 'YXZ')
        camera.fov = 68; camera.updateProjectionMatrix()
        for (const l of lights) l.intensity = l.userData.base ?? l.intensity
        cabinFill.intensity = cabinFill.userData.base
        // prompt
        const dx = S.x - SLOTS[0].x, dz = S.z - SLOTS[0].z
        let msg = ''
        if (Math.hypot(dx, dz) < 4.9 && rig) msg = 'E 进入主驾 · 数字键 1–6 直接选座'
        if (msg !== lastPrompt) { lastPrompt = msg; if (prompt.current) { prompt.current.textContent = msg; prompt.current.classList.toggle('show', !!msg) } }
      } else {
        const seat = seats[S.seat]; if (!seat) return
        const sl = SLOTS[0]
        camera.position.set(sl.x + seat.pos[0], seat.pos[1], sl.z + seat.pos[2])
        camera.rotation.set(S.pitch, S.yaw, 0, 'YXZ')
        camera.fov = 77; camera.updateProjectionMatrix()
        // Indoor seat view: keep car materials but add a soft cabin fill so the
        // dashboard and seats read; exterior spotlights remain as a subtle spill.
        for (const l of lights) l.intensity = (l.userData.base ?? l.intensity) * 0.45
        cabinFill.intensity = cabinFill.userData.base * 1.7
      }
      // live livery change while in garage
      if (liveryId !== lastLivery && rig) { lastLivery = liveryId; const l = (liveries as LiveryDef[]).find((x) => x.id === liveryId); if (l) void rig.apply(l) }
      renderer.render(scene, camera)
      requestAnimationFrame(update)
    }
    requestAnimationFrame(update)
    setStatus('')

    return () => {
      dead = true
      window.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup); window.removeEventListener('blur', blur)
      window.removeEventListener('pointerup', pointerup); window.removeEventListener('pointermove', pointermove)
      renderer.domElement.removeEventListener('pointerdown', pointerdown)
      ro.disconnect(); rig?.dispose()
      scene.traverse((o) => { const m = o as T.Mesh; if (m.isMesh) { m.geometry?.dispose(); const ms = Array.isArray(m.material) ? m.material : [m.material]; ms.forEach((mm) => mm?.dispose?.()) } })
      renderer.dispose(); renderer.domElement.remove(); api.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // sync top-level livery updates via refs? (picked up in loop above)
  void mode

  return (
    <div className="garage-page">
      <div className="garage-stage" ref={host} tabIndex={0} onClick={() => { if (state.current.mode === 'walk') api.current?.requestLock() }} />
      {status && <div className="garage-loading"><span className="spinner" />{status}</div>}
      {err && <div className="garage-error">{err}</div>}
      <header className="garage-top">
        <button className="ghost" onClick={onExit}>← 选车</button>
        <div className="garage-title"><small>地下车库 · B2 / HALL 1217</small><strong>{carById('huajing').name} <span>· 可驾驶 / {liveryId === 'BASE' ? '原厂漆' : (liveries as LiveryDef[]).find((l) => l.id === liveryId)?.name}　·　问界 M9 静态展车</span></strong></div>
        <div className="garage-actions"><button onClick={() => api.current?.leaveSeat()}>步行模式</button><button onClick={() => api.current?.enterSeat('driver')}>坐进主驾</button></div>
      </header>
      <div className="garage-hint"><span ref={modeLabel} className="mode-label">● 步行</span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 走动 <i />拖动画面环顾 <i /><kbd>Shift</kbd> 快走 <i /><kbd>E</kbd> 上车 <i />车内 <kbd>C</kbd> / <kbd>Tab</kbd> 换座 <i /><kbd>1</kbd>–<kbd>6</kbd> 选座 <i /><kbd>Esc</kbd> 下车</div>
      <div ref={prompt} className="garage-prompt" />
      <div className="garage-others" aria-hidden="true"><span className="bay-caption">BAY 01 · 华境 S　/　BAY 02 · 问界 M9（静态）</span></div>
      <div className="garage-bottom"><button className="primary-btn" onClick={() => onDrive(liveryId)}>直接去赛道 <span>→</span></button><span className="garage-note">当前仅华境 S 可驾驶 · 可回选车换涂装或车型</span></div>
    </div>
  )
}
