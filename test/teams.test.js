import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, utimesSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { teamIndex, teamChannels, reviewRounds, teamMember, channelTeam, disabledUser } from '../src/teams.js';
import { mayStart, resolveProfile, askAdmins } from '../src/profile.js';
import { teamsFor } from '../src/stack.js';

const dir = mkdtempSync(join(tmpdir(), 'teams-test-'));
const file = join(dir, 'index.json');
const env = { ALLOWED_USERS: '*', FXA_TEAMS_INDEX: file, PROFILE_OPEN: '', PROFILE_USERS: '', PROFILE_JIRA: 'MNTOR:monitor', PROFILE_CHANNELS: '' };
let tick = 1;
// Each write gets a later mtime, as a real rewrite would, so the reader sees the change.
const write = (teams) => { writeFileSync(file, typeof teams === 'string' ? teams : JSON.stringify({ schema: 1, teams })); utimesSync(file, tick, tick); tick += 1; };
const rusty = (over = {}) => ({ label: 'Rusty', status: 'active', jira: 'RUST', access: { open: false, users: ['U0RUSTY1'], channels: ['C0RUSTY1'], jira_prefixes: ['RS'] }, ...over });

test('an active record lets its users start it, and nobody else', () => {
  write({ rusty: rusty() });
  assert.equal(mayStart('rusty', 'U0RUSTY1', env), true);
  assert.equal(mayStart('rusty', 'U0OTHER1', env), false);
  write({ rusty: rusty({ admins: ['U0ADMIN1'] }) });
  assert.equal(mayStart('rusty', 'U0ADMIN1', env), true, 'a team admin can start the team');
});

test('an open record lets anyone start it; a draft or disabled one lets nobody', () => {
  write({ rusty: rusty({ access: { open: true } }) });
  assert.equal(mayStart('rusty', 'U0OTHER1', env), true);
  write({ rusty: rusty({ status: 'disabled' }) });
  assert.equal(mayStart('rusty', 'U0RUSTY1', env), false);
  write({ rusty: rusty({ status: 'draft', access: { open: true } }) });
  assert.equal(mayStart('rusty', 'U0OTHER1', env), false);
});

test('on the dev bot, only a team admin can start a draft', () => {
  write({ rusty: rusty({ status: 'draft', admins: ['U0ADMIN1'] }) });
  const dev = { ...env, ROUTINES_ENV: 'dev' };
  assert.equal(mayStart('rusty', 'U0ADMIN1', dev), true);
  assert.equal(mayStart('rusty', 'U0RUSTY1', dev), false, 'a user of the team is not enough');
  assert.equal(mayStart('rusty', 'U0ADMIN1', env), false, 'the live bot keeps a draft shut');
});

test('a record decides alone: an old PROFILE_OPEN or PROFILE_USERS entry does not reopen it', () => {
  const old = { ...env, PROFILE_OPEN: 'rusty', PROFILE_USERS: 'rusty:U0OTHER1' };
  write({ rusty: rusty({ status: 'disabled' }) });
  assert.equal(mayStart('rusty', 'U0OTHER1', old), false, 'a disabled record stays shut');
  write({ rusty: rusty() });
  assert.equal(mayStart('rusty', 'U0OTHER1', old), false, 'a gated record admits only its users');
  assert.equal(mayStart('rusty', 'U0RUSTY1', old), true);
  assert.equal(mayStart('norecord', 'U0OTHER1', { ...old, PROFILE_OPEN: 'norecord' }), true, 'a team with no record still opens through the env');
  assert.equal(mayStart('norecord', 'U0OTHER1', { ...old, PROFILE_USERS: 'norecord:U0OTHER1' }), true);
});

test('a change to the index is read with no restart', () => {
  write({ rusty: rusty() });
  assert.equal(mayStart('rusty', 'U0NEW001', env), false);
  write({ rusty: rusty({ access: { users: ['U0RUSTY1', 'U0NEW001'] } }) });
  assert.equal(mayStart('rusty', 'U0NEW001', env), true);
  write({ rusty: rusty({ access: { users: ['U0RUSTY1'] } }) });
  assert.equal(mayStart('rusty', 'U0NEW001', env), false);
});

test('a bad index keeps the last good copy; no index opens no record team', () => {
  write({ rusty: rusty() });
  write('{ not json');
  assert.equal(mayStart('rusty', 'U0RUSTY1', env), true);
  rmSync(file);
  assert.equal(mayStart('rusty', 'U0RUSTY1', env), false);
  assert.deepEqual(teamIndex(env), {});
});

test('IDs that are not Slack or Jira IDs are dropped', () => {
  write({ rusty: rusty({ access: { users: ['U0RUSTY1', 'bob', '*'], channels: ['C0RUSTY1', '#general'], jira_prefixes: ['RS', 'bad-1'] } }), 'Bad Name': rusty() });
  const t = teamIndex(env);
  assert.deepEqual(Object.keys(t), ['rusty']);
  assert.deepEqual([t.rusty.users, t.rusty.channels, t.rusty.prefixes], [['U0RUSTY1'], ['C0RUSTY1'], ['RS', 'RUST']]);
});

