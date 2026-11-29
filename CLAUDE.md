# EDWARD — instrucciones del proyecto

Asistente personal de escritorio para Windows con un avatar 3D original (Eduardo, oso de gominola).
Electron + React + TypeScript + Vite (electron-vite), Tailwind v4, Framer Motion, Three.js, Zustand, Zod, SQLite (sql.js).

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | App en desarrollo con recarga en caliente |
| `npm run build` | Compila main, preload y renderer en `out/` |
| `npm run typecheck` | Comprobación de tipos (main/preload, renderer, e2e) |
| `npm test` | Pruebas unitarias e integración con Windows (Vitest) |
| `npm run test:e2e` | Compila y lanza Playwright contra la app Electron real |
| `npm run icon` | Regenera `build/icon.{png,ico}` y `resources/icon.png` desde SVG |
| `npm run dist` | Genera `release/EDWARD Setup <versión>.exe` (NSIS) |
| `npm run dist:dir` | Sólo la app desempaquetada en `release/win-unpacked` |

Probar la app empaquetada: `$env:EDWARD_EXE="$PWD\release\win-unpacked\EDWARD.exe"; npx playwright test`.
Las pruebas e2e usan `EDWARD_USER_DATA_DIR` y `EDWARD_NOTES_DIR` temporales: nunca tocan los datos reales.
`EDWARD_SCREENSHOTS=<carpeta>` guarda capturas de cada pantalla durante el e2e.

## Arquitectura

```
src/
  shared/        Tipos, contratos IPC (api.ts), esquema de ajustes (Zod), utilidades puras
  preload/       Puente contextBridge: sólo canales en lista blanca; desenvuelve Result<T>
  main/
    index.ts     Arranque: BD, servicios, ventana, IPC, bandeja, ciclo de vida
    app/         Contenedor de servicios (inyección manual)
    infra/       logger, emisor de eventos, helper `handle()` (valida args con Zod)
    database/    sql.js + migraciones + repositorios
    settings/    SettingsService (Zod) y SecretStore (safeStorage/DPAPI, nunca texto plano)
    permissions/ Políticas por categoría, confirmaciones, registro y cancelación de acciones
    core/        Assistant (bucle IA + herramientas), commandRouter (órdenes directas), prompt
    ai/          Proveedores intercambiables: Anthropic (SDK oficial), OpenAI y compatibles
    tools/       Catálogo cerrado de herramientas validadas con Zod (registry.ts)
    windows/     PowerShell seguro, apps (Get-StartApps), búsqueda de archivos, ventanas, teclas multimedia
    media/       Spotify (OAuth PKCE + Web API) y YouTube (Data API v3 + reproductor aislado)
    editor/      Espacios de trabajo del editor con guardia de rutas
    memory/      Memoria a largo plazo y selección de recuerdos relevantes
    voice/       Transcripción (OpenAI/Groq), voz de ElevenLabs u OpenAI y ventana aislada de "Oye Edward"
    window/      Ventana principal sin marco, permisos de sesión, bandeja
    ipc/         Registro de canales por dominio
  renderer/src/
    app/ components/ (layout, ui, overlays) stores/ (Zustand) lib/
    features/    home, chat, editor (Monaco local), system, spotify, youtube, camera, voice, memory, settings, avatar
    features/avatar/engine/  Motor Three.js de Eduardo (geometría, materiales, expresiones, animación)
```

### Flujo de un mensaje
Renderer `chat.send` → IPC `chat:send` → `Assistant.send`:
1. `commandRouter.parseCommand` reconoce órdenes claras (alta confianza) y las ejecuta sin IA.
2. Si no, el proveedor de IA (`providerFactory`) ejecuta un bucle de herramientas (máx. `maxToolSteps`).
3. Cada herramienta valida su entrada con Zod y pide autorización a `PermissionService`
   (política allow/ask/deny por categoría; apps "pendientes" siempre confirman).
4. Texto y actividad de herramientas se emiten por `evt:chat`; el estado del avatar por `evt:assistant-state`.

## Reglas del proyecto

- **Seguridad**: `contextIsolation`, `sandbox` y `nodeIntegration: false` siempre. Nada de Node en el renderer.
  Todo canal nuevo se declara en `shared/api.ts` (IPC/EVENTS + `EdwardApi`), se expone en `preload/index.ts`
  y se registra con `handle(canal, z.tuple([...]), fn)`.
