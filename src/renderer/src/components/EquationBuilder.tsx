import { useMemo, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import katex from 'katex'
import { Sigma } from 'lucide-react'
import { Button, Modal, Toggle } from './ui'

type Template = { label: string; tex: string }

const CATEGORIES: Record<string, Template[]> = {
  Structures: [
    { label: 'Fraction', tex: '\\frac{a}{b}' },
    { label: 'Root', tex: '\\sqrt{x}' },
    { label: 'Power', tex: 'x^{n}' },
    { label: 'Subscript', tex: 'x_{i}' },
    { label: 'Sum', tex: '\\sum_{i=1}^{n} x_i' },
    { label: 'Integral', tex: '\\int_{a}^{b} f(x)\\,dx' },
    { label: 'Limit', tex: '\\lim_{x \\to \\infty} f(x)' },
    { label: 'Product', tex: '\\prod_{i=1}^{n} x_i' },
    { label: 'Hat', tex: '\\hat{y}' },
    { label: 'Norm', tex: '\\lVert x \\rVert_2' },
    { label: 'Brackets', tex: '\\left( x \\right)' },
    { label: 'Cases', tex: 'f(x) = \\begin{cases} 1 & x > 0 \\\\ 0 & \\text{otherwise} \\end{cases}' }
  ],
  Greek: ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'theta', 'lambda', 'mu', 'pi', 'sigma', 'phi', 'omega', 'Sigma', 'Omega', 'Delta', 'nabla'].map((g) => ({ label: g, tex: `\\${g}` })),
  Operators: [
    { label: 'Softmax', tex: '\\mathrm{softmax}(x)_i = \\frac{e^{x_i}}{\\sum_j e^{x_j}}' },
    { label: 'Argmax', tex: '\\arg\\max_{\\theta}' },
    { label: 'Expectation', tex: '\\mathbb{E}_{x \\sim p}[f(x)]' },
    { label: 'Gradient', tex: '\\nabla_{\\theta} \\mathcal{L}' },
    { label: 'Partial', tex: '\\frac{\\partial f}{\\partial x}' },
    { label: 'Big-O', tex: '\\mathcal{O}(n^2)' },
    { label: 'Transpose', tex: 'A^\\top' },
    { label: 'Dot', tex: 'a \\cdot b' }
  ],
  Relations: ['\\leq', '\\geq', '\\neq', '\\approx', '\\equiv', '\\propto', '\\sim', '\\in', '\\subseteq', '\\forall', '\\exists'].map((t) => ({ label: t.slice(1), tex: t })),
  Arrows: ['\\to', '\\leftarrow', '\\Rightarrow', '\\Leftrightarrow', '\\mapsto', '\\uparrow'].map((t) => ({ label: t.slice(1), tex: t })),
  Matrices: [
    { label: '2×2 matrix', tex: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}' },
    { label: 'Vector', tex: '\\begin{pmatrix} x_1 \\\\ \\vdots \\\\ x_n \\end{pmatrix}' },
    { label: 'Attention', tex: '\\mathrm{softmax}\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V' }
  ]
}

const render = (tex: string, displayMode: boolean): string => katex.renderToString(tex, { displayMode, throwOnError: false, strict: 'ignore' })

export function EquationBuilder({ onInsert, onClose }: { onInsert: (latex: string) => void; onClose: () => void }): ReactNode {
  const [tex, setTex] = useState('\\sum_{i=1}^{n} \\alpha_i \\, v_i')
  const [category, setCategory] = useState<keyof typeof CATEGORIES>('Structures')
  const [display, setDisplay] = useState(true)
  const [numbered, setNumbered] = useState(true)
  const preview = useMemo(() => render(tex === '' ? '\\square' : tex, true), [tex])

  const insert = (): void => {
    const body = tex.trim()
    if (body === '') return
    onInsert(!display ? `$${body}$` : numbered ? `\\begin{equation}\n  ${body}\n\\end{equation}\n` : `\\[\n  ${body}\n\\]\n`)
  }

  return (
    <Modal onClose={onClose} width={720} labelledBy="eq-title">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 id="eq-title" className="flex items-center gap-2 text-[14px] font-semibold">
          <Sigma size={15} className="text-accent" /> Insert equation
        </h2>
        <span className="text-[11px] text-fg-subtle">Rendered with KaTeX as you type</span>
      </div>
      <div className="px-5 pt-4">
        <label className="mb-1 block text-[11px] font-medium text-fg-subtle">LATEX</label>
        <textarea
          autoFocus
          value={tex}
          onChange={(e) => setTex(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) insert()
          }}
          spellCheck={false}
          className="h-[60px] w-full resize-none rounded-lg border border-accent/60 bg-app p-2.5 font-mono text-[13px] outline-none focus:ring-2 focus:ring-accent/20"
          data-testid="equation-input"
        />
        <div className="mt-3 flex min-h-[96px] items-center justify-center overflow-x-auto rounded-lg bg-muted/60 px-4 text-[18px]" dangerouslySetInnerHTML={{ __html: preview }} />
      </div>
      <div className="mt-4 flex gap-1 border-y border-line px-4 py-1.5">
        {Object.keys(CATEGORIES).map((c) => (
          <button key={c} type="button" onClick={() => setCategory(c)} className={clsx('h-7 rounded-md px-2.5 text-[12px]', category === c ? 'bg-muted font-medium text-fg' : 'text-fg-muted hover:text-fg')}>
            {c}
          </button>
        ))}
      </div>
      <div className="grid max-h-[220px] grid-cols-6 gap-2 overflow-y-auto p-4">
        {(CATEGORIES[category] ?? []).map((t) => (
          <button
            key={t.label}
            type="button"
            title={t.tex}
            onClick={() => setTex((cur) => (cur.trim() === '' ? t.tex : `${cur} ${t.tex}`))}
            className="flex h-[72px] flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border border-line px-1 hover:border-accent hover:bg-accent-soft/50"
          >
            <span className="max-w-full overflow-hidden text-[13px]" dangerouslySetInnerHTML={{ __html: render(t.tex, false) }} />
            <span className="text-[10px] text-fg-subtle">{t.label}</span>
          </button>
        ))}
      </div>
      <div className="flex items-center gap-4 border-t border-line px-5 py-3 text-[12px] text-fg-muted">
        <label className="flex items-center gap-2">
          <Toggle checked={display} onChange={setDisplay} label="Display equation" /> Display
        </label>
        <label className={clsx('flex items-center gap-2', !display && 'opacity-40')}>
          <Toggle checked={numbered && display} onChange={setNumbered} label="Numbered" /> Numbered
        </label>
        <span className="flex-1" />
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={insert} data-testid="equation-insert">
          Insert
        </Button>
      </div>
    </Modal>
  )
}
