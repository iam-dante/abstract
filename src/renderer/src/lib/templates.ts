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

const TUTORIAL = String.raw`% Lines that start with % are comments. They never appear in the output.
% Edit anything on the left; the preview on the right updates as you type.

\documentclass[11pt]{article}
\usepackage{amsmath, amssymb, graphicx, booktabs, hyperref}

\title{TITLE}
\author{Your Name}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
This draft is a short tour of LaTeX. Read it top to bottom, change things, and watch the preview.
\end{abstract}

\section{Writing text}
Paragraphs are separated by a blank line. Use \textbf{bold}, \emph{italic} and \texttt{monospace}.
Press Cmd+B or Cmd+I to wrap a selection.\footnote{Footnotes are numbered for you.}

\subsection{Lists}
\begin{itemize}
  \item Bullets use \texttt{itemize}.
  \item Numbered lists use \texttt{enumerate}.
\end{itemize}

\section{Math}
Inline math goes between dollar signs, like $E = mc^2$. A numbered equation looks like this:
\begin{equation}
  \mathrm{softmax}(x)_i = \frac{e^{x_i}}{\sum_j e^{x_j}}
  \label{eq:softmax}
\end{equation}
Refer to it as Equation~\eqref{eq:softmax}. Press Cmd+E to build equations visually.

\section{Citing papers}
Type @ followed by an author or title word, pick a paper, and press Enter.
Abstract writes the citation and builds references.bib for you when you compile.

\section{Figures and tables}
Click \textbf{Image} in the toolbar, or drag a picture onto the editor. Abstract copies it into
\texttt{figures/} and writes the figure code. Table~\ref{tab:example} shows a table.

\begin{table}[ht]
  \centering
  \caption{A small table made with booktabs.}
  \label{tab:example}
  \begin{tabular}{lcc}
    \toprule
    Model & Params & Score \\
    \midrule
    Small & 10M & 71.2 \\
    Large & 1B & 84.9 \\
    \bottomrule
  \end{tabular}
\end{table}

\section{Getting the real PDF}
The live preview is instant but approximate. Press \textbf{Compile} (Cmd+S) to build the
exact PDF with a real \LaTeX{} engine. Problems show up in the Problems tab with a plain
explanation and a link to the line.

\bibliographystyle{plain}
\bibliography{references}
\end{document}
`

export const TEMPLATES = {
  tutorial: {
    name: 'Getting started',
    description: 'A guided tour of LaTeX basics.',
    files: (title) => [{ path: 'main.tex', content: TUTORIAL.replace('TITLE', title) }]
  },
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
