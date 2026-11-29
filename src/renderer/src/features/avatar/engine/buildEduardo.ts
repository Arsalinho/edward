import * as THREE from 'three'
import type { EduardoMaterials } from './materials'

/** Pose de reposo de una pieza: la animación se aplica como desplazamiento sobre ella. */
export interface RestPose {
  pos: THREE.Vector3
  rot: THREE.Euler
}

/** Referencias a las partes articuladas del personaje (comunes al modelo de Blender y al procedural). */
export interface EduardoRig {
  root: THREE.Group
  body: THREE.Object3D
  head: THREE.Object3D
  eyes: [THREE.Object3D, THREE.Object3D]
  eyeGroup: THREE.Object3D
  brows: [THREE.Object3D, THREE.Object3D]
  ears: [THREE.Object3D, THREE.Object3D]
  arms: [THREE.Object3D, THREE.Object3D]
  /** Identidad = sonrisa en U; girado 180° = boca triste. */
  smile: THREE.Object3D
  /** Escala Y = apertura de la boca (0 cerrada, 1 abierta). */
  mouthOpen: THREE.Object3D
  particles: THREE.Mesh[]
  rings: THREE.Mesh[]
  shadow: THREE.Mesh
  rest: Map<THREE.Object3D, RestPose>
  geometries: THREE.BufferGeometry[]
  source: 'blender' | 'procedural'
}

export type RigParts = Omit<EduardoRig, 'particles' | 'rings' | 'shadow' | 'rest' | 'geometries' | 'source'>

/** Guarda la pose de reposo de todas las piezas animadas. */
export function captureRest(parts: RigParts): Map<THREE.Object3D, RestPose> {
  const rest = new Map<THREE.Object3D, RestPose>()
  const all = [parts.body, parts.head, parts.eyeGroup, parts.smile, parts.mouthOpen, ...parts.eyes, ...parts.brows, ...parts.ears, ...parts.arms]
  for (const o of all) rest.set(o, { pos: o.position.clone(), rot: o.rotation.clone() })
  return rest
}

/** Efectos que no forman parte del modelo: partículas de "pensando", anillos de "escuchando" y sombra. */
export function buildEffects(
  mat: EduardoMaterials,
  root: THREE.Group,
  geometries: THREE.BufferGeometry[]
): Pick<EduardoRig, 'particles' | 'rings' | 'shadow'> {
  const small = new THREE.SphereGeometry(1, 20, 14)
  geometries.push(small)
  const particles: THREE.Mesh[] = []
  for (let i = 0; i < 8; i++) {
    const p = new THREE.Mesh(small, mat.particle)
    p.scale.setScalar(0.035 + (i % 3) * 0.012)
    root.add(p)
    particles.push(p)
  }
  const ringGeo = new THREE.RingGeometry(0.96, 1, 96)
  geometries.push(ringGeo)
  const rings: THREE.Mesh[] = []
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(ringGeo, mat.ring.clone())
    r.rotation.x = -Math.PI / 2
    r.position.y = -1.0
    root.add(r)
    rings.push(r)
  }
  const shadowGeo = new THREE.PlaneGeometry(2.8, 2.8)
  geometries.push(shadowGeo)
  const shadow = new THREE.Mesh(shadowGeo, mat.shadow)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = -1.03
  return { particles, rings, shadow }
}

/** Núcleo luminoso dentro del cuerpo (se ve difuminado a través de la gelatina). */
export function addCore(mat: EduardoMaterials, body: THREE.Object3D, geometries: THREE.BufferGeometry[]): void {
  const g = new THREE.SphereGeometry(1, 24, 18)
  geometries.push(g)
  const core = new THREE.Mesh(g, mat.core)
  core.scale.set(0.34, 0.42, 0.26)
  core.position.set(0, -0.3, 0)
  body.add(core)
}

function ellipsoid(geo: THREE.SphereGeometry, mat: THREE.Material, scale: [number, number, number], pos: [number, number, number]): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat)
  m.scale.set(...scale)
  m.position.set(...pos)
  return m
}

/**
 * Versión procedural de Eduardo, de reserva si no se puede cargar el modelo
 * de Blender (assets/eduardo.glb).
 */
