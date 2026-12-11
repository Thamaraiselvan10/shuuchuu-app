// SOC-1: real-cloud check of the Grove schema (docs/phase-one/migrations/2026-12-11_grove.sql). OWNER-RUN, after the
// migration has been applied. Never run by an agent without the owner's say-so: it talks to the real project.
//
// It signs in as THREE throwaway users (A, B, C) with the publishable key only (RLS and the functions are what is tested)
// and proves the matrix in docs/phase-one/briefs/friends.md Section 10 (WP-1):
//   A cannot read B's snapshot until B accepts; find_by_code hides blocked and non-findable people; C (not a member) reads
//   nothing of A's shared goal; B cannot push into an item after being removed; last-write-wins holds; the leaf limit
//   works; anon reads nothing.
//
// Create three confirmed test users first (SQL, like the sync check: insert into auth.users and auth.identities, never
// signUp, so no real email is sent; see docs/phase-one/SUPABASE_SETUP.md "Grove (SOC-1)"), then:
//   GROVE_TEST_EMAIL1/2/3 (grove-test-<id>@shuuchuu.test)  GROVE_TEST_PASSWORD1/2/3
//   node scripts/check-social-cloud.mjs
// Use FRESH users for every run (the leaf limit is per user and per day). At the end the script removes each user's Grove data
// (social_forget_me) and prints the SQL that deletes the users themselves.
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const E = process.env;
const creds = [1, 2, 3].map(n => [E[`GROVE_TEST_EMAIL${n}`], E[`GROVE_TEST_PASSWORD${n}`]]);
if (creds.some(([e, p]) => !e || !p || !/^grove-test-[a-z0-9]+@shuuchuu\.test$/.test(e))) {
    console.error('Set GROVE_TEST_EMAIL1/2/3 (grove-test-<id>@shuuchuu.test) and GROVE_TEST_PASSWORD1/2/3 for three throwaway users.');
    process.exit(2);
}

