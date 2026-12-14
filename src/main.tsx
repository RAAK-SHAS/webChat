import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { AuthProvider } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'

// The visible height shrinks when you pinch-zoom in, which used to squeeze the whole app.
// Multiplying by the zoom level gives the real space, so only the on-screen keyboard changes it.
function syncViewportHeight() {
  const vv = window.visualViewport
  const height = vv ? vv.height * vv.scale : window.innerHeight
  document.documentElement.style.setProperty('--app-h', `${Math.round(height)}px`)
}
window.visualViewport?.addEventListener('resize', syncViewportHeight)
window.addEventListener('resize', syncViewportHeight)
window.addEventListener('orientationchange', syncViewportHeight)
syncViewportHeight()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ThemeProvider>
  </StrictMode>,
)
