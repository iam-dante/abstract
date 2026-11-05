# How Pyra is built

This page explains the structure of the app and the reasons behind the main choices. Read it before you change the data model, the IPC contract or the reader.

## The stack

| Concern | Library | Why this one |
| --- | --- | --- |
| Desktop shell | Electron 45 | Cross-platform, with full Chromium for pdf.js and KaTeX. |
| Build | electron-vite 6 on Vite 8 | One config builds main, preload and renderer, with hot reload. |
| UI | React 19 and TypeScript 7 | Strict types across all three processes. |
| Styling | Tailwind CSS 4 | Design tokens live in CSS variables, so theme and accent switch at runtime. |
| State | Zustand 5 | One small store. No providers, and easy to read from outside React. |
| Validation | Zod 4 | Parses every IPC payload and the library file at the process boundary. |
| PDF rendering | pdf.js 6 (`pdfjs-dist`) | Canvas rendering plus a real text layer, so selection works. |
| PDF metadata and demo PDFs | pdf-lib | Reads title, author and page count. Generates the sample papers. |
| LaTeX editor | CodeMirror 6 through `@uiw/react-codemirror` | Fast editor with the `stex` mode and a custom completion source. |
| Math | KaTeX | Fast, synchronous rendering for the preview and the equation builder. |
| Icons | lucide-react | Matches the line icons in the design. |
| Tests | Vitest and Playwright | Unit tests for pure logic. Playwright drives the real Electron build. |

## Processes

Pyra follows Electron's security defaults. The renderer has no Node access.

```
┌──────────────────────┐   contextBridge    ┌─────────────────────┐    ipcMain.handle    ┌──────────────────────┐
│ Renderer (React)     │ ─────────────────▶ │ Preload             │ ───────────────────▶ │ Main                 │
│ src/renderer/src     │  window.pyra │ src/preload/index.ts│  Channel.* in ipc.ts │ src/main/index.ts    │
└──────────────────────┘                    └─────────────────────┘                      └──────────────────────┘
                                                                                            │ src/main/store.ts
                                                                                            ▼
                                                                              userData/library/library.json
                                                                              userData/library/papers/*.pdf
```

- `src/main/index.ts` creates the window with `contextIsolation: true`, `sandbox: true` and `nodeIntegration: false`. It registers one handler per channel in `src/shared/ipc.ts`. External links open in the system browser. All other new windows are denied.
- `src/preload/index.ts` exposes a typed `PyraApi` object as `window.pyra`. The preload builds as CommonJS (`out/preload/index.cjs`) because sandboxed preloads cannot load ES modules.
- `src/renderer/index.html` sets a Content Security Policy that allows only local scripts and `blob:` workers for pdf.js.

## The data shape

All persistent state is one `Library` document, defined with Zod in `src/shared/schema.ts`.

```
Library
├── projects[]    Project   { id, name, description, color }
├── tags[]        Tag       { id, name, color }
├── papers[]      Paper     { id, title, authors[], venue, year, citeKey, status, progress,
│                             projectIds[], tagIds[], pdfFile | null, notes, ... }
├── highlights[]  Highlight { id, paperId, page, rects[], text, color, comment, links: PaperId[] }
├── drafts[]      Draft     { id, title, template, projectId | null, files: DraftFile[] }
└── settings      Settings  { theme, accent, readingFont, pageTint, highlightLabels,
                              storage: { kind: 'local' } | { kind: 'drive', ... } }
```

Some decisions in this shape:

- **IDs are branded types.** `PaperId`, `HighlightId` and the others are Zod brands. You cannot pass a `TagId` where a `PaperId` is expected. New IDs come from the `new*Id` helpers in `src/shared/library.ts`.
- **Highlights store geometry as page fractions.** Each rect is `{ x, y, w, h }` from 0 to 1, relative to the page. A highlight stays aligned at any zoom level and on any screen density.
- **Links live on highlights.** A link records which passage connects to which paper. Backlinks are derived with `backlinksTo` and are not stored, so they cannot drift.
- **Storage is a discriminated union.** Drive-only fields exist only when `kind` is `'drive'`.
- **Trash is a timestamp.** Papers and projects carry `trashedAt`. Queries skip trashed records, and the Trash view lists them. **Delete forever** removes the record and its PDF file.
- **New fields have defaults.** `icon`, `trashedAt`, `paperTheme` and `readerPanelWidth` use Zod defaults, so libraries saved by older versions still load.

## Persistence

`src/main/store.ts` owns the files on disk.

- **Load.** If `library.json` is missing, the store builds the sample library from `src/main/seed.ts` and writes it. Otherwise it parses the file with `Library.parse`. A corrupt file fails loudly. The renderer then shows the error and does not overwrite the file.
- **Save.** The renderer sends the whole document after a 350 ms debounce (`src/renderer/src/state/store.ts`). The main process validates it, writes to a temporary file, and renames it over `library.json`. Writes are queued, so two saves cannot interleave.
- **PDF access.** The renderer asks for a PDF by file name only. `readPdf` rejects any name that is not a plain `*.pdf` file inside `papers/`, so a compromised renderer cannot read arbitrary files.
- **Export.** `drafts:export` writes each draft file under the chosen folder and refuses paths that would escape it.
- **Google Drive.** `src/main/google.ts` runs the browser sign-in (loopback redirect with PKCE), stores the refresh token encrypted with `safeStorage`, and uploads changed files. The renderer starts a sync 15 seconds after a save when Drive is connected. See `docs/GOOGLE_DRIVE.md`.

