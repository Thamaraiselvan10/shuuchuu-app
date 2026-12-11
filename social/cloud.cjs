/* Thin transport over the authenticated Supabase client for Grove (SOC-2). Main process only: the client and its tokens
 * never reach the renderer. The engine talks to this contract only, so tests pass a fake cloud (social/testFake.cjs).
 * Function names and arguments are the SQL contract in docs/phase-one/migrations/2026-12-11_grove.sql.
 *
 *   getMe()                        -> { profile: row, code } | null   (null = no Grove card yet)
 *   ensureMe(name, avatar)         -> { code }                        social_ensure_me
 *   saveMe(patch)                  -> row                             update of my social_profiles row (column names)
 *   rotateCode()                   -> { code }                        social_rotate_code
 *   findByCode(code)               -> person | null                   social_find_by_code
 *   requestFollow(userId)          -> 'pending' | 'accepted'          social_request_follow
 *   respondFollow(userId, accept)  -> boolean                         social_respond_follow
 *   stopFollowing(userId)          -> void                            delete my social_follows row (me as follower)
 *   removeFollower(userId)         -> void                            delete the row where I am followee
 *   block(userId) / unblock(userId)
 *   sendLeaf(to, kind, targetId, word) -> boolean                     social_send_leaf
 *   grove() / person(userId)       -> social_grove / social_person
 *   inbox(since)                   -> social_inbox (since = ISO text | null)
 *   markSeen(leafIds)              -> void                            update seen_at on my received leaves
 *   publishSnapshot(data)          -> void                            upsert my social_snapshots row
 *   forgetMe()                     -> boolean                         social_forget_me
 *   SOC-8 (habit buddies; the shared_* functions):
 *   sharedCreate(id, kind, title, data) -> boolean    sharedInvite(item, userId) -> 'invited'|'active'|...    sharedRespond(item, accept) -> boolean
 *   sharedLeave(item) / sharedRemoveMember(item, userId) / sharedEnd(item) -> boolean
 *   sharedPull(since, lim, item|null) -> { items, members, habit_checkins, goal_phases, goal_steps, goal_activity }      sharedPush(tbl, rows) -> integer (rows written)
 *   SOC-10 (shared goals): sharedPush tables are items | goal_phases | goal_steps | goal_activity | habit_checkins;  sharedDelete(tbl, ids, at) (goal_phases, goal_steps) -> integer
 *
 * Every method rejects with a SocialError (code offline | auth | not_signed_in | needs_profile | not_found | not_allowed |
 * rate_limited | limit | unavailable | unknown). */
const { SocialError, mapSocialError } = require('./rules.cjs');
const { mapCloudError } = require('../sync/errors.cjs');

