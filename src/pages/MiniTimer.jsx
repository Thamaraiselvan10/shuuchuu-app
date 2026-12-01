import React, { useEffect, useState } from 'react';
import FocusDial from '../components/focus/FocusDial';
import { formatClock, remainingFraction } from '../utils/focusMath';
import { getTimerState, onTimerState, sendMiniCommand, setMiniTimer } from '../platform';
import '../components/tasks/tasks.css';
import '../components/focus/focus.css';

/*
 * Floating mini timer window (pinned from the Focus page).
 *
 * Runs in its own small always-on-top window while the main app is minimized,
 * like the compact view of a Windows Clock focus session. It holds no timer of
 * its own: it shows the snapshot the main window publishes and sends
 * start/pause/resume back to it. "Expand" closes it and restores the full app.
 */

const QUOTES = [
    'Stay focused, stay sharp',
    'Deep work builds dreams',
    'One task at a time',
    'Focus is your superpower',
    'Great things take time',
    'Stay in the zone',
    'Progress, not perfection',
    "You've got this!",
];

const SESSION_LABEL = { focus: 'Focus', shortBreak: 'Short break', longBreak: 'Long break' };

const drag = { WebkitAppRegion: 'drag' };
const noDrag = { WebkitAppRegion: 'no-drag' };

const iconBtn = {
    ...noDrag,
    width: 28,
    height: 28,
    borderRadius: 8,
    background: 'rgba(255, 255, 255, 0.08)',
    border: '1px solid rgba(255, 255, 255, 0.12)',
    color: 'rgba(255, 255, 255, 0.75)',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 0,
};

const playSuccessSound = () => {
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        const ctx = new Ctx();
        const playNote = (freq, time, dur) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.frequency.value = freq;
            osc.type = 'sine';
            osc.connect(gain);
            gain.connect(ctx.destination);
            gain.gain.setValueAtTime(0, time);
            gain.gain.linearRampToValueAtTime(0.1, time + 0.05);
            gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
            osc.start(time);
            osc.stop(time + dur);
        };
        const now = ctx.currentTime;
        playNote(523.25, now, 0.3);
        playNote(659.25, now + 0.15, 0.3);
        playNote(783.99, now + 0.3, 0.6);
    } catch (e) {
        console.error('Audio play failed', e);
    }
};

const MiniTimer = () => {
    const [state, setState] = useState(null);
    const [quote] = useState(() => QUOTES[Math.floor(Math.random() * QUOTES.length)]);

    useEffect(() => {
        let alive = true;
        getTimerState().then((s) => { if (alive && s) setState((prev) => prev || s); });
        const off = onTimerState(setState);
        return () => { alive = false; off(); };
    }, []);

    const mode = state?.mode || 'setup';
    const sessionType = state?.sessionType || 'focus';
    const duration = state?.duration || 25;
    const timeLeft = state?.timeLeft ?? duration * 60;

    // Chime when the session ends while the widget is open.
    // (Not on the first snapshot, so opening the widget on a finished session stays quiet.)
    const prevMode = React.useRef(null);
    useEffect(() => {
        if (!state) return;
        if (mode === 'completed' && prevMode.current && prevMode.current !== 'completed') playSuccessSound();
        prevMode.current = mode;
    }, [mode, state]);

    const expand = () => setMiniTimer(false);
    const toggleRun = () => sendMiniCommand(mode === 'running' ? 'pause' : mode === 'paused' ? 'resume' : 'start');

    return (
        <div style={{
            ...drag,
            width: '100vw',
            height: '100vh',
            background: 'linear-gradient(145deg, #2a2a2a 0%, #1a1a1a 100%)',
            color: '#fff',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            fontFamily: '"Segoe UI", sans-serif',
            userSelect: 'none',
            overflow: 'hidden',
            boxSizing: 'border-box',
            padding: '10px 12px 14px',
            gap: 8,
        }}>
            {/* Title bar: drag anywhere, expand back to the full app */}
            <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.5)' }}>
                    {SESSION_LABEL[sessionType] || 'Focus'}
                </span>
                <button type="button" onClick={expand} style={iconBtn} title="Open Shuuchuu" aria-label="Open the full app">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="15 3 21 3 21 9" />
                        <polyline points="9 21 3 21 3 15" />
                        <line x1="21" y1="3" x2="14" y2="10" />
                        <line x1="3" y1="21" x2="10" y2="14" />
                    </svg>
                </button>
            </div>

            {/* The task being worked on; a motivational line when there is none */}
            {state?.linkedTaskTitle && sessionType === 'focus' ? (
                <div className="fx-mini-task" title={state.linkedTaskTitle}>
                    <span className="fx-mini-title" style={{ fontSize: 13 }}>{state.linkedTaskTitle}</span>
                </div>
            ) : (
                <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.8)', textAlign: 'center' }}>
                    {sessionType === 'focus' ? quote : 'Break time'}
                </div>
            )}

            {mode === 'completed' ? (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <div style={{ fontSize: '2.6rem' }}>🏆</div>
                    <div style={{ fontSize: '1.15rem', color: '#00d4aa', fontWeight: 600 }}>Well done!</div>
                    <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.5)' }}>Session complete</div>
                    <button
                        type="button"
                        onClick={expand}
                        style={{
                            ...noDrag,
                            marginTop: 6,
                            padding: '8px 24px',
                            background: 'linear-gradient(135deg, #00d4aa 0%, #00a8b5 100%)',
                            border: 'none',
                            borderRadius: 20,
                            color: '#fff',
                            cursor: 'pointer',
                            fontSize: '0.85rem',
                            fontWeight: 600,
                        }}
                    >
                        Open app
                    </button>
                </div>
            ) : (
                <>
                    <div className={`fx-mini type-${sessionType}`} style={{ flex: 1, justifyContent: 'center', gap: 4 }}>
                        <div className="fx-mini-dial" style={{ width: 130 }}>
                            <FocusDial
                                mode={mode === 'paused' ? 'paused' : mode === 'setup' ? 'setup' : 'running'}
                                durationMinutes={duration}
                                remaining={remainingFraction(timeLeft, duration)}
                            />
                        </div>
                        <div className="fx-mini-clock" style={{ fontSize: 34 }}>{formatClock(timeLeft)}</div>
                    </div>

                    <button
                        type="button"
                        onClick={toggleRun}
                        style={{ ...iconBtn, width: 40, height: 40, borderRadius: '50%' }}
                        title={mode === 'running' ? 'Pause' : mode === 'paused' ? 'Resume' : 'Start'}
                        aria-label={mode === 'running' ? 'Pause' : mode === 'paused' ? 'Resume' : 'Start'}
                    >
                        {mode === 'running' ? (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                                <rect x="6" y="4" width="4" height="16" rx="1" />
                                <rect x="14" y="4" width="4" height="16" rx="1" />
                            </svg>
                        ) : (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                                <polygon points="5 3 19 12 5 21 5 3" />
                            </svg>
                        )}
                    </button>
                </>
            )}
        </div>
    );
};

export default MiniTimer;
