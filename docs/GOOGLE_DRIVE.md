# Google sign-in and Drive sync

Abstract signs you in to Google in your normal web browser, then keeps a copy of your library in a "Abstract" folder in Google Drive. This page explains how the sign-in works and what you set up once to turn it on.

## How sign-in works

Abstract uses the flow Google recommends for desktop apps: OAuth 2.0 with a loopback redirect and PKCE.

1. You click **Sign in with Google** in **Settings → Storage & sync**.
2. Abstract starts a one-time listener on `127.0.0.1` on a random port.
3. Abstract opens Google's consent page in your default browser. If you are already signed in to Google there, you only click **Allow**.
4. Google redirects the browser back to the listener with a one-time code. The browser tab shows "Abstract is connected to Google Drive".
5. Abstract exchanges the code for tokens. It proves the request is its own with the PKCE verifier and checks the `state` value.
6. Abstract encrypts the refresh token with Electron `safeStorage`, which uses the macOS Keychain, Windows DPAPI or the Linux secret store. It writes the result to `google-auth.bin` in the library folder.

Abstract never sees your Google password. It asks only for the `drive.file` scope, so it can see only the files it creates. It cannot read the rest of your Drive.

The code is in `src/main/googleAuth.ts` (URL, PKCE and callback parsing, with unit tests) and `src/main/google.ts` (listener, token exchange, encrypted storage and sync).

## One-time setup: create a Google OAuth client

Google requires every app that uses its sign-in to have an OAuth client. You create it once in your own Google Cloud project. It is free.

1. Open the [Google Cloud console](https://console.cloud.google.com/) and create a project, for example "Abstract".
2. Go to **APIs & Services → Library**. Search for **Google Drive API** and click **Enable**.
3. Go to **APIs & Services → OAuth consent screen** (called **Google Auth Platform** in newer consoles).
   - Choose **External** as the user type.
   - Enter an app name ("Abstract") and your email as the support and developer contact.
   - Under **Data access** or **Scopes**, add `.../auth/drive.file`, `openid` and `email`.
   - Under **Audience** or **Test users**, add the Google accounts that will sign in.
4. Go to **APIs & Services → Credentials → Create credentials → OAuth client ID**.
   - Choose **Desktop app** as the application type.
   - Click **Create**, then **Download JSON**.
5. In Abstract, open **Settings → Storage & sync → This computer + Google Drive**. Click **Choose client file…** and pick the JSON file you downloaded.
6. Click **Sign in with Google** and finish in the browser.

Abstract copies the client into `google-client.json` in your library folder. You can instead set two environment variables before you start the app:

```bash
export ABSTRACT_GOOGLE_CLIENT_ID="1234-abc.apps.googleusercontent.com"
export ABSTRACT_GOOGLE_CLIENT_SECRET="GOCSPX-..."
```

Google treats the client secret of a desktop app as not truly secret, because it ships inside the app. PKCE is what protects the sign-in.

### Testing mode and publishing

While the consent screen is in **Testing**, only the test users you added can sign in. Google also expires their refresh tokens after 7 days, so they must sign in again weekly. To let anyone sign in without that limit, click **Publish app** on the consent screen. The `drive.file` scope is not a restricted scope, so Google's full security review is not needed. Google may still ask you to verify the app name and logo.

## What syncs

| Item | Synced | Where in Drive |
| --- | --- | --- |
| `library.json` (papers, highlights, notes, drafts, settings) | Yes | `My Drive / Abstract / library.json` |
| PDFs in `papers/` | Yes, only new or changed files | `My Drive / Abstract / papers - <file>.pdf` |
| `google-auth.bin`, `google-client.json`, `google-sync.json` | No | Stays on this computer |

Sync runs about 15 seconds after you stop editing, and when you click **Sync now**. Abstract compares each file's size and modification time with the last upload and skips unchanged files.

## Limits of this version

- **Sync is one-way.** This computer uploads to Drive. Abstract does not yet download a library from Drive onto a second computer, and it does not merge edits made on two machines.
- **It was not tested against a live Google account.** Unit tests cover the URL, PKCE, state check and token parsing. The full browser round trip needs a real OAuth client, which this repository does not include. Try it with your own client by following the steps above.
- **Disconnect revokes the token.** **Disconnect** asks Google to revoke the refresh token and deletes the local login. Files already in Drive stay there.
