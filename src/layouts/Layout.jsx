import React, { useState, useEffect, useRef } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useProfile } from '../context/ProfileContext';
import { useAuth } from '../context/AuthContext';
import Arrival from '../components/arrival/Arrival';
import AppreciationMessage from '../components/AppreciationMessage';
import { Clock, Menu } from 'lucide-react';
import './Layout.css';
import Sidebar from './Sidebar';
import { CoinPill, NotificationMenu, ProfileMenu } from './HeaderMenus';
import { useTheme } from '../context/ThemeContext';
import { useRewards } from '../context/RewardsContext';

import { differenceInMinutes } from 'date-fns';

import { useTimerContext } from '../context/TimerContext';
import { useTasks } from '../context/TasksContext';
import { useGoals } from '../context/GoalsContext';
import { useHabits } from '../context/HabitsContext';

import { useSettings } from '../context/SettingsContext';
import { setMiniTimer } from '../platform';
import useKeyboardShortcuts from '../hooks/useKeyboardShortcuts'
;
import { startNotificationService, stopNotificationService, requestNotificationPermission } from '../services/NotificationService';


const Layout = () => {
    const { profile, updateProfile } = useProfile();
    const { currentUser } = useAuth();
    const navigate = useNavigate();
    const { timeLeft, mode, formatTime, setMode } = useTimerContext();
    const { tasks } = useTasks();
    const { goals } = useGoals();
    const { habits } = useHabits();
    const { settings, updateSettings } = useSettings();
    const { theme, setTheme } = useTheme();
    const rewards = useRewards();

    // Sync Google Profile to Local Profile: DISABLED by user request
    // User wants to keep local profile separate from Google Auth.
    /*
    useEffect(() => {
        if (currentUser && (!profile.name || !profile.photo)) {
             // ... Code removed ...
        }
    }, [currentUser, profile, updateProfile]);
    */

    // Rescue State for small windows
    const [isRescueMode, setIsRescueMode] = useState(window.innerWidth < 500);
    // The sidebar owns its own mode (rail, expanded, auto-hide). The layout only keeps the drawer
    // that the header button opens on small windows and in auto-hide mode (NAV-1).
    const [drawerOpen, setDrawerOpen] = useState(false);

    // Dynamic greeting
    const getGreeting = () => {
        const hour = new Date().getHours();
        if (hour < 12) return 'Good morning';
        if (hour < 18) return 'Good afternoon';
        return 'Good evening';
    };

    // Shortcuts
    useKeyboardShortcuts({
        toggleMusic: () => updateSettings({ isMusicEnabled: !settings.isMusicEnabled }),

        // Timer Controls - Updated to show rules popup
        startTimer: () => {
            // Navigate to focus page with autoStart flag to trigger rules popup
            navigate('/focus', { state: { autoStart: true, timestamp: Date.now() } });
        },
        pauseTimer: () => setMode('paused'),
        stopTimer: () => setMode('setup'),

        // Navigation
        goToDashboard: () => navigate('/'),
        goToTasks: () => navigate('/tasks'),
        goToGoals: () => navigate('/goals'),
        goToHabits: () => navigate('/habits'),
        goToNotes: () => navigate('/notes'),
        goToCalendar: () => navigate('/calendar'),
        goToDiary: () => navigate('/diary'),
        goToWellness: () => navigate('/wellness'),
        goToProfile: () => navigate('/profile'),
        goToSettings: () => navigate('/settings')
    });

    useEffect(() => {
        const handleResize = () => {
            // Only trigger rescue mode if width is small BUT greater than 0
            // Windows sometimes reports 0 or very small width when minimized
            if (window.innerWidth > 0 && window.innerWidth < 500) {
                setIsRescueMode(true);
                setDrawerOpen(false);
            } else if (window.innerWidth >= 500) {
                setIsRescueMode(false);
            }
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const [showCompletionModal, setShowCompletionModal] = useState(false);
    const [taskNotifications, setTaskNotifications] = useState([]); // Renamed from notifications
    const [systemNotifications, setSystemNotifications] = useState([]); // New state
    const alarmAudioRef = useRef(null);

    // Notification Filtering Logic based on settings
    useEffect(() => {
        const now = new Date();
        const taskNotificationMinutes = settings.taskNotificationMinutes || 60;

        if (!settings.notificationsEnabled) {
            setTaskNotifications([]);
            return;
        }

        const upcomingTasks = tasks.filter(task => {
            if (!task.due_at || task.status === 'completed') return false;
            const dueDate = new Date(task.due_at);
            const minutesUntilDue = differenceInMinutes(dueDate, now);
            // Include tasks due within the notification threshold and not overdue by more than 60 mins
            return minutesUntilDue >= -60 && minutesUntilDue <= taskNotificationMinutes;
        });

        // Add type and timestamp to tasks for consistent handling
        const formattedTasks = upcomingTasks.map(t => ({
            ...t,
            type: 'task',
            timestamp: new Date(t.due_at) // Use due date as sort key
        }));

        setTaskNotifications(formattedTasks);
    }, [tasks, settings.taskNotificationMinutes, settings.notificationsEnabled]);

    // Helper to add system notifications
    const addSystemNotification = (notif) => {
        const newNotif = {
            id: Date.now(), // unique id
            timestamp: new Date(),
            ...notif
        };
        setSystemNotifications(prev => [newNotif, ...prev]);
    };

    const completionQuotes = [
        "Great job! You've mastered your focus.",
        "Success is the sum of small efforts repeated day in and day out.",
        "You did it! Take a well-deserved break.",
        "Focus is the key to productivity. You nailed it!",
        "Another step closer to your goals. Keep it up!"
    ];
    const [randomQuote, setRandomQuote] = useState("");

    // Appreciation Message State
    const [showAppreciation, setShowAppreciation] = useState(false);
    const [appreciationMessage, setAppreciationMessage] = useState('');
    const lastMilestone = useRef(0);
    const { duration } = useTimerContext(); // Ensure duration is available

    // Listen for timer completion
    const location = useLocation();
    const onFocusPage = location.pathname === '/focus';
    useEffect(() => {
        if (mode === 'completed') {
            // The Focus Time page shows its own completion panel (task check-in, eye rest),
            // so there the popup is skipped and the alarm rings once instead of looping.
            setShowCompletionModal(!onFocusPage);
            setRandomQuote(completionQuotes[Math.floor(Math.random() * completionQuotes.length)]);
            if (alarmAudioRef.current) {
                alarmAudioRef.current.loop = !onFocusPage;
                alarmAudioRef.current.currentTime = 0;
                alarmAudioRef.current.play().catch(e => console.error("Alarm play failed:", e));
            }
            // Send system notification for timer completion
            import('../services/NotificationService').then(({ sendNotification }) => {
                const title = '🏆 Focus Session Complete!';
                const message = 'Great job! You\'ve completed your focus session.';

                sendNotification(title, message);
                addSystemNotification({
                    title,
                    message,
                    type: 'system',
                    subType: 'timer'
                });
            });
        } else {
            // Stop alarm if mode changes (e.g. user resets elsewhere)
            if (alarmAudioRef.current) {
                alarmAudioRef.current.pause();
                alarmAudioRef.current.currentTime = 0;
            }
        }
    }, [mode]);

    // Marquee Trigger Logic (Every 5 minutes)
    useEffect(() => {
        if (mode === 'running') {
            const totalSeconds = (duration || 25) * 60;
            const elapsedSeconds = totalSeconds - timeLeft;

            const currentMinutes = Math.floor(elapsedSeconds / 60);

            // Trigger every 5 minutes
            if (currentMinutes > 0 && currentMinutes % 5 === 0 && currentMinutes > lastMilestone.current) {
                const msgs = [
                    `${currentMinutes} minutes of focus! Keep it up!`,
                    `You're doing great! ${currentMinutes} minutes in!`,
                    `Stay focused! ${currentMinutes} minutes passed.`,
                    `Excellent work! ${currentMinutes} minutes focused.`
                ];
                const randomMsg = msgs[Math.floor(Math.random() * msgs.length)];

                setAppreciationMessage(randomMsg);
                setShowAppreciation(true);
                lastMilestone.current = currentMinutes;

                setTimeout(() => {
                    setShowAppreciation(false);
                }, 5000);
            }
        } else {
            // Reset if mode is not running, if desired, or keep track
        }

        // Reset if new session (elapsed near 0)
        const totalSeconds = (duration || 25) * 60;
        if ((totalSeconds - timeLeft) < 10) {
            lastMilestone.current = 0;
        }

    }, [timeLeft, mode, duration]);

    // Focus Music Logic (Persistent)
    const bgMusicRef = useRef(null);
    const { isMusicEnabled, currentTrack, playlist } = settings;

    // Ensure we have a track selected if none is set
    useEffect(() => {
        if (!currentTrack && playlist && playlist.length > 0) {
            updateSettings({ currentTrack: playlist[0] });
        }
    }, [playlist, currentTrack, updateSettings]);

    // Motivational Notification Service
    useEffect(() => {
        // Request permission on mount
        requestNotificationPermission();

        // Start the service with current settings and data
        if (settings.motivationalNotificationsEnabled) {
            startNotificationService(settings, { tasks, goals, habits }, addSystemNotification);
        }

        return () => {
            stopNotificationService();
        };
    }, [settings.motivationalNotificationsEnabled, settings.motivationalNotificationInterval]);

    // Re-sync notification data when tasks/goals/habits change
    useEffect(() => {
        if (settings.motivationalNotificationsEnabled) {
            startNotificationService(settings, { tasks, goals, habits }, addSystemNotification);
        }
    }, [tasks, goals, habits]);

    // Unified Audio Sync Effect
    useEffect(() => {
        const audio = bgMusicRef.current;
        if (!audio || !currentTrack) return;

        // 1. Update Source if needed
        // Note: audio.src returns full absolute URL, currentTrack.src might be relative or different. 
        // We compare loosely or just rely on the fact that execution is fast. 
        // Better to check if src actually needs update to avoid resetting playback position needlessly, 
        // though for bg music loops it's less critical.
        // For simplicity and robustness on track change:

        const updateSource = async () => {
            // Check if source is actually different to avoid reload
            // (Simple string check might fail if browser resolves relative paths, but our inputs are absolute HTTP URLs or blobs)
            if (audio.src !== currentTrack.src) {
                audio.src = currentTrack.src;
                audio.load();
            }

            try {
                if (mode === 'running' && isMusicEnabled) {
                    await audio.play();
                } else {
                    audio.pause();
                }
            } catch (err) {
                console.error("Audio playback error:", err);
            }
        };

        updateSource();

    }, [mode, isMusicEnabled, currentTrack]); // Re-run if any dependency changes

    // Auto-play next track
    const handleTrackEnded = () => {
        if (!playlist || playlist.length === 0) return;

        const currentIndex = playlist.findIndex(t => t.id === currentTrack?.id);
        const nextIndex = (currentIndex + 1) % playlist.length;
        updateSettings({ currentTrack: playlist[nextIndex] });
    };

    // ... (notification logic remains same)

    const handleCloseModal = () => {
        setShowCompletionModal(false);
        // Keep the 'completed' state so the Focus Time page can still ask
        // "Did you finish it?" and offer the eye-rest break.
        if (alarmAudioRef.current) {
            alarmAudioRef.current.pause();
            alarmAudioRef.current.currentTime = 0;
        }
    };

    return (
        <div className="layout">
            {/* Arrival: one calm moment the first time the window is shown each day (RIT-1, RIT-2) */}
            <Arrival />

            <Sidebar drawerOpen={drawerOpen} onDrawerChange={setDrawerOpen} />
            <main className="content">
                <header className="header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', zIndex: 100 }}>

                    {/* Rescue Button for Stuck State */}
                    {isRescueMode && (
                        <button
                            onClick={() => setMiniTimer(false)}
                            style={{
                                position: 'absolute',
                                left: '50%',
                                top: '50%',
                                transform: 'translate(-50%, -50%)',
                                zIndex: 1000,
                                background: 'var(--primary-color)',
                                color: 'white',
                                border: 'none',
                                padding: '8px 16px',
                                borderRadius: '20px',
                                cursor: 'pointer',
                                fontWeight: 'bold',
                                boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                                whiteSpace: 'nowrap'
                            }}
                        >
                            ⤢ Restore Full Screen
                        </button>
                    )}

                    {showAppreciation && <AppreciationMessage message={appreciationMessage} />}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                        <button
                            type="button"
                            className={`sb-open-btn ${settings.sidebar?.mode === 'auto' ? 'is-auto' : ''}`}
                            onClick={() => setDrawerOpen(true)}
                            aria-label="Open menu"
                            title="Open menu"
                        >
                            <Menu size={20} aria-hidden="true" />
                        </button>
                        {mode === 'running' && (
                            <div style={{
                                background: 'rgba(var(--primary-rgb), 0.15)',
                                color: 'var(--primary-color)',
                                padding: '5px 15px',
                                borderRadius: '20px',
                                fontWeight: 'bold',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                border: '1px solid var(--primary-color)',
                                boxShadow: '0 2px 8px rgba(var(--primary-rgb), 0.2)'
                            }}>
                                <Clock size={16} />
                                <span>{formatTime(timeLeft)}</span>
                            </div>
                        )}
                    </div>

                    <div className="hd-cluster">
                        {rewards.enabled && rewards.ready && (
                            <CoinPill balance={rewards.balance} level={rewards.level} onOpen={() => navigate('/momentum')} />
                        )}
                        <NotificationMenu
                            tasks={taskNotifications}
                            messages={systemNotifications}
                            enabled={!!settings.notificationsEnabled}
                            onDismissMessage={(id) => setSystemNotifications(prev => prev.filter(n => n.id !== id))}
                            onClearMessages={() => setSystemNotifications([])}
                            onOpenTasks={() => navigate('/tasks')}
                            onOpenSettings={() => navigate('/settings')}
                        />
                        <ProfileMenu
                            profile={profile}
                            shortcuts={settings.shortcuts}
                            theme={theme}
                            setTheme={setTheme}
                            onOpenProfile={() => navigate('/profile')}
                            onOpenSettings={() => navigate('/settings')}
                        />
                    </div>
                </header>
                <div className="page-content">
                    <Outlet />
                </div>
            </main>

            {/* Global Alarm Audio */}
            <audio ref={alarmAudioRef} loop>
                <source src="https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3" type="audio/mpeg" />
                <source src="https://actions.google.com/sounds/v1/alarms/alarm_clock.ogg" type="audio/ogg" />
            </audio>

            {/* Global Focus Background Music */}
            <audio ref={bgMusicRef} loop={false} onEnded={handleTrackEnded} />

            {/* Global Completion Modal */}
            {
                showCompletionModal && (
                    <div style={{
                        position: 'fixed',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        background: 'rgba(0,0,0,0.5)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        zIndex: 1000
                    }}>
                        <div className="glass-panel" style={{ maxWidth: '400px', textAlign: 'center', padding: '30px' }}>
                            <div style={{ fontSize: '4rem', marginBottom: '15px' }}>🏆</div>
                            <h2 style={{ color: 'var(--primary-color)', marginBottom: '10px' }}>Session Completed!</h2>
                            <h3 style={{ margin: '0 0 15px 0' }}>You made it!</h3>
                            <p style={{ marginBottom: '20px', color: 'var(--text-color)', fontStyle: 'italic' }}>"{randomQuote}"</p>
                            <button
                                onClick={handleCloseModal}
                                style={{
                                    background: 'var(--primary-color)',
                                    color: 'white',
                                    border: 'none',
                                    padding: '10px 20px',
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    fontWeight: 'bold'
                                }}
                            >
                                Awesome!
                            </button>
                        </div>
                    </div>
                )
            }

        </div >
    );
};

export default Layout;