- **Nunca** ejecutar comandos arbitrarios procedentes de la IA. PowerShell sólo con scripts fijos del código;
  los datos variables van por variables de entorno (`runPowerShell(script, { env })`).
- Las rutas del editor pasan por `EditorService.guard()`. La IA no abre ejecutables (`isExecutablePath`).
- Las claves se guardan con `SecretStore` y jamás se devuelven al renderer (sólo `secrets:status`).
- No simular integraciones: si falta configuración o Premium, decirlo con un `UserFacingError` claro.
- Nuevas herramientas: `src/main/tools/definitions/*`, registrar en `tools/registry.ts`, usar `ctx.authorize`,
  llamar a `permissions.complete()` y añadir pruebas. Descripciones en español, nombres `snake_case`.
- Migraciones de BD: añadir una nueva entrada en `database/migrations.ts`; nunca editar las existentes.
- UI: componentes pequeños en `components/ui`; colores mediante tokens CSS (`globals.css`); textos en español.
- Modelo de IA por defecto: `claude-opus-5-5` con `output_config.effort` configurable y `fallbacks: "default"`.

## Avatar (Eduardo)

- Fuente: `assets-src/eduardo.blend` (escena "Eduardo"). Se exporta a `src/renderer/src/assets/eduardo.glb`
  (GLB, +Y arriba, sólo la jerarquía bajo el vacío `Eduardo`), que se incrusta en el bundle (`?inline`).
- Cada pieza móvil es un objeto con su pivote y **rotación/escala identidad en reposo**: `Body`, `Head`, `Arm.L/R`,
  `Ear.L/R`, `EyeGroup`, `Eye.L/R`, `Brow.L/R`, `Smile` (identidad = sonrisa en U), `MouthOpen` (escala Y = apertura).
  GLTFLoader quita los puntos de los nombres (`Eye.L` → `EyeL`).
- Los materiales de Blender (`Jelly`, `Eye`, `Feature`, `MouthInside`, `Blush`…) se sustituyen por los de
  `engine/materials.ts`. Si el GLB no carga, se usa `buildProceduralEduardo` (reserva).
- Paleta: esmeralda de caramelo intenso; nada de verdes pastel.

## "Oye Edward" (palabra de activación)

- Opt-in (`voice.wakeWordEnabled`, con diálogo de consentimiento) e indicador visible en la barra superior.
- Reconocimiento 100 % local con Vosk (`vosk-browser`, modelo `resources/models/vosk-es.tar.gz`, servido por el
  protocolo interno `edward-asset://` con URL fija para que quede en caché).
- Vosk/Emscripten necesita `unsafe-eval`, así que corre en una **ventana oculta aislada** (`wake.html`,
  `src/renderer/src/wake/main.ts`, preload `src/preload/wake.ts`) sin acceso a la API; protocolo en `shared/wake.ts`.
  La interfaz principal mantiene su CSP estricta. Nunca mover Vosk a la ventana principal.
- Tras la detección: si hay proveedor de transcripción, `voice.startListening()`; si no, la orden se reconoce en local.
- Pruebas: `tests/e2e/wakeword.spec.ts` (audio de `tests/fixtures/*.wav` generado con la voz española de Windows,
  e incluso una prueba en vivo con el micrófono simulado de Chromium).

## Pruebas opcionales

`EDWARD_TEST_LAUNCH=1` habilita las pruebas que abren y cierran de verdad la Calculadora de Windows
(`npm test` y `npx playwright test tests/e2e/launch.spec.ts`).

## macOS

- Integraciones de Mac en `src/main/platform/macos.ts` (apps de `/Applications`, Spotlight `mdfind`, ventanas y música
  con JXA/`osascript`, batería con `pmset`). Los módulos de `windows/` deciden por `process.platform`.
  Mismo principio que PowerShell: scripts fijos y datos sólo por argv.
- Ventana: semáforos nativos (`titleBarStyle: 'hiddenInset'`); la barra superior oculta los botones de Windows
  (`isMac` en `lib/api.ts`). Mica/acrílico sólo en Windows.
- `npm run dist:mac` **sólo funciona en macOS**; desde Windows usar `.github/workflows/build.yml` (GitHub Actions).
  Firma ad hoc (`identity: '-'`); para distribuir sin avisos: Developer ID + notarización.

## Datos

Windows: `%APPDATA%\EDWARD\` · macOS: `~/Library/Application Support/EDWARD/` (edward.db, logs/edward.log).
Notas en `Documentos/EDWARD/Notas`.