let failed = 0;
const ok = (c, m) => { if (c) console.log('  ok   ' + m); else { failed++; console.log('  FAIL ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}${JSON.stringify(a) === JSON.stringify(b) ? '' : `  (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`}`);
const fails = (res, m, re) => ok(Boolean(res.error) && (!re || re.test(String(res.error.message || ''))), `${m}${res.error ? '' : '  (it succeeded)'}`);

const { createClient } = require('@supabase/supabase-js');
const cfg = require(path.join(root, 'config/cloud.json'));
if (!cfg.SUPABASE_URL.includes('jmplqgwojpnszvpslshd')) { console.error('Refusing to run against any other project.'); process.exit(2); }
const mk = () => createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    realtime: { transport: class NoRealtime { constructor() { throw new Error('no realtime'); } } },
});
const signIn = async (email, password) => {
    const client = mk();
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
    return { client, id: data.user.id, email };
};
const rpc = (u, fn, args = {}) => u.client.rpc(fn, args);
const iso = (offsetMs) => new Date(Date.now() + offsetMs).toISOString();
const rows = (res) => res.data || [];

const A = await signIn(...creds[0]);
const B = await signIn(...creds[1]);
const C = await signIn(...creds[2]);
console.log(`Signed in as three throwaway users: A ${A.id}, B ${B.id}, C ${C.id}`);
const users = [A, B, C];

try {
    // ---- 0. profiles and codes ----
    console.log('Profiles and codes');
    const codes = {};
    for (const [u, name] of [[A, 'Ann'], [B, 'Ben'], [C, 'Cy']]) {
        const r = await rpc(u, 'social_ensure_me', { p_name: name, p_avatar: 'mascot:fox' });
        ok(!r.error && /^[0-9A-HJKMNP-TV-Z]{8}$/.test(r.data?.code || ''), `${name} gets a grove code`);
        codes[name] = r.data?.code;
    }
    const again = await rpc(B, 'social_ensure_me', { p_name: 'Ben', p_avatar: 'mascot:fox' });
    eq(again.data?.code, codes.Ben, 'ensure_me twice keeps the same code');
    eq(rows(await C.client.from('social_codes').select('code')).map(r => r.code), [codes.Cy], 'a person reads only their own code row');
    eq(rows(await A.client.from('social_profiles').select('user_id').eq('user_id', B.id)).length, 0, 'A cannot read the profile of a stranger');

    // ---- 1. A cannot read B's snapshot until B accepts ----
    console.log('Snapshots need an accepted follow');
    const snap = await B.client.from('social_snapshots').upsert({ user_id: B.id, data: { showUpWeek: [1, 1, 0, 1, 0, 0, 1] } });
    ok(!snap.error, 'B publishes a snapshot');
    eq(rows(await A.client.from('social_snapshots').select('data').eq('user_id', B.id)).length, 0, 'A reads no snapshot before following');
    const f1 = await rpc(A, 'social_request_follow', { p_target: B.id });
    eq(f1.data, 'pending', 'B approves followers by default, so A is pending');
    eq(rows(await A.client.from('social_snapshots').select('data').eq('user_id', B.id)).length, 0, 'A reads no snapshot while pending');
    eq((await rpc(A, 'social_person', { p_user: B.id })).data?.snapshot ?? null, null, 'social_person gives no snapshot while pending');
    eq(rows(await A.client.from('social_profiles').select('user_id').eq('user_id', B.id)).length, 1, 'but A can see the card of someone they asked');
    fails(await A.client.from('social_follows').insert({ follower: A.id, followee: C.id, status: 'accepted' }), 'a direct insert into social_follows is refused');
    fails(await A.client.from('social_follows').update({ status: 'accepted' }).eq('follower', A.id).eq('followee', B.id).select(), 'A cannot accept their own request');
    eq(rows(await A.client.from('social_follows').select('status').eq('follower', A.id).eq('followee', B.id)).map(r => r.status), ['pending'], 'the request is still pending');
    eq((await rpc(A, 'social_respond_follow', { p_follower: A.id, p_accept: true })).data, false, 'A cannot answer a request they sent');
    eq((await rpc(B, 'social_respond_follow', { p_follower: A.id, p_accept: true })).data, true, 'B accepts');
    const seen = rows(await A.client.from('social_snapshots').select('data').eq('user_id', B.id));
    eq(seen.length, 1, 'now A reads the snapshot');
    eq(seen[0]?.data?.showUpWeek, [1, 1, 0, 1, 0, 0, 1], 'and it is the one B published');
    eq(rows(await C.client.from('social_snapshots').select('data').eq('user_id', B.id)).length, 0, 'C still reads nothing of B');
    // B follows A back (mutual), A accepts
    eq((await rpc(B, 'social_request_follow', { p_target: A.id })).data, 'pending', 'B asks to grow with A');
    eq((await rpc(A, 'social_respond_follow', { p_follower: B.id, p_accept: true })).data, true, 'A accepts, so A and B are mutual');

    // ---- 2. find_by_code hides blocked and non-findable people ----
    console.log('find_by_code');
    const found = (await rpc(A, 'social_find_by_code', { p_code: `shu-${codes.Cy.slice(0, 4)}-${codes.Cy.slice(4)}`.toLowerCase() })).data;
    eq(found?.userId, C.id, 'A finds C by a lowercase, dashed code');
    eq(found && 'about' in found, false, 'the result carries no about line');
    eq((await rpc(A, 'social_find_by_code', { p_code: 'ZZZZZZZZ' })).data ?? null, null, 'an unknown code finds nobody');
    ok(!(await C.client.from('social_profiles').update({ findable: false }).eq('user_id', C.id)).error, 'C turns off "findable"');
    eq((await rpc(A, 'social_find_by_code', { p_code: codes.Cy })).data ?? null, null, 'a non-findable person is not found');
    await C.client.from('social_profiles').update({ findable: true }).eq('user_id', C.id);
    eq((await rpc(A, 'social_find_by_code', { p_code: codes.Cy })).data?.userId, C.id, 'findable again');
    eq((await rpc(C, 'social_block', { p_target: A.id })).data, true, 'C blocks A');
    eq((await rpc(A, 'social_find_by_code', { p_code: codes.Cy })).data ?? null, null, 'A cannot find the person who blocked them');
    eq((await rpc(A, 'social_request_follow', { p_target: C.id })).data, 'pending', 'A asking a blocker still looks pending (a block is never revealed)');
    eq(rows(await C.client.from('social_follows').select('follower').eq('followee', C.id)).length, 0, 'but no request reaches C');
    eq(rows(await A.client.from('social_blocks').select('blocker')).length, 0, 'A cannot see that a block exists');
    ok(!(await C.client.from('social_blocks').delete().eq('blocked', A.id)).error, 'C unblocks A');

    // ---- 3. C (not a member) reads nothing of A's shared goal ----
    console.log('Shared goal isolation');
    const item = `grove-${crypto.randomBytes(6).toString('hex')}`;
    eq((await rpc(A, 'shared_create', { p_id: item, p_kind: 'goal', p_title: 'Run a 10k', p_data: { why: 'health' } })).data, true, 'A creates a shared goal');
    eq((await rpc(A, 'shared_create', { p_id: item, p_kind: 'goal', p_title: 'Run a 10k', p_data: {} })).data, true, 'creating it twice is safe');
    fails(await rpc(B, 'shared_create', { p_id: item, p_kind: 'goal', p_title: 'Mine now', p_data: {} }), 'B cannot take over A\'s id', /not_allowed/);
    fails(await rpc(A, 'shared_invite', { p_item: item, p_user: C.id }), 'A cannot invite C (not mutual)', /not_allowed/);
    eq((await rpc(A, 'shared_invite', { p_item: item, p_user: B.id })).data, 'invited', 'A invites B (mutual)');
    eq((await rpc(B, 'shared_respond', { p_item: item, p_accept: true })).data, true, 'B joins');
    const t0 = -60000, step = 'step-' + crypto.randomBytes(4).toString('hex'), ph = 'phase-' + crypto.randomBytes(4).toString('hex');
    eq((await rpc(A, 'shared_push', { p_tbl: 'goal_phases', p_rows: [{ id: ph, item_id: item, title: 'Base', updated_at: iso(t0) }] })).data, 1, 'A pushes a milestone');
    eq((await rpc(A, 'shared_push', { p_tbl: 'goal_steps', p_rows: [{ id: step, item_id: item, phase_id: ph, title: 'Run 2 km', done: 0, updated_at: iso(t0) }] })).data, 1, 'A pushes a step');
    const bPull = (await rpc(B, 'shared_pull', { p_since: {}, p_lim: 500, p_item: item })).data || {};
    eq([bPull.items?.length, bPull.goal_steps?.length, bPull.goal_phases?.length, bPull.members?.length], [1, 1, 1, 2], 'B pulls the whole goal');
    for (const t of ['shared_items', 'shared_members', 'shared_goal_phases', 'shared_goal_steps', 'shared_goal_activity', 'shared_habit_checkins']) {
        const r = await C.client.from(t).select('*');
        eq([r.error ? 'error' : 'ok', rows(r).length], ['ok', 0], `C reads no ${t} rows`);
    }
    const cPull = (await rpc(C, 'shared_pull', { p_since: {}, p_lim: 500, p_item: item })).data || {};
    eq(Object.values(cPull).flat().length, 0, 'shared_pull as C returns nothing');
    const cPush = await rpc(C, 'shared_push', { p_tbl: 'goal_steps', p_rows: [{ id: step, item_id: item, title: 'C was here', updated_at: iso(60000) }] });
    eq(cPush.data ?? 0, 0, 'C cannot push into the item');
    fails(await C.client.from('shared_goal_steps').insert({ id: 'c-direct', item_id: item, title: 'x', updated_at: iso(0) }), 'C cannot insert straight into the table');
    fails(await B.client.from('shared_goal_steps').update({ title: 'direct edit' }).eq('id', step).select(), 'a member cannot edit straight in the table either');
    eq((await C.client.from('shared_items').update({ title: 'hijack' }).eq('id', item).select()).data?.length ?? 0, 0, 'C cannot rename the item');
    eq(rows(await A.client.from('shared_goal_steps').select('title').eq('id', step))[0]?.title, 'Run 2 km', 'A\'s step is unchanged');

    // ---- 4. last write wins ----
    console.log('Last write wins');
    eq((await rpc(B, 'shared_push', { p_tbl: 'goal_steps', p_rows: [{ id: step, item_id: item, phase_id: ph, title: 'B newer', done: 0, updated_at: iso(-30000) }] })).data, 1, 'B\'s newer edit is accepted');
    eq((await rpc(A, 'shared_push', { p_tbl: 'goal_steps', p_rows: [{ id: step, item_id: item, phase_id: ph, title: 'A stale', done: 0, updated_at: iso(-45000) }] })).data, 0, 'A\'s older edit is ignored');
    eq(rows(await A.client.from('shared_goal_steps').select('title').eq('id', step))[0]?.title, 'B newer', 'the newer edit stands');
    eq((await rpc(A, 'shared_push', { p_tbl: 'goal_steps', p_rows: [{ id: step, item_id: item, phase_id: ph, title: 'A done', done: 1, done_by: B.id, updated_at: iso(-10000) }] })).data, 1, 'a still newer edit wins again');
    const doneRow = rows(await A.client.from('shared_goal_steps').select('done, done_by').eq('id', step))[0];
    eq(doneRow, { done: 1, done_by: B.id }, 'done_by names an active member');
    eq((await rpc(A, 'shared_push', { p_tbl: 'goal_activity', p_rows: [{ id: 'act-' + step, item_id: item, actor_id: C.id, type: 'step_done', payload: {}, created_at: iso(0) }] })).data, 1, 'A adds a logbook line');
    eq(rows(await A.client.from('shared_goal_activity').select('actor_id').eq('id', 'act-' + step))[0]?.actor_id, A.id, 'the actor is always the caller, whatever was sent');
    eq((await rpc(A, 'shared_delete', { p_tbl: 'goal_steps', p_ids: [step], p_at: iso(-5000) })).data, 1, 'a delete is a soft delete');
    eq(rows(await A.client.from('shared_goal_steps').select('deleted_at').eq('id', step))[0]?.deleted_at != null, true, 'the row has deleted_at');
    eq((await rpc(A, 'shared_push', { p_tbl: 'goal_steps', p_rows: [{ id: step, item_id: item, phase_id: ph, title: 'older than the delete', done: 0, updated_at: iso(-20000) }] })).data, 0, 'an older edit cannot undo a delete');

    // ---- 5. B cannot push after being removed ----
    console.log('Removed member');
    fails(await rpc(B, 'shared_remove_member', { p_item: item, p_user: A.id }), 'a member cannot remove the owner', /not_allowed/);
    eq((await rpc(A, 'shared_remove_member', { p_item: item, p_user: B.id })).data, true, 'A removes B');
    eq((await rpc(B, 'shared_push', { p_tbl: 'goal_steps', p_rows: [{ id: step, item_id: item, title: 'after removal', updated_at: iso(600000) }] })).data ?? 0, 0, 'B cannot push into the item any more');
    eq(rows(await B.client.from('shared_goal_steps').select('id')).length, 0, 'B reads no steps');
    eq(rows(await B.client.from('shared_items').select('id')).length, 0, 'B reads no item');
    const bAfter = (await rpc(B, 'shared_pull', { p_since: {}, p_lim: 500, p_item: item })).data || {};
    eq(Object.values(bAfter).flat().length, 0, 'B pulls nothing');
    eq((await rpc(A, 'shared_invite', { p_item: item, p_user: B.id })).data, 'invited', 'a removed member can be invited again by the owner');
    eq((await rpc(B, 'shared_respond', { p_item: item, p_accept: true })).data, true, 'B accepts the new invite');
    eq(rows(await A.client.from('shared_goal_steps').select('title').eq('id', step))[0]?.title, 'A done', 'nothing B tried while removed changed the step');

    // ---- 6. leaves and the daily limit ----
    console.log('Leaves');
    ok(!(await B.client.from('social_profiles').update({ leaves_from: 'off' }).eq('user_id', B.id)).error, 'B turns leaves off');
    eq((await rpc(A, 'social_send_leaf', { p_to: B.id, p_kind: 'profile', p_target: 'x', p_word: 'nice' })).data, false, 'a leaf to someone with leaves off is not sent');
    await B.client.from('social_profiles').update({ leaves_from: 'grove' }).eq('user_id', B.id);
    fails(await rpc(A, 'social_send_leaf', { p_to: C.id, p_kind: 'profile', p_target: 'x', p_word: 'nice' }), 'a leaf to a stranger is refused', /not_allowed/);
    eq((await rpc(A, 'social_send_leaf', { p_to: B.id, p_kind: 'profile', p_target: 'first', p_word: 'nice' })).data, true, 'A sends a leaf to B');
    eq((await rpc(A, 'social_send_leaf', { p_to: B.id, p_kind: 'profile', p_target: 'first', p_word: 'proud' })).data, false, 'one leaf per thing');
    const inbox = (await rpc(B, 'social_inbox', { p_since: null })).data || {};
    eq(inbox.leaves?.length, 1, 'B sees the leaf in the inbox');
    eq(rows(await A.client.from('social_leaves').select('id')).length, 1, 'A can read the leaf they sent');
    eq(rows(await C.client.from('social_leaves').select('id')).length, 0, 'C reads no leaves');
    fails(await B.client.from('social_leaves').update({ word: 'proud' }).eq('to_user', B.id).select(), 'the receiver cannot change a leaf, only mark it seen');
    ok(!(await B.client.from('social_leaves').update({ seen_at: iso(0) }).eq('to_user', B.id)).error, 'B marks it seen');
    eq(((await rpc(B, 'social_inbox', { p_since: null })).data || {}).leaves?.length, 0, 'seen leaves leave the inbox');
    let sent = 1, limitHit = null;
    for (let i = 0; i < 45 && !limitHit; i++) {
        const r = await rpc(A, 'social_send_leaf', { p_to: B.id, p_kind: 'step', p_target: `t${i}`, p_word: 'keep_going' });
        if (r.error) limitHit = r.error; else if (r.data) sent++;
    }
    ok(limitHit && /rate_limited/.test(limitHit.message || ''), `the daily leaf limit stops it (after ${sent} leaves)`);
    ok(sent >= 38 && sent <= 40, 'and no later than 40 calls per day');
    const rl = await A.client.from('social_rate').select('*');
    ok(Boolean(rl.error) || rows(rl).length === 0, 'nobody can read the rate table');

    // ---- 7. anon reads nothing ----
    console.log('Signed-out (anon)');
    const anon = mk();
    for (const t of ['social_profiles', 'social_codes', 'social_follows', 'social_blocks', 'social_snapshots', 'social_leaves', 'social_rate',
        'shared_items', 'shared_members', 'shared_goal_phases', 'shared_goal_steps', 'shared_goal_activity', 'shared_habit_checkins']) {
        const r = await anon.from(t).select('*');
        ok(r.error || rows(r).length === 0, `anon reads no ${t} rows`);
    }
    for (const [fn, args] of [['social_grove', {}], ['social_find_by_code', { p_code: codes.Ann }], ['shared_pull', { p_since: {}, p_lim: 10, p_item: item }],
        ['social_card', { p_user: A.id }], ['social_inbox', { p_since: null }]]) {
        const r = await anon.rpc(fn, args);
        ok(Boolean(r.error), `anon cannot call ${fn}`);
    }
    fails(await anon.from('social_profiles').insert({ user_id: A.id, display_name: 'x' }), 'anon cannot insert a profile');
    fails(await C.client.rpc('social_card', { p_user: A.id }), 'a signed-in user cannot call the internal social_card either');
} finally {
    // ---- cleanup: each person's Grove data, then the SQL for the users ----
    console.log('Cleanup');
    for (const u of users) {
        const r = await rpc(u, 'social_forget_me');
        ok(!r.error, `Grove data of ${u.email} removed`);
    }
    console.log('\nNow delete the throwaway users (their remaining rows go with them):');
    console.log("  delete from auth.users where email like 'grove-test-%@shuuchuu.test';");
}

console.log(failed ? `\n${failed} Grove cloud check(s) FAILED` : '\nAll Grove cloud checks passed');
process.exit(failed ? 1 : 0);
