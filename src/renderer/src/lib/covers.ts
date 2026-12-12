/**
 * Paintings for project covers. Every one is public domain, as marked by the Art Institute of
 * Chicago's open-access collection (artic.edu), which is where the images come from. The files are
 * bundled with the app so covers work offline; `npm run covers` downloads them into
 * src/renderer/src/assets/covers. Add a painting by adding a line here and running it again.
 */

export type CoverGroup = 'angels' | 'figures'

export type Painting = {
  id: string
  title: string
  artist: string
  year: string
  group: CoverGroup
  /** Where the crop sits by default, 0 (top) to 100 (bottom). */
  y: number
  /** Tall paintings are cut to a 1600 px square starting this many pixels down, to keep the app small. */
  cropTop?: number
  /** Artwork id and IIIF image id at the Art Institute of Chicago. */
  aic: number
  image: string
}

export const PAINTINGS: readonly Painting[] = [
  { id: 'el-greco-assumption', title: 'The Assumption of the Virgin', artist: 'El Greco', year: '1577–79', group: 'angels', y: 42, cropTop: 0, aic: 87479, image: '47fd1564-93f5-f30b-7786-013421133b4a' },
  { id: 'moreau-inspiration', title: 'Inspiration', artist: 'Gustave Moreau', year: 'c. 1893', group: 'angels', y: 41, cropTop: 0, aic: 104463, image: 'e0002909-4bcc-1a96-ecda-2eebd30a3f61' },
  { id: 'hitchcock-annunciation', title: 'The Annunciation', artist: 'George Hitchcock', year: '1887', group: 'angels', y: 40, aic: 7503, image: 'e35161fb-cd78-b757-8000-15ba3ebb0fc3' },
  { id: 'hey-annunciation', title: 'The Annunciation', artist: 'Jean Hey', year: '1490–95', group: 'angels', y: 44, cropTop: 0, aic: 16327, image: '77951d0c-d781-eac6-f4ff-f13cc5cfc0cf' },
  { id: 'koerbecke-annunciation', title: 'The Annunciation', artist: 'Johann Koerbecke', year: 'by 1457', group: 'angels', y: 50, cropTop: 5, aic: 16333, image: '19b940dd-bb34-8ce7-601a-cb3fa1010f97' },
  { id: 'martorell-saint-george', title: 'Saint George and the Dragon', artist: 'Bernat Martorell', year: '1434–35', group: 'angels', y: 50, cropTop: 353, aic: 15468, image: '8a0e4ac9-43ea-bc3e-884b-ee27f8a10501' },
  { id: 'giovanni-wilderness', title: 'Saint John the Baptist Entering the Wilderness', artist: 'Giovanni di Paolo', year: '1455–60', group: 'angels', y: 50, cropTop: 457, aic: 16156, image: '287ea0c4-1976-46b6-d3e0-5f24db2d95ae' },
  { id: 'bosch-paradise', title: 'The Garden of Paradise', artist: 'Workshop of Hieronymus Bosch', year: 'c. 1500–20', group: 'angels', y: 45, aic: 22857, image: '3e82db48-5f93-ada3-7ab2-f97328ccc1bd' },
  { id: 'kandinsky-improvisation-30', title: 'Improvisation No. 30 (Cannons)', artist: 'Vasily Kandinsky', year: '1913', group: 'figures', y: 45, aic: 8991, image: 'b5bc6b66-9e6e-fe57-dcec-fc49e820e904' },
  { id: 'gauguin-day-of-the-god', title: 'Mahana no atua (Day of the God)', artist: 'Paul Gauguin', year: '1894', group: 'figures', y: 40, aic: 27943, image: 'a4bef587-48a4-d186-813d-f297441b1ab3' },
  { id: 'gauguin-why-angry', title: 'No te aha oe riri (Why Are You Angry?)', artist: 'Paul Gauguin', year: '1896', group: 'figures', y: 45, aic: 16496, image: '2adb35ce-8e94-cda5-210e-b04d488bbdc8' },
  { id: 'lautrec-moulin-rouge', title: 'At the Moulin Rouge', artist: 'Henri de Toulouse-Lautrec', year: '1892–95', group: 'figures', y: 35, aic: 61128, image: 'defb4004-b500-218d-3d9b-9a02423f097d' },
  { id: 'seurat-grande-jatte', title: 'A Sunday on La Grande Jatte — 1884', artist: 'Georges Seurat', year: '1884–86', group: 'figures', y: 50, aic: 27992, image: '2d484387-2509-5e8e-2c43-22f9981972eb' },
  { id: 'van-gogh-drinkers', title: 'The Drinkers', artist: 'Vincent van Gogh', year: '1890', group: 'figures', y: 50, aic: 79349, image: '107958b1-8367-df7c-be17-bb3a076479d8' },
  { id: 'munch-scream', title: 'The Scream', artist: 'Edvard Munch', year: '1895', group: 'figures', y: 48, cropTop: 0, aic: 17229, image: '3b374643-5328-3e00-c02b-5ab56e5ae8f8' },
  { id: 'moreau-hydra', title: 'Hercules and the Lernaean Hydra', artist: 'Gustave Moreau', year: '1875–76', group: 'figures', y: 50, cropTop: 30, aic: 20579, image: '2ae64c8a-266d-470a-a25a-c83127564636' }
]

export const COVER_GROUPS: ReadonlyArray<{ group: CoverGroup; label: string }> = [
  { group: 'angels', label: 'Angels and saints' },
  { group: 'figures', label: 'Figures and colour' }
]

const files = import.meta.glob<string>('../assets/covers/*.jpg', { eager: true, query: '?url', import: 'default' })

/** The bundled image for a painting, or null when it has not been downloaded into the app. */
export function coverUrl(id: string): string | null {
  return files[`../assets/covers/${id}.jpg`] ?? null
}

/** Paintings whose image ships with this build. */
export function availablePaintings(): Painting[] {
  return PAINTINGS.filter((p) => coverUrl(p.id) !== null)
}

export function paintingById(id: string): Painting | undefined {
  return PAINTINGS.find((p) => p.id === id)
}

/** Any painting but the current one. */
export function randomPainting(except?: string): Painting | null {
  const pool = availablePaintings().filter((p) => p.id !== except)
  return pool[Math.floor(Math.random() * pool.length)] ?? availablePaintings()[0] ?? null
}