export function buildProceduralEduardo(mat: EduardoMaterials, detail: number): EduardoRig {
  const geometries: THREE.BufferGeometry[] = []
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g)
    return g
  }
  const seg = Math.round(48 * detail)
  const sphere = track(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75)))
  const smallSphere = track(new THREE.SphereGeometry(1, 24, 18))

  const root = new THREE.Group()
  const body = new THREE.Group()
  root.add(body)

  const profile = new THREE.SplineCurve([
    new THREE.Vector2(0.001, -1.0),
    new THREE.Vector2(0.48, -0.97),
    new THREE.Vector2(0.76, -0.84),
    new THREE.Vector2(0.9, -0.6),
    new THREE.Vector2(0.92, -0.32),
    new THREE.Vector2(0.86, -0.02),
    new THREE.Vector2(0.74, 0.24),
    new THREE.Vector2(0.56, 0.46),
    new THREE.Vector2(0.32, 0.6),
    new THREE.Vector2(0.001, 0.64)
  ])
  const bodyGeo = track(new THREE.LatheGeometry(profile.getPoints(Math.round(40 * detail)), Math.round(64 * detail)))
  bodyGeo.computeVertexNormals()
  const bodyMesh = new THREE.Mesh(bodyGeo, mat.jelly)
  bodyMesh.scale.set(1, 1, 0.86)
  body.add(bodyMesh)
  body.add(ellipsoid(sphere, mat.jellyLight, [0.48, 0.44, 0.1], [0, -0.26, 0.71]))
  for (const side of [-1, 1]) {
    body.add(ellipsoid(sphere, mat.jelly, [0.31, 0.24, 0.36], [side * 0.42, -0.9, 0.2]))
    body.add(ellipsoid(smallSphere, mat.jellyLight, [0.14, 0.1, 0.05], [side * 0.43, -0.9, 0.53]))
  }

  const capsule = track(new THREE.CapsuleGeometry(0.17, 0.34, 8, Math.round(20 * detail)))
  const arms: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group()
    pivot.position.set(side * 0.64, 0.2, 0.06)
    const arm = new THREE.Mesh(capsule, mat.jelly)
    arm.position.set(0, -0.27, 0)
    pivot.add(arm)
    body.add(pivot)
    arms.push(pivot)
  }

  const head = new THREE.Group()
  head.position.set(0, 0.55, 0)
  root.add(head)
  head.add(ellipsoid(sphere, mat.jelly, [0.86, 0.74, 0.72], [0, 0.5, 0]))

  const ears: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group()
    pivot.position.set(side * 0.5, 0.98, -0.06)
    pivot.add(ellipsoid(sphere, mat.jelly, [0.27, 0.27, 0.17], [side * 0.08, 0.1, 0]))
    pivot.add(ellipsoid(smallSphere, mat.jellyLight, [0.14, 0.14, 0.05], [side * 0.08, 0.1, 0.14]))
    pivot.rotation.z = side * -0.25
    head.add(pivot)
    ears.push(pivot)
  }

  head.add(ellipsoid(sphere, mat.jellyLight, [0.38, 0.27, 0.24], [0, 0.31, 0.58]))
  head.add(ellipsoid(smallSphere, mat.feature, [0.105, 0.075, 0.07], [0, 0.42, 0.81]))

  const eyeGroup = new THREE.Group()
  head.add(eyeGroup)
  const eyes: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const e = new THREE.Group()
    e.position.set(side * 0.28, 0.62, 0.62)
    e.add(
      ellipsoid(smallSphere, mat.eye, [0.115, 0.13, 0.08], [0, 0, 0]),
      ellipsoid(smallSphere, mat.eyeShine, [0.036, 0.036, 0.02], [0.03, 0.05, 0.07]),
      ellipsoid(smallSphere, mat.eyeShine, [0.016, 0.016, 0.01], [-0.035, -0.035, 0.075])
    )
    eyeGroup.add(e)
    eyes.push(e)
  }

  const browGeo = track(new THREE.CapsuleGeometry(0.022, 0.12, 4, 10))
  const brows: THREE.Mesh[] = []
  for (const side of [-1, 1]) {
    const b = new THREE.Mesh(browGeo, mat.feature)
    b.rotation.z = Math.PI / 2
    b.position.set(side * 0.28, 0.83, 0.6)
    head.add(b)
    brows.push(b)
  }

  // El arco del toro se gira dentro de un grupo para que la identidad del grupo sea una sonrisa en U.
  const smile = new THREE.Group()
  const smileMesh = new THREE.Mesh(track(new THREE.TorusGeometry(0.095, 0.017, 10, 32, Math.PI)), mat.feature)
  smileMesh.rotation.z = Math.PI
  smile.add(smileMesh)
  smile.position.set(0, 0.3, 0.825)
  head.add(smile)

  const mouthGeo = track(new THREE.SphereGeometry(1, 24, 18))
  mouthGeo.scale(0.075, 0.085, 0.03)
  const mouthOpen = new THREE.Mesh(mouthGeo, mat.mouthInside)
  mouthOpen.position.set(0, 0.24, 0.81)
  head.add(mouthOpen)

  const blushGeo = track(new THREE.CircleGeometry(0.11, 32))
  const headCenter = new THREE.Vector3(0, 0.5, 0)
  const headRadii = new THREE.Vector3(0.86, 0.74, 0.72)
  for (const side of [-1, 1]) {
    const b = new THREE.Mesh(blushGeo, mat.blush)
    b.position.set(side * 0.5, 0.42, 0.55)
    const p = b.position.clone().sub(headCenter)
    const n = new THREE.Vector3(p.x / headRadii.x ** 2, p.y / headRadii.y ** 2, p.z / headRadii.z ** 2).normalize()
    b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n)
    b.position.addScaledVector(n, 0.012)
    head.add(b)
  }

  addCore(mat, body, geometries)
  const parts: RigParts = {
    root,
    body,
    head,
    eyes: eyes as [THREE.Group, THREE.Group],
    eyeGroup,
    brows: brows as [THREE.Mesh, THREE.Mesh],
    ears: ears as [THREE.Group, THREE.Group],
    arms: arms as [THREE.Group, THREE.Group],
    smile,
    mouthOpen
  }
  return { ...parts, ...buildEffects(mat, root, geometries), rest: captureRest(parts), geometries, source: 'procedural' }
}
