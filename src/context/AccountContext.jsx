import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { auth, authAvailable, onAuthChanged } from '../platform';
import { useToast } from './ToastContext';
import AccountSheet from '../components/account/AccountSheet';

/*
 * Account (AUTH-1). Who is signed in, and the one Account sheet every entry point opens
 * (Settings, avatar menu, command palette, Welcome). The account is optional (D-2): signed out, the whole app works.
 * Tokens never get here; the main process only reports { signedIn, email, userId }.
 * Brief: docs/phase-one/briefs/cloud-sync.md (Step 3)
 */

const SIGNED_OUT = { signedIn: false, email: null, userId: null, resendSeconds: 60 };

const noop = () => {};
const Ctx = createContext({
    status: SIGNED_OUT, available: false, openAccount: noop, closeAccount: noop, signOut: async () => ({ ok: false }),
});

export const useAccount = () => useContext(Ctx);

export const AccountProvider = ({ children }) => {
    const [status, setStatus] = useState(SIGNED_OUT);
    const [sheet, setSheet] = useState(null); // null, or { view: 'signin' | 'signup' | 'forgot' | 'account' }
    const toast = useToast();
    const available = authAvailable();

    useEffect(() => {
        let alive = true;
        auth.status().then((s) => { if (alive && s) setStatus(s); });
        const off = onAuthChanged((s) => { if (s) setStatus(s); });
        return () => { alive = false; off(); };
    }, []);

    const openAccount = useCallback((view) => setSheet({ view: view || 'auto', key: Date.now() }), []);
    const closeAccount = useCallback(() => setSheet(null), []);

    const signOut = useCallback(async () => {
        const res = await auth.signOut(true);
        if (res.ok) {
            if (res.status) setStatus(res.status);
            toast?.showToast?.('Signed out. Your data is still on this PC.', 'info');
        }
        return res;
    }, [toast]);

    const value = useMemo(() => ({ status, available, openAccount, closeAccount, signOut }), [status, available, openAccount, closeAccount, signOut]);

    return (
        <Ctx.Provider value={value}>
            {children}
            {sheet && <AccountSheet key={sheet.key} initialView={sheet.view} status={status} onClose={closeAccount} onSignOut={signOut} />}
        </Ctx.Provider>
    );
};
