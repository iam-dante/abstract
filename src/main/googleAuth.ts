import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'

export const DRIVE_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/drive.file'] as const

const ClientFields = z.object({ client_id: z.string().min(1), client_secret: z.string().min(1) })
const ClientFile = z.union([z.object({ installed: ClientFields }), z.object({ web: ClientFields }), ClientFields])
export type GoogleClient = { clientId: string; clientSecret: string }

export function parseClientJson(raw: unknown): GoogleClient {
  const parsed = ClientFile.parse(raw)
  const fields = 'installed' in parsed ? parsed.installed : 'web' in parsed ? parsed.web : parsed
  return { clientId: fields.client_id, clientSecret: fields.client_secret }
}

const base64url = (buf: Buffer): string => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export function createPkce(): { verifier: string; challenge: string; state: string } {
  const verifier = base64url(randomBytes(48))
  return { verifier, challenge: base64url(createHash('sha256').update(verifier).digest()), state: base64url(randomBytes(16)) }
}

export function buildAuthUrl({ clientId, redirectUri, challenge, state }: { clientId: string; redirectUri: string; challenge: string; state: string }): string {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: DRIVE_SCOPES.join(' '),
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    access_type: 'offline',
    prompt: 'consent'
  }).toString()
  return url.toString()
}

export const TokenResponse = z.object({
  access_token: z.string(),
  expires_in: z.number(),
  refresh_token: z.string().optional(),
  id_token: z.string().optional()
})
export type TokenResponse = z.infer<typeof TokenResponse>

const IdClaims = z.object({ email: z.string().email() })

export function emailFromIdToken(idToken: string): string {
  const payload = idToken.split('.')[1]
  if (payload === undefined) throw new Error('Google returned a malformed id_token')
  return IdClaims.parse(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))).email
}

export function parseCallback(requestUrl: string, expectedState: string): { kind: 'code'; code: string } | { kind: 'error'; message: string } | { kind: 'ignore' } {
  const url = new URL(requestUrl, 'http://127.0.0.1')
  if (url.pathname !== '/') return { kind: 'ignore' }
  const error = url.searchParams.get('error')
  if (error !== null) return { kind: 'error', message: error === 'access_denied' ? 'You cancelled Google sign-in.' : `Google sign-in failed: ${error}` }
  if (url.searchParams.get('state') !== expectedState) return { kind: 'error', message: 'Sign-in response did not match this request. Try again.' }
  const code = url.searchParams.get('code')
  return code === null ? { kind: 'ignore' } : { kind: 'code', code }
}
