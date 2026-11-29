import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { AssistantActivity, Emotion } from '@shared/types'
import { buildProceduralEduardo, type EduardoRig, type RestPose } from './buildEduardo'
import { loadEduardoGlb } from './loadEduardoGlb'
import { NEUTRAL, resolveExpression, type ExpressionParams } from './expressions'
import { createMaterials, type AvatarQuality, type EduardoMaterials } from './materials'

export interface AvatarOptions {
  quality: AvatarQuality
  motion: 'off' | 'reduced' | 'full'
  accent: string
  /** Encuadre: 'full' cuerpo entero, 'portrait' más cerca de la cara. */
  framing: 'full' | 'portrait'
}

const damp = (current: number, target: number, lambda: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-lambda * dt))

/**
 * Motor del avatar 3D de Eduardo: escena, iluminación, bucle de animación y
 * máquina de estados (reposo, escuchando, pensando, hablando y emociones).
 */
export class EduardoAvatar {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private rig: EduardoRig | null = null
  private disposed = false
  private materials: EduardoMaterials
  private envTexture: THREE.Texture
  private timer = new THREE.Timer()
  private raf = 0
  private running = false
  private resizeObserver: ResizeObserver
  private visibilityObserver: IntersectionObserver
  private visible = true

  private activity: AssistantActivity = 'idle'
  private emotion: Emotion = 'neutral'
  private audioLevel = 0
  private expr: ExpressionParams = { ...NEUTRAL }
  private time = 0

  // Parpadeo, mirada y física de gelatina.
  private nextBlink = 2
  private blinkT = -1
  private doubleBlink = false
  private gaze = new THREE.Vector2()
  private gazeTarget = new THREE.Vector2()
  private lastPointer = 0
  private nextWander = 3
  private wobble = 0
  private wobbleV = 0
  private reactionT = -1
  private hop = 0
  private mouthSmooth = 0

