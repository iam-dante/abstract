import { z } from 'zod'
import { AiSettings, DEFAULT_AI_SETTINGS } from './ai'

export const PaperId = z.string().min(1).brand<'PaperId'>()
export const ProjectId = z.string().min(1).brand<'ProjectId'>()
export const TagId = z.string().min(1).brand<'TagId'>()
export const HighlightId = z.string().min(1).brand<'HighlightId'>()
export const DraftId = z.string().min(1).brand<'DraftId'>()
export const DraftFileId = z.string().min(1).brand<'DraftFileId'>()

export type PaperId = z.infer<typeof PaperId>
export type ProjectId = z.infer<typeof ProjectId>
export type TagId = z.infer<typeof TagId>
export type HighlightId = z.infer<typeof HighlightId>
export type DraftId = z.infer<typeof DraftId>
export type DraftFileId = z.infer<typeof DraftFileId>

export const SWATCHES = ['blue', 'orange', 'purple', 'green', 'pink', 'teal', 'red', 'gray'] as const
export const Swatch = z.enum(SWATCHES)
export type Swatch = z.infer<typeof Swatch>

export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink', 'purple'] as const
export const HighlightColor = z.enum(HIGHLIGHT_COLORS)
export type HighlightColor = z.infer<typeof HighlightColor>

export const ReadingStatus = z.enum(['unread', 'reading', 'finished'])
export type ReadingStatus = z.infer<typeof ReadingStatus>

export const PROJECT_ICONS = ['folder', 'book', 'brain', 'flask', 'atom', 'eye', 'sparkles', 'graduation', 'code', 'globe', 'microscope', 'lightbulb', 'rocket', 'layers', 'network', 'pen'] as const
export const ProjectIcon = z.enum(PROJECT_ICONS)
export type ProjectIcon = z.infer<typeof ProjectIcon>

export const Project = z.object({
  id: ProjectId,
  name: z.string(),
  description: z.string(),
  color: Swatch,
  icon: ProjectIcon.default('folder'),
  /** A painting across the top of the project page: its id in the cover gallery and how far down (0 to 100) the crop sits. */
  cover: z.object({ id: z.string(), y: z.number().min(0).max(100) }).nullable().default(null),
  trashedAt: z.number().nullable().default(null)
})
export type Project = z.infer<typeof Project>

export const Tag = z.object({ id: TagId, name: z.string(), color: Swatch })
export type Tag = z.infer<typeof Tag>

export const Paper = z.object({
  id: PaperId,
  title: z.string(),
  authors: z.array(z.string()),
  venue: z.string(),
  year: z.number().int().nullable(),
  citeKey: z.string(),
  abstract: z.string(),
  projectIds: z.array(ProjectId),
  tagIds: z.array(TagId),
  status: ReadingStatus,
  progress: z.number().min(0).max(1),
  starred: z.boolean(),
  pdfFile: z.string().nullable(),
  pageCount: z.number().int().nonnegative(),
  notes: z.string(),
  addedAt: z.number(),
  lastOpenedAt: z.number().nullable(),
  trashedAt: z.number().nullable().default(null)
})
export type Paper = z.infer<typeof Paper>

export const Rect = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })
export type Rect = z.infer<typeof Rect>

export const Highlight = z.object({
  id: HighlightId,
  paperId: PaperId,
  page: z.number().int().positive(),
  rects: z.array(Rect).min(1),
  text: z.string(),
  color: HighlightColor,
  /** The highlight's own category ('' = just a highlight). Missing on older highlights, which fall back to their color's label. */
  label: z.string().optional(),
  comment: z.string(),
  links: z.array(PaperId),
  createdAt: z.number()
})
export type Highlight = z.infer<typeof Highlight>

export const DraftFile = z.object({ id: DraftFileId, path: z.string(), content: z.string() })
export type DraftFile = z.infer<typeof DraftFile>

export const DraftAsset = z.object({ path: z.string(), size: z.number().int().nonnegative(), addedAt: z.number() })
export type DraftAsset = z.infer<typeof DraftAsset>

export const Draft = z.object({
  id: DraftId,
  title: z.string(),
  template: z.string(),
  projectId: ProjectId.nullable(),
  files: z.array(DraftFile).min(1),
  assets: z.array(DraftAsset).default([]),
  updatedAt: z.number(),
  /** When the draft was moved to the trash, or null. Older libraries load as null. */
  trashedAt: z.number().nullable().default(null)
})
export type Draft = z.infer<typeof Draft>

/** One column of a comparison table: what to pull out of every paper. */
export const CompareColumn = z.object({ id: z.string().min(1), name: z.string(), prompt: z.string() })
export type CompareColumn = z.infer<typeof CompareColumn>

/** One filled cell: a short answer and the pages it came from. `edited` marks a cell the user rewrote by hand. */
export const CompareCell = z.object({
  text: z.string(),
  pages: z.array(z.number().int().positive()).default([]),
  edited: z.boolean().default(false),
  model: z.string().default(''),
  at: z.number()
})
export type CompareCell = z.infer<typeof CompareCell>

/** A project's comparison table. Cells are keyed by paper id, then column id. */
export const Comparison = z.object({
  projectId: ProjectId,
  columns: z.array(CompareColumn).default([]),
  cells: z.record(z.string(), z.record(z.string(), CompareCell)).default({})
})
export type Comparison = z.infer<typeof Comparison>

export const Theme = z.enum(['light', 'dark', 'system'])
export const ReadingFont = z.enum(['serif', 'sans', 'mono'])
export const PageTint = z.enum(['white', 'sepia', 'gray', 'night'])

export const Settings = z.object({
  theme: Theme,
  accent: Swatch,
  readingFont: ReadingFont,
  pageTint: PageTint,
  paperTheme: z.enum(['light', 'dark']).default('light'),
  readerPanelWidth: z.number().min(280).max(900).default(440),
  onboarded: z.boolean().default(false),
  highlightLabels: z.record(HighlightColor, z.string()),
  /** Which AI answers questions in the reader. The API key itself is never stored here. */
  ai: AiSettings.default(DEFAULT_AI_SETTINGS),
  storage: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('local') }),
    z.object({ kind: z.literal('drive'), account: z.string(), folder: z.string() })
  ])
})
export type Settings = z.infer<typeof Settings>

export const Library = z.object({
  version: z.literal(1),
  projects: z.array(Project),
  tags: z.array(Tag),
  papers: z.array(Paper),
  highlights: z.array(Highlight),
  drafts: z.array(Draft),
  /** Comparison tables, one per project that has one. Older libraries load with none. */
  comparisons: z.array(Comparison).default([]),
  settings: Settings
})
export type Library = z.infer<typeof Library>

export const ImportedPdf = z.object({
  pdfFile: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  pageCount: z.number().int().nonnegative(),
  year: z.number().int().nullable(),
  abstract: z.string().default('')
})
export type ImportedPdf = z.infer<typeof ImportedPdf>
