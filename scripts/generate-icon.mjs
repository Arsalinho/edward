// Genera el icono de EDWARD (cabeza de Eduardo) a partir de un SVG propio.
// Salidas: build/icon.png (1024 px, para electron-builder) y resources/icon.png (512 px, ventana y bandeja).
import { mkdirSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="38%" r="70%">
      <stop offset="0%" stop-color="#0f3b29"/>
      <stop offset="70%" stop-color="#06140e"/>
      <stop offset="100%" stop-color="#030806"/>
    </radialGradient>
    <radialGradient id="jelly" cx="36%" cy="28%" r="80%">
      <stop offset="0%" stop-color="#d4ffe9"/>
      <stop offset="30%" stop-color="#3ff0a6"/>
      <stop offset="72%" stop-color="#12b26c"/>
      <stop offset="100%" stop-color="#05683a"/>
    </radialGradient>
    <radialGradient id="snout" cx="50%" cy="30%" r="75%">
      <stop offset="0%" stop-color="#e6fff3"/>
      <stop offset="100%" stop-color="#6cf0b4"/>
    </radialGradient>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="16" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect x="16" y="16" width="480" height="480" rx="120" fill="url(#bg)"/>
  <rect x="16" y="16" width="480" height="480" rx="120" fill="none" stroke="#10d98a" stroke-opacity="0.35" stroke-width="6"/>
  <g filter="url(#glow)">
    <circle cx="142" cy="150" r="64" fill="url(#jelly)"/>
    <circle cx="370" cy="150" r="64" fill="url(#jelly)"/>
    <circle cx="142" cy="150" r="30" fill="#8ef7c6" opacity="0.55"/>
    <circle cx="370" cy="150" r="30" fill="#8ef7c6" opacity="0.55"/>
    <ellipse cx="256" cy="282" rx="178" ry="156" fill="url(#jelly)"/>
  </g>
  <ellipse cx="256" cy="346" rx="78" ry="56" fill="url(#snout)" opacity="0.92"/>
  <ellipse cx="256" cy="320" rx="24" ry="17" fill="#063d22"/>
  <ellipse cx="190" cy="258" rx="25" ry="30" fill="#05110b"/>
  <ellipse cx="322" cy="258" rx="25" ry="30" fill="#05110b"/>
  <circle cx="199" cy="246" r="9" fill="#fff"/>
  <circle cx="331" cy="246" r="9" fill="#fff"/>
  <circle cx="183" cy="270" r="4" fill="#fff" opacity="0.8"/>
  <circle cx="315" cy="270" r="4" fill="#fff" opacity="0.8"/>
  <path d="M228 362 Q256 386 284 362" stroke="#063d22" stroke-width="9" fill="none" stroke-linecap="round"/>
  <ellipse cx="146" cy="310" rx="26" ry="16" fill="#ff7fa8" opacity="0.35"/>
  <ellipse cx="366" cy="310" rx="26" ry="16" fill="#ff7fa8" opacity="0.35"/>
  <ellipse cx="186" cy="182" rx="66" ry="28" fill="#ffffff" opacity="0.22" transform="rotate(-18 186 182)"/>
</svg>`

mkdirSync('build', { recursive: true })
mkdirSync('resources', { recursive: true })
writeFileSync('build/icon.svg', svg)
const render = (size) => new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng()

for (const [file, size] of [
  ['build/icon.png', 1024],
  ['resources/icon.png', 512]
]) {
  writeFileSync(file, render(size))
  console.log(`✓ ${file} (${size}px)`)
}

// ICO multirresolución con imágenes PNG embebidas (formato admitido desde Windows Vista).
const sizes = [16, 24, 32, 48, 64, 128, 256]
const images = sizes.map(render)
const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(sizes.length, 4)
const entries = []
let offset = 6 + 16 * sizes.length
sizes.forEach((size, i) => {
  const e = Buffer.alloc(16)
  e.writeUInt8(size >= 256 ? 0 : size, 0)
  e.writeUInt8(size >= 256 ? 0 : size, 1)
  e.writeUInt8(0, 2)
  e.writeUInt8(0, 3)
  e.writeUInt16LE(1, 4)
  e.writeUInt16LE(32, 6)
  e.writeUInt32LE(images[i].length, 8)
  e.writeUInt32LE(offset, 12)
  offset += images[i].length
  entries.push(e)
})
writeFileSync('build/icon.ico', Buffer.concat([header, ...entries, ...images]))
console.log(`✓ build/icon.ico (${sizes.join(', ')} px)`)
