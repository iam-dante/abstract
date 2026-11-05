import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildAuthUrl, createPkce, emailFromIdToken, parseCallback, parseClientJson } from './googleAuth'

describe('parseClientJson', () => {
  it('reads the file Google Cloud Console downloads for a desktop client', () => {
    expect(parseClientJson({ installed: { client_id: 'id.apps.googleusercontent.com', client_secret: 's', redirect_uris: ['http://localhost'] } })).toEqual({ clientId: 'id.apps.googleusercontent.com', clientSecret: 's' })
  })
  it('rejects files without credentials', () => {
    expect(() => parseClientJson({ installed: {} })).toThrow()
  })
})

describe('PKCE', () => {
  it('derives the challenge as the S256 hash of the verifier', () => {
    const { verifier, challenge } = createPkce()
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'))
    expect(verifier.length).toBeGreaterThanOrEqual(43)
  })
  it('puts loopback redirect, drive.file scope and offline access in the consent URL', () => {
    const url = new URL(buildAuthUrl({ clientId: 'cid', redirectUri: 'http://127.0.0.1:5555', challenge: 'c', state: 's' }))
    expect(url.origin).toBe('https://accounts.google.com')
    expect(url.searchParams.get('scope')).toContain('https://www.googleapis.com/auth/drive.file')
    expect(url.searchParams.get('access_type')).toBe('offline')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  })
})

describe('parseCallback', () => {
  it('accepts a code only when the state matches', () => {
    expect(parseCallback('/?code=abc&state=s1', 's1')).toEqual({ kind: 'code', code: 'abc' })
    expect(parseCallback('/?code=abc&state=other', 's1').kind).toBe('error')
    expect(parseCallback('/?error=access_denied&state=s1', 's1')).toEqual({ kind: 'error', message: 'You cancelled Google sign-in.' })
    expect(parseCallback('/favicon.ico', 's1')).toEqual({ kind: 'ignore' })
  })
})

describe('emailFromIdToken', () => {
  it('reads the email claim', () => {
    const payload = Buffer.from(JSON.stringify({ email: 'reader@example.com' })).toString('base64url')
    expect(emailFromIdToken(`h.${payload}.sig`)).toBe('reader@example.com')
  })
})
