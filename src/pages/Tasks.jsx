import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { AlertCircle, Plus } from 'lucide-react';
import { useTasks } from '../context/TasksContext';
import { useToast } from '../context/ToastContext';
import { useTimerContext } from '../context/TimerContext';
import Button from '../components/Button';
import Modal from '../components/Modal';
import TaskWindow from '../components/TaskWindow';
import IconPicker from '../components/IconPicker';
import TodayFocusPanel from '../components/tasks/TodayFocusPanel';
import ProgressPanel from '../components/tasks/ProgressPanel';
import FocusPicker from '../components/tasks/FocusPicker';
import RescheduleModal from '../components/tasks/RescheduleModal';
import CategoryCard from '../components/tasks/CategoryCard';
import NewTaskModal from '../components/tasks/NewTaskModal';
import {
    dayKey, isInTodayFocus, getCarryOverCandidates, getFocusProgress, buildNudges,
    computeProgress, categoryStats, completionsOnDay, truncate, MAX_VISIBLE_NUDGES,
    LEGACY_DEFAULT_CATEGORIES,
} from '../utils/taskInsights';
import '../components/tasks/tasks.css';

// Per-viewer UI memory. Storage can be unavailable; the page works without it.
const readStore = (key, fallback) => {
    try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
    } catch {
        return fallback;
    }
};
const writeStore = (key, value) => {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // ignore
    }
};

