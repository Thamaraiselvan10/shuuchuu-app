import React, { Suspense, lazy } from 'react'
import { HashRouter as Router, Routes, Route } from 'react-router-dom'
import { TimerProvider, useTimerContext } from './context/TimerContext'
import { getMiniTimerOpen, onMiniTimerChange, publishTimerState, onMiniCommand, setCaptureHotkey, isDesktop } from './platform'
import { useSettings } from './context/SettingsContext'
import { ProfileProvider } from './context/ProfileContext'
import { ThemeProvider } from './context/ThemeContext'
import { SettingsProvider } from './context/SettingsContext'
import { GoalsProvider } from './context/GoalsContext'
import { ToastProvider } from './context/ToastContext'
import { ConfirmProvider } from './context/ConfirmContext'
import { CelebrationProvider } from './context/CelebrationContext'
import { TasksProvider } from './context/TasksContext'
import { HabitsProvider } from './context/HabitsContext'
import { RewardsProvider } from './context/RewardsContext'

import Layout from './layouts/Layout'
import WellnessEngine from './components/wellness/WellnessEngine';

// Static imports
import Dashboard from './pages/Dashboard';
import Tasks from './pages/Tasks';
import Timer from './pages/Timer';
import Calendar from './pages/Calendar';
import Diary from './pages/Diary';
import Settings from './pages/Settings';
import Profile from './pages/Profile';
import Goals from './pages/Goals';
import GoalDetails from './pages/GoalDetails';
import Habits from './pages/Habits';
import HabitDetails from './pages/HabitDetails';
import Notes from './pages/Notes';
import Momentum from './pages/Momentum';
import Extensions from './pages/Extensions';
// three.js is large, so the cozy room loads only when opened (GAME-1).
const CozyRoom = lazy(() => import('./pages/CozyRoom'));
const CozyGarden = lazy(() => import('./pages/CozyGarden'));
import Wellness from './pages/Wellness';

import { useNavigate } from 'react-router-dom';

const NavigationHandler = ({ isMiniMode, prevMiniModeRef }) => {
    const navigate = useNavigate();

    React.useEffect(() => {
        if (prevMiniModeRef.current === true && isMiniMode === false) {
            setTimeout(() => {
                navigate('/focus');
            }, 100);
        }
        prevMiniModeRef.current = isMiniMode;
    }, [isMiniMode, navigate, prevMiniModeRef]);

    return null;
};

// Keeps the floating mini timer window in step with this window's timer,
// and runs the start/pause/resume buttons pressed on it.
const MiniTimerBridge = () => {
    const timer = useTimerContext();
    const { timeLeft, mode, duration, sessionType, linkedTask, lastSession } = timer;
    const { settings } = useSettings();

    const latest = React.useRef(timer);
    latest.current = timer;
    const latestSettings = React.useRef(settings);
    latestSettings.current = settings;

    React.useEffect(() => {
        publishTimerState({
            timeLeft,
            mode,
            duration,
            sessionType,
            linkedTaskTitle: linkedTask?.title || null,
            // For the mini session-end card (FOCUS-4)
            lastMinutes: lastSession?.minutes ?? null,
            lastType: lastSession?.type || null,
            lastInterrupted: Boolean(lastSession?.interrupted),
        });
    }, [timeLeft, mode, duration, sessionType, linkedTask, lastSession]);

    React.useEffect(() => onMiniCommand((command) => {
        const t = latest.current;
        if (command === 'start') t.startTimer();
        else if (command === 'pause') t.pauseTimer();
        else if (command === 'resume') t.resumeTimer();
        else if (command === 'break') {
            // From the mini session-end card: the break length is the user's setting.
            t.setLastSession(null);
            t.setSessionType('shortBreak');
            t.startTimer(Number(latestSettings.current.timer?.shortBreak) || 5);
        } else if (command === 'focus') {
            t.setLastSession(null);
            t.setSessionType('focus');
            t.startTimer(Number(latestSettings.current.timer?.focus) || 25);
        }
    }), []);

    return null;
};

// Registers the user's quick-capture hotkey (NOTE-5) when the app starts.
// main.js registers the default; this applies a custom one from Settings.
const CaptureHotkeyBridge = () => {
    const { settings } = useSettings();
    const hotkey = settings.notes?.captureHotkey;
    React.useEffect(() => {
        if (isDesktop() && hotkey && hotkey !== 'CommandOrControl+Shift+Space') setCaptureHotkey(hotkey);
    }, [hotkey]);
    return null;
};

import { AuthProvider } from './context/AuthContext'

function App() {
    const [isMiniMode, setIsMiniMode] = React.useState(false);
    const prevMiniModeRef = React.useRef(false);

    React.useEffect(() => {
        getMiniTimerOpen().then(setIsMiniMode);
        return onMiniTimerChange(setIsMiniMode);
    }, []);

    return (
        <ThemeProvider>
            <SettingsProvider>
                <TimerProvider>
                    <MiniTimerBridge />
                    <CaptureHotkeyBridge />
                    <ProfileProvider>
                        <GoalsProvider>
                            <ToastProvider>
                              <ConfirmProvider>
                                <CelebrationProvider>
                                    <AuthProvider>
                                    <TasksProvider>
                                        <HabitsProvider>
                                          <RewardsProvider>
                                            <Router>
                                                <NavigationHandler isMiniMode={isMiniMode} prevMiniModeRef={prevMiniModeRef} />
                                                <WellnessEngine />

                                                {/* While the mini timer floats, this window is minimized but keeps its pages (and the timer) running. */}
                                                <Routes>
                                                        {/* Removed Login and RequireAuth — App is local only now */}
                                                        <Route path="/" element={<Layout />}>
                                                            <Route index element={<Dashboard />} />
                                                            <Route path="tasks" element={<Tasks />} />
                                                            <Route path="goals" element={<Goals />} />
                                                            <Route path="goals/:id" element={<GoalDetails />} />
                                                            <Route path="calendar" element={<Calendar />} />
                                                            <Route path="diary" element={<Diary />} />
                                                            <Route path="focus" element={<Timer />} />
                                                            <Route path="habits" element={<Habits />} />
                                                            <Route path="habits/:id" element={<HabitDetails />} />
                                                            <Route path="notes" element={<Notes />} />
                                                            <Route path="wellness" element={<Wellness />} />
                                                            <Route path="settings" element={<Settings />} />
                                                            <Route path="profile" element={<Profile />} />
                                                            <Route path="extensions" element={<Extensions />} />
                                                            <Route path="momentum" element={<Momentum />} />
                                                            <Route path="momentum/room" element={<Suspense fallback={<div style={{ padding: 40, opacity: 0.7 }}>Opening your room…</div>}><CozyRoom /></Suspense>} />
                                                            <Route path="momentum/garden" element={<Suspense fallback={<div style={{ padding: 40, opacity: 0.7 }}>Opening your garden…</div>}><CozyGarden /></Suspense>} />
                                                        </Route>
                                                    </Routes>
                                            </Router>
                                          </RewardsProvider>
                                        </HabitsProvider>
                                    </TasksProvider>
                                </AuthProvider>
                                </CelebrationProvider>
                              </ConfirmProvider>
                            </ToastProvider>
                        </GoalsProvider>
                    </ProfileProvider>
                </TimerProvider>
            </SettingsProvider>
        </ThemeProvider>
    )
}

export default App
