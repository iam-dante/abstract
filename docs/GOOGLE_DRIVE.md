# Google Drive sync status

Google Drive sync is designed but not connected. The settings screen and the connect dialog are in place. **Sign in with Google** is disabled because the app has no OAuth client.

## Why it is not connected

Drive access requires a Google Cloud project with an OAuth client ID. That client belongs to whoever ships the app, and Google must verify it before the public can use it. A client ID cannot be bundled in this repository on your behalf.

## What a working version needs

1. **An OAuth client.** Create a Google Cloud project, enable the Drive API, and create a **Desktop app** OAuth client. Request only the `https://www.googleapis.com/auth/drive.file` scope. This scope lets the app see only files it created.
2. **Sign-in in the main process.** Use the loopback flow with PKCE. Start a one-time HTTP listener on `127.0.0.1`, open the consent page with `shell.openExternal`, and exchange the code for tokens. Do not run the sign-in inside the app window.
3. **Token storage.** Encrypt the refresh token with Electron `safeStorage` and keep it outside `library.json`.
4. **A sync engine.** Upload `library.json` and the files in `papers/` to the chosen Drive folder. Store each file's Drive ID and checksum. Upload only changed files. Resolve conflicts on `library.json` by merging per record with `updatedAt` timestamps.
5. **Wiring.** Add IPC channels such as `drive:connect`, `drive:syncNow` and `drive:disconnect` to `src/shared/ipc.ts`. Set `settings.storage` to `{ kind: 'drive', account, folder }` after a successful connect. The sidebar footer already shows the Drive state when `kind` is `'drive'`.

Until this work is done, the library lives only on your computer. To back it up, copy the folder described in the README under "Where your data lives".
