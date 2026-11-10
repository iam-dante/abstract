# Figma screens and their implementation

> **Visual style.** The layout and features below come from the Figma file. The visual style (colors, type, shadows, motion) was later redone after [Stageshow](https://benji.org/stageshow). See [DESIGN.md](DESIGN.md). Screenshots in `docs/screens/` show the current style.

This page maps each frame in the Figma file "Marginalia — Paper Reader" (page **Screens — Light**) to the code that implements it. It also lists where the app differs from the design.

The Figma MCP server hit its plan rate limit during the build. The screens were therefore read from the Figma canvas in a browser, not from Dev Mode. Colors, spacing and type sizes were matched by eye, not copied from exact Figma values. The **Screens — Dark** and **Components & Foundations** pages were not inspected in detail.

| Figma frame | Node | Implementation | Status |
| --- | --- | --- | --- |
| 01 · Library — Grid | `6:2` | `src/renderer/src/views/LibraryView.tsx`, `components/Sidebar.tsx` | Done. Grid and list views, status tabs, search, sort, drop zone. |
| 02 · Reader — Paper + Notes | `7:499` | `views/ReaderView.tsx`, `components/PdfViewer.tsx`, `components/NotesPanel.tsx` | Done. Notes, Highlights, Links and Outline tabs. |
| 03 · Reader — Text selected | `8:598` | `SelectionToolbar` in `views/ReaderView.tsx` | Done. Five colors, Add note, Link to paper, Cite in draft, Copy. |
| 04 · Link highlight → paper | `8:872` | `LinkPaperDialog` in `components/Palettes.tsx` | Done for paper-level links. Linking to a specific passage in the other paper is not implemented. |
| 05 · Linked paper peek | `9:819` | `PeekCard` in `components/NotesPanel.tsx` | Done. **Side by side** is replaced by **Open paper**. |
| 06 · Add papers | `9:1170` | `components/AddPapersDialog.tsx` | Done for PDF. Online citation lookup is not implemented. |
| 07 · Settings — Appearance | `10:1422` | `components/SettingsDialog.tsx` | Done. Theme, accent, reading font, page tint and highlight labels all apply live. |
| 08 · Write — LaTeX editor + live preview | `18:1941` | `views/DraftView.tsx`, `lib/latex.ts` | Done. Live HTML preview plus a real compiled PDF tab, Problems and Guide tabs, images, file management. |
| 09 · Write — Equation builder | `19:2049` | `components/EquationBuilder.tsx` | Done for the LaTeX input. The design's Visual and Handwrite modes are not implemented. Opens with ⌘E. |
| 10 · Write — Cite from library + LaTeX guide | `20:2171` | `GuideTab` in `views/DraftView.tsx`, `@` and `\cite{` autocomplete | Done. The cite list and cheat sheet live in the Guide tab. |
| 11 · New draft — Templates | `21:2290` | `views/NewDraftView.tsx`, `lib/templates.ts` | Done. Nine templates, including a Getting started tutorial for new users. The page also lists existing drafts. |
| 12 · Settings — Storage & sync | `22:2422` | `Storage` and `Backup` in `components/SettingsDialog.tsx` | Done. Now called **Storage & backup**. Adds saving and restoring a backup zip for moving to another computer. |
| 13 · Connect Google Drive | `23:2965` | `components/ConnectDriveDialog.tsx` | Done. Needs your own Google OAuth client. See `docs/GOOGLE_DRIVE.md`. |

## Screens that are not in the design

The sidebar links to views that have no frame in the Figma file. They were built in the same visual language:

- **All highlights** (`views/HighlightsView.tsx`) lists every highlight by paper, with a color filter.
- **Knowledge graph** (`views/GraphView.tsx`) draws papers as nodes and highlight links as edges.
- **Search** (`SearchDialog` in `components/Palettes.tsx`) is the `⌘K` palette across papers, highlights and drafts.

## Verified screenshots

The end-to-end suite captures these from the running app. They are copied into `docs/screens/`.

| Screen | File |
| --- | --- |
| Library | `docs/screens/01-library.png` |
| Reader with selection toolbar | `docs/screens/03-selection.png` |
| Link dialog | `docs/screens/04-link.png` |
| Peek card | `docs/screens/05-peek.png` |
| Settings in dark mode | `docs/screens/07-settings.png` |
| LaTeX editor | `docs/screens/08-editor.png` |
| Equation builder | `docs/screens/09-equation.png` |
| Cite panel | `docs/screens/10-cite.png` |
| New draft | `docs/screens/11-new-draft.png` |
| Connect Google Drive | `docs/screens/13-drive.png` |
| Library in dark mode | `docs/screens/14-dark-library.png` |
