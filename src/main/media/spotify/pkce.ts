import { createHash, randomBytes } from 'node:crypto'

const base64url = (buf: Buffer) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export function createCodeVerifier(): string {
  return base64url(randomBytes(64)).slice(0, 96)
}

export function createCodeChallenge(verifier: string): string {
  return base64url(createHash('sha256').update(verifier).digest())
}

export function createState(): string {
  return base64url(randomBytes(18))
}