## The reader

`src/renderer/src/components/PdfViewer.tsx` renders one `PdfPage` per page.

1. All page sizes are read up front, so the scroll height is correct before any page renders.
2. Pages render when they come within 1200 px of the viewport. An `IntersectionObserver` triggers this.
3. Each page draws a canvas at device pixel ratio, then builds a pdf.js `TextLayer` on top. The text layer is transparent but selectable.
4. Highlights sit between the canvas and the text layer. They ignore pointer events, so text stays selectable through them.
5. On mouse up, the viewer reads the DOM selection. `normalizeRects` in `src/renderer/src/lib/rects.ts` converts the selection rectangles to page fractions and merges spans on the same line.
6. A click with no selection hit-tests the stored highlight rects. A hit opens the highlight popover.

Pyra does not rely on Chromium's native drag selection inside PDFs. Over pdf.js text layers it is unreliable: a drag into the gap between lines jumps to the end of the paragraph, and on some lines the selection never anchors at all. `src/renderer/src/lib/textSelection.ts` takes over instead. On mouse down it finds the character under the pointer with `caretPositionFromPoint`, then on every move it sets the selection from that character to the character under the pointer. A character counts only if its line is under the pointer, so gaps keep the last valid end. Double-click and shift-click still use the native behaviour. `textRects` then measures only the text nodes inside the range.

Pages render at true size: zoom 100% equals 96/72 CSS pixels per PDF point, the same as browsers and Preview. The canvas is drawn at no less than twice the CSS size, capped at 32 megapixels per page, so text stays sharp on any screen. The reader opens at **Fit** width, which follows the reading area as you resize the notes panel.

Highlight colours and blending follow the paper's light or dark setting, not the app theme. On light paper they multiply onto the page; on dark paper they use a screen blend.

Reading progress updates when you scroll. A paper becomes **Finished** at 98 % scrolled.

## The LaTeX preview

`src/renderer/src/lib/latex.ts` turns a draft into HTML without a TeX engine.

1. It resolves `\input` and `\include` against the draft's files, up to eight levels deep.
2. It takes the body between `\begin{document}` and `\end{document}`, and reads `\title` and `\author` from the preamble.
3. It numbers headings and equations in one pass in document order. Equation numbers therefore follow the chapter, for example `(2.1)`.
4. It renders math with KaTeX, numbers `\cite` keys by first use, and flags keys that are not in the library.
5. It escapes all remaining text before it adds markup.

`src/shared/bibtex.ts` builds `references.bib` on export from the keys the draft actually cites.

## Tests

| Suite | Location | What it proves |
| --- | --- | --- |
| Library logic | `src/shared/library.test.ts` | Cite key generation, filtering, search, sorting and counts. |
| BibTeX | `src/shared/bibtex.test.ts` | Cited key extraction, entry format and escaping. |
| LaTeX preview | `src/renderer/src/lib/latex.test.ts` | Numbering, `\input` resolution, citation order and HTML escaping. |
| Selection geometry | `src/renderer/src/lib/rects.test.ts` | Normalizing and merging selection rectangles, and hit-testing. |
| Notes | `src/renderer/src/lib/notes.test.ts` | Parsing headings, paragraphs and lists. |
| Cite search | `src/renderer/src/lib/citeSearch.test.ts` | Ranking papers by author, title word and year. |
| Google sign-in | `src/main/googleAuth.test.ts` | Client file parsing, PKCE, consent URL, callback state check, email claim. |
| End to end | `e2e/app.spec.ts`, `e2e/feedback.spec.ts` | Launch the built app against a temporary library and walk the main flows, including project editing, trash, partial highlights, paper theme, panel resizing and citing. |

The end-to-end suite checks real behavior. A highlight made by dragging the mouse must appear in `library.json`. A linked paper must show in the peek card. An inserted equation must appear in the preview with the next number. The suite saves screenshots to `test-results/screens/`.

## Project layout

```
src/
  main/        Electron main process: window, IPC handlers, storage, seed data, demo PDF generator
  preload/     contextBridge API and its global type
  shared/      Zod schema, IPC contract, library and BibTeX logic (used by both sides)
  renderer/
    index.html
    src/
      App.tsx         Routing, dialogs, global shortcuts, toasts
      state/store.ts  Zustand store: library, route, dialogs, debounced save
      views/          Library, Reader, Draft, New draft, All highlights, Knowledge graph
      components/     Sidebar, PdfViewer, NotesPanel, dialogs, palettes, UI primitives
      lib/            pdf.js loader, LaTeX preview, templates, colors, theme, geometry
e2e/           Playwright tests for the built app
docs/          This documentation and verified screenshots
```
