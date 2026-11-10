# How Abstract is built

This page explains the structure of the app and the reasons behind the main choices. Read it before you change the data model, the IPC contract or the reader.

## The stack

| Concern | Library | Why this one |
| --- | --- | --- |
| Desktop shell | Electron 45 | Cross-platform, with full Chromium for pdf.js and KaTeX. |
| Build | electron-vite 6 on Vite 8 | One config builds main, preload and renderer, with hot reload. |
| UI | React 19 and TypeScript 7 | Strict types across all three processes. |
| Styling | Tailwind CSS 4 | Design tokens live in CSS variables, so theme and accent switch at runtime. See `docs/DESIGN.md`. |
| Fonts | Inter (`@fontsource-variable/inter`) | Bundled variable font, so the app looks the same on every computer and works offline. |
| Backups | fflate | Small, dependency-free zip library. Streams the archive so a large library is never held in memory at once. |
| State | Zustand 5 | One small store. No providers, and easy to read from outside React. |
| Validation | Zod 4 | Parses every IPC payload and the library file at the process boundary. |
| PDF rendering | pdf.js 6 (`pdfjs-dist`) | Canvas rendering plus a real text layer, so selection works. |
| PDF metadata and demo PDFs | pdf-lib | Reads title, author and page count. Generates the sample papers. |
| LaTeX editor | CodeMirror 6 through `@uiw/react-codemirror` | Fast editor with the `stex` mode and a custom completion source. |
| Math | KaTeX | Fast, synchronous rendering for the preview and the equation builder. Its Computer Modern fonts set the preview's text. |
| Source to PDF mapping | SyncTeX (written by Tectonic or latexmk) | The same data Overleaf uses to jump between the editor and the PDF. |
| Icons | lucide-react | Thin line icons that fit the quiet visual style. |
| Tests | Vitest and Playwright | Unit tests for pure logic. Playwright drives the real Electron build. |

## Processes

Abstract follows Electron's security defaults. The renderer has no Node access.

```
┌──────────────────────┐   contextBridge    ┌─────────────────────┐    ipcMain.handle    ┌──────────────────────┐
│ Renderer (React)     │ ─────────────────▶ │ Preload             │ ───────────────────▶ │ Main                 │
│ src/renderer/src     │  window.abstractApp │ src/preload/index.ts│  Channel.* in ipc.ts │ src/main/index.ts    │
└──────────────────────┘                    └─────────────────────┘                      └──────────────────────┘
                                                                                            │ src/main/store.ts
                                                                                            ▼
                                                                              Documents/Abstract/library.json
                                                                              Documents/Abstract/papers/*.pdf
                                                                              Documents/Abstract/drafts/<id>/…
```

- `src/main/index.ts` creates the window with `contextIsolation: true`, `sandbox: true` and `nodeIntegration: false`. It registers one handler per channel in `src/shared/ipc.ts`. External links open in the system browser. All other new windows are denied.
- `src/preload/index.ts` exposes a typed `AbstractApi` object as `window.abstractApp`. The preload builds as CommonJS (`out/preload/index.cjs`) because sandboxed preloads cannot load ES modules.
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
- **Trash is a timestamp.** Papers, projects and drafts carry `trashedAt`. Queries skip trashed records (`livePapers`, `liveProjects`, `liveDrafts`), and the Trash view lists them. **Delete forever** removes the record and its files: a paper's PDF, or a draft's `drafts/<id>/` folder and `builds/<id>/` compile cache (through the `drafts:deleteFiles` channel).
- **Tags are matched by name.** `addTag` in the renderer store returns the existing tag when the name matches in any case, so tagging from the reader never creates duplicates.
- **New fields have defaults.** `icon`, `trashedAt`, `paperTheme` and `readerPanelWidth` use Zod defaults, so libraries saved by older versions still load.

## Persistence

`src/main/store.ts` owns the files on disk.

