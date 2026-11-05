type TemplateFile = { path: string; content: string }

export type Template = {
  name: string
  description: string
  files: (title: string) => TemplateFile[]
}

const doc = (preamble: string, title: string, body: string): string => String.raw`${preamble}
\title{${title}}
\author{Your Name}

\begin{document}
\maketitle
${body}
\bibliographystyle{plain}
\bibliography{references}
\end{document}
`

const article = String.raw`\documentclass[11pt]{article}
\usepackage{amsmath, amssymb, graphicx}`

export const TEMPLATES = {
  blank: {
    name: 'Blank article',
    description: 'Title, abstract and one section.',
    files: (title) => [{ path: 'main.tex', content: doc(article, title, String.raw`
\begin{abstract}
Summarise the paper in one paragraph.
\end{abstract}

\section{Introduction}
Start writing here.
`) }]
  },
  neurips: {
    name: 'NeurIPS 2025',
    description: 'Conference paper with the usual sections.',
    files: (title) => [{ path: 'main.tex', content: doc(String.raw`\documentclass{article}
\usepackage{amsmath, amssymb, graphicx, booktabs}`, title, String.raw`
\begin{abstract}
Summarise the contribution.
\end{abstract}

\section{Introduction}
\section{Related work}
\section{Method}
\section{Experiments}
\section{Conclusion}
`) }]
  },
  acl: {
    name: 'ACL / ARR',
    description: 'Long paper with limitations section.',
    files: (title) => [{ path: 'main.tex', content: doc(String.raw`\documentclass[11pt]{article}
\usepackage{amsmath, amssymb}`, title, String.raw`
\section{Introduction}
\section{Background}
\section{Approach}
\section{Results}
\section*{Limitations}
`) }]
  },
  ieee: {
    name: 'IEEE conference',
    description: 'Two-column conference layout.',
    files: (title) => [{ path: 'main.tex', content: doc(String.raw`\documentclass[conference]{IEEEtran}
\usepackage{amsmath, amssymb}`, title, String.raw`
\section{Introduction}
\section{System design}
\section{Evaluation}
`) }]
  },
  thesis: {
    name: 'Thesis chapter',
    description: 'Report class split into section files.',
    files: (title) => [
      { path: 'main.tex', content: doc(String.raw`\documentclass[11pt]{report}
\usepackage{amsmath, amssymb}`, title, String.raw`
\input{sections/introduction}
\input{sections/background}
`) },
      { path: 'sections/introduction.tex', content: '\\chapter{Introduction}\n' },
      { path: 'sections/background.tex', content: '\\chapter{Background}\n' }
    ]
  },
  literature: {
    name: 'Literature review',
    description: 'Themes, comparison table and gaps.',
    files: (title) => [{ path: 'main.tex', content: doc(article, title, String.raw`
\section{Scope}
\section{Themes}
\subsection{Theme one}
\section{Comparison}
\section{Open problems}
`) }]
  },
  slides: {
    name: 'Talk slides',
    description: 'Beamer deck outline.',
    files: (title) => [{ path: 'main.tex', content: doc(String.raw`\documentclass{beamer}`, title, String.raw`
\section{Motivation}
\section{Approach}
\section{Results}
`) }]
  },
  report: {
    name: 'Paper summary',
    description: 'One-page reading summary.',
    files: (title) => [{ path: 'main.tex', content: doc(article, title, String.raw`
\section{Problem}
\section{Key idea}
\section{Evidence}
\section{My take}
`) }]
  }
} satisfies Record<string, Template>

export type TemplateId = keyof typeof TEMPLATES
export const TEMPLATE_IDS = Object.keys(TEMPLATES) as TemplateId[]
