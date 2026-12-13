import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

// A bot that serves FxA and one more team, "rusty": its own Jira project, Jira site and repos.
const file = join(mkdtempSync(join(tmpdir(), 'multi-team-')), 'index.json');
const team = (over = {}) => ({ label: 'Rusty', status: 'active', jira: 'RUST', site: 'https://rusty.atlassian.net', repos: ['example/rusty', 'example/rusty.tools'],
  access: { users: ['U0RUSTY1'], channels: ['C0RUSTY1'], jira_prefixes: ['RS'] }, ...over });
writeFileSync(file, JSON.stringify({ schema: 1, teams: { rusty: team(), droid: team({ fxa_stack: true, jira: 'DRD', site: '', repos: [], access: {} }), nosite: team({ jira: 'NOS', site: '', repos: [], access: {} }),
  off: team({ status: 'disabled', jira: 'OFF', site: 'https://off.atlassian.net', repos: ['example/off'], access: {} }),
  bad: team({ jira: 'bad', site: 'https://evil.example.com', repos: ['example/ok', 'not a slug', 7], access: {} }) } }));
Object.assign(process.env, { FXA_TEAMS_INDEX: file, JIRA_URL: 'https://jira.example.com', PROFILE_JIRA: 'MNTOR:monitor' });
delete process.env.FXA_DEFAULT_TEAM;
const T = await import('../src/teams.js');
const C = await import('../src/cards.js');
const R = await import('../src/render.js');
const U = await import('../src/unfurl.js');
const P = await import('../src/profile.js');
const env = process.env;

test('the index carries a team\'s Jira project, Jira site and repos, and drops a bad shape', () => {
  const t = T.teamIndex(env);
  assert.deepEqual([t.rusty.jira, t.rusty.site, t.rusty.repos], ['RUST', 'https://rusty.atlassian.net', ['example/rusty', 'example/rusty.tools']]);
  assert.deepEqual([t.bad.jira, t.bad.site, t.bad.repos], ['', '', ['example/ok']]);
});

test('a Jira key of any known project counts: FXA, a record\'s project and prefixes, and the PROFILE_JIRA prefixes', () => {
  for (const k of ['FXA-1', 'RUST-12', 'RS-3', 'NOS-4', 'MNTOR-5']) assert.equal(T.isJiraKey(k, env), true, k);
  for (const k of ['SEC-1', 'RUST-', 'rust-1', 'RUST-1x', '', undefined, 7]) assert.equal(T.isJiraKey(k, env), false, String(k));
});

test('a key links to its team\'s Jira site, else to JIRA_URL; FXA always to JIRA_URL', () => {
  assert.equal(T.jiraLink('RUST-12', env), 'https://rusty.atlassian.net/browse/RUST-12');
  assert.equal(T.jiraLink('RS-3', env), 'https://rusty.atlassian.net/browse/RS-3');
  assert.equal(T.jiraLink('NOS-4', env), 'https://jira.example.com/browse/NOS-4');
  assert.equal(T.jiraLink('FXA-1', env), 'https://jira.example.com/browse/FXA-1');
  assert.equal(T.jiraLink('OFF-1', env), 'https://jira.example.com/browse/OFF-1', 'a team that is not active gives no site');
  assert.equal(T.jiraLink('SEC-1', env), '');
  assert.equal(T.jiraLink('NOS-4', { FXA_TEAMS_INDEX: file }), '', 'no site and no JIRA_URL: no link');
});

test('the Jira card, the PR card, the card protocol and the PR note take another team\'s key', () => {
  const c = C.jira({ key: 'RUST-12', summary: 's', status: 'Open' });
  assert.match(c.blocks[0].text.text, /^\*<https:\/\/rusty\.atlassian\.net\/browse\/RUST-12\|RUST-12 s>\*$/);
  assert.equal(C.jira({ key: 'SEC-1', summary: 's' }), null);
  assert.match(C.pr({ number: 1, url: 'https://github.com/example/rusty/pull/1', jira: 'RUST-12' }).blocks[0].subtext.text, /Jira <https:\/\/rusty\.atlassian\.net\/browse\/RUST-12\|RUST-12>/);
  const f = (ref) => '```fxa-card\n' + JSON.stringify({ kind: 'jira', ref }) + '\n```';
  assert.deepEqual(C.parseAgentCards([f('RUST-12'), f('SEC-1'), f('RUST-1234567')].join('\n')).cards, [{ kind: 'jira', ref: 'RUST-12' }]);
  assert.match(R.prEndedNote({ state: 'MERGED', url: 'https://github.com/example/rusty/pull/1', jira: 'RUST-12' }), /Ticket: <https:\/\/rusty\.atlassian\.net\/browse\/RUST-12\|RUST-12>\./);
  assert.equal(C.safeUrl('https://off.atlassian.net/browse/OFF-1'), '', 'only an active team\'s site is allowed');
});

