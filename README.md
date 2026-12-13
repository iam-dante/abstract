# Abstract

Abstract is a desktop app for reading and writing research. You import PDFs, highlight passages, link ideas between papers, and write LaTeX drafts that cite your library. Everything stays on your computer, and one backup file carries all of it to a new one.

![Library](docs/screens/01-library.png)

## What you can do

- **Organize papers.** Group papers into projects and tags. Filter by reading status (unread, reading, finished). Search by title, author, venue or cite key. Switch between grid and list views.
- **Manage projects.** Right-click a project, or click its **⋯** button, to rename it, change its icon and color, or move it to the trash. Drag projects to reorder them. Drag a paper card onto a project to add it there. On a project page, click the title or description to edit it, and click the icon to pick a new one.
- **Use the trash.** Moving a paper, project or draft to the trash hides it everywhere. Open **Trash** in the sidebar to restore items, delete them forever, or empty the trash.
- **Delete drafts.** On the **Drafts** page, hover a draft and click **⋯**, or right-click it, then choose **Move to trash**. Inside a draft, click the trash button next to its title. Deleting a draft forever from the Trash also removes its images and compiled PDF from your library folder.
- **Import PDFs.** Click **Add papers**, press `⌘O`, or drop PDF files onto the window. Abstract copies each file into your library and reads the title, authors and page count from the PDF metadata.
- **Read and highlight.** The reader renders PDFs with pdf.js and a selectable text layer. Select text to open the toolbar. Pick one of five colors, or press `1` to `5`. A highlight covers only the words you drag across, even when the drag ends between lines. Pages open at **Fit** width and render at twice screen resolution or better.
- **Read in light or dark.** The sun and moon buttons in the reader switch only the paper between light and dark. The rest of the app keeps its own theme.
- **Resize the reader.** Drag the line between the PDF and the notes panel. Double-click it to reset. Abstract remembers the width.
- **Take notes.** Each paper has reading notes with headings and lists. Each highlight can have its own comment. Highlighted passages appear beside the paper in Inter, upright, in the same font and size as the rest of the panel. When you click away from a note, Abstract tidies it: spaces at the ends of lines and extra empty lines left by pressing Enter are removed.
- **Ask AI about a paper.** Open the **Ask AI** tab in the reader, click the sparkle button, or press `⌘J`. Type a question and press Enter, or click a suggested question. Abstract reads the paper's text in the background and sends it with every question, so answers cite the pages they come from. Click a page chip like **p. 4** to jump there. To ask about one passage, select it and choose **Ask AI**. Answers stream in; press **Esc** or the stop button to stop one, and click the notebook button to add an answer to your reading notes. Conversations last until you close the app.
- **Ask across a project.** Open a project and choose the **Ask AI** tab. Abstract reads every paper in the project and sends them with your question, so you can ask where papers agree, how their methods differ, or which to read first. Answers name the paper and page, like **Vaswani 2017 · p. 4**; click it to open that paper at that page. When a project is too large for the context size you chose, each question gets every paper's details and abstract plus the pages that best match the question. Papers without a PDF are sent as details only, and the header says how many.
- **Compare papers in a table.** Open a project and choose the **Compare** tab. Pick the columns to fill (Question, Method, Data, Main result, Limitations, Code), or add your own with **+ Column** and say what to pull out. Click **Fill N papers**: Abstract sends one request per paper, two at a time, and each cell shows the pages it came from. Nothing is sent until you click it. Double-click a cell to correct it; filling again keeps your corrections. Use a column's menu to edit, fill again, move or delete it, and **Export** to copy the table as Markdown or LaTeX (with `\cite` keys) or save it as CSV. Tables are saved with your library.
- **Use your own AI key.** In **Settings → AI assistant**, choose Anthropic, OpenAI, Google Gemini, OpenRouter, Ollama (models on your computer), or any other OpenAI-compatible server. Paste your API key, then pick a model from the list your account can use, or type any model id. **How much of the paper to send** trims long papers for smaller models.
- **Tag while you read.** In the reader's notes panel, click **+** next to **Tags** to add a tag. Type to find an existing tag, or type a new name and press Enter to create it. Click the **×** on a tag to remove it. New tags appear in the sidebar right away.
- **Link ideas.** Choose **Link to paper** on a selection to connect it to another paper. Linked papers show a peek card and appear in that paper's backlinks. The knowledge graph draws every link.
- **Cite while you write.** In a draft, type `@` and part of an author, title word or year, for example `@beltagy` or `@flash`. Use the arrow keys and press Enter to insert `\cite{key}`. Inside `\cite{` the same search works for each key. In the reader, **Cite in draft** adds the selected passage to a draft as a quote with its citation. Line breaks and hyphenation from the PDF are cleaned up first.
- **Write in LaTeX with two previews.** **Live preview** updates as you type and lays your paper out on real pages, using your paper size, font size, margins and column count, with page numbers. **PDF** is the exact output, compiled with a real TeX engine (Tectonic) a few seconds after you stop typing or when you press `⌘S`.
- **See where pages break while you write.** The editor shows "Page 1", "Page 2", and "Page 3" dividers, and the status bar shows the cursor's page. Click **Insert page break** in the toolbar to start a new page. Double-click the preview or the PDF to jump to the source, or click the target button to find the cursor in the output. Live-preview boundaries are estimates. The PDF uses the compiled page locations and marks itself as out of date after an edit.
- **Add images.** Click **Image** in the toolbar, drag pictures onto the editor, or paste a screenshot. Abstract copies the file into the draft's `figures/` folder and writes the `figure` code with a caption and label.
- **Get help as you type.** Type `\` for command suggestions and `\begin{` for environments that close themselves. `\ref{` suggests your labels and `\includegraphics{` suggests your images. The **Problems** tab lists mistakes in plain English, such as an unmatched brace, a missing label or an unknown command, and clicking one jumps to the line.
- **Start easily.** New users get a **Getting started** template that teaches the basics inside a real document. The **Guide** tab has a clickable cheat sheet and a citation picker. The toolbar inserts headings, lists, links, footnotes, tables (with a size picker) and equations (with the equation builder). It adds missing package declarations for these snippets, such as `booktabs` for table rules and `hyperref` for links.
- **Export.** Save the compiled PDF, a PDF of the live preview (no TeX needed), or the whole LaTeX project folder with images and a generated `references.bib`.
- **Move to a new computer.** In **Settings → Storage & backup**, click **Save backup…** to get one zip file with every paper, highlight, note, project and draft, including images. On the new computer, click **Restore from backup…**, or just put the zip in `Documents/Abstract` before you open Abstract for the first time. See [Moving to another computer](#moving-to-another-computer).
- **Customize.** Settings cover light, dark and system themes, eight accent colors, reading font, page tint, and highlight color labels.

| Reader with notes | Selecting text |
| --- | --- |
| ![Reader](docs/screens/02-reader.png) | ![Selection](docs/screens/03-selection.png) |
| LaTeX editor with live preview | Citing with `@` |
| ![Editor](docs/screens/08-editor.png) | ![Cite](docs/screens/19-at-cite.png) |
| Storage & backup | Dark mode |
| ![Backup](docs/screens/12-storage.png) | ![Dark](docs/screens/20-dark-reader.png) |
| Tagging a paper while reading | |
| ![Tags](docs/screens/06-tags.png) | |

## Design

The interface borrows from the quiet style of [Stageshow](https://benji.org/stageshow): a warm off-white canvas, Inter throughout, small corners, hairline edges, soft layered shadows, and short spring motion. Inter is bundled, so the app looks the same on every computer and works offline. [docs/DESIGN.md](docs/DESIGN.md) lists the tokens and the rules behind them.

## Run it

For the exact PDF in the writing view, install Tectonic once:

```bash
brew install tectonic
```

You need Node.js 20.19 or later, or 22.12 or later. The project was built with Node 24.2 and npm 11.

1. Install dependencies.

   ```bash
   npm install
   ```

2. Start the app in development mode with hot reload.

   ```bash
   npm run dev
   ```

The first launch creates a small starter library: the real **Attention Is All You Need** paper (downloaded from [arXiv 1706.03762](https://arxiv.org/abs/1706.03762)) with two highlights, and an example draft. To try the app with more sample data (ten papers, six highlights on real passages, links between papers and one thesis draft), start it with `ABSTRACT_SEED=demo`:

```bash
ABSTRACT_SEED=demo ABSTRACT_DATA_DIR=/tmp/abstract-demo npm run dev
```

The paper is downloaded once, when the library is first created, exactly as if you had imported it yourself. It is not bundled with the app or stored in this repository. Without an internet connection, Abstract uses a short paraphrase of the paper instead, generated on your computer. Set `ABSTRACT_SEED_PDF=sample` to always use the paraphrase. The end-to-end tests do this so they run offline. Longformer in the demo library is always a paraphrase.

If Electron reports a missing binary, run `node -e "require('electron')"` once. Electron 45 downloads its binary on first use.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts Electron with the Vite dev server and hot reload. |
| `npm run build` | Builds main, preload and renderer into `out/`. |
| `npm start` | Runs the built app from `out/`. |
| `npm run typecheck` | Type-checks the Node side and the browser side separately. |
| `npm test` | Runs the Vitest unit tests (89 tests). |
| `npm run test:e2e` | Builds the app and drives it with Playwright (37 tests). The writing tests compile real PDFs, so they need Tectonic. |
| `npm run screens` | Builds the app and retakes the screenshots in `docs/screens/` using the demo library and the real Attention paper. Needs the internet. |
| `npm run package` | Builds an unpacked app in `dist/` with electron-builder. |
| `npm run dist` | Builds installers (DMG on macOS, NSIS on Windows, AppImage on Linux). |

## Where your data lives

Abstract stores the library in a folder in your Documents:

- macOS and Linux: `~/Documents/Abstract/`
- Windows: `%USERPROFILE%\Documents\Abstract\`

It works like a small local database. Every change is saved there automatically, a moment after you make it.

| Path | What it holds |
| --- | --- |
| `library.json` | Projects, tags, papers, highlights, notes, links, drafts and settings |
| `papers/` | A copy of every PDF you add |
| `drafts/` | Images and other files used by your drafts |
| `builds/` | Compiled PDFs. A cache that is rebuilt when needed |
| `google-*.json`, `google-auth.bin` | Google Drive settings and the encrypted login, if you connect Drive |

AI API keys are not in this folder. They are encrypted with the system keychain and kept in the app's own support folder (`~/Library/Application Support/Abstract/ai-keys.json` on macOS), so backups and Google Drive never contain them. (When `ABSTRACT_DATA_DIR` is set, as in the tests, keys go in a hidden `.ai-keys.json` inside that folder instead, which backups also skip.) When you ask the AI assistant a question, the paper's text and your question are sent to the provider you chose; nothing is sent before you ask. A key is only ever sent to its own provider. A key for **Other** is tied to the server address you saved it with, so changing the address means pasting the key again. Keys are only sent over https (or to a server on this computer), and requests never follow redirects.

The folder is outside the app's own support folder, so deleting or reinstalling the app does not touch it. When you install Abstract again, it opens the same library. Older versions kept the library in the Electron `userData` folder (`~/Library/Application Support/Abstract/library/` on macOS). On first start, Abstract moves that library to the new folder.

To use a different folder, set `ABSTRACT_DATA_DIR` before you start the app. The end-to-end tests use this to run against a temporary library. To reset to a fresh library, quit the app and delete the `Abstract` folder in Documents.

## Moving to another computer

1. On the old computer, open **Settings → Storage & backup** and click **Save backup…**. Abstract saves one file, for example `Abstract backup 2026-11-10.zip`.
2. Copy the zip to the new computer with a USB drive, AirDrop, or any cloud folder.
3. On the new computer, install Abstract. Then do one of these:
   - **Before the first start:** create the folder `Documents/Abstract` and put the zip inside. Open Abstract. It finds the backup, restores it, and says "Welcome back".
   - **After the app is already running:** open **Settings → Storage & backup**, click **Restore from backup…**, and choose the zip. Abstract shows what the backup holds before it replaces anything.

A restore never deletes your current library. It is moved to a folder named `Abstract (before restore <date>)` next to the library folder, so you can go back by hand.

What a backup leaves out:

- **Compiled PDFs** in `builds/`. Abstract compiles them again when you open a draft.
- **The Google Drive login.** It is encrypted with the old computer's keychain and cannot be read anywhere else. Connect Drive again on the new computer.
- **AI API keys.** Like the Drive login, they are encrypted with the old computer's keychain. Paste them again in **Settings → AI assistant**.

A backup is an ordinary zip file. You can open it to check its contents. The `abstract-backup.json` file inside records when it was made and how many papers, highlights, projects and drafts it holds.

Copying the whole `Documents/Abstract` folder to the new computer also works.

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
| `⌘J` | Ask AI about the open paper |
| `1` to `5` | Highlight the current selection in a color |
| `@` then Enter | Cite a paper by name in a draft |
| `⌘S` or `⌘Enter` | Compile the draft to PDF |
| `⌘B`, `⌘I` | Bold or italic in a draft |
| `⌘/` | Comment or uncomment lines |
| `⌘E` | Open the equation builder in a draft |
| `Esc` | Close a dialog |

On Windows and Linux, use `Ctrl` instead of `⌘`.

## Known limits

- **Google Drive needs your own OAuth client.** Sign-in happens in your browser and sync uploads to a "Abstract" folder. You must first create a free Google OAuth client and load it in settings. Sync is one-way upload for now. See [docs/GOOGLE_DRIVE.md](docs/GOOGLE_DRIVE.md).
- **Only PDF import works.** The design mentions EPUB, DOCX, HTML and Markdown. These formats are not implemented.
- **The live preview is an approximation.** It renders common LaTeX commands but ignores custom macros and most packages. Page breaks can differ from the PDF, and footnotes collect at the end. Use the **PDF** tab for the exact result.
- **The PDF tab needs a TeX engine.** Abstract uses Tectonic if it is installed (`brew install tectonic`), or `latexmk` from TeX Live or MacTeX. The first compile downloads the packages your paper uses, so it needs the internet once.
- **AI answers can be wrong.** The assistant and the comparison table only see the text pdf.js can extract: scanned PDFs without a text layer are sent as details only, and figures are not read. Check cells and answers against the cited pages before you rely on them.
- **Project conversations are not saved.** Like paper chats, they last until you close the app. Comparison tables are saved.
- **Citation metadata is not fetched online.** Titles and authors come from the PDF's own metadata. You can edit the title in the Add papers dialog.
- **Cancelled imports leave files behind.** If you cancel the Add papers dialog, the copied PDFs stay in `papers/`.
- **Backups are full copies.** Each backup holds every PDF, so its size is close to the size of your `papers/` folder. There is no incremental or scheduled backup yet.

## Learn more

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the processes, data model, storage and backups fit together.
- [docs/DESIGN.md](docs/DESIGN.md) describes the design language: color, type, shape and motion.
- [docs/DESIGN_MAP.md](docs/DESIGN_MAP.md) maps each screen of the original Figma file to its implementation and notes the differences.
- [docs/GOOGLE_DRIVE.md](docs/GOOGLE_DRIVE.md) describes what Drive sync needs before it can work.
