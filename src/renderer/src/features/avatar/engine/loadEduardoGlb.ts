import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
// El modelo se incrusta en el paquete: no depende de la red ni de rutas file://.
import eduardoGlb from '../../../assets/eduardo.glb?inline'
import { addCore, buildEffects, captureRest, type EduardoRig, type RigParts } from './buildEduardo'
import type { EduardoMaterials } from './materials'

function dataUrlToArrayBuffer(url: string): ArrayBuffer {
  const base64 = url.slice(url.indexOf(',') + 1)
  const bin = atob(base64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

/** Nombre de material de Blender → material de la app (mismo aspecto en ambos modelos y calidad ajustable). */
function materialFor(name: string, mat: EduardoMaterials): THREE.Material | undefined {
  switch (name) {
    // Una gominola es de un solo color: las almohadillas usan la misma gelatina (el relieve ya las marca).
    case 'Jelly':
    case 'JellyLight':
      return mat.jelly
    case 'Eye':
      return mat.eye
    case 'EyeShine':
      return mat.eyeShine
    case 'Feature':
      return mat.feature
    case 'MouthInside':
      return mat.mouthInside
    case 'Blush':
      return mat.blushSolid
    default:
      return undefined
  }
}

/**
 * Carga a Eduardo modelado en Blender (assets-src/eduardo.blend → assets/eduardo.glb).
 * Cada pieza móvil es un nodo con su pivote, con rotación y escala identidad en reposo.
 */
export async function loadEduardoGlb(mat: EduardoMaterials): Promise<EduardoRig> {
  const gltf = await new GLTFLoader().parseAsync(dataUrlToArrayBuffer(eduardoGlb), '')
  const model = gltf.scene.getObjectByName('Eduardo') ?? gltf.scene
  // GLTFLoader limpia los nombres de nodo (quita los puntos): "Eye.L" llega como "EyeL".
  const find = (name: string): THREE.Object3D => {
    const o = model.getObjectByName(name) ?? model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name))
    if (!o) throw new Error(`Falta la pieza "${name}" en eduardo.glb`)
    return o
  }

  const geometries: THREE.BufferGeometry[] = []
  model.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    geometries.push(mesh.geometry)
    const original = mesh.material as THREE.Material
    const replacement = materialFor(original.name, mat)
    if (replacement) {
      mesh.material = replacement
      original.dispose()
    }
  })

  const root = new THREE.Group()
  root.add(model)

  const parts: RigParts = {
    root,
    body: find('Body'),
    head: find('Head'),
    eyes: [find('Eye.L'), find('Eye.R')],
    eyeGroup: find('EyeGroup'),
    brows: [find('Brow.L'), find('Brow.R')],
    ears: [find('Ear.L'), find('Ear.R')],
    arms: [find('Arm.L'), find('Arm.R')],
    smile: find('Smile'),
    mouthOpen: find('MouthOpen')
  }
  addCore(mat, parts.body, geometries)
  return { ...parts, ...buildEffects(mat, root, geometries), rest: captureRest(parts), geometries, source: 'blender' }
}
