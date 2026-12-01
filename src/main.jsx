import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import MiniTimer from './pages/MiniTimer.jsx'
import { isMiniTimerWindow } from './platform'
import './index.css'

// The floating mini timer window loads the same bundle with ?view=mini.
// It renders only the widget (no providers), so it never runs its own timer;
// it mirrors the main window's timer over IPC.
const Root = isMiniTimerWindow() ? MiniTimer : App;

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <Root />
    </React.StrictMode>,
)
