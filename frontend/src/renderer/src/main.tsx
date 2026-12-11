import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { OverlayApp } from './overlay/OverlayApp'
import './styles.css'

// The same page serves both windows: ?view=overlay is the edge tab and panel.
const isOverlay = new URLSearchParams(location.search).get('view') === 'overlay'
if (isOverlay) document.documentElement.classList.add('overlay')

createRoot(document.getElementById('root')!).render(<StrictMode>{isOverlay ? <OverlayApp /> : <App />}</StrictMode>)
