import type { ReactNode } from 'react'
import { Atom, BookOpen, Brain, Code2, Eye, FlaskConical, Folder, Globe, GraduationCap, Layers, Lightbulb, Microscope, Network, PenLine, Rocket, Sparkles, type LucideIcon } from 'lucide-react'
import type { ProjectIcon as ProjectIconName, Swatch } from '@shared/schema'
import { SWATCH_HEX } from './colors'

export const PROJECT_ICON_COMPONENTS: Record<ProjectIconName, LucideIcon> = {
  folder: Folder,
  book: BookOpen,
  brain: Brain,
  flask: FlaskConical,
  atom: Atom,
  eye: Eye,
  sparkles: Sparkles,
  graduation: GraduationCap,
  code: Code2,
  globe: Globe,
  microscope: Microscope,
  lightbulb: Lightbulb,
  rocket: Rocket,
  layers: Layers,
  network: Network,
  pen: PenLine
}

export function ProjectGlyph({ icon, color, size = 15 }: { icon: ProjectIconName; color: Swatch; size?: number }): ReactNode {
  const Icon = PROJECT_ICON_COMPONENTS[icon]
  return <Icon size={size} style={{ color: SWATCH_HEX[color] }} />
}
