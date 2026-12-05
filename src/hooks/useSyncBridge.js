import { useEffect, useRef, useState } from 'react';
import { sync, onSyncApplied, onSyncNeedsDecision } from '../platform';
import { useTasks } from '../context/TasksContext';
import { useGoals } from '../context/GoalsContext';
import { useHabits } from '../context/HabitsContext';
import { useRewards } from '../context/RewardsContext';
import { useConfirm } from '../context/ConfirmContext';

/*
 * Cloud sync in the window (SYNC-1, step 4a-1). The engine runs in the main process; this hook only
 *  - reloads the shared contexts when the cloud changed local data (sync:applied), and returns a number that
 *    goes up each time so the layout can remount the open page (pages that load on mount reload too);
 *  - asks the first-sync question when this PC holds another account's data (sync:needsDecision).
 * Mount once, in the layout.
 */
export const useSyncBridge = () => {
    const [version, setVersion] = useState(0);
    const confirm = useConfirm();
    const { refreshTasks } = useTasks();
    const { refreshGoals } = useGoals();
    const { refreshHabits } = useHabits();
    const rewards = useRewards();

    // Latest functions without re-subscribing.
    const fns = useRef({});
    fns.current = { refreshTasks, refreshGoals, refreshHabits, refreshRewards: rewards.refresh };

    useEffect(() => onSyncApplied((tables) => {
        if (!Array.isArray(tables) || !tables.length) return;
        const f = fns.current;
        [f.refreshTasks, f.refreshGoals, f.refreshHabits]
            .forEach(fn => { try { Promise.resolve(fn && fn()).catch(() => {}); } catch { /* keep going */ } });
        try { Promise.resolve(f.refreshRewards && f.refreshRewards({ quiet: true })).catch(() => {}); } catch { /* keep going */ }
        setVersion(v => v + 1);
    }), []);

    const asking = useRef(false);
    useEffect(() => {
        const ask = async (email) => {
            if (asking.current) return;
            asking.current = true;
            try {
                let wipe = false;
                const keep = await confirm({
                    title: 'This PC already has other data',
                    body: `This PC holds data from a different account. Keep it and add it to ${email || 'this account'}, or remove it first and start from what is in the cloud?`,
                    confirmLabel: 'Keep both and sync',
                    cancelLabel: 'Decide later',
                    alternative: { label: "Remove this PC's data first", onSelect: () => { wipe = true; } },
                });
                if (keep) await sync.decide('merge');
                else if (wipe) await sync.decide('wipeLocal');
            } finally { asking.current = false; }
        };
        const off = onSyncNeedsDecision((info) => ask(info && info.email));
        sync.status().then((s) => { if (s && s.needsDecision) ask(s.email); });
        return off;
    }, [confirm]);

    return version;
};
