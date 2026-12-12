// Downloads the cover paintings listed in src/renderer/src/lib/covers.ts from the Art Institute of
// Chicago's public-domain image service into src/renderer/src/assets/covers. Run with `npm run covers`.
// Files that are already there are skipped, so it is safe to run again after adding a painting.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = readFileSync(join(root, 'src/renderer/src/lib/covers.ts'), 'utf8')
const out = join(root, 'src/renderer/src/assets/covers')
mkdirSync(out, { recursive: true })

// The image server only serves set widths; 1686 is the largest, then it is scaled to 1600.
const WIDTH = 1686
const entries = [...manifest.matchAll(/id: '([a-z0-9-]+)'.*?image: '([0-9a-f-]+)'/g)].map(([line, id, image]) => ({ id, image, cropTop: line.match(/cropTop: (\d+)/)?.[1] }))
if (entries.length === 0) throw new Error('no paintings found in covers.ts')

for (const { id, image, cropTop } of entries) {
  const file = join(out, `${id}.jpg`)
  if (existsSync(file)) continue
  const url = `https://www.artic.edu/iiif/2/${image}/full/${WIDTH},/0/default.jpg`
  const response = await fetch(url, { headers: { 'User-Agent': 'abstract-desktop', 'AIC-User-Agent': 'abstract-desktop (cover gallery)' } })
  if (!response.ok) throw new Error(`${id}: ${response.status} from ${url}`)
  writeFileSync(file, Buffer.from(await response.arrayBuffer()))
  // Recompress on macOS to keep the app small; elsewhere the original JPEG is kept.
  try {
    execFileSync('sips', ['--resampleWidth', '1600', '-s', 'format', 'jpeg', '-s', 'formatOptions', '68', file, '--out', file], { stdio: 'ignore' })
    if (cropTop !== undefined) execFileSync('sips', ['-c', '1600', '1600', '--cropOffset', cropTop, '0', '-s', 'formatOptions', '60', file, '--out', file], { stdio: 'ignore' })
  } catch {}
  console.log(`${id}.jpg`)
}