const Tasks = () => {
    const {
        tasks, completions, loading, addTask, deleteTask, toggleTaskStatus, updateTask,
        updateTaskStatus, updateTaskPriority, setTodayFocus,
    } = useTasks();
    const { showToast } = useToast();
    const timer = useTimerContext();
    const navigate = useNavigate();

    // Categories with icons
    const [categories, setCategories] = useState(() => {
        try {
            const saved = localStorage.getItem('task_categories_v2');
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed)) {
                    // Filter out Today's Focus if it exists (cleanup)
                    return parsed.filter(c => c.name !== "Today's Focus");
                }
            }

            // Migrate from old format
            const oldCategories = localStorage.getItem('task_categories');
            if (oldCategories) {
                const oldList = JSON.parse(oldCategories);
                if (Array.isArray(oldList)) {
                    return oldList.map(name => ({
                        name,
                        icon: getDefaultIcon(name)
                    }));
                }
            }
        } catch (e) {
            console.error('Failed to load categories:', e);
        }

        // No ready-made categories: the user creates their own (ownership, own mental model).
        return [];
    });

    // Window management state - persist open windows across navigation
    const [openWindows, setOpenWindows] = useState(() => {
        const saved = sessionStorage.getItem('desktop_open_windows');
        return saved ? JSON.parse(saved) : [];
    });
    const [minimizedWindows, setMinimizedWindows] = useState(() => {
        const saved = sessionStorage.getItem('desktop_minimized_windows');
        return saved ? JSON.parse(saved) : [];
    });
    const [windowPositions, setWindowPositions] = useState(() => {
        const saved = localStorage.getItem('desktop_window_positions');
        return saved ? JSON.parse(saved) : {};
    });
    const [windowSizes, setWindowSizes] = useState(() => {
        const saved = sessionStorage.getItem('desktop_window_sizes');
        return saved ? JSON.parse(saved) : {};
    });
    const [topZIndex, setTopZIndex] = useState(1);

    // Modal states
    const [isNewTaskModalOpen, setIsNewTaskModalOpen] = useState(false);
    const [isNewCategoryModalOpen, setIsNewCategoryModalOpen] = useState(false);
    const [isIconPickerOpen, setIsIconPickerOpen] = useState(false);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [isPickerOpen, setIsPickerOpen] = useState(false);
    const [isRescheduleOpen, setIsRescheduleOpen] = useState(false);
    const [isCategoryLimitModalOpen, setIsCategoryLimitModalOpen] = useState(false);
    const [isContentBlurred, setIsContentBlurred] = useState(() => {
        const saved = localStorage.getItem('isContentBlurred');
        return saved ? JSON.parse(saved) : false;
    });

    const toggleContentBlur = () => {
        setIsContentBlurred(!isContentBlurred);
    };

    // Persist blur state and auto-clean
    useEffect(() => {
        if (openWindows.length === 0 && isContentBlurred) {
            setIsContentBlurred(false);
            localStorage.setItem('isContentBlurred', 'false');
        }
    }, [openWindows]);

    useEffect(() => {
        localStorage.setItem('isContentBlurred', JSON.stringify(isContentBlurred));
    }, [isContentBlurred]);

    const [itemToDelete, setItemToDelete] = useState(null);
    const [deleteType, setDeleteType] = useState(null); // 'task' or 'category'

    // New task form: which category it opens with, and whether "Add to today" starts on.
    const [taskFormDefaults, setTaskFormDefaults] = useState({ category: '', toToday: false });
    // When there are no categories yet, creating a task first asks for a category,
    // then continues to the task form.
    const [pendingTaskAfterCategory, setPendingTaskAfterCategory] = useState(null);

    // New category form
    const [newCategory, setNewCategory] = useState({ name: '', icon: '📁' });

    // Context menu
    const [contextMenu, setContextMenu] = useState(null);

    // Refs
    const containerRef = useRef(null);

    // One-time cleanup: older versions created General, Work, Personal, Study,
    // Goal and Events automatically. Remove the ones that hold no tasks.
    useEffect(() => {
        if (loading || readStore('task_default_categories_pruned', false)) return;
        const used = new Set(tasks.map(t => t.category));
        setCategories(prev => prev.filter(c => !LEGACY_DEFAULT_CATEGORIES.includes(c.name) || used.has(c.name)));
        writeStore('task_default_categories_pruned', true);
    }, [loading, tasks]);

    // "Now" ticks every minute so nudges, due labels and the day rollover stay current.
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const id = setInterval(() => setNow(new Date()), 60000);
        return () => clearInterval(id);
    }, []);
    const today = dayKey(now);

    // Dismissed nudges reset every day.
    const [dismissedNudges, setDismissedNudges] = useState(() => {
        const saved = readStore('tasks_nudges_dismissed', null);
        return saved && saved.day === dayKey() ? saved.ids : [];
    });
    const [carryDismissedDay, setCarryDismissedDay] = useState(() => readStore('tasks_carryover_dismissed_day', null));
    const [doneOpen, setDoneOpen] = useState(() => readStore('tasks_done_today_open', true));
    const [highlightFocus, setHighlightFocus] = useState(false);

    useEffect(() => {
        writeStore('tasks_nudges_dismissed', { day: today, ids: dismissedNudges });
    }, [dismissedNudges, today]);

    // Save categories to localStorage
    useEffect(() => {
        localStorage.setItem('task_categories_v2', JSON.stringify(categories));
    }, [categories]);

    // Save window positions
    useEffect(() => {
        localStorage.setItem('desktop_window_positions', JSON.stringify(windowPositions));
    }, [windowPositions]);

    // Save open windows to sessionStorage
    useEffect(() => {
        sessionStorage.setItem('desktop_open_windows', JSON.stringify(openWindows));
    }, [openWindows]);

    // Save minimized windows to sessionStorage
    useEffect(() => {
        sessionStorage.setItem('desktop_minimized_windows', JSON.stringify(minimizedWindows));
    }, [minimizedWindows]);

    // Save window sizes to sessionStorage
    useEffect(() => {
        sessionStorage.setItem('desktop_window_sizes', JSON.stringify(windowSizes));
    }, [windowSizes]);

    // ?focus=true (from the Dashboard) briefly highlights Today's Focus, which now leads the page.
    const [searchParams, setSearchParams] = useSearchParams();
    useEffect(() => {
        if (searchParams.get('focus') === 'true') {
            setHighlightFocus(true);
            const id = setTimeout(() => setHighlightFocus(false), 1600);
            return () => clearTimeout(id);
        }
    }, [searchParams]);

    // Add categories from existing tasks
    useEffect(() => {
        if (tasks.length > 0) {
            const usedCategories = [...new Set(tasks.map(t => t.category).filter(Boolean))];
            setCategories(prev => {
                const existingNames = prev.map(c => c.name);
                const newCategories = usedCategories
                    .filter(name => !existingNames.includes(name))
                    .map(name => ({ name, icon: getDefaultIcon(name) }));
                return newCategories.length ? [...prev, ...newCategories] : prev;
            });
        }
    }, [tasks]);

    // Helper to get default icon for category name
    function getDefaultIcon(name) {
        const iconMap = {
            'General': '📝',
            'Work': '💼',
            'Personal': '👤',
            'Study': '📚',
            'Goal': '🎯',
            'Events': '📅',
            'Shopping': '🛒',
            'Health': '💪',
            'Finance': '💰'
        };
        return iconMap[name] || '📁';
    }

    // ---------- Derived data ----------
    const categoriesByName = useMemo(
        () => Object.fromEntries(categories.map(c => [c.name, c])),
        [categories]
    );
    const focusProgress = useMemo(
        () => getFocusProgress({ tasks, completions, now }),
        [tasks, completions, now]
    );
    const nudges = useMemo(
        () => buildNudges({ focusTasks: focusProgress.open, now, dismissedIds: dismissedNudges }).slice(0, MAX_VISIBLE_NUDGES),
        [focusProgress.open, now, dismissedNudges]
    );
    const carryOverAll = useMemo(() => getCarryOverCandidates(tasks, now), [tasks, now]);
    const carryOver = carryDismissedDay === today ? [] : carryOverAll;
    const carryOverIds = useMemo(() => new Set(carryOverAll.map(t => t.id)), [carryOverAll]);
    const doneToday = useMemo(() => completionsOnDay(completions, now), [completions, now]);
    const stats = useMemo(() => computeProgress({ completions, tasks, now }), [completions, tasks, now]);
    const focusMinutesToday = timer?.getTodayMinutes ? timer.getTodayMinutes() : 0;

    // ---------- Window management ----------
    const openCategoryWindow = (category) => {
        if (minimizedWindows.includes(category.name)) {
            // Restore from minimized
            setMinimizedWindows(prev => prev.filter(n => n !== category.name));
            if (!openWindows.find(w => w.name === category.name)) {
                setOpenWindows(prev => [...prev, category]);
            }
        } else if (!openWindows.find(w => w.name === category.name)) {
            // Open new window
            const offset = openWindows.length * 30;
            setWindowPositions(prev => ({
                ...prev,
                [category.name]: prev[category.name] || { x: 150 + offset, y: 80 + offset }
            }));
            setWindowSizes(prev => ({
                ...prev,
                [category.name]: prev[category.name] || { width: 700, height: 500 }
            }));
            setOpenWindows(prev => [...prev, { ...category, zIndex: topZIndex + 1 }]);
            setTopZIndex(prev => prev + 1);
        }
        bringToFront(category.name);
    };

    const closeWindow = (name) => {
        setOpenWindows(prev => prev.filter(w => w.name !== name));
    };

    const minimizeWindow = (name) => {
        setOpenWindows(prev => prev.filter(w => w.name !== name));
        if (!minimizedWindows.includes(name)) {
            setMinimizedWindows(prev => [...prev, name]);
        }
    };

    const maximizeWindow = (name) => {
        setOpenWindows(prev => prev.map(w =>
            w.name === name ? { ...w, isMaximized: !w.isMaximized } : w
        ));
    };

    const bringToFront = (name) => {
        const newZ = topZIndex + 1;
        setTopZIndex(newZ);
        setOpenWindows(prev => prev.map(w =>
            w.name === name ? { ...w, zIndex: newZ } : w
        ));
    };

    const handlePositionChange = (name, position) => {
        setWindowPositions(prev => ({ ...prev, [name]: position }));
    };

    const handleSizeChange = (name, size) => {
        setWindowSizes(prev => ({ ...prev, [name]: size }));
    };

    // Open Today's Focus as a board window
    const openFocusWindow = () => {
        const focusWindowName = "Today's Focus";
        if (minimizedWindows.includes(focusWindowName)) {
            setMinimizedWindows(prev => prev.filter(n => n !== focusWindowName));
            bringToFront(focusWindowName);
            return;
        }

        if (!openWindows.find(w => w.name === focusWindowName)) {
            setOpenWindows(prev => [...prev, {
                name: focusWindowName,
                icon: '📌',
                type: 'focus', // Special identifier
                zIndex: Math.max(...prev.map(w => w.zIndex || 0), 0) + 1
            }]);
            setWindowPositions(prev => ({
                ...prev,
                [focusWindowName]: { x: 100, y: 100 }
            }));
        } else {
            bringToFront(focusWindowName);
        }
    };

    // ---------- Task actions ----------
    const openNewTaskModal = (categoryName, { toToday = false } = {}) => {
        if (categories.length === 0) {
            // Categories come first, and the user names them.
            setPendingTaskAfterCategory({ toToday });
            setIsNewCategoryModalOpen(true);
            return;
        }
        const valid = categories.some(c => c.name === categoryName);
        setTaskFormDefaults({ category: valid ? categoryName : categories[0].name, toToday });
        setIsNewTaskModalOpen(true);
    };

    // ?new=1 (from the command palette, NAV-2) opens the new-task form.
    useEffect(() => {
        if (searchParams.get('new') !== '1' || loading) return;
        setSearchParams({}, { replace: true });
        openNewTaskModal(undefined, { toToday: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchParams, loading]);

    const handleCreateTask = async (taskToCreate, { addToToday }) => {
        try {
            await addTask(taskToCreate);
            setIsNewTaskModalOpen(false);
            showToast(addToToday ? 'Task created and added to today' : 'Task created', 'success');
        } catch {
            showToast('Could not save the task. Restart the app if this keeps happening.', 'error');
        }
    };

    const handleDeleteTask = async (id) => {
        setItemToDelete(id);
        setDeleteType('task');
        setIsDeleteModalOpen(true);
    };

    const confirmDelete = async () => {
        if (deleteType === 'task' && itemToDelete) {
            await deleteTask(itemToDelete);
            showToast('Task deleted', 'success');
        } else if (deleteType === 'category' && itemToDelete) {
            setCategories(prev => prev.filter(c => c.name !== itemToDelete));
            closeWindow(itemToDelete);
            setMinimizedWindows(prev => prev.filter(n => n !== itemToDelete));
            showToast(`Category "${itemToDelete}" deleted`, 'success');
        }
        setIsDeleteModalOpen(false);
        setItemToDelete(null);
        setDeleteType(null);
    };

    const handleCompleteFocusTask = async (task) => {
        await updateTaskStatus(task.id, 'completed');
        const remaining = focusProgress.open.length - 1;
        showToast(
            remaining > 0 ? `Done: ${truncate(task.title, 32)}. ${remaining} to go.` : 'That\'s everything you picked for today.',
            'success'
        );
    };

    // ▶ Focus: commit to the task (In progress) and open Focus Time.
    const handleStartFocus = useCallback(async (task) => {
        if (task.status === 'pending') {
            await updateTaskStatus(task.id, 'progress');
        }
        navigate('/focus', { state: { autoStart: true, taskId: task.id, taskTitle: task.title, timestamp: Date.now() } });
    }, [updateTaskStatus, navigate]);

    const handleRemoveFromFocus = async (task) => {
        await setTodayFocus([task.id], false);
        showToast(`Moved out of today. It's still in ${task.category || 'its category'}.`, 'info');
    };

    const handlePickerConfirm = async (ids) => {
        await setTodayFocus(ids, true);
        setIsPickerOpen(false);
        showToast(ids.length === 1 ? 'Added 1 task to today' : `Added ${ids.length} tasks to today`, 'success');
    };

    const handleCarryAdd = async () => {
        const ids = carryOverAll.map(t => t.id);
        await setTodayFocus(ids, true);
        showToast(ids.length === 1 ? 'Added it back to today' : `Added ${ids.length} tasks back to today`, 'success');
    };

    // "Not now": clear the old focus flag. The tasks stay in their categories, untouched.
    const handleCarryDismiss = async () => {
        setCarryDismissedDay(today);
        writeStore('tasks_carryover_dismissed_day', today);
        await setTodayFocus(carryOverAll.map(t => t.id), false);
    };

    const handleNudgeAction = (nudge) => {
        if (nudge.action === 'reschedule') {
            setIsRescheduleOpen(true);
            return;
        }
        const task = focusProgress.open.find(t => t.id === nudge.taskId);
        if (task) handleStartFocus(task);
    };

    const handleNudgeDismiss = (nudge) => {
        setDismissedNudges(prev => (prev.includes(nudge.id) ? prev : [...prev, nudge.id]));
    };

    const handleSetDue = async (task, iso) => {
        await updateTask(task.id, { due_at: iso });
        showToast(iso ? `New date set for ${truncate(task.title, 32)}` : 'Date removed', 'success');
    };

    const toggleDoneOpen = () => {
        setDoneOpen(prev => {
            writeStore('tasks_done_today_open', !prev);
            return !prev;
        });
    };

    // ---------- Category actions ----------
    const CATEGORY_LIMIT = 15;

    const handleCreateCategory = () => {
        if (!newCategory.name.trim()) return;

        // Check category limit
        if (categories.length >= CATEGORY_LIMIT) {
            setIsNewCategoryModalOpen(false);
            setIsCategoryLimitModalOpen(true);
            return;
        }

        if (categories.some(c => c.name.toLowerCase() === newCategory.name.trim().toLowerCase())) {
            showToast('Category already exists', 'error');
            return;
        }

        const category = {
            name: newCategory.name.trim(),
            icon: newCategory.icon || '📁'
        };

        setCategories(prev => [...prev, category]);
        setNewCategory({ name: '', icon: '📁' });
        setIsNewCategoryModalOpen(false);
        showToast('Category created!', 'success');

        if (isNewTaskModalOpen) {
            // Created from inside the task form: select it there.
            setTaskFormDefaults(prev => ({ ...prev, category: category.name }));
        } else if (pendingTaskAfterCategory) {
            // First category: continue straight to the task the user wanted to add.
            setTaskFormDefaults({ category: category.name, toToday: pendingTaskAfterCategory.toToday });
            setPendingTaskAfterCategory(null);
            setIsNewTaskModalOpen(true);
        }
    };

    const closeCategoryModal = () => {
        setIsNewCategoryModalOpen(false);
        setPendingTaskAfterCategory(null);
    };

    const handleCategoryMenu = (e, category) => {
        e.preventDefault();
        setContextMenu({
            type: 'category',
            x: e.clientX,
            y: e.clientY,
            data: category
        });
    };

    const handleTaskContextMenu = (e, task) => {
        e.preventDefault();
        setContextMenu({
            type: 'task',
            x: e.clientX,
            y: e.clientY,
            data: task
        });
    };

    const handleDeleteCategory = (category) => {
        setItemToDelete(category.name);
        setDeleteType('category');
        setIsDeleteModalOpen(true);
        setContextMenu(null);
    };

    // Close context menu on click outside
    useEffect(() => {
        const handleClick = () => setContextMenu(null);
        document.addEventListener('click', handleClick);
        return () => document.removeEventListener('click', handleClick);
    }, []);

    // Get tasks for a category
    const getTasksForCategory = (categoryName) => {
        return tasks.filter(t => t.category === categoryName);
    };

    return (
        <div className="desktop-container" ref={containerRef}>
            {/* Desktop Background Grid Pattern */}
            <div className="desktop-background"></div>

            <div className={`tk-page tk-scroll ${isContentBlurred ? 'blurred' : ''}`}>
                <header className="tk-header">
                    <div>
                        <h1 className="tk-title">Tasks</h1>
                        <p className="tk-date">{format(now, 'EEEE, d MMMM')}</p>
                    </div>
                    <button type="button" className="tk-btn tk-btn-primary tk-btn-lg" onClick={() => openNewTaskModal()}>
                        <Plus size={16} /> New task
                    </button>
                </header>

                <div className="tk-top">
                    <TodayFocusPanel
                        now={now}
                        progress={focusProgress}
                        nudges={nudges}
                        carryOver={carryOver}
                        categoriesByName={categoriesByName}
                        doneToday={doneToday}
                        hasAnyTasks={tasks.some(t => t.status !== 'completed')}
                        highlight={highlightFocus}
                        doneOpen={doneOpen}
                        onToggleDone={toggleDoneOpen}
                        onComplete={handleCompleteFocusTask}
                        onStartFocus={handleStartFocus}
                        onRemove={handleRemoveFromFocus}
                        onOpenPicker={() => setIsPickerOpen(true)}
                        onCreateTask={() => openNewTaskModal(undefined, { toToday: true })}
                        onOpenWindow={openFocusWindow}
                        onCarryAdd={handleCarryAdd}
                        onCarryDismiss={handleCarryDismiss}
                        onNudgeAction={handleNudgeAction}
                        onNudgeDismiss={handleNudgeDismiss}
                    />
                    <ProgressPanel
                        stats={stats}
                        focusMinutesToday={focusMinutesToday}
                        dailyGoalHours={timer?.dailyGoalHours}
                        onReschedule={() => setIsRescheduleOpen(true)}
                    />
                </div>

                <section className="tk-cats-section" aria-labelledby="tk-cats-title">
                    <div className="tk-section-head">
                        <h2 id="tk-cats-title" className="tk-section-title">
                            Categories <span className="tk-pill">{categories.length}</span>
                        </h2>
                        {categories.length > 0 && <span className="tk-section-hint">Open a category to see its board</span>}
                    </div>
                    {categories.length === 0 && (
                        <div className="tk-card tk-cats-empty">
                            <span className="tk-empty-icon"><Plus size={22} /></span>
                            <div>
                                <h3>Make this space yours</h3>
                                <p>
                                    Categories are your own lists: a class, a project, home, a side hustle.
                                    Create your first one, then add tasks to it.
                                </p>
                            </div>
                            <button type="button" className="tk-btn tk-btn-primary" onClick={() => setIsNewCategoryModalOpen(true)}>
                                <Plus size={15} /> Create a category
                            </button>
                        </div>
                    )}
                    <div className="tk-cats" hidden={categories.length === 0}>
                        {categories.map(category => (
                            <CategoryCard
                                key={category.name}
                                category={category}
                                stats={categoryStats({ tasks, completions, categoryName: category.name, now })}
                                onOpen={openCategoryWindow}
                                onAddTask={(name) => openNewTaskModal(name)}
                                onMore={handleCategoryMenu}
                            />
                        ))}
                        <button
                            type="button"
                            className="tk-cat tk-cat-new"
                            onClick={() => setIsNewCategoryModalOpen(true)}
                        >
                            <span className="tk-cat-new-icon"><Plus size={18} /></span>
                            New category
                        </button>
                    </div>
                </section>
            </div>

            {/* Open Windows */}
            {openWindows.map((window) => {
                const isFocusWindow = window.type === 'focus';
                const windowTasks = isFocusWindow
                    ? tasks.filter(t => isInTodayFocus(t, now))
                    : getTasksForCategory(window.name);

                return (
                    <TaskWindow
                        key={window.name}
                        id={window.name}
                        title={window.name}
                        icon={window.icon}
                        tasks={windowTasks}
                        allowAddTask={!isFocusWindow}
                        showCategory={isFocusWindow}
                        isMinimized={false}
                        isMaximized={window.isMaximized || false}
                        position={windowPositions[window.name] || { x: 150, y: 80 }}
                        size={windowSizes[window.name] || { width: 700, height: 500 }}
                        zIndex={window.zIndex || 1}
                        onClose={closeWindow}
                        onMinimize={minimizeWindow}
                        onMaximize={maximizeWindow}
                        onFocus={() => bringToFront(window.name)}
                        onPositionChange={handlePositionChange}
                        onSizeChange={handleSizeChange}
                        onTaskToggle={toggleTaskStatus}
                        onTaskDelete={deleteTask}
                        onTaskStatusChange={updateTaskStatus}
                        onTaskPriorityChange={updateTaskPriority}
                        onAddTask={() => openNewTaskModal(window.name)}
                        onTaskContextMenu={handleTaskContextMenu}
                        isBlurred={isContentBlurred}
                        onToggleBlur={toggleContentBlur}
                    />
                );
            })}

            {/* Minimized Windows Dock */}
            {minimizedWindows.length > 0 && (
                <div className={`minimized-dock ${isContentBlurred ? 'blurred' : ''}`}>
                    {minimizedWindows.map(name => {
                        const category = categories.find(c => c.name === name);
                        return (
                            <button
                                key={name}
                                className="dock-item"
                                onClick={() => openCategoryWindow(category || { name, icon: '📁' })}
                                title={name}
                            >
                                <span className="dock-icon">{category?.icon || '📁'}</span>
                                <span className="dock-label">{name}</span>
                            </button>
                        );
                    })}
                </div>
            )}

            {/* Context Menu */}
            {contextMenu && (
                <div
                    className="context-menu"
                    style={{ top: contextMenu.y, left: contextMenu.x }}
                    onClick={(e) => e.stopPropagation()}
                >
                    {contextMenu.type === 'category' ? (
                        <>
                            <div className="context-menu-header">
                                <span className="context-menu-icon">{contextMenu.data.icon}</span>
                                <span className="context-menu-title">{contextMenu.data.name}</span>
                            </div>
                            <div className="context-divider"></div>
                            <button className="context-btn" onClick={() => {
                                openCategoryWindow(contextMenu.data);
                                setContextMenu(null);
                            }}>
                                <span className="context-btn-icon open">⎋</span>
                                <span>Open</span>
                            </button>
                            <button className="context-btn" onClick={() => {
                                openNewTaskModal(contextMenu.data.name);
                                setContextMenu(null);
                            }}>
                                <span className="context-btn-icon add">+</span>
                                <span>Add Task</span>
                            </button>
                            <div className="context-divider"></div>
                            <button
                                className="context-btn danger"
                                onClick={() => handleDeleteCategory(contextMenu.data)}
                            >
                                <span className="context-btn-icon delete">✕</span>
                                <span>Delete Category</span>
                            </button>
                        </>
                    ) : (
                        <>
                            <div className="context-menu-header">
                                <span className="context-menu-title">{contextMenu.data.title}</span>
                            </div>
                            <div className="context-divider"></div>
                            <button className="context-btn" onClick={() => {
                                toggleTaskStatus(contextMenu.data.id, contextMenu.data.status);
                                setContextMenu(null);
                            }}>
                                <span className="context-btn-icon complete">{contextMenu.data.status === 'completed' ? '○' : '✓'}</span>
                                <span>{contextMenu.data.status === 'completed' ? 'Mark Undone' : 'Mark Complete'}</span>
                            </button>
                            <div className="context-divider"></div>
                            <button
                                className="context-btn danger"
                                onClick={() => {
                                    handleDeleteTask(contextMenu.data.id);
                                    setContextMenu(null);
                                }}
                            >
                                <span className="context-btn-icon delete">✕</span>
                                <span>Delete Task</span>
                            </button>
                        </>
                    )}
                </div>
            )}

            {/* Today's Focus picker (TASK-1, TASK-2) */}
            <FocusPicker
                isOpen={isPickerOpen}
                onClose={() => setIsPickerOpen(false)}
                tasks={tasks}
                categories={categories}
                carryOverIds={carryOverIds}
                openFocusCount={focusProgress.open.length}
                now={now}
                onConfirm={handlePickerConfirm}
                onCreateTask={() => { setIsPickerOpen(false); openNewTaskModal(undefined, { toToday: true }); }}
            />

            {/* Needs a new date */}
            <RescheduleModal
                isOpen={isRescheduleOpen}
                onClose={() => setIsRescheduleOpen(false)}
                tasks={stats.needNewDate}
                categoriesByName={categoriesByName}
                now={now}
                onSetDue={handleSetDue}
            />

            {/* New Task */}
            <NewTaskModal
                isOpen={isNewTaskModalOpen}
                onClose={() => setIsNewTaskModalOpen(false)}
                categories={categories}
                initialCategory={taskFormDefaults.category}
                initialToToday={taskFormDefaults.toToday}
                onCreate={handleCreateTask}
                onNewCategory={() => setIsNewCategoryModalOpen(true)}
            />

            {/* New Category Modal */}
            <Modal isOpen={isNewCategoryModalOpen} onClose={closeCategoryModal} title={categories.length === 0 ? 'Create your first category' : 'New Category'}>
                {categories.length === 0 && (
                    <p className="tk-picker-intro" style={{ marginBottom: '16px' }}>
                        Group your tasks the way you think about your life. You can add more categories any time.
                    </p>
                )}
                <div style={{ marginBottom: '15px' }}>
                    <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500' }}>Category Name</label>
                    <input
                        type="text"
                        value={newCategory.name}
                        onChange={e => setNewCategory({ ...newCategory, name: e.target.value })}
                        placeholder="e.g. Shopping"
                        className="anime-input"
                        autoFocus
                    />
                </div>
                <div style={{ marginBottom: '15px' }}>
                    <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500' }}>Icon</label>
                    <div className="icon-selector">
                        <button
                            type="button"
                            className="selected-icon-btn"
                            onClick={() => setIsIconPickerOpen(true)}
                        >
                            <span className="icon-preview">{newCategory.icon}</span>
                            <span className="change-text">Change</span>
                        </button>
                    </div>
                </div>
                <div style={{ marginTop: '20px', textAlign: 'right' }}>
                    <Button onClick={handleCreateCategory}>Add Category</Button>
                </div>
            </Modal>

            {/* Icon Picker */}
            {isIconPickerOpen && (
                <IconPicker
                    selectedIcon={newCategory.icon}
                    onSelect={(icon) => setNewCategory({ ...newCategory, icon })}
                    onClose={() => setIsIconPickerOpen(false)}
                />
            )}

            {/* Delete Confirmation Modal */}
            <Modal isOpen={isDeleteModalOpen} onClose={() => setIsDeleteModalOpen(false)} title={`Delete ${deleteType === 'task' ? 'Task' : 'Category'}`}>
                <div style={{ padding: '20px', textAlign: 'center' }}>
                    <p style={{ marginBottom: '20px', color: 'var(--text-color)' }}>
                        {deleteType === 'task'
                            ? 'Are you sure you want to delete this task?'
                            : `Delete category "${itemToDelete}"? Tasks will keep their category but won't be listed under it.`
                        }
                    </p>
                    <div style={{ display: 'flex', justifyContent: 'center', gap: '10px' }}>
                        <Button onClick={() => setIsDeleteModalOpen(false)} style={{ background: 'var(--card-bg)', color: 'var(--text-color)' }}>Cancel</Button>
                        <Button onClick={confirmDelete} style={{ background: '#ff4444', color: 'white' }}>Delete</Button>
                    </div>
                </div>
            </Modal>

            {/* Category Limit Modal */}
            <Modal isOpen={isCategoryLimitModalOpen} onClose={() => setIsCategoryLimitModalOpen(false)} title="">
                <div style={{
                    textAlign: 'center',
                    padding: '30px 20px',
                    maxWidth: '500px'
                }}>
                    <div style={{
                        marginBottom: '20px',
                        color: 'var(--primary-color)',
                        display: 'flex',
                        justifyContent: 'center'
                    }}>
                        <AlertCircle size={64} strokeWidth={1.5} />
                    </div>
                    <h3 style={{
                        margin: '0 0 16px',
                        fontSize: '1.3rem',
                        fontWeight: '600',
                        color: 'var(--text-color)'
                    }}>
                        You've Reached the Limit
                    </h3>
                    <p style={{
                        color: 'var(--text-muted)',
                        lineHeight: '1.6',
                        fontSize: '0.95rem',
                        margin: '0 0 24px'
                    }}>
                        You can only create <strong style={{ color: 'var(--primary-color)' }}>15 categories</strong>.
                        Too many categories can be overwhelming — focus on what truly matters!
                    </p>
                    <p style={{
                        color: 'var(--text-muted)',
                        fontSize: '0.85rem',
                        fontStyle: 'italic',
                        margin: '0 0 24px'
                    }}>
                        "Simplicity is the ultimate sophistication."
                    </p>
                    <Button
                        onClick={() => setIsCategoryLimitModalOpen(false)}
                        style={{
                            padding: '12px 32px',
                            fontSize: '1rem'
                        }}
                    >
                        Got it!
                    </Button>
                </div>
            </Modal>

            <style>{`
                .desktop-container {
                    width: 100%;
                    height: 100%;
                    position: relative;
                    overflow: hidden;
                    background: var(--bg-gradient);
                    border-radius: 16px;
                    display: flex;
                    flex-direction: column;
                }

                .tk-scroll.blurred,
                .minimized-dock.blurred {
                    filter: blur(8px);
                    pointer-events: none;
                    transition: filter 0.3s ease;
                }

                .tk-scroll,
                .minimized-dock {
                    transition: filter 0.3s ease;
                }

                .desktop-background {
                    position: absolute;
                    top: 0;
                    left: 0;
                    right: 0;
                    bottom: 0;
                    background-image:
                        radial-gradient(circle at 20% 30%, rgba(73, 136, 196, 0.04) 0%, transparent 50%),
                        radial-gradient(circle at 80% 70%, rgba(73, 136, 196, 0.04) 0%, transparent 50%);
                    pointer-events: none;
                }

                .minimized-dock {
                    position: absolute;
                    bottom: 20px;
                    left: 50%;
                    transform: translateX(-50%);
                    display: flex;
                    gap: 8px;
                    padding: 8px 16px;
                    background: var(--card-bg);
                    backdrop-filter: blur(20px);
                    -webkit-backdrop-filter: blur(20px);
                    border-radius: 16px;
                    border: 1px solid var(--border-color);
                    box-shadow: var(--glass-shadow);
                    z-index: 5;
                }

                .dock-item {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    padding: 8px 12px;
                    background: var(--card-elevated);
                    border: none;
                    border-radius: 10px;
                    color: var(--text-color);
                    cursor: pointer;
                    transition: all 0.2s;
                    font-size: 13px;
                }

                .dock-item:hover {
                    background: rgba(255, 255, 255, 0.15);
                    transform: translateY(-2px);
                }

                .dock-icon {
                    font-size: 18px;
                }

                .dock-label {
                    font-weight: 500;
                }

                .context-menu {
                    position: fixed;
                    background: rgba(28, 28, 32, 0.95);
                    backdrop-filter: blur(24px);
                    -webkit-backdrop-filter: blur(24px);
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    border-radius: 14px;
                    padding: 6px;
                    min-width: 200px;
                    box-shadow:
                        0 20px 50px -12px rgba(0, 0, 0, 0.6),
                        0 0 0 1px rgba(255, 255, 255, 0.06),
                        inset 0 1px 0 rgba(255, 255, 255, 0.04);
                    z-index: 10000;
                    animation: menu-fade 0.18s cubic-bezier(0.2, 0, 0, 1);
                    transform-origin: top left;
                }

                @keyframes menu-fade {
                    from { opacity: 0; transform: scale(0.92) translateY(-4px); }
                    to { opacity: 1; transform: scale(1) translateY(0); }
                }

                .context-menu-header {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    padding: 10px 12px 8px;
                }

                .context-menu-icon {
                    font-size: 18px;
                }

                .context-menu-title {
                    font-size: 13px;
                    font-weight: 600;
                    color: #f1f1f1;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    max-width: 160px;
                }

                .context-btn {
                    display: flex;
                    align-items: center;
                    gap: 12px;
                    width: 100%;
                    padding: 10px 12px;
                    border: none;
                    background: transparent;
                    color: rgba(255, 255, 255, 0.85);
                    font-size: 13px;
                    font-weight: 500;
                    cursor: pointer;
                    transition: all 0.15s ease;
                    text-align: left;
                    border-radius: 8px;
                }

                .context-btn:hover {
                    background: rgba(255, 255, 255, 0.08);
                    color: white;
                }

                .context-btn-icon {
                    width: 24px;
                    height: 24px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border-radius: 6px;
                    font-size: 13px;
                    font-weight: 600;
                }

                .context-btn-icon.open {
                    background: rgba(73, 136, 196, 0.2);
                    color: #4988C4;
                }

                .context-btn-icon.add {
                    background: rgba(74, 222, 128, 0.2);
                    color: #4ade80;
                    font-size: 16px;
                }

                .context-btn-icon.complete {
                    background: rgba(74, 222, 128, 0.2);
                    color: #4ade80;
                }

                .context-btn-icon.delete {
                    background: rgba(239, 68, 68, 0.15);
                    color: #ef4444;
                }

                .context-btn.danger {
                    color: rgba(239, 68, 68, 0.9);
                }

                .context-btn.danger:hover {
                    background: rgba(239, 68, 68, 0.12);
                    color: #ef4444;
                }

                .context-divider {
                    height: 1px;
                    background: rgba(255, 255, 255, 0.06);
                    margin: 4px 8px;
                }

                .icon-selector {
                    display: flex;
                    gap: 10px;
                }

                .selected-icon-btn {
                    display: flex;
                    align-items: center;
                    gap: 12px;
                    padding: 12px 20px;
                    background: var(--input-bg);
                    border: 1px solid var(--border-color);
                    border-radius: 12px;
                    cursor: pointer;
                    transition: all 0.2s;
                    color: var(--text-color);
                }

                .selected-icon-btn:hover {
                    border-color: var(--primary-color);
                }

                .icon-preview {
                    font-size: 28px;
                }

                .change-text {
                    font-size: 14px;
                    opacity: 0.7;
                }

                .anime-input {
                    width: 100%;
                    padding: 12px 16px;
                    border-radius: 12px;
                    background: var(--input-bg);
                    border: 1px solid var(--border-color);
                    color: var(--text-color);
                    font-size: 0.95rem;
                    transition: all 0.3s ease;
                    font-family: inherit;
                    box-sizing: border-box;
                }

                .anime-input:focus {
                    outline: none;
                    border-color: var(--primary-color);
                    box-shadow: 0 0 0 4px rgba(var(--primary-rgb), 0.15);
                }

                .anime-input::placeholder {
                    color: var(--text-muted);
                }

                input[type="datetime-local"] {
                    color-scheme: dark;
                }

                [data-theme='light'] input[type="datetime-local"] {
                    color-scheme: light;
                }
            `}</style>
        </div>
    );
};

export default Tasks;
