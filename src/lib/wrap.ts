/**
 * Universal livery projection.
 *
 * The Huajing S has a hand-made UV atlas. Other downloads have completely
 * different UVs, so we do NOT pretend the atlas is portable. Instead we take
 * an existing 1×4 side-art band from that atlas and project it like a decal
 * onto the car using a soft-edged planar patch. This is a flat projection
 * preview — curved bends stretch, wheels/arches are covered by patch shape
 * choice (we keep bands above the wheel centre), not by real re-painting.
 */
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { asset } from './assets'

export type WrapStyle = { id: string; name: string; period: string; line1: string; line2: string; bg: string; accent: string; index: number }
export const wrapStyles: WrapStyle[] = [
  { id: 'G', name: '绯红终章', period: '原稿 · RED', line1: 'SAKIKO', line2: 'BAND PROJECTION', bg: '#1b0a12', accent: '#e02735', index: 1 },
  { id: 'Azur', name: '群青回响', period: '蓝调 · BLUE', line1: 'SAKIKO 05', line2: 'AFTER BLUE', bg: '#08162f', accent: '#2e7cff', index: 2 },
  { id: 'Nocturne', name: '黑金剧院', period: '夜色 · GOLD', line1: 'OBLIVIONIS', line2: 'NOCTURNE', bg: '#12100d', accent: '#c5a45c', index: 3 },
  { id: 'Scarlet', name: '红幕', period: ' crimson · RED', line1: 'SAKIKO 03', line2: 'THE CRIMSON VEIL', bg: '#230b0c', accent: '#e2323a', index: 4 },
  { id: 'H', name: '蓝调时刻', period: '暮色 · DUSK', line1: 'BLUE HOUR', line2: '18:47', bg: '#1b1730', accent: '#98a7ff', index: 5 },
  { id: 'I', name: '晴日来信', period: '清透 · CHECK', line1: 'SAKIKO', line2: 'TOGAWA', bg: '#cbdbe6', accent: '#91bad8', index: 6 },
  { id: 'J', name: '失忆舞台', period: '舞台 · STAGE', line1: 'OBLIVIONIS', line2: 'AVE MUJICA', bg: '#1c0a0d', accent: '#ee3a47', index: 7 },
  { id: 'A', name: '休止符', period: '留白 · REST', line1: 'SAKIKO', line2: '01 / REST', bg: '#e9e0d9', accent: '#a72c47', index: 8 },
  { id: 'B', name: '开幕前', period: '剧场 · VELVET', line1: 'OBLIVIONIS', line2: 'AVE MUJIKA', bg: '#281118', accent: '#c2a16e', index: 9 },
  { id: 'C', name: '夜曲', period: '月光 · NOCTURNE', line1: 'NOCTURNE', line2: 'SAKIKO TOGAWA', bg: '#0c1e32', accent: '#95b8dc', index: 10 },
  { id: 'D', name: '水面回声', period: '涟漪 · RIPPLE', line1: 'RIPPLE', line2: 'SAKIKO TOGAWA', bg: '#082b2e', accent: '#3fc1cb', index: 11 },
  { id: 'E', name: '月光变奏', period: '深蓝 · CLAIR', line1: 'Clair de lune', line2: 'SAKIKO TOGAWA', bg: '#111a30', accent: '#c8ac68', index: 12 },
  { id: 'F', name: '朱印', period: '朱砂 · SEAL', line1: 'SAKIKO', line2: 'TOGAWA / 02', bg: '#ede1d5', accent: '#b52b39', index: 13 },
]

