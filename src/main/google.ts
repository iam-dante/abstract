import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { safeStorage, shell } from 'electron'
import { z } from 'zod'
import type { DriveStatus } from '@shared/ipc'
import { buildAuthUrl, createPkce, emailFromIdToken, parseCallback, parseClientJson, TokenResponse, type GoogleClient } from './googleAuth'

const SIGN_IN_TIMEOUT_MS = 5 * 60_000
const FOLDER_NAME = 'Abstract'

const StoredAuth = z.object({ email: z.string(), refreshToken: z.string() })
type StoredAuth = z.infer<typeof StoredAuth>

const SyncState = z.object({
  folderId: z.string().nullable(),
  lastSync: z.number().nullable(),
  files: z.record(z.string(), z.object({ id: z.string(), mtimeMs: z.number(), size: z.number() }))
})
type SyncState = z.infer<typeof SyncState>

const DriveFile = z.object({ id: z.string() })
const DriveList = z.object({ files: z.array(DriveFile) })

export function createGoogleDrive({ configDir, libraryDir }: { configDir: string; libraryDir: string }) {
  const clientPath = join(configDir, 'google-client.json')
  const authPath = join(configDir, 'google-auth.bin')
  const statePath = join(configDir, 'google-sync.json')
  let access: { token: string; expiresAt: number } | null = null
  let syncing: Promise<DriveStatus> | null = null

  const loadClient = async (): Promise<GoogleClient | null> => {
    const id = process.env.ABSTRACT_GOOGLE_CLIENT_ID
    const secret = process.env.ABSTRACT_GOOGLE_CLIENT_SECRET
    if (id !== undefined && secret !== undefined) return { clientId: id, clientSecret: secret }
    try {
      return parseClientJson(JSON.parse(await readFile(clientPath, 'utf8')))
    } catch {
      return null
    }
  }

  const loadAuth = async (): Promise<StoredAuth | null> => {
    try {
      const bytes = await readFile(authPath)
      const text = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(bytes) : bytes.toString('utf8')
      return StoredAuth.parse(JSON.parse(text))
    } catch {
      return null
    }
  }

  const saveAuth = async (auth: StoredAuth): Promise<void> => {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('This system has no secure storage for the Google login. Sync cannot be enabled.')
    await mkdir(configDir, { recursive: true })
    await writeFile(authPath, safeStorage.encryptString(JSON.stringify(auth)), { mode: 0o600 })
  }

  const loadState = async (): Promise<SyncState> => {
    try {
      return SyncState.parse(JSON.parse(await readFile(statePath, 'utf8')))
    } catch {
      return { folderId: null, lastSync: null, files: {} }
    }
  }

  const tokenRequest = async (body: Record<string, string>): Promise<TokenResponse> => {
    const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) })
    const json: unknown = await res.json()
    if (!res.ok) throw new Error(`Google token request failed (${res.status}): ${JSON.stringify(json)}`)
    return TokenResponse.parse(json)
  }

  const accessToken = async (): Promise<string> => {
    if (access !== null && access.expiresAt > Date.now() + 60_000) return access.token
    const [client, auth] = await Promise.all([loadClient(), loadAuth()])
    if (client === null || auth === null) throw new Error('Google Drive is not connected.')
    const token = await tokenRequest({ client_id: client.clientId, client_secret: client.clientSecret, refresh_token: auth.refreshToken, grant_type: 'refresh_token' })
    access = { token: token.access_token, expiresAt: Date.now() + token.expires_in * 1000 }
    return access.token
  }

  const drive = async (url: string, init: RequestInit = {}): Promise<unknown> => {
    const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${await accessToken()}` } })
    const json: unknown = res.status === 204 ? {} : await res.json()
    if (!res.ok) throw new Error(`Google Drive request failed (${res.status}): ${JSON.stringify(json)}`)
    return json
  }

  const ensureFolder = async (state: SyncState): Promise<string> => {
    if (state.folderId !== null) return state.folderId
    const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)
    const existing = DriveList.parse(await drive(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&spaces=drive`)).files[0]
    if (existing !== undefined) return existing.id
    const created = DriveFile.parse(
      await drive('https://www.googleapis.com/drive/v3/files?fields=id', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' })
      })
    )
    return created.id
  }

  const upload = async ({ name, bytes, mimeType, folderId, existingId }: { name: string; bytes: Buffer; mimeType: string; folderId: string; existingId: string | undefined }): Promise<string> => {
    if (existingId !== undefined) {
      try {
        await drive(`https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=media&fields=id`, { method: 'PATCH', headers: { 'content-type': mimeType }, body: new Uint8Array(bytes) })
        return existingId
      } catch {
        // falls through to a fresh upload when the remote copy was deleted
      }
    }
    const boundary = `abstract${Date.now().toString(36)}`
    const meta = JSON.stringify({ name, parents: [folderId] })
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\ncontent-type: ${mimeType}\r\n\r\n`),
      bytes,
      Buffer.from(`\r\n--${boundary}--`)
    ])
    const created = DriveFile.parse(
      await drive('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'content-type': `multipart/related; boundary=${boundary}` }, body: new Uint8Array(body) })
    )
    return created.id
  }

  const status = async (): Promise<DriveStatus> => {
    const [client, auth, state] = await Promise.all([loadClient(), loadAuth(), loadState()])
    return { configured: client !== null, account: auth?.email ?? null, lastSync: state.lastSync, folder: `My Drive / ${FOLDER_NAME}` }
  }

  const runSync = async (): Promise<DriveStatus> => {
    const state = await loadState()
    const folderId = await ensureFolder(state)
    const papersDir = join(libraryDir, 'papers')
    const pdfs = (await readdir(papersDir).catch(() => [])).filter((f) => f.toLowerCase().endsWith('.pdf')).map((f) => ({ name: `papers/${f}`, path: join(papersDir, f), mimeType: 'application/pdf' }))
    const draftFiles: Array<{ name: string; path: string; mimeType: string }> = []
    const walk = async (dir: string, prefix: string): Promise<void> => {
      for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
        if (entry.isDirectory()) await walk(join(dir, entry.name), `${prefix}${entry.name}/`)
        else draftFiles.push({ name: `drafts/${prefix}${entry.name}`, path: join(dir, entry.name), mimeType: 'application/octet-stream' })
      }
    }
    await walk(join(libraryDir, 'drafts'), '')
    const entries = [{ name: 'library.json', path: join(libraryDir, 'library.json'), mimeType: 'application/json' }, ...pdfs, ...draftFiles]
    const files = { ...state.files }
    for (const entry of entries) {
      const info = await stat(entry.path)
      const known = files[entry.name]
      if (known !== undefined && known.mtimeMs === info.mtimeMs && known.size === info.size) continue
      const id = await upload({ name: entry.name.replace(/\//g, ' - '), bytes: await readFile(entry.path), mimeType: entry.mimeType, folderId, existingId: known?.id })
      files[entry.name] = { id, mtimeMs: info.mtimeMs, size: info.size }
    }
    const next: SyncState = { folderId, lastSync: Date.now(), files }
    await mkdir(configDir, { recursive: true })
    await writeFile(statePath, JSON.stringify(next, null, 2))
    return status()
  }

  return {
    status,

    async importClient(path: string): Promise<DriveStatus> {
      const client = parseClientJson(JSON.parse(await readFile(path, 'utf8')))
      await mkdir(configDir, { recursive: true })
      await writeFile(clientPath, JSON.stringify({ installed: { client_id: client.clientId, client_secret: client.clientSecret } }), { mode: 0o600 })
      return status()
    },

    async connect(): Promise<DriveStatus> {
      const client = await loadClient()
      if (client === null) throw new Error('Add a Google OAuth client first (see docs/GOOGLE_DRIVE.md).')
      const { verifier, challenge, state } = createPkce()

      const code = await new Promise<{ code: string; redirectUri: string }>((resolve, reject) => {
        let redirectUri = ''
        const server = createServer((req, res) => {
          const result = parseCallback(req.url ?? '/', state)
          if (result.kind === 'ignore') {
            res.writeHead(404).end()
            return
          }
          const ok = result.kind === 'code'
          res.writeHead(ok ? 200 : 400, { 'content-type': 'text/html; charset=utf-8' })
          res.end(
            `<!doctype html><meta charset="utf-8"><title>Abstract</title><body style="font:15px -apple-system,system-ui,sans-serif;display:grid;place-items:center;height:90vh;color:#1d1d1f"><div style="text-align:center"><h2>${ok ? 'Abstract is connected to Google Drive' : 'Sign-in did not finish'}</h2><p style="color:#666">${ok ? 'You can close this tab and go back to Abstract.' : result.message}</p></div>`
          )
          clearTimeout(timer)
          server.close()
          if (result.kind === 'code') resolve({ code: result.code, redirectUri })
          else reject(new Error(result.message))
        })
        const timer = setTimeout(() => {
          server.close()
          reject(new Error('Sign-in timed out. Try again.'))
        }, SIGN_IN_TIMEOUT_MS)
        server.on('error', reject)
        server.listen(0, '127.0.0.1', () => {
          redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
          void shell.openExternal(buildAuthUrl({ clientId: client.clientId, redirectUri, challenge, state }))
        })
      })

      const token = await tokenRequest({
        code: code.code,
        client_id: client.clientId,
        client_secret: client.clientSecret,
        redirect_uri: code.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: verifier
      })
      if (token.refresh_token === undefined || token.id_token === undefined) throw new Error('Google did not return a long-lived login. Remove Abstract from your Google account permissions and try again.')
      await saveAuth({ email: emailFromIdToken(token.id_token), refreshToken: token.refresh_token })
      access = { token: token.access_token, expiresAt: Date.now() + token.expires_in * 1000 }
      return status()
    },

    sync(): Promise<DriveStatus> {
      syncing ??= runSync().finally(() => {
        syncing = null
      })
      return syncing
    },

    async disconnect(): Promise<DriveStatus> {
      const auth = await loadAuth()
      if (auth !== null) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(auth.refreshToken)}`, { method: 'POST' }).catch(() => undefined)
      access = null
      await rm(authPath, { force: true })
      await rm(statePath, { force: true })
      return status()
    }
  }
}
