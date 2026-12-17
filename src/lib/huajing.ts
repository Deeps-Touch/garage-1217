/** Shared Huajing S loader and paint binder (logic carried from the working 1216 viewer). */
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { asset } from './assets'

export type LiveryDef = {
  id: string; name: string; code: string; subtitle: string; color: string; map: string | null
  baseColor: string; metalness?: number; roughness?: number
}

export const materialNames = ['Body_Paint']
export const meshNames = ['Body_Hood', 'Body_Tail', 'Body_Front']
export const meshPattern = /^Body_(Side|Sail|Roof|Spoiler|D_pillar)/i

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const _texCache = new Map<string, Promise<T.Texture>>()

export function setAnisotropy(fn: (t: T.Texture) => void) { texAniso = fn }
let texAniso: ((t: T.Texture) => void) | null = null

export function loadLiveryTexture(file: string): Promise<T.Texture> {
  if (!_texCache.has(file)) {
    _texCache.set(file, new T.TextureLoader().loadAsync(asset(file)).then((t) => {
      t.flipY = false
      t.colorSpace = T.SRGBColorSpace
      texAniso?.(t)
      return t
    }).catch((e) => { _texCache.delete(file); throw e }))
  }
  return _texCache.get(file)!
}

export async function loadHuajing(compact: boolean, onProgress?: (p: number) => void): Promise<T.Group> {
  const url = asset(compact ? 'models/hj/car-mobile.glb' : 'models/hj/car.glb')
  const g = await gltf.loadAsync(url, (e) => { if (e.total) onProgress?.(Math.min(99, Math.round((e.loaded / e.total) * 100))) })
  return g.scene
}

export type HuajingRig = {
  model: T.Group
  paints: Set<T.MeshPhysicalMaterial>
  apply: (l: LiveryDef, tint?: string) => Promise<void>
  byName: Record<string, T.Object3D>
  dispose: () => void
}

/** Prepare materials the same way the 1216 site did: replace painted panels with clearcoat. */
export function prepareHuajing(model: T.Group): HuajingRig {
  const paints = new Set<T.MeshPhysicalMaterial>()
  const byName: Record<string, T.Object3D> = {}
  const physical = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.178, side: T.DoubleSide })
  physical.name = 'HJ_Paint'
  let mapVersion = 0
  model.traverse((o) => {
    byName[o.name] = o
    const mesh = o as T.Mesh
    if (!mesh.isMesh) return
    const m = mesh.material as T.MeshStandardMaterial
    mesh.castShadow = true; mesh.receiveShadow = true
    if (/glass|Windscreen|glazing|Cockpit LCD|Optical housing|Bright aluminium badge/i.test(m.name)) { mesh.castShadow = false; mesh.receiveShadow = false }
    if (/Ivory Nappa|Parchment|Perforated|Warm stone|Pale ash|Instrument panel|Headlining/.test(m.name)) { m.envMapIntensity = 0.36; m.roughness = Math.max(m.roughness, 0.51) }
    if (materialNames.includes(m.name) || meshPattern.test(o.name) || meshNames.includes(o.name)) { mesh.material = physical; paints.add(physical) }
    else if (/glass|Windscreen/i.test(m.name)) {
      // Make windscreen/side glass properly see-through. The interior camera sits
      // just behind the windscreen, so opacity must be low enough to drive through.
      const gl = m as T.MeshPhysicalMaterial
      gl.transparent = true; gl.opacity = /glass|Windscreen/i.test(m.name) ? 0.14 : 0.6; gl.depthWrite = false; gl.roughness = 0.045; gl.metalness = 0.12; gl.side = T.DoubleSide; gl.color.set(0x162536)
      mesh.renderOrder = 2
    }
  })
  const pending = new Map<string, T.Texture>()
  async function apply(l: LiveryDef, tint?: string) {
    const ver = ++mapVersion
    const color = tint || l.baseColor
    const tex = l.map ? await loadLiveryTexture(l.map) : null
    if (ver !== mapVersion) return
    for (const m of paints) {
      m.color.set(color)
      m.map = tex
      m.needsUpdate = true
      m.roughness = l.roughness ?? 0.245
      m.metalness = l.metalness ?? 0.19
      m.clearcoat = 1; m.clearcoatRoughness = 0.178
      m.needsUpdate = true
    }
  }
  return {
    model, paints, byName, apply,
    dispose: () => { for (const m of paints) m.dispose() },
  }
}

/** Find a rough seat eye position in a new static car (for optional inspection only). */
export function focusPoint(model: T.Group, bbox: T.Box3) {
  const c = new T.Vector3(); bbox.getCenter(c)
  return c
}