export type WrapManifest = {
  models: {
    id: string; file: string; tris: number; bytes: number
    bbox: { x: number; y: number; z: number; forward?: string; groundY?: number }
    paintMaterials: string[]; primary: string
    boxes: Record<string, { map: string; baseY: number; sideH: number; sideLen: number }>
  }[]
}
let manifestPromise: Promise<WrapManifest> | null = null
export function loadWrapManifest() {
  if (!manifestPromise) manifestPromise = fetch(asset('data/wrap.json')).then((r) => { if (!r.ok) throw new Error('wrap manifest missing'); return r.json() })
  return manifestPromise
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
export async function loadGltf(url: string, onProgress?: (pct: number) => void) {
  return new Promise<T.Group>((resolve, reject) => {
    loader.load(asset(url), (g) => resolve(g.scene), (e) => { if (e.total) onProgress?.(Math.min(99, Math.round((e.loaded / e.total) * 100))) }, (e) => reject(e))
  })
}

export function countTriangles(root: T.Object3D): number {
  let n = 0
  root.traverse((o) => {
    const mesh = o as T.Mesh
    if (!mesh.isMesh || !mesh.geometry) return
    const g = mesh.geometry
    n += g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3
  })
  return Math.round(n)
}

/** Load a soft-edged painterly band. The returned texture is UV-agnostic. */
const texCache = new Map<string, Promise<T.Texture>>()
export function wrapTexture(id: string, maxAniso = 8): Promise<T.Texture> {
  const url = asset(`textures/wrap/${id}.webp`)
  if (!texCache.has(url)) {
    texCache.set(url, new T.TextureLoader().loadAsync(url).then((t) => {
      t.colorSpace = T.SRGBColorSpace
      t.flipY = false
      t.anisotropy = maxAniso
      t.generateMipmaps = true
      return t
    }))
  }
  return texCache.get(url)!
}

/**
 * Ribbon decal fitted to the real outer bodywork.
 * A grid is generated in the side plane (x = along car, y = up). Each vertex
 * is ray-cast against the car's solid body meshes from the outside. If it
 * hits, the decal sits just above the surface; if not, alpha=0 so the band
 * stops at the silhouette instead of floating in air. This is a projected
 * preview, not UV repaint: curved corners may stretch, gloss stays from the
 * car's materials.
 */
export function makeSideProjection(carId: string, style: WrapStyle, bbox: { x: number; y: number; z: number }, mirror: boolean, body: T.Group, texture: T.Texture, targets: T.Mesh[]): T.Group {
  const group = new T.Group(); group.name = 'wrap-projection-' + style.id + '-' + (mirror ? 'R' : 'L')
  const L = bbox.x, H = bbox.y, W = bbox.z
  const sideSign = mirror ? -1 : 1
  const len = L * 0.915
  const h = Math.min(H * 0.655, 1.14)
  const xMid = 0
  const yMid = Math.max(0.30, H * 0.232 + h * 0.46)
  const nx = 52, ny = 14
  const geo = new T.BufferGeometry()
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = []
  const ray = new T.Raycaster()
  const origin = new T.Vector3(), dir = new T.Vector3(0, 0, -sideSign)
  const zStart = sideSign * (W / 2 + 2.0)
  // raycast targets in world coords: body root should be at identity & updated.
  body.updateMatrixWorld(true)
  const inv = new T.Matrix4().copy(body.matrixWorld).invert()
  const rayLocal = new T.Raycaster()
  let hitsTotal = 0
  for (let j = 0; j <= ny; j++) {
    const v = j / ny
    const y = yMid + (v - 0.5) * h
    for (let i = 0; i <= nx; i++) {
      const u = i / nx
      const x = xMid + (u - 0.5) * len
      // Convert the side-plane ray into the root's local frame (root is normally identity).
      origin.set(x, y, zStart).applyMatrix4(inv)
      ray.set(origin, dir.clone().transformDirection(inv))
      ray.far = W + 4.2
      let hitZ = (W / 2 + 0.02) * sideSign
      let ok = false
      if (targets.length) {
        const hits = ray.intersectObjects(targets, false)
        if (hits.length) {
          const hp = hits[0].point.clone().applyMatrix4(body.matrixWorld)
          const hx = hp.x, hz = hp.z
          // Only side-facing bodywork: a ray that lands on the bonnet, roof or
          // boot lid (normal mostly up) or the nose/tail (normal mostly along X)
          // is rejected, so the artwork stays on the doors/flanks instead of
          // smearing over the whole car like shrink-wrap.
          let faceOk = false
          if (hits[0].face) {
            const n = hits[0].face.normal.clone().transformDirection(hits[0].object.matrixWorld)
            faceOk = Math.abs(n.z) > 0.34 && Math.abs(n.y) < 0.86
          }
          if (Math.abs(hx - x) < 0.4 && faceOk) { hitZ = hz + sideSign * 0.024; ok = true }
        }
      }
      if (ok) hitsTotal++
      // Even with no hit, keep grid geometry; alpha 0 hides those cells.
      pos.push(x, y, hitZ)
      uv.push(u, 1 - v)
      col.push(1, 1, 1, ok ? 1 : 0)
    }
  }
  // if nothing hit (unexpected for known cars), fall back to a floating band so the user still sees a change
  if (hitsTotal < 20) {
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      col[(j * (nx + 1) + i) * 4 + 3] = 1
    }
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1
    const alphas = [col[a * 4 + 3], col[b * 4 + 3], col[c * 4 + 3], col[d * 4 + 3]]
    if (alphas[0] + alphas[1] + alphas[2] + alphas[3] === 0) continue
    // keep consistent outward winding on both sides so DoubleSide normals don't matter
    if (mirror) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c)
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setAttribute('color', new T.Float32BufferAttribute(col, 4))
  geo.setIndex(idx)
  const mat = new T.MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false, side: T.DoubleSide,
    vertexColors: true, alphaTest: 0.02, toneMapped: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  mat.name = 'WrapProjection'
  const mesh = new T.Mesh(geo, mat); mesh.renderOrder = 6; mesh.frustumCulled = false
  mesh.name = 'WrapBand'
  group.add(mesh)
  return group
}

/** A reusable binder for one loaded model. Call apply(style) to switch wraps. */
export type WrapBinder = {
  root: T.Group
  apply: (style: WrapStyle | null, mirrorTextures?: boolean) => void
  applyPainted: (livery: null | { id: string; map?: string | null; baseColor: string; tint?: boolean }) => void
  dispose: () => void
}

