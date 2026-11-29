# EDWARD

**Tu asistente personal para Windows, con Eduardo: un oso de gominola esmeralda en 3D.**

EDWARD es una aplicación de escritorio real (Electron) que combina conversación con IA, control seguro
de Windows, música, vídeo, un editor de código y memoria personal en una sola interfaz.

## Qué incluye

| Área | Funciones |
|---|---|
| **Eduardo (avatar 3D)** | Modelo procedural original en Three.js con gelatina translúcida (transmisión física), respiración, parpadeo, mirada que sigue al cursor, física de gelatina, estados escuchando/pensando/hablando y 7 expresiones emocionales sincronizadas con el asistente |
| **Chat** | Conversaciones persistentes, historial, búsqueda global, Markdown, código con resaltado y botón de copiar, adjuntos (imágenes, PDF, texto/código; arrastrar o pegar), indicador de escritura y de acciones, cancelar respuesta |
| **IA** | Proveedores intercambiables: Anthropic Claude (SDK oficial), OpenAI y cualquier API compatible (Ollama, LM Studio, OpenRouter, Groq…). Sin proveedor, entiende órdenes directas |
| **Windows** | Abrir apps instaladas (detectadas con el menú Inicio), carpetas, archivos y webs; búsqueda de archivos (índice de Windows + carpetas de proyectos); información del sistema; gestión de ventanas; teclas multimedia |
| **Permisos** | Apps autorizadas/pendientes/bloqueadas, políticas por categoría (permitir/preguntar/bloquear), confirmaciones, registro de acciones y cancelación |
| **Spotify** | OAuth PKCE oficial: portada, canción, artista, progreso, play/pausa/siguiente/anterior, volumen, dispositivos, "pon música de…" |
| **YouTube** | Búsqueda (Data API v3), detalles, reproductor integrado controlable o apertura en el navegador |
| **Editor** | Monaco local: pestañas, explorador de archivos, espacios de trabajo, búsqueda en archivos, notas, autoguardado |
| **Voz** | Pulsar para hablar con detección de silencio, selección de micrófono, transcripción (OpenAI/Groq), voces de Windows u OpenAI, interrupción |
| **Cámara** | Opcional, con consentimiento explícito, indicador visible, sin grabaciones automáticas |
| **Memoria** | Recuerdos en SQLite, búsqueda, edición, fijado y borrado |
| **Ajustes** | Tema, acento, transparencias, mica/acrílico, escala, animaciones, voz, IA, claves cifradas, integraciones, permisos, privacidad, inicio con Windows, bandeja |

Ejemplos: *"Edward, abre Spotify"*, *"abre mi carpeta de proyectos"*, *"busca el archivo de mi juego"*,
*"pon música de Queen"*, *"¿qué canción está sonando?"*, *"busca vídeos sobre Blender"*, *"abre el editor"*.

## Instalación

Ejecuta `release\EDWARD Setup 1.0.0.exe`. Guía completa y configuración de claves: [docs/INSTALACION.md](docs/INSTALACION.md).

## Desarrollo

```powershell
npm install
npm run dev
```

Ver [CLAUDE.md](CLAUDE.md) para la arquitectura, comandos y reglas del proyecto.