test('a bare key in a reply links to its ticket; an unknown key, code and a link stay as written', () => {
  const t = R.md('See RUST-12 and FXA-3, not SEC-1 or `RUST-9` or https://x.example.com/RUST-8').text;
  assert.equal(t, 'See [RUST-12](https://rusty.atlassian.net/browse/RUST-12) and [FXA-3](https://jira.example.com/browse/FXA-3), not SEC-1 or `RUST-9` or https://x.example.com/RUST-8');
});

test('a Jira link unfurls on its team\'s site only', () => {
  const hosts = { jira: 'https://jira.example.com', github: 'mozilla/fxa' };
  const got = U.parseLinks(['https://rusty.atlassian.net/browse/RUST-12', 'https://jira.example.com/browse/RUST-12', 'https://jira.example.com/browse/NOS-4',
    'https://jira.example.com/browse/FXA-1', 'https://rusty.atlassian.net/browse/FXA-1', 'https://jira.example.com/browse/SEC-1'], hosts, env);
  assert.deepEqual(got.map((l) => `${new URL(l.url).host}:${l.key}`), ['rusty.atlassian.net:RUST-12', 'jira.example.com:NOS-4', 'jira.example.com:FXA-1']);
});

test('a PR link of the default repo or an active team\'s repo gets a card; any other repo gets none', () => {
  const hosts = { jira: 'https://jira.example.com', github: 'mozilla/fxa' };
  const got = U.parseLinks(['https://github.com/mozilla/fxa/pull/1', 'https://github.com/Example/Rusty/pull/22/files', 'https://github.com/example/rusty.tools/pull/3',
    'https://github.com/example/off/pull/4', 'https://github.com/example/rusty-other/pull/5', 'https://github.com/other/repo/pull/6'], hosts, env);
  assert.deepEqual(got.map((l) => `${l.repo}#${l.number}`), ['mozilla/fxa#1', 'example/rusty#22', 'example/rusty.tools#3']);
  const f = (ref) => '```fxa-card\n' + JSON.stringify({ kind: 'pr', ref }) + '\n```';
  assert.deepEqual(C.parseAgentCards([f('https://github.com/mozilla/fxa/pull/1'), f('https://github.com/example/rusty/pull/2'), f('https://github.com/example/rustyXtools/pull/3'),
    f('https://github.com/example/off/pull/4')].join('\n')).cards.map((c) => c.ref), ['https://github.com/mozilla/fxa/pull/1', 'https://github.com/example/rusty/pull/2']);
});

test('the PR card hides the name of the default repo only', () => {
  const sub = (repo) => C.pr({ number: 1, url: `https://github.com/${repo}/pull/1`, repo }).blocks[0].subtitle.text;
  assert.equal(sub('mozilla/fxa'), 'Open');
  assert.equal(sub('example/rusty'), 'Open · example/rusty');
});

test('the Jira offer names the team\'s project, or no project when the bot does not know it', () => {
  const offer = (o) => R.prChanges(null, { state: 'OPEN', ci: 'running', reviews: [], url: 'https://github.com/example/rusty/pull/1' }, { jiraOffer: true, ...o })[0].text;
  assert.match(offer({}), /Tap to create an FXA task from it/);
  assert.match(offer({ project: T.teamProject(undefined, env) }), /Tap to create an FXA task from it/);
  assert.match(offer({ project: T.teamProject('rusty', env) }), /Tap to create a Jira task in RUST from it/);
  assert.match(offer({ project: T.teamProject('norecord', env) }), /Tap to create a Jira task from it/);
});