export function bindWrap(loaded: T.Group, carId: string, rawBbox: { x: number; y: number; z: number }, paintPattern: RegExp, primaryMatNames: string[] = []): WrapBinder & { root: T.Group; worldBbox: { x: number; y: number; z: number } } {
  // Outer normalising group: nose always points -X in its frame. YU7 arrives nose +Z.
  const root = new T.Group(); root.name = 'CarNormalized'; root.add(loaded)
  if (carId === 'xiaomi-yu7') loaded.rotation.y = Math.PI / 2 // +Z -> -X
  root.updateMatrixWorld(true)
  // After rotation, YU7's length axis is X.
  const bbox = carId === 'xiaomi-yu7' ? { x: rawBbox.z, y: rawBbox.y, z: rawBbox.x } : rawBbox
  const saved = new Map<T.MeshStandardMaterial, { color: T.Color; map: T.Texture | null; metalness: number; roughness: number }>()
  const paintMats = new Set<T.MeshStandardMaterial>()
  // Collect ALL exterior body meshes (painted shell + bumpers etc, excluding glass,
  // wheels, lights, interior) so the projected band naturally stops at the silhouette.
  const wrapped: T.Mesh[] = []
  let bestPaintMesh: T.Mesh | null = null; let bestCount = 0
  const exclude = /glass|window|lamp|light|led|tyre|tire|rim|wheel|brake|caliper|int_|interior|seat|belt|plate|logo|emblem|grille|mirror|radar|sensor|underbody|exhaust|doorhandle/i
  root.traverse((o) => {
    const m = o as T.Mesh
    if (!m.isMesh) return
    const mats = Array.isArray(m.material) ? m.material : [m.material]
    for (const mat of mats) {
      if (!(mat instanceof T.MeshStandardMaterial)) continue
      if (paintPattern.test(mat.name) || primaryMatNames.includes(mat.name)) { paintMats.add(mat); if (!saved.has(mat)) saved.set(mat, { color: mat.color.clone(), map: mat.map, metalness: mat.metalness, roughness: mat.roughness }) }
    }
    const mat0 = mats[0] as T.MeshStandardMaterial
    const isPaintOrOuter = paintMats.has(mat0) || (!exclude.test(mat0.name || '') && mat0.transparent !== true && !/boli|mirror|nei|door.*inner/i.test(mat0.name || ''))
    if (isPaintOrOuter && m.geometry) {
      wrapped.push(m)
      if (paintMats.has(mat0)) {
        const cnt = m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count
        if (cnt > bestCount) { bestCount = cnt; bestPaintMesh = m }
      }
    }
  })
  let projection: T.Group | null = null
  // Pre-compute silhouette profile of the outer paint mesh in the normalised
  // frame (world == root since root is at identity while measuring).
  let sampled: { body: T.BufferGeometry; mesh: T.Mesh; bounds: { minX: number; maxX: number; minY: number; maxY: number; zAt: (x: number, y: number) => number | null } } | undefined
  if (bestPaintMesh) {
    const mesh: T.Mesh = bestPaintMesh
    const pos = mesh.geometry.attributes.position
    const v = new T.Vector3()
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity
    for (let i = 0; i < pos.count; i += 3) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
      minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); minZ = Math.min(minZ, v.z); maxZ = Math.max(maxZ, v.z)
    }
    sampled = { body: mesh.geometry, mesh, bounds: { minX, maxX, minY, maxY, zAt: () => null } }
  }
  const apply = (style: WrapStyle | null, _mirrorTextures = true) => {
    if (projection) { root.remove(projection); disposeGroup(projection); projection = null }
    if (!style) { restore(); return }
    // Reset paint finish to a neutral studio white/grey before the projection preview,
    // so the original baked body artwork does not fight with the band on top.
    for (const m of paintMats) {
      const s = saved.get(m)!
      m.color.set('#b9bdc4'); m.map = null; m.metalness = 0.45; m.roughness = 0.24; m.needsUpdate = true
    }
    const tex = texCache.get(asset(`textures/wrap/${style.id}.webp`))!
    tex.then((t) => {
      if (!root.parent) return
      if (projection) { root.remove(projection); disposeGroup(projection); projection = null }
      projection = new T.Group(); projection.name = 'UniversalWrap'
      for (const mirror of [true, false]) projection.add(makeSideProjection(carId, style, bbox, mirror, root, t, wrapped))
      root.add(projection)
    })
  }
  const restore = () => { for (const [m, s] of saved) { m.color.copy(s.color); m.map = s.map; m.metalness = s.metalness; m.roughness = s.roughness; m.needsUpdate = true } }
  const applyPainted = () => { /* static cars do not use UV atlas re-paint */ }
  const dispose = () => { if (projection) disposeGroup(projection) }
  return { root, worldBbox: bbox, apply, applyPainted, dispose }
}

function disposeGroup(g: T.Object3D) {
  g.traverse((o) => { const m = o as T.Mesh; if (m.isMesh) { m.geometry?.dispose(); const mats = Array.isArray(m.material) ? m.material : [m.material]; mats.forEach((x) => x?.dispose()) } })
}