/** getClient() -> supabase client or null (signed out / no real client); getUserId() -> my auth uid. */
const create = (getClient, getUserId = () => null) => {
    const need = () => {
        const client = getClient();
        if (!client) throw new SocialError('unavailable', 'Not connected.');
        return client;
    };
    const fail = (error) => {
        const m = mapCloudError(error);
        // The SQL functions raise short codes ('rate_limited', 'needs_profile', ...) as the message; keep them.
        m.raw = `${(error && error.message) || ''} ${(error && error.details) || ''}`;
        return mapSocialError(m.code === 'other' ? Object.assign(new Error(m.raw), { raw: m.raw }) : m);
    };
    const rpc = async (fn, args) => {
        const client = need();
        let res;
        try { res = await client.rpc(fn, args); } catch (e) { throw fail(e); }
        if (res && res.error) throw fail(res.error);
        return res ? res.data : null;
    };
    const table = async (run) => {
        const client = need();
        let res;
        try { res = await run(client); } catch (e) { throw fail(e); }
        if (res && res.error) throw fail(res.error);
        return res ? res.data : null;
    };
    const me = () => { const id = getUserId(); if (!id) throw new SocialError('not_signed_in'); return id; };

    return {
        getMe: async () => {
            const uid = me();
            const profile = await table((c) => c.from('social_profiles').select('*').eq('user_id', uid).maybeSingle());
            if (!profile) return null;
            const code = await table((c) => c.from('social_codes').select('code').eq('user_id', uid).maybeSingle());
            return { profile, code: code ? code.code : null };
        },
        ensureMe: async (name, avatar) => (await rpc('social_ensure_me', { p_name: name, p_avatar: avatar == null ? null : avatar })) || {},
        saveMe: async (patch) => {
            const uid = me();
            return table((c) => c.from('social_profiles').update({ ...patch, updated_at: new Date().toISOString() }).eq('user_id', uid).select('*').maybeSingle());
        },
        rotateCode: async () => (await rpc('social_rotate_code', {})) || {},
        findByCode: async (code) => (await rpc('social_find_by_code', { p_code: code })) || null,
        requestFollow: async (userId) => rpc('social_request_follow', { p_target: userId }),
        respondFollow: async (userId, accept) => Boolean(await rpc('social_respond_follow', { p_follower: userId, p_accept: Boolean(accept) })),
        stopFollowing: async (userId) => { const uid = me(); await table((c) => c.from('social_follows').delete().eq('follower', uid).eq('followee', userId)); },
        removeFollower: async (userId) => { const uid = me(); await table((c) => c.from('social_follows').delete().eq('followee', uid).eq('follower', userId)); },
        block: async (userId) => Boolean(await rpc('social_block', { p_target: userId })),
        unblock: async (userId) => { const uid = me(); await table((c) => c.from('social_blocks').delete().eq('blocker', uid).eq('blocked', userId)); },
        sendLeaf: async (to, kind, targetId, word) => Boolean(await rpc('social_send_leaf', { p_to: to, p_kind: kind, p_target: targetId, p_word: word })),
        grove: async () => (await rpc('social_grove', {})) || { following: [], followers: [], requests: [], blocked: [] },
        person: async (userId) => (await rpc('social_person', { p_user: userId })) || null,
        inbox: async (since) => (await rpc('social_inbox', { p_since: since || null })) || {},
        markSeen: async (leafIds) => {
            if (!leafIds || !leafIds.length) return;
            const uid = me();
            await table((c) => c.from('social_leaves').update({ seen_at: new Date().toISOString() }).eq('to_user', uid).in('id', leafIds));
        },
        publishSnapshot: async (data) => {
            const uid = me();
            await table((c) => c.from('social_snapshots').upsert({ user_id: uid, data, updated_at: new Date().toISOString() }));
        },
        forgetMe: async () => Boolean(await rpc('social_forget_me', {})),
        sharedCreate: async (id, kind, title, data) => Boolean(await rpc('shared_create', { p_id: id, p_kind: kind, p_title: title, p_data: data || {} })),
        sharedInvite: async (item, userId) => rpc('shared_invite', { p_item: item, p_user: userId }),
        sharedRespond: async (item, accept) => Boolean(await rpc('shared_respond', { p_item: item, p_accept: Boolean(accept) })),
        sharedLeave: async (item) => Boolean(await rpc('shared_leave', { p_item: item })),
        sharedRemoveMember: async (item, userId) => Boolean(await rpc('shared_remove_member', { p_item: item, p_user: userId })),
        sharedEnd: async (item) => Boolean(await rpc('shared_end', { p_item: item })),
        sharedPull: async (since, lim, item) => (await rpc('shared_pull', { p_since: since || {}, p_lim: lim || 500, p_item: item || null })) || {},
        sharedPush: async (tbl, rows) => Number(await rpc('shared_push', { p_tbl: tbl, p_rows: rows })) || 0,
        sharedDelete: async (tbl, ids, at) => Number(await rpc('shared_delete', { p_tbl: tbl, p_ids: ids, p_at: at })) || 0,
    };
};

/** The real transport: the client of the signed-in account (auth.getSocialSession). */
const createDefault = () => {
    const auth = require('../auth.cjs');
    return create(() => auth.getSocialSession()?.client || null, () => auth.getSocialSession()?.userId || null);
};

module.exports = { create, createDefault };
