/** Marca de EDWARD: silueta de la cabeza de Eduardo (oso de gominola) en vector. */
export function Logo({ size = 32, glow = true }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={glow ? { filter: 'drop-shadow(0 0 10px rgb(var(--accent-rgb) / 0.55))' } : undefined}>
      <defs>
        <radialGradient id="edw-jelly" cx="38%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#b9ffdd" />
          <stop offset="38%" stopColor="#2ee59a" />
          <stop offset="100%" stopColor="#067a43" />
        </radialGradient>
        <radialGradient id="edw-snout" cx="50%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#c7ffe5" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#5ae8a8" stopOpacity="0.6" />
        </radialGradient>
      </defs>
      <circle cx="15" cy="15" r="9.5" fill="url(#edw-jelly)" />
      <circle cx="49" cy="15" r="9.5" fill="url(#edw-jelly)" />
      <ellipse cx="32" cy="35" rx="25" ry="22" fill="url(#edw-jelly)" />
      <ellipse cx="32" cy="43" rx="11" ry="8" fill="url(#edw-snout)" />
      <ellipse cx="32" cy="39.5" rx="3.4" ry="2.4" fill="#063d22" />
      <ellipse cx="23" cy="31" rx="3.6" ry="4.2" fill="#05110b" />
      <ellipse cx="41" cy="31" rx="3.6" ry="4.2" fill="#05110b" />
      <circle cx="24.2" cy="29.4" r="1.2" fill="#fff" />
      <circle cx="42.2" cy="29.4" r="1.2" fill="#fff" />
      <path d="M28.5 45.5 Q32 48.5 35.5 45.5" stroke="#063d22" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <ellipse cx="22" cy="20" rx="8" ry="4" fill="#ffffff" opacity="0.22" transform="rotate(-20 22 20)" />
    </svg>
  )
}
