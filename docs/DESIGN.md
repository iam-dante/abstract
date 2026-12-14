# Design language

Abstract's look borrows from the quiet, precise style of [Stageshow](https://benji.org/stageshow) by Benji Taylor: a warm off-white canvas, Inter throughout, small corners, hairline edges, soft layered shadows, and short spring motion. The app should feel like good paper, not like a dashboard. Content (your papers and your writing) is the loudest thing on screen.

All tokens live in `src/renderer/src/styles.css`. Tailwind reads them through `@theme`, so the usual utilities (`bg-surface`, `shadow-xs`, `rounded-xl`) already use the new values.

## Principles

1. **Quiet chrome.** Labels and metadata sit at 40 to 60 percent of the ink color. Only titles and the thing you are working on are full strength.
2. **Edges are hairlines.** A 1 px ring at 7 to 8 percent opacity separates surfaces. Thick or colored borders are reserved for focus and selection.
3. **Small corners.** Radii stay between 3 and 10 px. Nothing is a pill except toggles and status dots.
4. **One typeface.** The whole interface, titles included, uses Inter. Only reading text (notes, the LaTeX preview) can switch to a serif through the reading font setting.
5. **Motion has a cause.** Things move only when you act: dialogs pop in, menus spring from where you clicked, cards lift on hover, a fresh list staggers in. Nothing loops, except a small indicator while something you asked for is still working (the AI assistant's three dots before an answer starts), and it stops as soon as the work does. `prefers-reduced-motion` turns all of it off.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--app` | `#fdfdfc` | `#131315` | Window canvas |
| `--sidebar` | `#f7f7f5` | `#161618` | Sidebar and settings rail |
| `--surface` | `#ffffff` | `#1c1c1f` | Cards, dialogs, raised controls |
| `--muted` | `#f4f4f2` | `#202023` | Sunken wells: thumbnails, segmented tracks |
| `--fg` | `#111111` | `#f4f3f1` | Ink |
| `--fg-muted` | ink at 62% | ink at 66% | Secondary text |
| `--fg-subtle` | ink at 40% | ink at 42% | Labels, counts, hints |
| `--line` / `--ring` | ink at 7 to 8% | white at 8 to 9% | Hairlines |
| `--accent` | `#2f6feb` by default | same | Primary action, selection, links |

The accent follows the user's choice in **Settings → Appearance**. Highlight colors are unchanged, because people learn what each one means.

## Type

| Role | Font | Size and weight |
| --- | --- | --- |
| Page title (`.page-title`) | Inter | 30 px, 650, tracking −2.2% |
| Dialog and panel title | Inter | 18 to 24 px, semibold or bold |
| Body and controls | Inter | 13 px, 450, tracking −0.6% |
| Labels (`.eyebrow`) | Inter | 12 px, 480, `--fg-subtle` |
| Code and paths | SF Mono, then system mono | 12 to 13 px |
| Highlight quotes (`.highlight-quote`) | Inter | 13.5 to 15 px, upright, 450 |

Inter is a variable font bundled with the app, so in-between weights like 450 and 520 render the same everywhere. Tailwind's `font-medium`, `font-semibold` and `font-bold` map to 520, 580 and 640, which reads calmer than the usual 500, 600 and 700.

## Shape and depth

- **Radii.** `rounded-sm` 3 px, `rounded` and `rounded-md` 4 to 5 px for buttons and inputs, `rounded-lg` 6 px, `rounded-xl` 8 px for cards, `rounded-2xl` 10 px for dialogs.
- **Shadows.** `shadow-xs` and `shadow-sm` are a hairline ring plus one or two faint blurs, for things that sit on the page. `shadow-lg`, `shadow-xl` and `shadow-2xl` all use `--overlay-shadow`: a ring plus six stacked low-opacity blurs, for things that float (menus, dialogs, popovers, the selection toolbar).
- **Backdrops.** Dialogs dim the window with a translucent canvas color and a 3 px blur rather than a gray veil. Menus are slightly translucent with a strong background blur.

## Motion

| Name | Curve | Used for |
| --- | --- | --- |
| `--ease-snappy` | `cubic-bezier(0.175, 0.885, 0.32, 1.1)` | Pop-in of dialogs and menus, toggles, pressed states |
| `--ease-smooth` | `cubic-bezier(0.19, 1, 0.22, 1)` | Hover lifts, staggered lists, color changes |

Utility classes: `.pop-in` (220 ms), `.fade-in`, `.stagger` (children rise in 30 ms apart), `.lift` (hover raise), `.press` (scale to 97% while pressed).

## Components

- **Buttons.** Primary buttons are a flat accent blue with white text. Secondary buttons are white surfaces with `shadow-xs`.
- **Tabs and toggles.** Status filters are plain text tabs; the active one gets a muted fill. Grid and list, zoom and paper theme use a small bordered group (`segmentedClass` in `components/ui.tsx`).
- **Project views.** A project page has underlined view tabs (**Papers**, **Ask AI**, **Compare**): an icon and a label, a 2 px ink underline on the active one, and the icon in accent. They sit above the status filters, so the two kinds of tab never look alike. Choosing **Ask AI** or **Compare** scrolls the tabs to the top of the window to give the view room.
- **Chat.** The reader's Ask AI tab and the project's Ask AI tab are one component (`ChatThread` in `components/ChatPanel.tsx`), so both look and behave the same. Page cites are small accent chips (**p. 4**); source cites add the paper (**Vaswani 2017 · p. 4**) and open it.
- **Comparison table.** Hairline grid on a white surface, 12.5 px text. Its left edge lines up with the page text and it grows to the right, up to 1600 px; columns are at least 240 px and the paper column 200 to 300 px. It scrolls in its own box with the header and the paper column pinned; pinned cells use only opaque colors, so nothing shows through them, and cast a soft shadow once the table is scrolled. Headers show the column's name and, under it, what it pulls out; their menus appear on hover. Cells fill with a two-line skeleton while they wait; "Not reported" is muted italic. Page chips use `.page-cite-chip`. The empty state is a grid of column cards with checkboxes and a dashed card for your own column.
- **Cards.** White surface, `shadow-xs`, 14 px radius, a sunken thumbnail well, and a `.lift` on hover.
- **Menus, pickers and dialogs** render into `<body>` through a React portal. A fixed-position element inside a transformed or animated ancestor (a card that lifts on hover, a list that fades in) would otherwise be placed relative to that ancestor instead of the window. Entrance animations use fill-mode `backwards`, so they leave no lasting transform behind.
- **Toasts.** A dark box at the bottom center, inverted in dark mode.
