# Pyra

Pyra is a desktop app for reading research papers. You import PDFs, highlight passages, link ideas between papers, and write LaTeX drafts that cite your library. Everything stays on your computer.

The app implements the "Marginalia — Paper Reader" Figma design. See [docs/DESIGN_MAP.md](docs/DESIGN_MAP.md) for how each of the 13 Figma screens maps to code.

![Library](docs/screens/01-library.png)

## What you can do

- **Organize papers.** Group papers into projects and tags. Filter by reading status (unread, reading, finished). Search by title, author, venue or cite key. Switch between grid and list views.
- **Manage projects.** Right-click a project, or click its **⋯** button, to rename it, change its icon and color, or move it to the trash. Drag projects to reorder them. Drag a paper card onto a project to add it there. On a project page, click the title or description to edit it, and click the icon to pick a new one.
- **Use the trash.** Moving a paper or project to the trash hides it everywhere. Open **Trash** in the sidebar to restore items, delete them forever, or empty the trash.
- **Import PDFs.** Click **Add papers**, press `⌘O`, or drop PDF files onto the window. Pyra copies each file into your library and reads the title, authors and page count from the PDF metadata.
- **Read and highlight.** The reader renders PDFs with pdf.js and a selectable text layer. Select text to open the toolbar. Pick one of five colors, or press `1` to `5`. A highlight covers only the words you drag across, even when the drag ends between lines. Pages open at **Fit** width and render at twice screen resolution or better.
- **Read in light or dark.** The sun and moon buttons in the reader switch only the paper between light and dark. The rest of the app keeps its own theme.
- **Resize the reader.** Drag the line between the PDF and the notes panel. Double-click it to reset. Pyra remembers the width.
- **Take notes.** Each paper has reading notes with headings and lists. Each highlight can have its own comment.
- **Link ideas.** Choose **Link to paper** on a selection to connect it to another paper. Linked papers show a peek card and appear in that paper's backlinks. The knowledge graph draws every link.
- **Cite while you write.** In a draft, type `@` and part of an author, title word or year, for example `@beltagy` or `@flash`. Use the arrow keys and press Enter to insert `\cite{key}`. Inside `\cite{` the same search works for each key. In the reader, **Cite in draft** adds the selected passage to a draft as a quote with its citation. Line breaks and hyphenation from the PDF are cleaned up first.
- **Write in LaTeX.** Drafts use a CodeMirror editor with a live KaTeX preview. Press `⌘E` to open the equation builder. **Export .tex** writes the project folder and a generated `references.bib`.
- **Customize.** Settings cover light, dark and system themes, eight accent colors, reading font, page tint, and highlight color labels.

| Reader with selection toolbar | LaTeX editor with live preview |
| --- | --- |
| ![Reader](docs/screens/03-selection.png) | ![Editor](docs/screens/08-editor.png) |
| Dark paper with a resized notes panel | Citing with `@` |
| ![Dark paper](docs/screens/17-paper-dark.png) | ![Cite](docs/screens/19-at-cite.png) |

## Run it

You need Node.js 20.19 or later, or 22.12 or later. The project was built with Node 24.2 and npm 11.

1. Install dependencies.

   ```bash
   npm install
   ```

2. Start the app in development mode with hot reload.

   ```bash
   npm run dev
   ```

The first launch creates a sample library with ten papers, two demo PDFs, four highlights and one thesis draft. The demo PDFs are short paraphrases written for this app. They are not the original papers.

If Electron reports a missing binary, run `node -e "require('electron')"` once. Electron 45 downloads its binary on first use.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts Electron with the Vite dev server and hot reload. |
| `npm run build` | Builds main, preload and renderer into `out/`. |
| `npm start` | Runs the built app from `out/`. |
| `npm run typecheck` | Type-checks the Node side and the browser side separately. |
| `npm test` | Runs the Vitest unit tests (30 tests). |
| `npm run test:e2e` | Builds the app and drives it with Playwright (12 end-to-end tests). |
| `npm run package` | Builds an unpacked app in `dist/` with electron-builder. |
| `npm run dist` | Builds installers (DMG on macOS, NSIS on Windows, AppImage on Linux). |

## Where your data lives

Pyra stores the library in the Electron `userData` folder:

- macOS: `~/Library/Application Support/Pyra/library/`
- Windows: `%APPDATA%\Pyra\library\`
- Linux: `~/.config/Pyra/library/`

The folder holds `library.json` (papers, highlights, notes, drafts, settings) and a `papers/` folder with the PDF files. If you connect Google Drive, it also holds the encrypted login and sync state. To use a different folder, set `PYRA_DATA_DIR` before you start the app. The end-to-end tests use this to run against a temporary library.

To reset to the sample library, quit the app and delete the `library` folder.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `⌘K` | Search papers, highlights and drafts |
| `⌘O` | Add papers |
| `⌘,` | Open settings |
| `⌘[` | Go back |
| `⌘+` and `⌘−` | Zoom the reader |
| `⌘0` | Fit the page to the reading width |
| `⌘\` | Show or hide the notes panel |
| `1` to `5` | Highlight the current selection in a color |
| `@` then Enter | Cite a paper by name in a draft |
| `⌘E` | Open the equation builder in a draft |
| `Esc` | Close a dialog |

On Windows and Linux, use `Ctrl` instead of `⌘`.

## Known limits

- **Google Drive needs your own OAuth client.** Sign-in happens in your browser and sync uploads to a "Pyra" folder. You must first create a free Google OAuth client and load it in settings. Sync is one-way upload for now. See [docs/GOOGLE_DRIVE.md](docs/GOOGLE_DRIVE.md).
- **Only PDF import works.** The design mentions EPUB, DOCX, HTML and Markdown. These formats are not implemented.
- **The LaTeX preview is an approximation.** It renders a common subset (sections, equations, citations, lists, emphasis) with KaTeX. It does not run a TeX engine, so packages, custom macros and page layout are not reproduced. Use **Export .tex** and compile with your own TeX setup for the final PDF.
- **Citation metadata is not fetched online.** Titles and authors come from the PDF's own metadata. You can edit the title in the Add papers dialog.
- **Cancelled imports leave files behind.** If you cancel the Add papers dialog, the copied PDFs stay in `papers/`.

## Learn more

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the processes, data model and storage fit together.
- [docs/DESIGN_MAP.md](docs/DESIGN_MAP.md) maps each Figma screen to its implementation and notes the differences.
- [docs/GOOGLE_DRIVE.md](docs/GOOGLE_DRIVE.md) describes what Drive sync needs before it can work.