test("a record's channel and Jira keys route to it, and win over an old env entry", () => {
  write({ rusty: rusty(), clash: rusty({ jira: 'MNTOR', access: { users: ['U0RUSTY1'], channels: [], jira_prefixes: [] } }) });
  assert.equal(resolveProfile({ text: 'look at this', channel: 'C0RUSTY1', user: 'U0RUSTY1', env }).profile, 'rusty');
  assert.equal(resolveProfile({ text: 'fix RUST-12', channel: 'COTHER', user: 'U0RUSTY1', env }).profile, 'rusty');
  assert.equal(resolveProfile({ text: 'fix RS-3', channel: 'COTHER', user: 'U0RUSTY1', env }).profile, 'rusty');
  // MNTOR is in the env too (PROFILE_JIRA=MNTOR:monitor): the record that names it wins.
  assert.equal(resolveProfile({ text: 'fix MNTOR-1', channel: 'COTHER', user: 'U0RUSTY1', env }).profile, 'clash');
  const old = { ...env, PROFILE_JIRA: 'MNTOR:monitor,OLD:monitor', PROFILE_CHANNELS: 'C0RUSTY1:monitor,C0OLD001:monitor' };
  assert.equal(resolveProfile({ text: 'look at this', channel: 'C0RUSTY1', user: 'U0RUSTY1', env: old }).profile, 'rusty', "the record's channel wins");
  // The env entry still applies where no record claims the prefix or the channel.
  assert.match(resolveProfile({ text: 'fix OLD-1', channel: 'COTHER', user: 'U0RUSTY1', env: old }).error, /monitor/);
  assert.match(resolveProfile({ text: 'hi', channel: 'C0OLD001', user: 'U0RUSTY1', env: old }).error, /monitor/);
  assert.match(resolveProfile({ text: 'hi', channel: 'C0RUSTY1', user: 'U0OTHER1', env }).error, /rusty/);
});

test('the !team picker offers a record team to its users only', () => {
  write({ rusty: rusty() });
  const p = [{ profile: 'fxa' }, { profile: 'rusty' }];
  assert.deepEqual(teamsFor(p, 'U0RUSTY1', env).map((t) => t.profile), ['fxa', 'rusty']);
  assert.deepEqual(teamsFor(p, 'U0OTHER1', env).map((t) => t.profile), ['fxa']);
});

test("only active teams' channels count as allowed channels", () => {
  write({ rusty: rusty(), off: rusty({ status: 'disabled', access: { channels: ['C0OFF001'] } }) });
  assert.deepEqual(teamChannels(env), ['C0RUSTY1']);
});

test('a person an active record lists passes the user list; a draft, a disabled or an open record adds nobody', () => {
  const people = { access: { users: ['U0RUSTY1'] }, admins: ['U0ADMIN1'], pr_users: ['U0PRUSE1'] };
  write({ rusty: rusty(people) });
  assert.deepEqual(['U0RUSTY1', 'U0ADMIN1', 'U0PRUSE1', 'U0OTHER1'].map((u) => teamMember(u, env)), [true, true, true, false]);
  // No restart: the next read sees a person the admin added, and one the admin removed.
  write({ rusty: rusty({ ...people, access: { users: ['U0NEW001'] } }) });
  assert.deepEqual(['U0NEW001', 'U0RUSTY1'].map((u) => teamMember(u, env)), [true, false]);
  for (const status of ['draft', 'disabled']) {
    write({ rusty: rusty({ ...people, status }) });
    assert.deepEqual(['U0RUSTY1', 'U0ADMIN1', 'U0PRUSE1'].map((u) => teamMember(u, { ...env, ROUTINES_ENV: 'dev' })), [false, false, false], status);
  }
  write({ rusty: rusty({ access: { open: true } }) });
  assert.equal(teamMember('U0OTHER1', env), false, 'an open team does not open the bot to everyone');
});

test("a disabled user is no team's member, and the list reads again with no restart", () => {
  writeFileSync(file, JSON.stringify({ schema: 1, teams: { rusty: rusty() }, disabled: ['U0RUSTY1', 'bad'] })); utimesSync(file, tick, tick); tick += 1;
  assert.deepEqual(['U0RUSTY1', 'U0OTHER1'].map((u) => disabledUser(u, env)), [true, false]);
  write({ rusty: rusty() });
  assert.equal(disabledUser('U0RUSTY1', env), false);
});

