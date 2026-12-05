/* TEST ONLY (SHUUCHUU_TEST=1). A scripted stand-in for the sync engine so the smoke suite can drive the sync UI
 * (the fake auth backend has no cloud client, so the real engine never runs there).
 *
 * Driven from the renderer with  electronAPI.invoke('test-fake-sync', cmd)  where cmd is any of
 *   { status: {...patch} }     merge into the status and send 'sync:status'
 *   { results: { setDiaryPassphrase|signOut|resetDiaryCloud: [result, ...] } }   queued results (default: { ok: true })
 *   { onNow: {...patch} }      status patch applied (once) when the UI asks for sync:now
 *   { decision: true }         send 'sync:needsDecision'
 *   { clearCalls: true }
 * It answers { calls: [{ name, arg }], status }. */

const startStatus = () => ({
    state: 'synced', pending: 0, lastSyncedAt: new Date().toISOString(), error: null,
    diary: 'needsPassphrase', email: 'fake@shuuchuu.test', needsDecision: false,
});

const createFakeSync = ({ send, auth }) => {
    let status = startStatus();
    let calls = [];
    const queues = { setDiaryPassphrase: [], signOut: [], resetDiaryCloud: [] };
    let onNow = null;

    const emit = () => send('sync:status', status);
    const patch = (p) => { status = { ...status, ...p }; emit(); return status; };
    const take = (name) => (queues[name].length ? queues[name].shift() : { ok: true });

    const control = (cmd) => {
        if (cmd.clearCalls) calls = [];
        if (cmd.results) for (const k of Object.keys(cmd.results)) queues[k] = [...cmd.results[k]];
        if (cmd.onNow) onNow = cmd.onNow;
        if (cmd.status) patch(cmd.status); else if (!cmd.clearCalls && !cmd.results && !cmd.onNow && !cmd.decision) emit();
        if (cmd.decision) send('sync:needsDecision', { email: status.email });
        return { calls, status };
    };

    const handle = async (channel, arg) => {
        const name = channel.replace('sync:', '');
        if (name !== 'status') calls.push({ name, arg: arg === undefined ? null : arg });
        switch (name) {
            case 'status': return status;
            case 'now': {
                if (onNow) { const p = onNow; onNow = null; patch(p); }
                return status;
            }
            case 'decide': return patch({ needsDecision: false, state: 'syncing' });
            case 'signOut': {
                const res = take('signOut');
                if (res.ok) {
                    let authStatus = null;
                    try { const r = await auth.api.signOut(); authStatus = r && r.status; } catch { /* the fake auth keeps going */ }
                    patch({ state: 'off', pending: 0, error: null, diary: 'off', email: null, needsDecision: false });
                    return { ...res, status, auth: authStatus };
                }
                return { ...res, status };
            }
            case 'setDiaryPassphrase': {
                const res = take('setDiaryPassphrase');
                if (res.ok) patch({ diary: 'on' });
                return { ...res, status };
            }
            case 'clearDiaryPassphrase': return patch({ diary: 'needsPassphrase' });
            case 'resetDiaryCloud': {
                const res = take('resetDiaryCloud');
                if (res.ok) patch({ diary: 'needsPassphrase' });
                return { ...res, status };
            }
            default: return status;
        }
    };

    return { control, handle };
};

module.exports = { createFakeSync };