- **Load.** If `library.json` is missing, the store builds the sample library from `src/main/seed.ts` and writes it. The seed downloads the real "Attention Is All You Need" from arXiv (`src/main/realPaper.ts`, 15 second timeout, checked for a `%PDF-` header). It places each sample highlight by searching the PDF's text layer with pdf.js for an exact quote, ignoring whitespace and punctuation, and turns the matched text items into one rectangle per line. If the download fails, or `ABSTRACT_SEED_PDF=sample` is set, it falls back to the paraphrase generated by `src/main/samplePdf.ts`. Otherwise it parses the file with `Library.parse`. A corrupt file fails loudly. The renderer then shows the error and does not overwrite the file.
- **Save.** The renderer sends the whole document after a 350 ms debounce (`src/renderer/src/state/store.ts`). The main process validates it, writes to a temporary file, and renames it over `library.json`. Writes are queued, so two saves cannot interleave. If the window closes during the debounce, a `beforeunload` handler sends the pending save at once.
- **Backup and restore.** `src/main/backup.ts` packs `library.json`, `papers/` and `drafts/` into one zip with an `abstract-backup.json` manifest (format version, date, counts). It skips `builds/` (a cache) and the Google login (encrypted with this computer's keychain). Restore unpacks into a staging folder next to the library, validates `library.json` with `Library.parse`, then moves the current library aside to `Abstract (before restore …)` and renames the staging folder into place. Only `library.json`, `papers/**` and `drafts/**` may come out of a zip; any path with `..` or a backslash is skipped. Before a restore, the renderer flushes and then suspends saving, and it reloads the window afterwards, so no stale save can overwrite the restored library.
- **Restore on first start.** Before the window opens, `restoreDroppedBackup` looks in the library folder. If there is no `library.json` but there is a backup zip, the newest backup is restored, and the renderer shows a short "Welcome back" message.
- **PDF access.** The renderer asks for a PDF by file name only. `readPdf` rejects any name that is not a plain `*.pdf` file inside `papers/`, so a compromised renderer cannot read arbitrary files.
- **Export.** `drafts:export` writes each draft file under the chosen folder and refuses paths that would escape it.
- **Google Drive.** `src/main/google.ts` runs the browser sign-in (loopback redirect with PKCE), stores the refresh token encrypted with `safeStorage`, and uploads changed files. The renderer starts a sync 15 seconds after a save when Drive is connected. See `docs/GOOGLE_DRIVE.md`.

## The reader

`src/renderer/src/components/PdfViewer.tsx` renders one `PdfPage` per page.

Highlight quotes beside the paper use the paper's own typeface. `lib/paperFont.ts` counts which font sets most of the text on page 2, reads its real name (the reader opens PDFs with pdf.js's `fontExtraProperties` so names are available), and maps it to a CSS font stack. The result is set as `--paper-font` on the reader and used by the `.paper-quote` class. Quotes shown outside the reader use Times.

1. All page sizes are read up front, so the scroll height is correct before any page renders.
2. Pages render when they come within 1200 px of the viewport. An `IntersectionObserver` triggers this.
3. Each page draws a canvas at device pixel ratio, then builds a pdf.js `TextLayer` on top. The text layer is transparent but selectable.
4. Highlights sit between the canvas and the text layer. They ignore pointer events, so text stays selectable through them.
5. On mouse up, the viewer reads the DOM selection. `normalizeRects` in `src/renderer/src/lib/rects.ts` converts the selection rectangles to page fractions and merges spans on the same line.
6. A click with no selection hit-tests the stored highlight rects. A hit opens the highlight popover.

Abstract does not rely on Chromium's native drag selection inside PDFs. Over pdf.js text layers it is unreliable: a drag into the gap between lines jumps to the end of the paragraph, and on some lines the selection never anchors at all. `src/renderer/src/lib/textSelection.ts` takes over instead. On mouse down it finds the character under the pointer with `caretPositionFromPoint`, then on every move it sets the selection from that character to the character under the pointer. A character counts only if its line is under the pointer, so gaps keep the last valid end. Double-click and shift-click still use the native behaviour. `textRects` then measures only the text nodes inside the range.

