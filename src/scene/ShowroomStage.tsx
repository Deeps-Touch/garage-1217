import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import type { Car } from '../cars'
import { asset, clamp } from '../lib/assets'
import { loadHuajing, prepareHuajing, type HuajingRig } from '../lib/huajing'
import { bindWrap, loadWrapManifest, loadGltf, wrapStyles, wrapTexture, type WrapBinder, type WrapStyle } from '../lib/wrap'
import rawLiveries from '../config/liveries.json'
import type { LiveryDef } from '../lib/huajing'

export const liveries = rawLiveries as LiveryDef[]

type Props = {
  car: Car
  liveryId: string
  wrapId: string
  view: string
  viewSeq: number
  autoRotate: boolean
  onReady: (tris: number) => void
  onProgress: (pct: number | null) => void
  onError: (msg: string) => void
  onFail?: (failed: boolean) => void
}

function softShadowTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(256, 256, 10, 256, 256, 250)
  g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(0.45, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 512)
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace
  return t
}

export function ShowroomStage(props: Props) {
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef(props); latest.current = props
  const api = useRef<{
    controls: OrbitControls; camera: T.PerspectiveCamera; scene: T.Scene; rig?: HuajingRig; binder?: WrapBinder; model?: T.Group
    applyView: (id: string) => void; setAuto: (v: boolean) => void; makeShot: () => void
    applyLivery: (id: string) => void; applyWrap: (id: string) => void
  } | null>(null)
  const [failed, setFailed] = useState(false)
  const [photo, setPhoto] = useState(false)

  // ---------- one-time renderer / environment ----------
  useEffect(() => {
    const el = host.current!
    let renderer: T.WebGLRenderer
    try {
      renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: true })
    } catch { setFailed(true); props.onError('WebGL 2 不可用，已切换为静态海报。请用较新的 Chrome / Edge 打开。'); return }
    renderer.outputColorSpace = T.SRGBColorSpace
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.04
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFSoftShadowMap
    renderer.domElement.className = 'stage-canvas'
    renderer.domElement.setAttribute('aria-label', '车辆展台：拖动旋转，滚轮缩放')
    el.appendChild(renderer.domElement)

    const scene = new T.Scene()
    const camera = new T.PerspectiveCamera(31, 16 / 10, 0.05, 120)
    camera.position.set(-6.8, 2.7, 7.4)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true; controls.dampingFactor = 0.075; controls.enablePan = false
    controls.autoRotateSpeed = 0.85; controls.minDistance = 2.6; controls.maxDistance = 16; controls.maxPolarAngle = Math.PI * 0.492
    controls.target.set(0, 0.8, 0)

    const hemi = new T.HemisphereLight(0xf3f3ff, 0x15171c, 0.45); scene.add(hemi)
    const key = new T.DirectionalLight(0xfff6ee, 2.6); key.position.set(-4.5, 8, 5.5); key.castShadow = true
    key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 0.5; key.shadow.camera.far = 30
    key.shadow.camera.left = -5; key.shadow.camera.right = 5; key.shadow.camera.top = 6; key.shadow.camera.bottom = -4
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.025; key.shadow.radius = 5
    scene.add(key); scene.add(key.target)
    const rim = new T.DirectionalLight(0xb4c8ff, 2.1); rim.position.set(6, 4.5, -5); scene.add(rim)
    const front = new T.DirectionalLight(0xffffff, 0.8); front.position.set(2, 2.5, 7); scene.add(front)

    // Floor podium + rings + glow pool.
    const floorGroup = new T.Group(); scene.add(floorGroup)
    const discMat = new T.MeshStandardMaterial({ color: 0x15181d, metalness: 0.72, roughness: 0.31 })
    const disc = new T.Mesh(new T.CylinderGeometry(6.4, 6.5, 0.16, 96), discMat); disc.position.y = -0.085; disc.receiveShadow = true; floorGroup.add(disc)
    const glowMat = new T.MeshBasicMaterial({ color: 0xd8ff62, transparent: true, opacity: 0.55 })
    const ring = new T.Mesh(new T.RingGeometry(5.3, 5.325, 128), glowMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.002; floorGroup.add(ring)
    const ring2 = new T.Mesh(new T.RingGeometry(5.42, 5.428, 128), new T.MeshBasicMaterial({ color: 0x8d98a8, transparent: true, opacity: 0.28 })); ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.002; floorGroup.add(ring2)
    // radial tick marks around the podium edge
    const tickMat = new T.MeshBasicMaterial({ color: 0xaeb7c2, transparent: true, opacity: 0.38 })
    for (let i = 0; i < 48; i++) {
      const tick = new T.Mesh(new T.PlaneGeometry(0.018, i % 4 === 0 ? 0.28 : 0.12), tickMat)
      const a = (i / 48) * Math.PI * 2
      tick.position.set(Math.cos(a) * 5.78, 0.002, Math.sin(a) * 5.78); tick.rotation.x = -Math.PI / 2; tick.rotation.z = -a + Math.PI / 2
      floorGroup.add(tick)
    }
    // fake contact shadow (works even where real shadows are subtle)
    const blob = new T.Mesh(new T.PlaneGeometry(6.5, 3.4), new T.MeshBasicMaterial({ map: softShadowTexture(), transparent: true, depthWrite: false, opacity: 0.62, toneMapped: false }))
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.006; blob.renderOrder = 1; floorGroup.add(blob)

    // backdrop: vertical light bars far behind for depth
    const barMat = new T.MeshBasicMaterial({ color: 0x9eb7d8, transparent: true, opacity: 0.11 })
    for (let i = -5; i <= 5; i++) {
      const bar = new T.Mesh(new T.PlaneGeometry(0.07, 8), barMat)
      bar.position.set(i * 1.9 + 1.4, 2.3, -8.8); floorGroup.add(bar)
    }

    let envLoaded = false
    new HDRLoader().loadAsync(asset('hdr/studio_small_09.hdr')).then((hdr) => {
      hdr.mapping = T.EquirectangularReflectionMapping
      scene.environment = hdr; scene.environmentIntensity = 0.82
      envLoaded = true
    }).catch(() => { /* lights still work */ })

    const helper = new T.Group(); scene.add(helper)
    void helper

    function fitFactor(car: Car, size: T.Vector3) {
      const len = Math.max(size.x, size.z, 3.8)
      return len
    }
    function applyView(id: string, immediate = true) {
      const model = api.current?.model; if (!model) return
      const box = new T.Box3().setFromObject(model)
      const size = box.getSize(new T.Vector3()); const len = fitFactor(latest.current.car, size); const h = size.y
      const cy = box.min.y + h * 0.40
      let p = new T.Vector3(-len * 1.18, h * 1.26, len * 1.42)
      if (id === 'side') p.set(0, h * 0.70, len * 1.80)
      else if (id === 'front') p.set(-len * 1.95, h * 0.74, 0.02)
      else if (id === 'rear') p.set(len * 1.95, h * 0.80, 0.02)
      else if (id === 'top') p.set(0.001, len * 1.95, 0.001)
      controls.target.set(0, cy, 0)
      camera.position.copy(p)
      controls.minDistance = len * 0.45; controls.maxDistance = len * 2.6
      controls.update()
      if (immediate) { /* next frame renders */ }
    }
    api.current = {
      controls, camera, scene, applyView,
      setAuto: (v: boolean) => { controls.autoRotate = v },
      makeShot: () => {
        renderer.render(scene, camera)
        renderer.domElement.toBlob((blob) => {
          if (!blob) return
          const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
          a.download = `GARAGE1217-${latest.current.car.id}-${latest.current.car.playable ? latest.current.liveryId : latest.current.wrapId}.png`
          a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000)
        }, 'image/png')
      },
      applyLivery: (id: string) => {
        const rig = api.current?.rig; if (!rig) return
        const l = liveries.find((x) => x.id === id) || liveries[0]
        void rig.apply(l)
      },
      applyWrap: (id: string) => {
        const binder = api.current?.binder; if (!binder) return
        const style = wrapStyles.find((s) => s.id === id) || wrapStyles[0]
        wrapTexture(style.id, Math.min(8, renderer.capabilities.getMaxAnisotropy())).then(() => {
          if (api.current?.binder === binder) binder.apply(style)
        })
      },
    }

    // resize
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix()
    })
    ro.observe(el)

    let raf = 0
    const tick = () => {
      raf = requestAnimationFrame(tick)
      controls.update()
      renderer.render(scene, camera)
    }
    tick()

    // cleanup
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); controls.dispose()
      api.current?.rig?.dispose(); api.current?.binder?.dispose()
      scene.traverse((o) => {
        const m = o as T.Mesh; if (!m.isMesh) return
        m.geometry?.dispose()
        const mats = Array.isArray(m.material) ? m.material : [m.material]
        mats.forEach((mat) => { mat?.dispose?.() })
      })
      renderer.dispose(); renderer.domElement.remove(); api.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------- load the active car ----------
  useEffect(() => {
    let dead = false
    const car = props.car
    setFailed(false)
    props.onFail?.(false)
    props.onProgress(0)
    const old = api.current
    if (!old) return
    // remove previous model
    if (old.model) {
      old.model.parent?.remove(old.model)
      old.model.traverse((o) => {
        const m = o as T.Mesh
        if (m.isMesh) {
          m.geometry?.dispose()
          const mats = Array.isArray(m.material) ? m.material : [m.material]
          mats.forEach((mat) => mat?.dispose?.())
        }
      })
    }
    old.model = undefined; old.rig?.dispose(); old.rig = undefined; old.binder?.dispose(); old.binder = undefined
    const scene = old.scene
    ;(async () => {
      try {
        if (car.id === 'huajing') {
          const compact = false
          const group = await loadHuajing(compact, (p) => { if (!dead) props.onProgress(p) })
          if (dead) return
          const rig = prepareHuajing(group)
          scene.add(group); old.model = group; old.rig = rig
          const l = liveries.find((x) => x.id === latest.current.liveryId) || liveries[0]
          await rig.apply(l)
          if (dead) return
          const tris = group.getObjectByProperty('type', 'Mesh') ? countTris(group) : car.tris
          old.applyView(latest.current.view); old.setAuto(latest.current.autoRotate)
          props.onProgress(null); props.onReady(tris)
        } else {
          const manifest = await loadWrapManifest()
          const gm = manifest.models.find((x) => x.id === car.id)
          const group = await loadGltf(car.file, (p) => { if (!dead) props.onProgress(p) })
          if (dead) return
          // keep the bbox from the audit report (already includes ground plane removal)
          const bb = gm?.bbox || { x: 5.2, y: 1.8, z: 2.2 }
          const binder = bindWrap(group, car.id, { x: bb.x, y: bb.y, z: bb.z }, car.id === 'xiaomi-yu7' ? /CarPaint/ : /cheqi/i)
          const wrapped = binder.root
          scene.add(wrapped); old.model = wrapped; old.binder = binder
          old.applyView(latest.current.view); old.setAuto(latest.current.autoRotate)
          if (latest.current.wrapId !== 'original') old.applyWrap(latest.current.wrapId)
          props.onProgress(null); props.onReady(countTris(group))
        }
      } catch (e) {
        if (dead) return
        setFailed(true); props.onProgress(null); props.onFail?.(true)
        props.onError('模型没有成功载入。可能是网络中断或浏览器不支持 WebGL 2 / WebGPU 扩展；下面先用静态海报代替。')
        console.error(e)
      }
    })()
    return () => { dead = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.car.id])

  function countTris(root: T.Object3D) {
    let n = 0
    root.traverse((o) => { const m = o as T.Mesh; if (!m.isMesh) return; const g = m.geometry; n += g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3 })
    return Math.round(n)
  }

  // ---------- prop-driven updates ----------
  useEffect(() => {
    api.current?.setAuto(props.autoRotate)
  }, [props.autoRotate])
  useEffect(() => {
    if (props.car.id === 'huajing') api.current?.applyLivery(props.liveryId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.liveryId])
  useEffect(() => {
    if (props.car.id !== 'huajing' && api.current?.binder) api.current.applyWrap(props.wrapId === 'original' ? '' : props.wrapId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.wrapId])
  useEffect(() => {
    if (props.viewSeq > 0) api.current?.applyView(props.view)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.viewSeq])

  if (failed) {
    return (
      <div className="stage-fallback">
        <img src={asset(props.car.poster)} alt={props.car.name + ' 静态海报'} />
        <div className="stage-fallback-note">当前为静态海报 · 3D 视窗暂不可用</div>
      </div>
    )
  }
  return (
    <div className="stage-root">
      <div ref={host} className="stage-host" />
      <button className="shot-btn" type="button" title="保存当前角度 PNG 截图" onClick={() => api.current?.makeShot()}>导出当前画面</button>
      {photo && <span />}
    </div>
  )
}
