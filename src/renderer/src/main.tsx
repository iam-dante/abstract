import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'katex/dist/katex.min.css'
import 'pdfjs-dist/web/pdf_viewer.css'
import '@fontsource-variable/inter/index.css'
import './styles.css'
import { App } from './App'

const root = document.getElementById('root')
if (root === null) throw new Error('index.html is missing #root')
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
)
