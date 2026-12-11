import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

// Before the first render, so nothing is drawn in the wrong theme. App keeps it in sync after.
document.documentElement.dataset.theme =
  new URLSearchParams(location.search).get('theme') ?? 'light'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
