import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routineStart, routineEnd, routineEndLine, routineSkip, routineHint, routineReport, routineReportPlan, routineFoot, ROUTINE_MESSAGE_AT, dateToken } from '../src/render.js';
import { botChannels, pollChannels, workspaceUsers } from '../src/routines.js';

const R = { name: 'Code review', team: 'fxa', template: 'code-review', repos: ['mozilla/fxa'], branch: 'main', mode: 'pr+notes', since: 1792414800 };
const ENDS = [{ state: 'ok', pr: 'https://github.com/mozilla/fxa/pull/12', next: 1792501200 }, { state: 'report', post: true, next: 1792501200 },
  { state: 'report', post: false, next: 1792501200 }, { state: 'nochange', next: 1792501200 }, { state: 'failed', reason: 'the handoff check did not pass', next: 1792501200 },
  { state: 'failed', cost: true, next: 1792501200 }, { state: 'stopped', next: 1792501200 }];
const ALL = [routineStart(R), routineStart({ ...R, since: null }), ...ENDS.map((e) => routineEnd(R, e)), ...ENDS.map((e) => routineEndLine(R, e)),
  routineSkip({ name: 'Code review', reason: 'the team reached its daily spend cap', next: 1792501200 }), routineHint('report'), routineHint('pr'), routineHint('run')];

test('routine texts show no dollar amount', () => { for (const t of ALL) assert.ok(!t.includes('$'), t); });

test('each time in a routine text is a Slack date token with a UTC fallback', () => {
  assert.equal(dateToken(1792501200), '<!date^1792501200^{date_short_pretty} at {time}|Tue 20 Oct 13:00 UTC>');
  for (const t of ALL) for (const m of t.matchAll(/\d{9,}/g)) assert.ok(t.includes(`<!date^${m[0]}^`), t);
  assert.match(routineStart(R), /since <!date\^1792414800\^/);
  assert.match(routineStart({ ...R, since: null }), /from the last 24 hours/);
  for (const e of ENDS) assert.match(routineEnd(R, e), /Next run: <!date\^1792501200\^/);
});

test('a routine report has its mentions made inert, and a long one goes as a file', () => {
  const r = routineReport('Finding for <!channel>, <!here> and <@U0123ABC>: <!subteam^S1|devs> too.');
  assert.ok(!/<!|<@/.test(r.text), r.text);
  assert.equal(r.snippet, false);
  assert.equal(routineReport('x'.repeat(2901)).snippet, true);
});

test('a routine report shows the real target of a labelled link', () => {
  const r = routineReport('See <https://evil.example/login|the fixed PR #42> and <mailto:a@example.com|mail>.');
  assert.ok(!r.text.includes('|the fixed PR #42>'), r.text);
  assert.ok(r.text.includes('<https://evil.example/login>') && r.text.includes('<mailto:a@example.com>'), r.text);
});