test('the tests card names /fxa-verify for FxA only', () => {
  const foot = (profile) => C.tests({ passed: 1, failed: 0, plan: [{ level: 'unit' }], profile }).blocks.at(-1).elements[0].text;
  assert.equal(foot(undefined), 'Plan: 1 unit · /fxa-verify');
  assert.equal(foot('fxa'), 'Plan: 1 unit · /fxa-verify');
  assert.equal(foot('rusty'), 'Plan: 1 unit');
  assert.equal(C.tests({ passed: 1, failed: 0, profile: 'rusty' }).blocks.length, 1, 'no plan and no skill: no footer');
  assert.equal(C.tests({ passed: 1, failed: 0 }).blocks.at(-1).elements[0].text, '/fxa-verify');
});

test('the desktop is "Firefox" for FxA, and the runner\'s desktop for another team', () => {
  const label = (team) => R.render('agent-x', { type: 'turn_end', status: 'ready', text: 'Done.', changes: 3, desktop: true, team }).blocks.at(-1).elements.at(-1).text.text;
  assert.equal(label(undefined), 'Try it in Firefox');
  assert.equal(label('fxa'), 'Try it in Firefox');
  assert.equal(label('rusty'), "Try it on the runner's desktop");
  assert.equal(label('droid'), 'Try it in Firefox');   // a record team with the FxA stack
  assert.equal(R.helpFor('fxa'), R.HELP);
  assert.equal(R.helpFor(undefined), R.HELP);
  assert.match(R.HELP, /`!desktop` a Linux desktop with Firefox on this sandbox, just for you/);
  assert.match(R.helpFor('rusty'), /`!desktop` a Linux desktop on this sandbox, just for you/);
  assert.equal(R.desktopWhat('fxa'), 'Firefox against the running stack, and the repo read-only');
  assert.equal(R.desktopWhat('rusty'), "the runner's desktop, and the repo read-only");
});

test('the tools card names the default team when the data has no profile', () => {
  assert.match(C.tools({}).blocks[0].elements[0].text, /^\*fxa\* profile/);
  process.env.FXA_DEFAULT_TEAM = 'core';
  try { assert.match(C.tools({}).blocks[0].elements[0].text, /^\*core\* profile/); } finally { delete process.env.FXA_DEFAULT_TEAM; }
});

test('FXA_DEFAULT_TEAM names the default team everywhere; unset, it is fxa', async () => {
  const { sessionTeam } = await import('../src/access.js');
  const { handoffProfile } = await import('../src/answer.js');
  const e = { ALLOWED_USERS: 'U0CORE001', FXA_TEAMS_INDEX: file };
  assert.equal(P.defaultTeam(e), 'fxa');
  assert.equal(P.defaultTeam({ ...e, FXA_DEFAULT_TEAM: 'core' }), 'core');
  assert.equal(sessionTeam({}, () => null), 'fxa');
  // The default team keeps its gate: ALLOWED_USERS, whatever its name.
  const core = { ...e, FXA_DEFAULT_TEAM: 'core' };
  assert.deepEqual([P.mayStart('core', 'U0CORE001', core), P.mayStart('core', 'U0OTHER01', core), P.mayStart('fxa', 'U0CORE001', core)], [true, false, false]);
  assert.match(P.resolveProfile({ text: 'hi', channel: 'C0NONE001', user: 'U0OTHER01', env: core }).error, /can't start a core session/);
  process.env.FXA_DEFAULT_TEAM = 'core';
  try {
    assert.equal(sessionTeam({}, () => null), 'core');
    assert.equal(handoffProfile({ profile: 'core' }, { upgrade: { android: true } }, () => true), 'fxa-android');
    assert.equal(T.reviewRounds(undefined), 2);
  } finally { delete process.env.FXA_DEFAULT_TEAM; }
});

test('no source file but the helper spells the default team as a literal', () => {
  const dir = new URL('../src/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const hits = readFileSync(new URL(f, dir), 'utf8').split('\n').filter((l) => /(\|\||\?\?|[!=]==) *'fxa'/.test(l) && !/FXA_DEFAULT_TEAM/.test(l) && !/^const teamName = /.test(l));
    assert.deepEqual(hits, [], f);
  }
});

test('one module holds the operator\'s values, and no other source file spells them', async () => {
  const O = await import('../src/operator.js');
  assert.deepEqual([O.JIRA_URL, O.SENTRY_URL, O.DEFAULT_REPO], [process.env.JIRA_URL, 'https://mozilla.sentry.io', 'mozilla/fxa']);
  const src = readFileSync(new URL('../src/operator.js', import.meta.url), 'utf8');
  assert.match(src, /process\.env\.JIRA_URL \|\| 'https:\/\/mozilla-hub\.atlassian\.net'/);
  const dir = new URL('../src/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js') && x !== 'operator.js'))
    assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /mozilla-hub\.atlassian\.net|mozilla\.sentry\.io|'mozilla\/fxa'/, f);
});

