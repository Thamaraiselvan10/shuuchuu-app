import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import MiniTimer from './pages/MiniTimer.jsx'
import CaptureBox from './components/notes/CaptureBox.jsx'
import { isMiniTimerWindow, isCaptureWindow } from './platform'
// Fonts are bundled so the app looks the same offline (BRAND-1).
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/space-grotesk';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './index.css'

// Extra windows load the same bundle with ?view=...:
// - mini: the floating timer; it mirrors the main window's timer over IPC.
// - capture: the global-hotkey quick-capture box (Notes Inbox).
// They render only their widget (no providers), so they never run their own timer.
const Root = isMiniTimerWindow() ? MiniTimer : isCaptureWindow() ? CaptureBox : App;

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <Root />
    </React.StrictMode>,
)
