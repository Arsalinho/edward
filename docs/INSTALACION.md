# Instalación y configuración de EDWARD

## 1. Instalar

1. Ejecuta **`EDWARD Setup 1.0.0.exe`** (carpeta `release/`).
2. Windows SmartScreen puede avisar de que el instalador no está firmado: pulsa *Más información → Ejecutar de todas formas*.
3. Elige la carpeta de instalación. Se crean accesos directos en el escritorio y en el menú Inicio.
4. EDWARD se abre al terminar. No necesita Claude Code ni ningún terminal.

Requisitos: Windows 10/11 de 64 bits. Para desinstalar: *Configuración → Aplicaciones → EDWARD*.
Tus datos (conversaciones, memoria, ajustes) se conservan en `%APPDATA%\EDWARD` salvo que los borres.

## 1b. macOS (Apple Silicon e Intel)

El instalador de Mac (`.dmg`) **sólo se puede generar en un Mac** (Apple no permite compilarlo desde Windows).
Hay dos formas:

**A) En un Mac** (con Node.js 24 instalado):
```
npm install
npm run dist:mac
```
Se crean `release/EDWARD-1.0.0-mac-arm64.dmg` (Apple Silicon: M1, M2, M3…) y `release/EDWARD-1.0.0-mac-x64.dmg` (Intel).

**B) Sin Mac, con GitHub (gratis):** sube el proyecto a un repositorio de GitHub y abre
*Actions → Compilar EDWARD → Run workflow*. Al terminar descarga `EDWARD-macOS` (y `EDWARD-Windows`) en *Artifacts*.

**Primera apertura en Mac:** la app no está firmada con un certificado de Apple, así que macOS la bloqueará:
- Arrastra EDWARD a *Aplicaciones*, haz **clic derecho → Abrir → Abrir**; o
- si dice "está dañada", ejecuta en Terminal: `xattr -cr /Applications/EDWARD.app`.

Para que se abra sin avisos en cualquier Mac hace falta una cuenta de Apple Developer (99 $/año), firmar con
"Developer ID" y notarizar la app.

**Permisos en Mac:** la primera vez macOS pedirá permiso para el micrófono, la cámara y para controlar otras apps
(*Ajustes del Sistema → Privacidad y seguridad*). En Mac, "minimizar" una ventana desde EDWARD la oculta, y el control
de música funciona con Spotify o Música abiertos.

## 2. Configurar la inteligencia artificial

*Ajustes → Inteligencia artificial*. Las claves se cifran con el almacén seguro de Windows (DPAPI),
nunca se guardan en texto plano y no vuelven a mostrarse en la interfaz.

| Proveedor | Dónde conseguir la clave |
|---|---|
| Anthropic (recomendado) | https://console.anthropic.com/settings/keys — modelo por defecto `claude-opus-5-5` |
| OpenAI | https://platform.openai.com/api-keys |
| Compatible (Ollama, LM Studio…) | Sin clave en local. Ollama: URL `http://127.0.0.1:11434/v1` y el nombre del modelo instalado |

Pulsa **Probar conexión** para comprobarlo. Sin proveedor, Eduardo sigue entendiendo órdenes directas
("abre Spotify", "pausa", "siguiente canción", "¿qué hora es?", "abre mis descargas").

## 3. Voz

*Ajustes → Voz y micrófono*:
- **Reconocimiento**: OpenAI (usa la misma clave) o Groq (clave gratuita en https://console.groq.com/keys).
- **Voz de Eduardo**: voces de Windows (sin conexión) u OpenAI.
- Pulsa **Hablar** (barra lateral o `Ctrl+Shift+M`). `Esc` interrumpe la respuesta hablada.
- Si Windows bloquea el micrófono: *Configuración → Privacidad y seguridad → Micrófono*.

## 4. Spotify

1. Entra en https://developer.spotify.com/dashboard y crea una app (API: *Web API*).
2. Redirect URI: **`http://127.0.0.1:43821/callback`**
3. En *User Management*, añade el correo de tu cuenta de Spotify (las apps en modo desarrollo lo requieren).
4. Copia el **Client ID** en *Ajustes → Integraciones* y pulsa **Conectar** (se abrirá el navegador).

Controlar la reproducción por API requiere **Spotify Premium** y un dispositivo activo (abre Spotify en el PC o el móvil).
Sin Premium o sin conectar, EDWARD usa las teclas multimedia de Windows con la app de escritorio.

## 5. YouTube (opcional)

Sin clave, las búsquedas se abren en el navegador. Para ver resultados dentro de EDWARD:
1. https://console.cloud.google.com → crea un proyecto → habilita **YouTube Data API v3**.
2. *Credenciales → Crear credenciales → Clave de API*.
3. Pégala en *Ajustes → Integraciones*.

## 6. Windows y permisos

- *Sistema → Aplicaciones*: apps detectadas del menú Inicio. Las nuevas quedan **pendientes**: la primera
  vez que Eduardo quiera abrirlas te preguntará (puedes autorizarlas para siempre). También puedes añadir
  ejecutables manualmente, bloquear apps y definir alias.
- *Ajustes → Windows y archivos*: añade tus **carpetas de proyectos** ("abre mi carpeta de proyectos").
- *Ajustes → Permisos*: política por categoría (permitir, preguntar o bloquear).
- *Actividad* (barra lateral): registro de todas las acciones, con opción de cancelar las pendientes.

## 7. Atajos

| Atajo | Acción |
|---|---|
| `Ctrl+K` | Paleta de comandos |
| `Ctrl+1…8` | Cambiar de sección |
| `Ctrl+,` | Ajustes |
| `Ctrl+Shift+M` | Hablar con Eduardo |
| `Esc` | Interrumpir voz / cancelar grabación |
| `Ctrl+S` / `Ctrl+O` | Guardar / abrir en el editor |

## Solución de problemas

- **Registro**: `%APPDATA%\EDWARD\logs\edward.log` (*Ajustes → Acerca de → Abrir datos*).
- **El avatar no aparece**: baja la calidad del avatar en *Apariencia* o actualiza los controladores de la GPU.
- **"Puerto 43821 ocupado"** al conectar Spotify: cierra la aplicación que lo use y vuelve a intentarlo.
- **La búsqueda de archivos no encuentra algo**: añade la carpeta en *Ajustes → Windows y archivos*.