  constructor(
    private readonly container: HTMLElement,
    private options: AvatarOptions
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: options.quality === 'high',
      alpha: true,
      powerPreference: 'high-performance'
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, options.quality === 'high' ? 2 : 1))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    container.appendChild(this.renderer.domElement)

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
    this.scene.environment = this.envTexture

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50)
    this.applyFraming()

    // Iluminación: clave cálida, contra luz esmeralda y relleno suave.
    const key = new THREE.DirectionalLight('#fff6ea', 2.2)
    key.position.set(2.5, 4, 4)
    const rim = new THREE.DirectionalLight(options.accent, 3.2)
    rim.position.set(-3, 2.5, -3.5)
    const rim2 = new THREE.DirectionalLight('#7fd8ff', 1.2)
    rim2.position.set(3.5, 1, -3)
    const fill = new THREE.HemisphereLight('#d9fff0', '#06140d', 0.7)
    this.scene.add(key, rim, rim2, fill)

    this.materials = createMaterials(options.quality, options.accent)
    // Modelo de Blender; si no se pudiera cargar, se usa la versión procedural.
    void loadEduardoGlb(this.materials)
      .catch((err) => {
        console.error('No se pudo cargar eduardo.glb; se usa el modelo procedural', err)
        return buildProceduralEduardo(this.materials, options.quality === 'high' ? 1 : 0.6)
      })
      .then((rig) => {
        if (this.disposed) {
          for (const g of rig.geometries) g.dispose()
          return
        }
        this.rig = rig
        this.scene.add(rig.root, rig.shadow)
        this.container.dataset.avatarSource = rig.source
      })

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.visibilityObserver = new IntersectionObserver(([entry]) => {
      this.visible = entry?.isIntersecting ?? true
    })
    this.visibilityObserver.observe(container)
    window.addEventListener('pointermove', this.onPointer)
    document.addEventListener('visibilitychange', this.onVisibility)
    this.resize()
    this.start()
  }

  private applyFraming(): void {
    if (this.options.framing === 'portrait') {
      this.camera.position.set(0, 0.95, 5.6)
      this.camera.lookAt(0, 0.6, 0)
    } else {
      this.camera.position.set(0, 0.55, 6.6)
      this.camera.lookAt(0, 0.28, 0)
    }
  }

  setState(activity: AssistantActivity, emotion: Emotion): void {
    if (activity !== this.activity && activity === 'listening') this.kick(0.05)
    if (emotion !== this.emotion && (emotion === 'excited' || emotion === 'surprised')) {
      this.kick(0.09)
      this.hop = 1
    }
    this.activity = activity
    this.emotion = emotion
  }

  setAudioLevel(level: number): void {
    this.audioLevel = Math.max(0, Math.min(1, level))
  }

  setOptions(opts: Partial<AvatarOptions>): void {
    this.options = { ...this.options, ...opts }
    if (opts.framing) this.applyFraming()
    if (opts.accent) {
      this.materials.particle.color.set(opts.accent)
      for (const r of this.rig?.rings ?? []) (r.material as THREE.MeshBasicMaterial).color.set(opts.accent)
    }
  }

  /** Reacción al tocarlo: rebote de gelatina. */
  react(): void {
    this.kick(0.14)
    this.reactionT = 0
    this.hop = 1
  }

  private kick(amount: number): void {
    this.wobbleV += amount * 9
  }

  private onPointer = (e: PointerEvent) => {
    const rect = this.container.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height * 0.35
    const nx = (e.clientX - cx) / (window.innerWidth * 0.5)
    const ny = (e.clientY - cy) / (window.innerHeight * 0.5)
    this.gazeTarget.set(THREE.MathUtils.clamp(nx, -1, 1), THREE.MathUtils.clamp(ny, -1, 1))
    this.lastPointer = this.time
  }

  private onVisibility = () => {
    if (document.hidden) this.stop()
    else this.start()
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth)
    const h = Math.max(1, this.container.clientHeight)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    // En contenedores estrechos se amplía el campo vertical para conservar el ancho visible.
    const aspect = w / h
    const minAspect = 0.85
    this.camera.fov =
      aspect < minAspect
        ? Math.min(80, THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(THREE.MathUtils.degToRad(15)) * minAspect) / aspect)))
        : 30
    this.camera.updateProjectionMatrix()
  }

  private start(): void {
    if (this.running) return
    this.running = true
    this.timer.reset()
    const loop = (timestamp: number) => {
      if (!this.running) return
      this.raf = requestAnimationFrame(loop)
      this.timer.update(timestamp)
      if (!this.visible) return
      // El sello de rAF puede ser anterior al reinicio del temporizador: nunca se permite un delta negativo.
      const dt = Math.max(0, Math.min(this.timer.getDelta(), 1 / 20))
      this.update(dt)
      this.renderer.render(this.scene, this.camera)
    }
    this.raf = requestAnimationFrame(loop)
  }

  private stop(): void {
    this.running = false
    cancelAnimationFrame(this.raf)
  }

  private update(dt: number): void {
    this.time += dt
    const t = this.time
    const motion = this.options.motion === 'off' ? 0 : this.options.motion === 'reduced' ? 0.45 : 1
    const rig = this.rig
    if (!rig) return
    const rest = (o: THREE.Object3D): RestPose => rig.rest.get(o)!
    const speaking = this.activity === 'speaking'
    const listening = this.activity === 'listening'
    const thinking = this.activity === 'thinking'

    // ── Interpolación de la expresión
    const target = resolveExpression(this.activity, this.reactionT >= 0 ? 'happy' : this.emotion)
    for (const k of Object.keys(target) as (keyof ExpressionParams)[]) {
      this.expr[k] = damp(this.expr[k], target[k], 7, dt)
    }
    const e = this.expr

    // ── Física de gelatina (muelle amortiguado)
    const k = 120
    const c = 9
    this.wobbleV += (-k * this.wobble - c * this.wobbleV) * dt
    this.wobble += this.wobbleV * dt
    const w = THREE.MathUtils.clamp(this.wobble, -0.25, 0.25)

    // ── Saltito
    if (this.hop > 0) {
      this.hop = Math.max(0, this.hop - dt * 1.8)
    }
    const hopY = Math.sin((1 - this.hop) * Math.PI) * 0.22 * (this.hop > 0 ? 1 : 0) * motion

    // ── Respiración y balanceo
    const breath = Math.sin(t * 1.7) * 0.018 * Math.max(motion, 0.25)
    const bounceAmp = e.bounce * motion
    const speakBounce = speaking ? Math.abs(Math.sin(t * 7.5)) * 0.03 * motion : 0
    rig.root.position.y = Math.sin(t * 1.1) * 0.035 * motion + Math.abs(Math.sin(t * 5.2)) * bounceAmp + speakBounce + hopY
    rig.root.rotation.z = Math.sin(t * 0.7) * 0.025 * motion
    rig.root.rotation.x = damp(rig.root.rotation.x, listening ? 0.08 : 0, 4, dt)
    const sy = 1 + breath + w
    const sxz = 1 - breath * 0.5 - w * 0.5
    rig.body.scale.set(sxz, sy, sxz)
    rig.head.position.y = rest(rig.head).pos.y + breath * 0.6 + w * 0.6

    // ── Mirada: sigue al puntero o vaga sola cuando está quieto
    if (t - this.lastPointer > 4 && t > this.nextWander) {
      this.gazeTarget.set((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.5)
      this.nextWander = t + 2 + Math.random() * 4
    }
    const gazeGoal = thinking ? new THREE.Vector2(-0.45, -0.6) : this.gazeTarget
    this.gaze.x = damp(this.gaze.x, gazeGoal.x, 3.5, dt)
    this.gaze.y = damp(this.gaze.y, gazeGoal.y, 3.5, dt)

    const yaw = this.gaze.x * 0.42 * Math.max(motion, 0.35)
    const pitch = this.gaze.y * 0.22 * Math.max(motion, 0.35) + e.headPitch
    rig.head.rotation.y = damp(rig.head.rotation.y, yaw, 5, dt)
    rig.head.rotation.x = damp(rig.head.rotation.x, pitch, 5, dt)
    const tiltWiggle = this.emotion === 'confused' ? Math.sin(t * 2.2) * 0.08 : 0
    rig.head.rotation.z = damp(rig.head.rotation.z, e.headTilt + tiltWiggle + Math.sin(t * 0.9) * 0.03 * motion, 4, dt)
    const eyeRest = rest(rig.eyeGroup).pos
    rig.eyeGroup.position.x = damp(rig.eyeGroup.position.x, eyeRest.x + this.gaze.x * 0.025, 6, dt)
    rig.eyeGroup.position.y = damp(rig.eyeGroup.position.y, eyeRest.y - this.gaze.y * 0.02, 6, dt)

    // ── Parpadeo (a veces doble)
    if (this.blinkT < 0 && t > this.nextBlink) {
      this.blinkT = 0
      this.doubleBlink = Math.random() < 0.2
    }
    let blink = 1
    if (this.blinkT >= 0) {
      this.blinkT += dt
      const dur = 0.16
      const phase = this.blinkT / dur
      blink = phase < 1 ? 1 - Math.sin(phase * Math.PI) * 0.92 : 1
      if (phase >= 1) {
        if (this.doubleBlink) {
          this.doubleBlink = false
          this.blinkT = -0.0001
          this.nextBlink = t + 0.12
        } else {
          this.blinkT = -1
          this.nextBlink = t + 2.2 + Math.random() * 4
        }
      }
    }
    const squint = 1 - e.eyeSquint * 0.55
    for (const [i, eye] of rig.eyes.entries()) {
      eye.scale.set(e.eyeScale, e.eyeScale * squint * blink, e.eyeScale)
      // Ojos felices: ligeramente curvados hacia arriba.
      eye.rotation.z = (i === 0 ? -1 : 1) * e.eyeSquint * 0.18
    }

    // ── Cejas
    for (const [i, brow] of rig.brows.entries()) {
      const side = i === 0 ? -1 : 1
      const r = rest(brow)
      brow.position.y = r.pos.y + e.browLift + (side > 0 ? e.browAsym : -e.browAsym) + (1 - blink) * -0.015
      brow.rotation.z = r.rot.z + side * e.browAngle
    }

    // ── Orejas
    const earWiggle = listening ? Math.sin(t * 9) * 0.06 * (0.4 + this.audioLevel) : Math.sin(t * 0.8 + 1) * 0.02 * motion
    for (const [i, ear] of rig.ears.entries()) {
      const side = i === 0 ? -1 : 1
      const r = rest(ear)
      ear.rotation.z = r.rot.z + side * -e.earPerk * 0.25 + earWiggle * side
      ear.rotation.x = r.rot.x - e.earPerk * 0.15
    }

    // ── Boca: sonrisa + apertura (al hablar, movida por el audio o por sílabas sintéticas)
    let open = e.mouthOpen
    if (speaking) {
      const syllables = 0.3 + 0.35 * Math.abs(Math.sin(t * 13)) * (0.6 + 0.4 * Math.sin(t * 3.1))
      const level = this.audioLevel > 0.02 ? 0.15 + this.audioLevel * 0.85 : syllables
      open = Math.max(open, level)
    }
    this.mouthSmooth = damp(this.mouthSmooth, open, speaking ? 18 : 8, dt)
    const smileScale = e.smile * (1 - this.mouthSmooth * 0.55)
    rig.smile.scale.set(1 + this.mouthSmooth * 0.15, Math.abs(smileScale) < 0.06 ? 0.06 : Math.abs(smileScale), 1)
    const smileRest = rest(rig.smile)
    rig.smile.rotation.z = smileRest.rot.z + (smileScale >= 0 ? 0 : Math.PI)
    rig.smile.position.y = smileRest.pos.y + (smileScale >= 0 ? 0 : -0.06)
    rig.mouthOpen.scale.set(1 + this.mouthSmooth * 0.25, Math.max(0.01, this.mouthSmooth), 1)
    rig.mouthOpen.visible = this.mouthSmooth > 0.02

    // ── Coloretes
    this.materials.blush.opacity = damp(this.materials.blush.opacity, e.blush * 0.85, 4, dt)
    this.materials.blushSolid.opacity = this.materials.blush.opacity * 0.7

    // ── Brazos (saludo al reaccionar o con emoción eufórica)
    const waving = this.reactionT >= 0 || this.emotion === 'excited'
    if (this.reactionT >= 0) {
      this.reactionT += dt
      if (this.reactionT > 1.6) this.reactionT = -1
    }
    for (const [i, arm] of rig.arms.entries()) {
      const side = i === 0 ? -1 : 1
      const raise = side > 0 && waving ? 1 : e.armRaise * (side > 0 ? 1 : 0.6)
      const thinkingArm = thinking && side < 0 ? 0.55 : 0
      const wave = side > 0 && waving ? Math.sin(t * 12) * 0.35 : 0
      const swing = Math.sin(t * 1.4 + i) * 0.04 * motion
      // Pensando: la mano izquierda sube hacia la barbilla (rotación hacia delante).
      const zTarget = thinkingArm ? -side * 0.25 : side * (0.45 + raise * 1.9) + wave + swing
      arm.rotation.z = damp(arm.rotation.z, zTarget, 8, dt)
      arm.rotation.x = damp(arm.rotation.x, thinkingArm ? -1.9 : -0.18, 6, dt)
    }

    // ── Partículas de pensamiento
    const pTarget = thinking ? 0.9 : this.emotion === 'excited' ? 0.7 : 0
    this.materials.particle.opacity = damp(this.materials.particle.opacity, pTarget, 4, dt)
    const particlesVisible = this.materials.particle.opacity > 0.01
    for (const [i, p] of rig.particles.entries()) {
      p.visible = particlesVisible
      const a = t * (0.9 + i * 0.07) + (i / rig.particles.length) * Math.PI * 2
      const radius = 0.72 + Math.sin(t * 1.3 + i) * 0.1
      p.position.set(Math.cos(a) * radius, 1.72 + Math.sin(t * 2 + i * 1.7) * 0.12, Math.sin(a) * radius * 0.6)
    }

    // ── Anillos de escucha
    for (const [i, ring] of rig.rings.entries()) {
      const m = ring.material as THREE.MeshBasicMaterial
      const phase = (t * 0.7 + i / rig.rings.length) % 1
      const s = 0.7 + phase * 1.1 + this.audioLevel * 0.25
      ring.scale.set(s, s, s)
      m.opacity = damp(m.opacity, listening ? (1 - phase) * 0.55 : 0, 6, dt)
      ring.visible = m.opacity > 0.01
    }

    // ── Núcleo: late más fuerte al hablar o escuchar
    const corePulse = 0.85 + Math.sin(t * 2) * 0.08 + (speaking || listening ? this.audioLevel * 0.4 + 0.1 : 0)
    this.materials.core.color.setRGB(0.04 * corePulse, 0.9 * corePulse, 0.42 * corePulse)

    // ── Sombra
    const shadowScale = 1 - rig.root.position.y * 0.6
    rig.shadow.scale.set(shadowScale, shadowScale, 1)
    ;(rig.shadow.material as THREE.MeshBasicMaterial).opacity = 0.9 - rig.root.position.y
  }

  dispose(): void {
    this.stop()
    window.removeEventListener('pointermove', this.onPointer)
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.resizeObserver.disconnect()
    this.visibilityObserver.disconnect()
    this.disposed = true
    for (const g of this.rig?.geometries ?? []) g.dispose()
    for (const r of this.rig?.rings ?? []) (r.material as THREE.Material).dispose()
    this.materials.dispose()
    this.envTexture.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}
