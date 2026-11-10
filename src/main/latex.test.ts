import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Draft } from '@shared/schema'
import { createLatexService } from './latex'

let root: string

const draft = (content = 'valid') => Draft.parse({
  id: 'compile-test', title: 'Compile test', template: 'blank', projectId: null,
  files: [{ id: 'main-file', path: 'main.tex', content }], updatedAt: 0
})

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'abstract-compiler-'))
  const executable = join(root, 'tectonic')
  await writeFile(executable, `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
if (process.argv.includes('--version')) { console.log('fixture compiler'); process.exit(0); }
const out = process.argv[process.argv.indexOf('--outdir') + 1];
const text = fs.readFileSync('main.tex', 'utf8');
fs.writeFileSync(path.join(out, 'main.pdf'), text);
fs.writeFileSync(path.join(out, 'main.log'), text === 'log-error' ? '! Undefined control sequence.\\nl.4 \\\\oops' : '');
process.exit(text === 'partial' ? 2 : 0);
`)
  await chmod(executable, 0o755)
  vi.stubEnv('PATH', `${root}${delimiter}${process.env.PATH ?? ''}`)
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(root, { recursive: true, force: true })
})

describe('LaTeX compile service', () => {
  it('rejects a partial PDF when the compiler exits unsuccessfully', async () => {
    const result = await createLatexService(root).compile(draft('partial'), '')
    expect(result.kind).toBe('failed')
    if (result.kind !== 'failed') throw new Error('expected failure')
    expect(result.issues[0]?.message).toContain('code 2')
  })

  it('reports errors in the TeX log and returns the full log', async () => {
    const result = await createLatexService(root).compile(draft('log-error'), '')
    expect(result.kind).toBe('failed')
    if (result.kind !== 'failed') throw new Error('expected failure')
    expect(result.issues).toContainEqual(expect.objectContaining({ line: 4, message: 'Undefined control sequence' }))
    expect(result.log).toContain('l.4')
  })

  it('settles failed queued requests and can compile again afterwards', async () => {
    const service = createLatexService(root)
    const first = service.compile(draft(), '')
    const superseded = service.compile(draft('old'), '')
    const invalid = Draft.parse({ ...draft(), files: [{ id: 'main-file', path: '../escape.tex', content: 'invalid' }] })
    const failed = expect(service.compile(invalid, '')).rejects.toThrow('outside the draft')
    expect((await first).kind).toBe('ok')
    expect(await superseded).toMatchObject({ kind: 'failed', log: 'superseded' })
    await failed
    const recovered = await service.compile(draft('latest'), '')
    expect(recovered.kind).toBe('ok')
    if (recovered.kind === 'ok') expect(new TextDecoder().decode(recovered.pdf)).toBe('latest')
  })

  it('reports a missing project image instead of silently leaving it out', async () => {
    const project = { ...draft(), assets: [{ path: 'figures/missing.png', size: 1, addedAt: 0 }] }
    await expect(createLatexService(root).compile(project, '')).rejects.toThrow('ENOENT')
  })
})