test('the end texts: PR link, report kept off Slack, failure with the History link', () => {
  process.env.DASHBOARD_URL = 'https://dash.example.com/';
  assert.match(routineEnd(R, ENDS[0]), /^Code review: draft PR <https:\/\/github.com\/mozilla\/fxa\/pull\/12\|#12>\. The findings it did not fix are in the PR description\./);
  assert.match(routineEnd(R, ENDS[2]), /holds data I do not post in Slack.*<https:\/\/dash\.example\.com\/#teams\/fxa\/routines\|History>/);
  // A blank report has nothing in History either: the text does not send the admin there.
  const blank = routineEnd(R, { state: 'report', post: true, posted: false, blank: true });
  assert.match(blank, /^Code review: the run ended with no report\. No code changed\./);
  assert.doesNotMatch(blank, /History/);
  assert.match(routineEnd(R, ENDS[4]), /^Code review failed: the handoff check did not pass\. .*<https:\/\/dash\.example\.com\/#teams\/fxa\/routines\|History>/);
  // With the routine's id, the link opens that routine's History, not the team's newest run.
  assert.match(routineEnd({ ...R, routine: 7 }, ENDS[4]), /#teams\/fxa\/routines\/7\|History>/);
  assert.match(routineEnd(R, ENDS[5]), /^Code review stopped at its cost limit\./);
  delete process.env.DASHBOARD_URL;
});

// The wrappers run a stub ctl that saves its argv: each argument arrives whole, with no shell in between.
test('each routine wrapper passes argv with no shell', async () => {
  const { mkdtempSync, writeFileSync, readFileSync, chmodSync, existsSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const d = mkdtempSync(join(tmpdir(), 'routines-test-'));
  const stub = join(d, 'ctl');
  writeFileSync(stub, `#!/usr/bin/env bash\nprintf '%s\\0' "$@" >> "${d}/argv"; printf '\\n' >> "${d}/argv"\n`
    + `for a; do [ -f "$a" ] && cat "$a" > "${d}/file"; done\ncase " $* " in *" tick "*) echo '{"runs":[],"skips":[]}' ;; *" done "*) echo '{"changed":true,"state":"report","post":true,"next":null}' ;; esac\n`);
  chmodSync(stub, 0o755);
  process.env.FXA_CTL = stub;
  const ctl = await import('../src/ctl.js');
  const evil = 'x $(touch pwned) `id`; rm -rf /tmp/nothing';
  assert.deepEqual(await ctl.routineTick('dev'), { runs: [], skips: [] });
  assert.equal((await ctl.routineDone(7, { state: 'report', session: 'agent-abc123', reason: `${evil}\nline 2`, report: 'the report' })).post, true);
  await ctl.routineDone(8, { state: 'failed', reason: 'refused' });
  await ctl.routinePosted(9);
  // A routine run never waits in the bot's line, so it has no queue time to pass.
  await ctl.routineTask({ key: 'agent-abc123', profile: 'fxa', run: 7, thread: 'C0OUT:1792414800.000100', link: 'https://x.slack.com/p1', queuedS: 30 });
  // The first tick after a start also takes the runs a dead bot claimed and never started.
  await ctl.routineTick('live', true);
  const calls = readFileSync(join(d, 'argv'), 'utf8').split('\n').filter(Boolean).map((l) => l.split('\0').slice(0, -1));
  assert.deepEqual(calls[0], ['--backend', 'gce', 'routine', 'tick', '--env', 'dev']);
  assert.deepEqual(calls.at(-1), ['--backend', 'gce', 'routine', 'tick', '--env', 'live', '--resume']);
  assert.deepEqual(calls[1].slice(0, 10), ['--backend', 'gce', 'routine', 'done', '7', '--state', 'report', '--session', 'agent-abc123', '--reason']);
  assert.equal(calls[1][10], `${evil} line 2`);
  assert.equal(calls[1][11], '--report-file');
  assert.equal(readFileSync(join(d, 'file'), 'utf8'), 'the report');
  assert.deepEqual(calls[2], ['--backend', 'gce', 'routine', 'done', '8', '--state', 'failed', '--reason', 'refused']);
  assert.deepEqual(calls[3], ['--backend', 'gce', 'routine', 'posted', '9']);
  assert.deepEqual(calls[4], ['--backend', 'gce', '--pipeline', 'fxa', 'task', '--source', 'routine', '--routine-run', '7', '--id', 'agent-abc123',
    '--thread', 'C0OUT:1792414800.000100', '--link', 'https://x.slack.com/p1']);
  assert.ok(!existsSync('pwned') && !existsSync(join(d, 'pwned')));
});

test('a tick that is still running makes the next call do nothing', async () => {
  const { inFlightGuard } = await import('../src/routines.js');
  let n = 0, release;
  const g = inFlightGuard(() => { n++; return new Promise((r) => { release = r; }); });
  const first = g();
  assert.equal(await g(), false);
  release(); assert.equal(await first, true);
  const third = g(); release(); assert.equal(await third, true);
  assert.equal(n, 2);
});

test('a done that did not answer, or changed nothing, says so and never claims the report holds personal data', () => {
  const store = routineEnd(R, { state: 'store' }), ended = routineEnd(R, { state: 'ended', next: 1792501200 });
  assert.match(store, /^Code review: I could not record this run's result, so I post nothing from it\./);
  assert.match(ended, /^Code review: this run had ended already\./);
  for (const t of [store, ended]) { assert.ok(!/holds data/.test(t), t); assert.ok(!t.includes('$'), t); }
});

test('the start message ends as one line with the result word, and points to the reply (D22)', () => {
  assert.deepEqual(['ok', 'report', 'nochange', 'failed', 'stopped', 'store'].map((state) => routineEndLine(R, { state })),
    ['done', 'done', 'no change', 'failed', 'stopped', 'not recorded'].map((w) => `Code review: ${w}. See the reply in this thread.`));
});

test('a cost-limit stop ends the start message as stopped, as its reply says, and an ended run as ended', () => {
  assert.equal(routineEndLine(R, { state: 'failed', cost: true }), 'Code review: stopped. See the reply in this thread.');
  assert.match(routineEnd(R, { state: 'failed', cost: true }), /^Code review stopped at its cost limit\./);
  assert.equal(routineEndLine(R, { state: 'ended' }), 'Code review: ended. See the reply in this thread.');
});

test('a routine with no channel has its Slack calls muted (D32)', async () => {
  const { NO_CHANNEL, muted, mutedReply } = await import('../src/routines.js');
  assert.equal(muted({ channel: NO_CHANNEL }), true);
  assert.equal(muted({ channel_id: NO_CHANNEL }), true);
  assert.equal(muted({ channel: 'C0OUT' }), false);
  const a = mutedReply(), b = mutedReply();
  assert.match(a.ts, /^\d+\.\d{6}$/);
  assert.notEqual(a.ts, b.ts);
});

test('report_as message: the report is the start message up to its limit, else it goes to the thread as before', () => {
  const daily = 'FxA triage report\n\n' + 'x'.repeat(2900);
  assert.deepEqual([routineReportPlan({ report_as: 'message' }, daily).message, routineReportPlan({ report_as: 'message' }, daily).snippet], [true, false]);
  // chat.update refuses a long text even beside blocks: a long report posts in blocks with its first line as the text,
  // and one that has no blocks (a paragraph over 3000) goes to the thread as a snippet.
  const paras = '*Candidates*\n\n' + Array.from({ length: 6 }, (_, i) => `${i} ${'z'.repeat(1100)}`).join('\n\n');
  const p = routineReportPlan({ report_as: 'message' }, paras, 'Ran 9 min');
  assert.deepEqual([p.message, p.snippet, p.text, p.blocks.length], [true, false, '*Candidates*', 8]);
  const one = routineReportPlan({ report_as: 'message' }, 'w'.repeat(3001));
  assert.deepEqual([one.message, one.snippet, one.blocks, one.text.length], [false, true, undefined, 3001]);
  assert.deepEqual([routineReportPlan({}, daily).message, routineReportPlan({}, daily).snippet], [false, true]);
  assert.deepEqual([routineReportPlan({ report_as: 'thread' }, 'short').message, routineReportPlan({ report_as: 'thread' }, 'short').snippet], [false, false]);
  const long = routineReportPlan({ report_as: 'message' }, 'y'.repeat(ROUTINE_MESSAGE_AT + 1));
  assert.deepEqual([long.message, long.snippet], [false, true]);
  // The same defuse as a thread report: no mention reaches the channel post.
  assert.doesNotMatch(routineReportPlan({ report_as: 'message' }, 'for <!channel> and <!here>').text, /<!channel>|<!here>/);
  assert.match(routineEnd(R, { state: 'report', post: true, posted: true, above: true }), /^Code review: the report is the message above\. No code changed\./);
});

test('report_as message: a known link gets a short label taken from its URL; an agent label is dropped', () => {
  const t = routineReportPlan({ report_as: 'message' }, [
    '• https://mozilla-hub.atlassian.net/browse/FXA-15069 — x (<https://github.com/mozilla/fxa/pull/21772>).',
    '• https://mozilla.sentry.io/issues/FXA-CONTENT-1MF6, https://app.circleci.com/pipelines/github/mozilla/fxa/75198',
    '• https://bugzilla.mozilla.org/show_bug.cgi?id=1999 https://yardstick.mozilla.org/d/abc/?orgId=1&viewPanel=2',
    '• <https://evil.example/x|FXA-1> https://example.com/other'].join('\n')).text.split('\n');
  assert.equal(t[0], '• <https://mozilla-hub.atlassian.net/browse/FXA-15069|FXA-15069> — x (<https://github.com/mozilla/fxa/pull/21772|#21772>).');
  assert.equal(t[1], '• <https://mozilla.sentry.io/issues/FXA-CONTENT-1MF6|FXA-CONTENT-1MF6>, <https://app.circleci.com/pipelines/github/mozilla/fxa/75198|pipeline 75198>');
  assert.equal(t[2], '• <https://bugzilla.mozilla.org/show_bug.cgi?id=1999|bug 1999> <https://yardstick.mozilla.org/d/abc/?orgId=1&viewPanel=2|dashboard>');
  assert.equal(t[3], '• <https://evil.example/x> https://example.com/other');
  // A message report gets a header, a section per paragraph and the host's footer; the text stays the fallback.
  const b = routineReportPlan({ report_as: 'message' }, '*FxA triage report · Wed*\n\n:jira: *Jira*\n• a\n\n:circleci: *CircleCI* · ok', 'Ran 4 min').blocks;
  assert.deepEqual(b.map((x) => x.type), ['header', 'section', 'section', 'context']);
  assert.equal(b[0].text.text, 'FxA triage report · Wed');
  assert.equal(b[1].text.text, ':jira: *Jira*\n• a');
  assert.equal(b[3].elements[0].text, 'Ran 4 min');
  assert.match(routineFoot(238_000, 1795096800), /^Ran 4 min · Next run <!date\^1795096800\^/);
  assert.equal(routineReportPlan({ report_as: 'message' }, 'x\n\n' + 'y'.repeat(3001)).blocks, undefined);
  assert.equal(routineReportPlan({}, '*T*\n\nx').blocks, undefined);
  // A report with an fxa-triage block is a card: the sources in a fixed order, a link only for a known URL, quiet ones in a grid.
  const card = routineReportPlan({ report_as: 'message', name: 'FxA triage report' }, 'notes\n```fxa-triage\n' + JSON.stringify({ date: 'Wednesday, 18 Nov', sources: {
    sentry: { items: [{ urls: ['https://mozilla.sentry.io/issues/FXA-CONTENT-1MF6'], title: 'A burst of 500s', detail: 'It stopped. <!channel>' }] },
    jira: { items: [{ urls: ['https://mozilla-hub.atlassian.net/browse/FXA-1', 'https://evil.example/x'], title: 'Hold WAF', detail: '65% fail.', owner: 'Amri' }] },
    circleci: { status: 'Nightly passed' }, grafana: { not_checked: 'no access' } } }) + '\n```', 'Ran 4 min');
  assert.deepEqual(card.blocks.map((x) => x.type), ['header', 'context', 'divider', 'section', 'rich_text', 'section', 'rich_text', 'divider', 'section', 'context']);
  assert.equal(card.blocks[1].elements[0].text, '*Wednesday, 18 Nov*');
  assert.equal(card.blocks[3].text.text, ':jira:  *Jira*');
  const jira = card.blocks[4].elements[0].elements[0].elements;
  assert.deepEqual(jira.filter((x) => x.type === 'link').map((x) => x.text), ['FXA-1']);
  assert.equal(jira.at(-1).text, '  Amri');
  assert.doesNotMatch(JSON.stringify(card.blocks), /<!channel>|evil\.example/);
  assert.deepEqual(card.blocks[8].fields.map((f) => f.text.split('\n')[1]), ['_Not checked_', '_Not checked_', 'Nightly passed', '_Not checked: no access_', '_Not checked_']);
  assert.match(card.text, /^\*FxA triage report · Wednesday, 18 Nov\*\n\n:jira: \*Jira\*\n• <https:\/\/mozilla-hub\.atlassian\.net\/browse\/FXA-1\|FXA-1> \*Hold WAF\*/);
  // A bad block, or none, keeps the text post.
  assert.equal(routineReportPlan({ report_as: 'message' }, '```fxa-triage\n{bad\n```').blocks?.[0]?.type, 'section');
  // A thread report keeps its URLs as written.
  assert.equal(routineReportPlan({}, 'https://github.com/mozilla/fxa/pull/1').text, 'https://github.com/mozilla/fxa/pull/1');
});

test('a routine thread says a report is there only when one posted, and its hint follows how the run ended', () => {
  assert.match(routineEnd(R, { state: 'report', post: true, posted: false }), /^Code review: the run ended with no report I could post here\..*History/);
  assert.doesNotMatch(routineEnd(R, { state: 'report', post: true, posted: false }), /the report is in this thread/);
  assert.match(routineEnd(R, { state: 'report', post: true, posted: true }), /the report is in this thread/);
  assert.match(routineHint('run'), /^This thread is for a routine run\. I do not take requests here\./);
  assert.doesNotMatch(routineHint('run'), /holds a routine's report|PR link/);
});

const slackErr = (error) => Object.assign(new Error(error), { data: { error } });
const client = (pages) => { const calls = []; return { calls, users: { conversations: async (a) => { calls.push(a.types); const p = pages(a); if (p instanceof Error) throw p; return p; } } }; };

test('the channel list reads every page, with private and shared from Slack', async () => {
  const c = client((a) => (a.cursor ? { channels: [{ id: 'C2', name: 'two', is_private: true, is_ext_shared: true }] }
    : { channels: [{ id: 'C1', name: 'one' }], response_metadata: { next_cursor: 'p2' } }));
  assert.deepEqual(await botChannels(c), [{ id: 'C1', name: 'one', private: false, shared: false }, { id: 'C2', name: 'two', private: true, shared: true }]);
});

test('without channels:read the channel list falls back to private channels; another error is thrown', async () => {
  const c = client((a) => (a.types.includes('public') ? slackErr('missing_scope') : { channels: [{ id: 'G1', name: 'priv', is_private: true }] }));
  assert.deepEqual(await botChannels(c), [{ id: 'G1', name: 'priv', private: true, shared: false }]);
  assert.deepEqual(c.calls, ['public_channel,private_channel', 'private_channel']);
  await assert.rejects(botChannels(client(() => slackErr('ratelimited'))), /ratelimited/);
  await assert.rejects(botChannels(client(() => slackErr('missing_scope'))), /missing_scope/);
});

test('without groups:read the channel list falls back to public channels', async () => {
  const c = client((a) => (a.types.includes('private') ? slackErr('missing_scope') : { channels: [{ id: 'C1', name: 'pub' }] }));
  assert.deepEqual(await botChannels(c), [{ id: 'C1', name: 'pub', private: false, shared: false }]);
  assert.deepEqual(c.calls, ['public_channel,private_channel', 'private_channel', 'public_channel']);
});

test('the user list reads every page, and leaves out bots, deactivated accounts and Slackbot', async () => {
  const c = { users: { list: async (a) => (a.cursor
    ? { members: [{ id: 'U2', name: 'pat', profile: { real_name: 'Pat Doe', display_name: 'pat', email: 'pat@example.com' } }, { id: 'U3', deleted: true, name: 'x' }] }
    : { members: [{ id: 'USLACKBOT', name: 'slackbot' }, { id: 'B1', is_bot: true, name: 'bot' }, { id: 'U1', name: 'sam', real_name: 'Sam' }], response_metadata: { next_cursor: 'p2' } }) } };
  assert.deepEqual(await workspaceUsers(c, 0), [{ id: 'U1', name: 'Sam', handle: 'sam', email: '' }, { id: 'U2', name: 'Pat Doe', handle: 'pat', email: 'pat@example.com' }]);
});

test('the user list waits between pages, so a large workspace stays under the rate limit', async () => {
  const at = [];
  const c = { users: { list: async (a) => { at.push(Date.now()); return { members: [], response_metadata: { next_cursor: at.length < 3 ? `p${at.length}` : '' } }; } } };
  await workspaceUsers(c, 40);
  assert.equal(at.length, 3);
  assert.ok(at[1] - at[0] >= 35 && at[2] - at[1] >= 35, `gaps ${at[1] - at[0]} ${at[2] - at[1]}`);
});

test('a missing scope names the scope Slack wants and the reinstall step', async () => {
  const quiet = console.error, said = []; console.error = (...a) => said.push(a.join(' '));
  try {
    const e = Object.assign(new Error('missing_scope'), { data: { error: 'missing_scope', needed: 'groups:read', provided: 'chat:write' } });
    await pollChannels(client(() => { throw e; }), () => {}, 60000);
    assert.match(said.join('\n'), /groups:read/);
    assert.match(said.join('\n'), /reinstall/);
  } finally { console.error = quiet; }
});

test('a missing scope stops the channel list polling; another error keeps it', async () => {
  const quiet = console.error; console.error = () => {};
  try {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const scope = client(() => slackErr('missing_scope'));
    await pollChannels(scope, () => {}, 5); await wait(40);
    assert.equal(scope.calls.length, 3, 'both types, then private, then public, and no more');
    const lists = [], busy = client(() => slackErr('ratelimited')), ok = client(() => ({ channels: [{ id: 'G1', name: 'p', is_private: true }] }));
    await pollChannels(busy, () => {}, 5); await pollChannels(ok, (l) => lists.push(l), 5); await wait(40);
    assert.ok(busy.calls.length > 2, `a rate limit polls again (${busy.calls.length} calls)`);
    assert.ok(lists.length > 1 && lists[0][0].id === 'G1', 'each list is written');
  } finally { console.error = quiet; }
});

test('a tickets-mode run says its findings are Jira tickets, and the tag hint asks for a key, not the finding', () => {
  const end = routineEnd({ name: 'Sec', mode: 'tickets' }, { state: 'report', posted: true });
  assert.match(end, /filed as Jira tickets/);
  assert.doesNotMatch(end, /the report is in this thread/);
  assert.match(routineHint('tickets'), /Jira key/);
  assert.doesNotMatch(routineHint('tickets'), /paste the finding/);
});

test('a goal goes on when a waiting message started its next turn; every other run ends as before', async () => {
  const { goalGoesOn } = await import('../src/routines.js');
  const goal = { goal: { id: 'g-1' } }, end = { type: 'turn_end', status: 'ready' }, busy = { busy: true };
  assert.equal(goalGoesOn(goal, end, 'active', busy), true);
  assert.equal(goalGoesOn(goal, { type: 'question' }, 'active', busy), true);
  assert.equal(goalGoesOn(goal, end, 'active', { busy: false }), false);
  // The wrap-up is busy too: its PR and its error still end the run.
  assert.equal(goalGoesOn(goal, { type: 'pr' }, 'active', busy), false);
  assert.equal(goalGoesOn(goal, end, 'wrapping', busy), false);
  assert.equal(goalGoesOn({ run: 1 }, end, 'active', busy), false);
  assert.equal(goalGoesOn(undefined, end, 'active', busy), false);
});

test('a goal run takes its own cost limit; another run takes nothing from a goal', async () => {
  const { goalOf } = await import('../src/routines.js');
  assert.deepEqual(goalOf({ run: 1, goal: { id: 'g-1', round: 'ci', max_usd: 7 } }), { routine: { goal: { id: 'g-1', round: 'ci' } }, cost_cap: 7 });
  assert.deepEqual(goalOf({ run: 1, goal: { id: 'g-1' } }), { routine: { goal: { id: 'g-1', round: null } } });
  assert.deepEqual(goalOf({ run: 1 }), {});
});