test('a Jira draft card links a ticket on its team\'s site, else on the given site', async () => {
  const { filedCard } = await import('../src/jira-draft.js');
  const text = (ticket, dup) => JSON.stringify(filedCard({ key: 'agent-a1', ticket, project: 'X', summary: 's', by: 'U0ABC0001', dups: [{ key: dup, summary: 'd' }], jiraUrl: 'https://jira.example.com' }).blocks);
  const t = text('RUST-9', 'FXA-1');
  assert.match(t, /<https:\/\/rusty\.atlassian\.net\/browse\/RUST-9\|RUST-9>/);
  assert.match(t, /<https:\/\/jira\.example\.com\/browse\/FXA-1\|FXA-1>/);
});

test('a draft record does not take a route from an env entry', async () => {
  const { resolveProfile } = await import('../src/profile.js');
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'teams-'));
  writeFileSync(join(dir, 'index.json'), JSON.stringify({ schema: 1, teams: {
    newteam: { label: 'New', status: 'draft', access: { open: true, channels: ['C0ABC0009'], jira_prefixes: ['MNTOR'] }, admins: [] } } }));
  const env = { FXA_TEAMS_DIR: dir, PROFILE_CHANNELS: 'C0ABC0009:monitor', PROFILE_JIRA: 'MNTOR:monitor', PROFILE_OPEN: 'monitor', ALLOWED_USERS: '*' };
  assert.equal(resolveProfile({ text: 'hello', channel: 'C0ABC0009', user: 'U0ABC0001', env }).profile, 'monitor');
  assert.equal(resolveProfile({ text: 'fix MNTOR-1', channel: 'C0ABC0000', user: 'U0ABC0001', env }).profile, 'monitor');
});

test('a pasted PR link\'s card links the Jira key to its team\'s site', () => {
  const jira = (key) => U.prPayload({ number: 1, url: 'https://github.com/example/rusty/pull/1', state: 'OPEN', jira: key }).custom_fields.find((f) => f.key === 'jira');
  assert.deepEqual(jira('RUST-12'), { key: 'jira', label: 'Jira', value: 'RUST-12', type: 'string', link: 'https://rusty.atlassian.net/browse/RUST-12' });
  assert.equal(jira('FXA-1').link, 'https://jira.example.com/browse/FXA-1');
  assert.equal(jira('SEC-1').link, undefined);
});

test('a PR card names the team whose repo the PR is in, the default team first', async () => {
  assert.equal(T.repoTeam('example/rusty', env), 'rusty');
  assert.equal(T.repoTeam('example/off', env), undefined, 'a team that is not active');
  assert.equal(T.repoTeam('example/none', env), undefined);
  const two = join(dirname(file), 'two.json');
  writeFileSync(two, JSON.stringify({ schema: 1, teams: { aaa: team({ repos: ['mozilla/fxa'] }), fxa: team({ repos: ['mozilla/fxa'] }) } }));
  assert.equal(T.repoTeam('mozilla/fxa', { FXA_TEAMS_INDEX: two }), 'fxa', 'another team can list the repo too');
});

test('prCard runs pr-card with the team, and without one for the default repo of a bot with no record', async () => {
  const dir = dirname(file), stub = join(dir, 'ctl');
  writeFileSync(stub, `#!/bin/bash\nprintf '%s\\n' "$*" > "${dir}/args"; echo '{"number":7}'\n`);
  chmodSync(stub, 0o755);
  process.env.FXA_CTL = stub;
  const ctl = await import('../src/ctl.js?prcard');
  const args = () => readFileSync(join(dir, 'args'), 'utf8').trim();
  assert.deepEqual(await ctl.prCard('https://github.com/example/rusty/pull/7', 'rusty'), { number: 7 });
  assert.equal(args(), '--backend gce --pipeline rusty pr-card https://github.com/example/rusty/pull/7');
  await ctl.prCard('https://github.com/mozilla/fxa/pull/7', undefined);
  assert.equal(args(), '--backend gce pr-card https://github.com/mozilla/fxa/pull/7');
});
