import * as THREE from 'three'

export type AvatarQuality = 'low' | 'high'

export interface EduardoMaterials {
  jelly: THREE.Material
  jellyLight: THREE.Material
  core: THREE.MeshBasicMaterial
  eye: THREE.MeshPhysicalMaterial
  eyeShine: THREE.MeshBasicMaterial
  feature: THREE.MeshPhysicalMaterial
  mouthInside: THREE.MeshStandardMaterial
  blush: THREE.MeshBasicMaterial
  blushSolid: THREE.MeshBasicMaterial
  particle: THREE.MeshBasicMaterial
  ring: THREE.MeshBasicMaterial
  shadow: THREE.MeshBasicMaterial
  dispose(): void
}

function radialTexture(inner: string, outer: string, size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, inner)
  g.addColorStop(1, outer)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Materiales de Eduardo. En calidad alta se usa transmisión física (gelatina
 * translúcida con refracción y absorción de color); en baja, un material
 * semitransparente más barato.
 */
export function createMaterials(quality: AvatarQuality, accent: THREE.ColorRepresentation): EduardoMaterials {
  const jelly: THREE.Material =
    quality === 'high'
      ? new THREE.MeshPhysicalMaterial({
          // Esmeralda de caramelo: saturado y profundo, nada de tonos pastel.
          color: '#00c46a',
          roughness: 0.07,
          metalness: 0,
          transmission: 0.9,
          thickness: 1.6,
          ior: 1.4,
          attenuationColor: new THREE.Color('#00733a'),
          attenuationDistance: 0.75,
          clearcoat: 1,
          clearcoatRoughness: 0.03,
          sheen: 0.2,
          sheenRoughness: 0.35,
          sheenColor: new THREE.Color('#38ff9c'),
          iridescence: 0.12,
          iridescenceIOR: 1.25,
          specularIntensity: 1,
          emissive: new THREE.Color('#00532a'),
          emissiveIntensity: 0.35
        })
      : new THREE.MeshStandardMaterial({
          color: '#00a85a',
          roughness: 0.15,
          metalness: 0,
          transparent: true,
          opacity: 0.94,
          emissive: new THREE.Color('#005a2c'),
          emissiveIntensity: 0.45
        })

  const jellyLight: THREE.Material =
    quality === 'high'
      ? new THREE.MeshPhysicalMaterial({
          // Esmeralda más luminoso para almohadillas y detalles (saturado, no pastel).
          color: '#00d468',
          roughness: 0.1,
          transmission: 0.35,
          thickness: 0.4,
          ior: 1.4,
          attenuationColor: new THREE.Color('#00863f'),
          attenuationDistance: 0.4,
          clearcoat: 1,
          clearcoatRoughness: 0.04,
          emissive: new THREE.Color('#009447'),
          emissiveIntensity: 0.55
        })
      : new THREE.MeshStandardMaterial({ color: '#00c862', roughness: 0.15, emissive: '#008a42', emissiveIntensity: 0.5 })

  // Las piezas claras (barriga, hocico, almohadillas) se apoyan casi tangentes sobre el cuerpo:
  // el desplazamiento de profundidad evita el parpadeo de la intersección (z-fighting).
  jellyLight.polygonOffset = true
  jellyLight.polygonOffsetFactor = -2
  jellyLight.polygonOffsetUnits = -2

  const core = new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).lerp(new THREE.Color('#ffffff'), 0.15) })

  const eye = new THREE.MeshPhysicalMaterial({
    color: '#05110b',
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 1,
    clearcoatRoughness: 0.02
  })
  const eyeShine = new THREE.MeshBasicMaterial({ color: '#ffffff' })
  const feature = new THREE.MeshPhysicalMaterial({
    color: '#023a1d',
    roughness: 0.25,
    clearcoat: 1,
    clearcoatRoughness: 0.1
  })
  const mouthInside = new THREE.MeshStandardMaterial({ color: '#3a0614', roughness: 0.55 })
  const blush = new THREE.MeshBasicMaterial({
    map: radialTexture('rgba(255,120,160,1)', 'rgba(255,120,160,0)'),
    transparent: true,
    opacity: 0.2,
    depthWrite: false
  })
  // Variante sin textura para el modelo de Blender (sus coloretes son volúmenes, sin UV).
  const blushSolid = new THREE.MeshBasicMaterial({ color: '#ff5f8f', transparent: true, opacity: 0.2, depthWrite: false })
  const particle = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0, depthWrite: false })
  const ring = new THREE.MeshBasicMaterial({
    color: accent,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide
  })
  const shadow = new THREE.MeshBasicMaterial({
    map: radialTexture('rgba(0,0,0,0.55)', 'rgba(0,0,0,0)'),
    transparent: true,
    depthWrite: false
  })

  const all = [jelly, jellyLight, core, eye, eyeShine, feature, mouthInside, blush, blushSolid, particle, ring, shadow]
  return {
    jelly,
    jellyLight,
    core,
    eye,
    eyeShine,
    feature,
    mouthInside,
    blush,
    blushSolid,
    particle,
    ring,
    shadow,
    dispose() {
      for (const m of all) {
        const map = (m as THREE.MeshBasicMaterial).map
        map?.dispose()
        m.dispose()
      }
    }
  }
}