Pages render at true size: zoom 100% equals 96/72 CSS pixels per PDF point, the same as browsers and Preview. The canvas is drawn at no less than twice the CSS size, capped at 32 megapixels per page, so text stays sharp on any screen. The reader opens at **Fit** width, which follows the reading area as you resize the notes panel.

Highlight colours and blending follow the paper's light or dark setting, not the app theme. On light paper they multiply onto the page; on dark paper they use a screen blend.

Reading progress updates when you scroll. A paper becomes **Finished** at 98 % scrolled.

## Writing and compiling

The writing view (`src/renderer/src/views/DraftView.tsx`) has an editor, a live preview laid out on pages, a compiled PDF, a Problems list and a Guide. Overleaf's [public dependencies](https://github.com/overleaf/overleaf/blob/main/package.json) include CodeMirror 6 and PDF.js. Its [source navigation](https://docs.overleaf.com/navigating-in-the-editor/working-with-the-pdf-viewer/moving-between-the-editor-and-pdf) uses SyncTeX. Abstract uses these same tools with a local compiler.

Overleaf [compiles through latexmk](https://docs.overleaf.com/managing-projects-and-files/the-latexmkrc-file), with [TeX Live and a choice of compilers](https://docs.overleaf.com/getting-started/recompiling-your-project/selecting-a-tex-live-version-and-latex-compiler). Abstract supports local Tectonic or latexmk. It does not bundle Overleaf's servers, compiler selection, or its TeX Live installations. Existing dependencies cover the editor and viewer, so this workflow needs no additional npm package.

### Live preview

`src/renderer/src/lib/latex.ts` turns a draft into HTML without a TeX engine, so it can run on every keystroke.

1. It resolves `\input` and `\include` against the draft's files, up to eight levels deep. `./` paths work, and `\include` starts and ends on a new page, as in LaTeX.
2. It protects verbatim blocks, then numbers headings, equations, figures, tables and theorems in a single pass in document order. Equation and figure numbers therefore follow the chapter, for example `(2.1)`. Each row of `align` and `gather` gets its own number unless it has `\nonumber`, and `\tag` sets a number by hand. After `\appendix`, sections are lettered.
3. A `\label` names the most recent numbered item, as `\refstepcounter` does. `\section{Intro}\label{sec:intro}` therefore works.
4. Commands are parsed with a brace-matching reader (`readGroup`, `replaceCommand`), so nested arguments such as `\textbf{a \emph{b}}` work. Citations accept natbib (`\citep`, `\citet`, `\citeauthor`) and biblatex (`\autocite`, `\textcite`) forms with their notes.
5. It renders twice. The first pass collects `\label` values, and the second resolves `\ref` and `\eqref`, so references written before their label still work.
6. With `sourceMap`, `markLines` puts a mark at the start of every top-level source line (outside braces, math, tables and verbatim). Marks come out as empty `<span class="src-mark" data-src>` elements, and `marks[id]` gives the file and line.
7. `pageSetup` reads the paper size, font size, `twocolumn` and the `geometry` package from the preamble, and computes the text block the way `size10.clo`, `size11.clo` and `size12.clo` do.
8. `\includegraphics` paths become `abstract-asset://<draft>/<path>` URLs. The main process serves them from the draft folder through a privileged custom protocol that refuses paths outside that folder.
9. Everything not produced by Abstract is escaped before it reaches the page.

### Pages

`src/renderer/src/components/PagedPreview.tsx` lays the HTML out on real pages. The document flows through CSS columns that are exactly as wide and tall as the text block, one column per page (two for `twocolumn`). The browser breaks paragraphs, keeps headings with the next line, and moves to a new column at `\newpage`. Each page is a sheet of the real paper size that shows its slice of the flow through a clipped window, with the page number in the footer. Only sheets near the viewport are filled in.

`usePageLayout` measures the same flow off-screen and reports the page count and the page of every source mark. The preview uses KaTeX's Computer Modern fonts and estimates the paper's geometry. Browser layout does not reproduce TeX's line breaking, floats, or package behavior, so these boundaries are labelled as estimates. "PDF from live preview" prints these sheets at the document's paper size.

### Real compile

`src/main/latex.ts` finds an engine in `PATH` and in common install locations (Homebrew, Cargo, `/Library/TeX/texbin`). It prefers Tectonic and falls back to `latexmk`. For each compile it:

1. Writes the draft's text files, a generated `references.bib` and the draft's images into `builds/<draft>/src`.
2. Runs the engine with SyncTeX on (`--synctex` or `-synctex=1`) and a 3-minute limit. Only one compile runs per draft. A newer request replaces any queued one.
3. Returns the PDF bytes and the parsed SyncTeX data, or the issues. `src/shared/compile.ts` parses Tectonic and `latexmk` output into `{ file, line, message, hint }`. A table of common TeX errors maps each to a plain-English hint.

The service checks the process exit status and the full TeX log before accepting a PDF. A partial PDF from a failed compile is not a successful result. Missing assets fail the request rather than disappearing from the build. Every queued request settles even if preparing its files fails.

The renderer records the files, assets, and generated bibliography submitted with each compile. Edits mark the previous PDF as out of date and disable its source mappings until a matching PDF is available. Auto compile waits two seconds after the last change to any of those inputs. Request numbers prevent an older compile response from replacing a newer response.

The renderer shows the PDF with pdf.js (`src/renderer/src/components/PdfPreview.tsx`). Each page renders off-screen and swaps in when done, so a recompile does not flash or lose your scroll position. Both viewers have a page box, zoom and fit-to-width.

### Moving between source and output

`src/shared/synctex.ts` parses the `.synctex.gz` file into records of page, file, line and position in PDF points. Page-level boxes are skipped, because they carry the line where TeX shipped the page out.

| Action | Live preview | Compiled PDF |
| --- | --- | --- |
| Double-click the output | The nearest source mark before the clicked text | `sourceAt`: the record nearest the click |
| Show cursor position (target button) | The mark for the cursor's line, flashed | `pdfSpotFor`: the first record at or after the line |
| Page dividers in the editor | First mark on each page | `pageStarts`: lowest new line on each page |

The editor draws a "Page N" divider above the line where each page begins (`pageBreakField` in `latexEditor.ts`). Included files retain the paper's page numbers. The dividers use SyncTeX on the PDF tab when its source matches the editor. Otherwise, they use the estimated live layout. The status bar under the editor shows the cursor's line, column, page, and the origin of the boundaries. The page-number input preserves text while focused so scroll events cannot replace a number being typed.

### Editor help

`src/renderer/src/lib/latexEditor.ts` adds CodeMirror extensions:

- **Completion.** Commands as snippets, environments that insert their `\end`, `\ref{` labels, `\includegraphics{` images, and `@` or `\cite{` paper search (any natbib or biblatex cite command).
- **Closing environments.** Enter after `\begin{name}` adds `\end{name}`, with an `\item` for lists. Only brackets close themselves; LaTeX quotes are left alone.
- **Lint.** `findProblems` checks braces (ignoring verbatim blocks), `\begin` and `\end` pairs, cite keys (including `\bibitem` keys), labels and image paths. Compiler errors for the open file appear as diagnostics on their lines.
- **Spelling.** Chromium's spell checker runs on prose only. Commands, keys, paths, math and comments are marked `spellcheck="false"`. Right-click a word for suggestions.
- **Keys.** `⌘B`, `⌘I`, `⌘/`, `⌘E`, and `⌘S` or `⌘Enter` to compile. Compile automatically is in the Compile menu.
- **Page breaks.** The toolbar inserts `\newpage`. Completion and the Guide also offer `\clearpage` for placing pending floats before a new page. In a two-column document, TeX's `\newpage` advances to the next column.
- **Packages.** `latexPackages.ts` checks inserted snippets for commands that require `booktabs`, `hyperref`, `graphicx`, `amsmath`, or `amssymb`. It adds missing declarations before the main document's body and preserves existing package options. Comments do not count as loaded packages. Inserts in an included file update the main file's preamble.
- **Bibliography.** Generated BibTeX and editor completion share the citation-command pattern in `src/shared/bibtex.ts`. It accepts natbib's two optional notes and biblatex commands. `\nocite{*}` exports every library entry.

Images live in `drafts/<draft>/figures/` in the library folder. The draft record lists them in `assets`, and export and Drive sync include them.

## Tests

| Suite | Location | What it proves |
| --- | --- | --- |
| Library logic | `src/shared/library.test.ts` | Cite key generation, filtering, search, sorting and counts. |
| BibTeX | `src/shared/bibtex.test.ts` | Cited key extraction, entry format and escaping. |
| LaTeX preview | `src/renderer/src/lib/latex.test.ts` | Numbering, labels, align rows, appendix, citations, `\input` and `\include`, source marks, page geometry and HTML escaping. |
| SyncTeX | `src/shared/synctex.test.ts` | Parsing, PDF to source, source to PDF and page starts. |
| Compile output | `src/shared/compile.test.ts` | Parsing real Tectonic and latexmk output, hints, de-duplication. |
| Compile service | `src/main/latex.test.ts` | Exit failures with partial PDFs, TeX log errors, missing assets, and queued preparation failures. Uses a fixture compiler process. |
| Snippet packages | `src/renderer/src/lib/latexPackages.test.ts` | Required packages, existing options, comment handling, and partial sources. |
| Editor problems | `src/renderer/src/lib/latexEditor.test.ts` | Braces, environments, unknown keys, labels and images, positions after comments, verbatim, closing environments. |
| Selection geometry | `src/renderer/src/lib/rects.test.ts` | Normalizing and merging selection rectangles, and hit-testing. |
| Notes | `src/renderer/src/lib/notes.test.ts` | Parsing headings, paragraphs and lists, and tidying whitespace when a note loses focus. |
| Cite search | `src/renderer/src/lib/citeSearch.test.ts` | Ranking papers by author, title word and year. |
| Google sign-in | `src/main/googleAuth.test.ts` | Client file parsing, PKCE, consent URL, callback state check, email claim. |
| Library folder | `src/main/dataDir.test.ts` | Fresh installs, reinstalls, and moving a library from older locations. |
| Paper font | `src/renderer/src/lib/paperFont.test.ts` | Mapping PDF font names (Times, Computer Modern, Palatino, Helvetica…) to CSS fonts, and the Times fallback. |
| Passage finder | `src/main/realPaper.test.ts` | Finding a quote across line breaks and mid-line, with rectangles that match where the text was drawn. |
| Backups | `src/main/backup.test.ts` | Round trip, moving the old library aside, rejecting other zips and damaged libraries, blocking paths that escape the folder, and restore on first start. |
| End to end | `e2e/app.spec.ts`, `e2e/feedback.spec.ts`, `e2e/writing.spec.ts`, `e2e/latex-workflow.spec.ts` | Launch the built app against a temporary library. Cover the reader and library, citations, images, editor help, real PDF compiles, three-page papers, automatic page overflow, included files, stale PDF mappings, image-only recompiles, and packages for inserted tables and links. |

The end-to-end suite checks real behavior. A highlight made by dragging the mouse must appear in `library.json`. A linked paper must show in the peek card. An inserted equation must appear in the preview with the next number. The suite saves screenshots to `test-results/screens/`. The README and docs images come from `e2e/screens.spec.ts`, which runs only through `npm run screens` and writes to `docs/screens/`.

## Project layout

```
src/
  main/        Electron main process: window, IPC handlers, storage, backups, seed data, real-paper download and demo PDF generator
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