test('a refusal names the admins of an active team, 3 at most, and where they add people', () => {
  write({ rusty: rusty({ admins: ['U0ADMIN1', 'U0ADMIN2', 'U0ADMIN3', 'U0ADMIN4'] }) });
  const e = resolveProfile({ text: 'hi', channel: 'C0RUSTY1', user: 'U0OTHER1', env }).error;
  assert.match(e, /^You can't start a rusty session: .* A team admin \(<@U0ADMIN1>, <@U0ADMIN2>, <@U0ADMIN3>\) adds people on the team's Settings page in the dashboard\.$/);
  assert.doesNotMatch(e, /U0ADMIN4|@example\.com|https?:/);
  assert.equal(channelTeam('C0RUSTY1', env), 'rusty');
  assert.match(askAdmins('rusty', { ...env, DASHBOARD_URL: 'https://dash.example.com/' }), /<https:\/\/dash\.example\.com\/#teams\/rusty\/settings\|Settings page>/);
});

test('a refusal keeps the old text for a team with no admins, a team that is not active, and a team with no record', () => {
  const old = /^You can't start a \S+ session: you are not on that team, or the team is not active\.$/;
  write({ rusty: rusty(), off: rusty({ status: 'disabled', admins: ['U0ADMIN1'], access: { channels: ['C0OFF001'] } }) });
  assert.match(resolveProfile({ text: 'hi', channel: 'C0RUSTY1', user: 'U0OTHER1', env }).error, old);
  assert.match(resolveProfile({ text: 'profile:off hi', user: 'U0OTHER1', env }).error, old);
  assert.match(resolveProfile({ text: 'profile:norecord hi', user: 'U0OTHER1', env: { ...env, PROFILE_ADMINS: 'norecord:U0ADMIN1' } }).error, old);
  assert.equal(channelTeam('C0OFF001', env), undefined);
});

test("app.js lets a record's people past ALLOWED_USERS on each check, and keeps the channel and gate checks", async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /const listed = \(user\) => !disabledUser\(user\) && \(USERS\.includes\('\*'\) \|\| USERS\.includes\(user\) \|\| teamMember\(user\)\);/);
  assert.match(app, /const allowed = \(channel, user\) => inChannels\(channel\) && listed\(user\) && gateAllows\(GATES, gateMembers, channel, user\);/);
});

test('a record team carries its admins and PR users to isAdmin and mayOpenPr', async () => {
  const { isAdmin, mayOpenPr } = await import('../src/profile.js');
  write({ ex: { label: 'Ex', status: 'active', access: { open: true }, admins: ['U0ADMIN1'], pr_users: ['U0PRUSE1', 'nope'] } });
  assert.equal(isAdmin('ex', 'U0ADMIN1', env), true);
  assert.deepEqual(['U0PRUSE1', 'U0ADMIN1', 'U0OTHER1', 'nope'].map((u) => mayOpenPr('ex', u, env)), [true, true, false, false]);
});

test('an fxa record drives its admins and PR list, PROFILE_ADMINS only fills in with no record, and fxa stays open', async () => {
  const { isAdmin, mayOpenPr } = await import('../src/profile.js');
  const { sessionTeam } = await import('../src/access.js');
  const old = { ...env, PROFILE_ADMINS: 'fxa:UOTHER01', PROFILE_PR_USERS: 'fxa:UOTHER01' };
  write({ fxa: { label: 'FxA', status: 'draft', admins: ['UADMINX1'], pr_users: ['UPRUSER1'] } });
  // A pending start has no profile, so it resolves to fxa.
  const team = sessionTeam({}, () => null);
  assert.equal(team, 'fxa');
  assert.equal(isAdmin(team, 'UADMINX1', old), true);
  assert.equal(isAdmin(team, 'UOTHER01', old), false, 'the env admin is ignored when the record exists');
  assert.deepEqual(['UPRUSER1', 'UADMINX1', 'UOTHER01'].map((u) => mayOpenPr(team, u, old)), [true, true, false]);
  assert.equal(mayStart(team, 'UOTHER01', old), true, 'fxa starts for everyone, also as a draft record');
  write({});
  assert.equal(isAdmin('fxa', 'UOTHER01', old), true, 'with no fxa record the env admin counts');
  assert.equal(isAdmin('fxa', 'UADMINX1', old), false);
  assert.equal(mayOpenPr('fxa', 'UPRUSER1', old), false);
});

test("a team's automatic review rounds come from its record, 2 when unset or out of range", () => {
  write({ rusty: rusty({ review_rounds: 4 }), zero: rusty({ review_rounds: 0 }), bad: rusty({ review_rounds: 9 }), plain: rusty() });
  assert.deepEqual(['rusty', 'zero', 'bad', 'plain', 'norecord'].map((p) => reviewRounds(p, env)), [4, 0, 2, 2, 2]);
});

test("app.js reads a session's review rounds from its team, also after a resume (no s.profile)", async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const calls = app.match(/reviewRounds\([^)]*\)\)?/g) ?? [];
  assert.ok(calls.length >= 2);
  for (const c of calls) assert.match(c, /^reviewRounds\(sessionTeam\(s, fresh\)\)/, c);
});

test('a person only a team lists gets that team, never FxA', () => {
  const gated = { ...env, ALLOWED_USERS: 'U0FXA001' };
  assert.equal(mayStart('fxa', 'U0FXA001', gated), true);
  assert.equal(mayStart('fxa', 'U0RUSTY1', gated), false);
  assert.match(resolveProfile({ text: 'fix it', channel: 'C0NONE01', user: 'U0RUSTY1', env: gated }).error, /can't start a fxa session/);
});
