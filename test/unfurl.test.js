import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLinks, watchPayload, jiraPayload, sentryPayload, prPayload, entity, TASK, INCIDENT } from '../src/unfurl.js';
import * as U from '../src/unfurl.js';

const hosts = { gateway: 'https://gw.example.run.app', jira: 'https://example.atlassian.net' };

test('only watch links on the gateway and FXA browse links get cards', () => {
  const got = parseLinks([
    'https://gw.example.run.app/w/C0AB12CD3:1791135361.015169',
    'https://example.atlassian.net/browse/FXA-123',
    'https://example.atlassian.net/browse/SEC-1',
    'https://evil.example.com/w/C0AB12CD3:1791135361.015169',
    'https://gw.example.run.app/d/agent-abc123',
    'not a url',
  ], hosts);
  assert.deepEqual(got.map((l) => l.kind + ':' + (l.key ?? `${l.channel}:${l.ts}`)),
    ['watch:C0AB12CD3:1791135361.015169', 'jira:FXA-123']);
});

test('a watch card shows the session state, request, owner and latest step', () => {
  const p = watchPayload({}, { key: 'agent-abc123', state: 'pr_open', prompt: '\nMake the page faster\nmore', owner: 'U1', status_text: 'Opened the PR', started_at: 1791135361000 });
  assert.equal(p.attributes.title.text, 'Make the page faster');
  assert.equal(p.attributes.display_id, 'agent-abc123');
  assert.deepEqual(p.fields.status, { value: 'pr open', tag_color: 'green' });
  assert.equal(p.fields.assignee.user.user_id, 'U1');
  assert.equal(p.fields.description.value, 'Opened the PR');
  assert.equal(p.fields.date_created.value, 1791135361);
  assert.equal(watchPayload({}, undefined).fields.status.value, 'no session');
});

test('a Jira card and its entity', () => {
  const link = { kind: 'jira', url: 'https://example.atlassian.net/browse/FXA-1', key: 'FXA-1' };
  const e = entity(link, jiraPayload({ key: 'FXA-1', summary: 'Fix it', status: 'Done', category: 'done', assignee: 'Dev One', type: 'Bug', priority: 'P2' }));
  assert.equal(e.entity_type, TASK);
  assert.deepEqual(e.external_ref, { id: 'FXA-1', type: 'jira' });
  assert.equal(e.app_unfurl_url, link.url);
  assert.deepEqual(e.entity_payload.fields.status, { value: 'Done', tag_color: 'green' });
  assert.equal(e.entity_payload.attributes.display_type, 'Bug');
});

test('Sentry issue links on the org host get cards, by id or short id', () => {
  const got = parseLinks([
    'https://mozilla.sentry.io/issues/7771266201/?referrer=slack&environment=prod',
    'https://mozilla.sentry.io/issues/FXA-AUTH-3BM/',
    'https://evil.example.com/issues/7771266201/',
    'https://mozilla.sentry.io/issues/?project=6231056',
  ], { ...hosts, sentry: 'https://mozilla.sentry.io' });
  assert.deepEqual(got.map((l) => [l.kind, l.ref]), [['sentry', '7771266201'], ['sentry', 'FXA-AUTH-3BM']]);
});

test('a Sentry card is a compact incident: status and level tags, impact, the day, two buttons, the logo', () => {
  const card = { id: '7771266201', shortId: 'FXA-AUTH-39E', title: 'Error: redis timeout', culprit: 'POST /v1/session/destroy',
    status: 'unresolved', level: 'error', project: 'fxa-auth', count: 5980, userCount: 213, release: '1.347.0',
    firstSeen: '2026-06-03T19:17:07Z', lastSeen: '2026-10-07T17:24:08Z', permalink: 'https://mozilla.sentry.io/issues/7771266201/',
    hourly: [0, 0, 1, 2, 8, 0] };
  const p = sentryPayload(card, 'https://icons.example');
  assert.equal(p.attributes.title.text, 'Error: redis timeout');
  assert.equal(p.attributes.display_id, 'FXA-AUTH-39E');
  assert.deepEqual(p.attributes.product_icon, { url: 'https://icons.example/sentry.png', alt_text: 'Sentry' });
  assert.deepEqual(p.fields.status, { value: 'Unresolved', tag_color: 'red' });
  assert.equal(p.fields.service.value, 'fxa-auth');
  assert.equal(p.fields.date_updated.value, Date.parse('2026-10-07T17:24:08Z') / 1000);
  assert.equal(p.fields.date_created, undefined);
  assert.equal(p.fields.severity, undefined);
  const cf = Object.fromEntries(p.custom_fields.map((f) => [f.key, f]));
  assert.deepEqual([cf.level.value, cf.level.tag_color], ['error', 'red']);
  assert.equal(cf.impact.value, '5,980 events · 213 users');
  assert.equal(cf.day.value, '11 events · peak 8 an hour');
  assert.deepEqual(p.display_order, ['status', 'level', 'date_updated', 'service', 'description', 'impact', 'day']);
  assert.deepEqual(p.actions.primary_actions.map((a) => a.action_id), ['wo_investigate', 'wo_open']);
  assert.equal(sentryPayload({ ...card, hourly: [0, 0] }).custom_fields.find((f) => f.key === 'day').value, 'No events');
  assert.equal(sentryPayload({ ...card, status: 'resolved', level: 'warning' }).fields.status.tag_color, 'green');
});

test('a Jira card leaves out an empty priority and shows the Jira logo', () => {
  const p = jiraPayload({ key: 'FXA-1', summary: 's', status: 'QA Verified', category: 'done', priority: '(none)' }, 'https://icons.example');
  assert.equal(p.fields.priority, undefined);
  assert.deepEqual(p.attributes.product_icon, { url: 'https://icons.example/jira.png', alt_text: 'Jira' });
  assert.equal(jiraPayload({ key: 'FXA-1', priority: 'P2' }).fields.priority.value, 'P2');
});

test('a Sentry entity is an incident keyed by the issue id', () => {
  const link = { kind: 'sentry', url: 'https://mozilla.sentry.io/issues/FXA-AUTH-3BM/', ref: 'FXA-AUTH-3BM', id: '7771266201' };
  const e = entity(link, { attributes: {} });
  assert.equal(e.entity_type, INCIDENT);
  assert.deepEqual(e.external_ref, { id: '7771266201', type: 'sentry' });
});

test('only mozilla/fxa pull request links get PR cards', () => {
  const got = parseLinks(['https://github.com/mozilla/fxa/pull/21423', 'https://github.com/mozilla/fxa/pull/21423/files',
    'https://github.com/evil/fxa/pull/1', 'https://github.com/mozilla/fxa/issues/3'], { ...hosts, github: 'mozilla/fxa' });
  assert.deepEqual(got.map((l) => [l.kind, l.number, l.url]), [['pr', '21423', 'https://github.com/mozilla/fxa/pull/21423'],
    ['pr', '21423', 'https://github.com/mozilla/fxa/pull/21423/files']]);
  const e = entity(got[0], { attributes: {} });
  assert.deepEqual([e.entity_type, e.external_ref], [TASK, { id: 'mozilla/fxa/pull/21423', type: 'github_pr' }]);
  const dotted = entity({ kind: 'pr', url: 'u', repo: 'example/rusty.tools', number: '7' }, {});
  assert.match(dotted.external_ref.id, /^[0-9a-zA-Z\-_:!/=]+$/, 'the characters Slack accepts in an id');
});

test('a PR card tags state, CI and reviews, sizes the change, and offers to investigate a failing CI', () => {
  const pr = { number: 21423, title: 'feat(auth): emit passkey wrap_invalidated', url: 'https://github.com/mozilla/fxa/pull/21423',
    state: 'OPEN', draft: false, author: 'fxa-agent', review: 'REVIEW_REQUIRED', approvers: [], changers: [], ci: 'pass',
    checks: 20, failed: 0, running: 0, failing: [], additions: 1157, deletions: 21, files: 7, updated: '2026-10-08T01:48:46Z', jira: 'FXA-14687' };
  const p = prPayload(pr, 'https://icons.example');
  assert.equal(p.attributes.title.text, 'feat(auth): emit passkey wrap_invalidated');
  assert.equal(p.attributes.display_id, '#21423');
  assert.deepEqual(p.attributes.product_icon, { url: 'https://icons.example/github.png', alt_text: 'GitHub' });
  assert.deepEqual(p.fields.status, { value: 'Open', tag_color: 'green' });
  assert.deepEqual(p.fields.assignee, { user: { text: 'fxa-agent' }, type: 'slack#/types/user' });
  const cf = (q) => Object.fromEntries(q.custom_fields.map((f) => [f.key, [f.value, f.tag_color]]));
  assert.deepEqual(cf(p).ci, ['Passing · 20 checks', 'green']);
  assert.deepEqual(cf(p).review, ['Review required', 'yellow']);
  assert.deepEqual(cf(p).size, ['+1,157 −21 · 7 files', undefined]);
  assert.deepEqual(cf(p).jira, ['FXA-14687', undefined]);
  assert.deepEqual(p.actions.primary_actions.map((a) => a.action_id), ['wo_open']);
  const bad = prPayload({ ...pr, ci: 'fail', failed: 2, failing: ['unit-test', 'lint'], review: 'CHANGES_REQUESTED', changers: ['bob'] });
  assert.deepEqual(cf(bad).ci, ['Failing · 2 of 20: unit-test, lint', 'red']);
  assert.deepEqual(cf(bad).review, ['Changes requested by bob', 'red']);
  assert.deepEqual(bad.actions.primary_actions.map((a) => [a.action_id, a.value]), [['wo_investigate', 'pr:21423'], ['wo_open', undefined]]);
  assert.deepEqual(cf(prPayload({ ...pr, review: 'APPROVED', approvers: ['alice'] })).review, ['Approved by alice', 'green']);
  assert.deepEqual(prPayload({ ...pr, state: 'MERGED' }).fields.status, { value: 'Merged', tag_color: 'blue' });
  assert.deepEqual(prPayload({ ...pr, draft: true }).fields.status, { value: 'Draft', tag_color: 'gray' });
  assert.deepEqual(cf(prPayload({ ...pr, ci: 'running', running: 3 })).ci, ['Running · 3 of 20 left', 'yellow']);
});

test('visibleLinks: only an allowed reader sees cards, and a watch card only in its own channel', () => {
  const allowed = (c, u) => c === 'CALLOWED' && u === 'UOK';
  const links = [{ kind: 'pr', repo: 'mozilla/fxa', number: 1 }, { kind: 'watch', channel: 'CALLOWED', ts: '1.1' }, { kind: 'watch', channel: 'COTHER', ts: '2.2' }];
  assert.deepEqual(U.visibleLinks('CALLOWED', 'UOK', links, allowed).map((l) => l.kind + (l.channel ?? '')), ['pr', 'watchCALLOWED']);
  assert.deepEqual(U.visibleLinks('CALLOWED', 'USTRANGER', links, allowed), []);
  assert.deepEqual(U.visibleLinks('COTHER', 'UOK', links, allowed), []);
  assert.deepEqual(U.visibleLinks('CALLOWED', undefined, links, allowed), []);
});

test('BLOCKS: the bot\'s own cards from the same data, with only buttons that work without a session', () => {
  process.env.JIRA_URL = hosts.jira; // no SENTRY_URL: the bot's default must give the Open button
  const ids = (p) => [...JSON.stringify(p).matchAll(/"action_id":"(\w+)"/g)].map((m) => m[1]);
  const pr = { number: 7, title: 'Fix <it>', url: 'https://github.com/mozilla-services/merino-py/pull/7', state: 'OPEN', draft: false, review: 'REVIEW_REQUIRED',
    approvers: [], changers: ['bob'], ci: 'fail', checks: 3, failed: 1, running: 0, failing: ['lint'], additions: 1, deletions: 2, files: 1, jira: null };
  const bad = U.BLOCKS.prPayload(pr);
  assert.deepEqual(Object.keys(bad), ['blocks']);
  assert.deepEqual(ids(bad), ['wo_investigate', 'wo_open']);
  assert.match(JSON.stringify(bad), /"value":"pr:7"/);
  assert.match(JSON.stringify(bad), /Open · mozilla-services\/merino-py · /);
  assert.match(JSON.stringify(U.BLOCKS.prPayload({ ...pr, ci: 'running', running: 2 })), /CI running · 2 checks left/);
  const merged = JSON.stringify(U.BLOCKS.prPayload({ ...pr, state: 'MERGED', review: 'APPROVED', changers: [] }));
  assert.match(merged, /Merged · /);
  assert.match(merged, /"Approved/);
  assert.doesNotMatch(merged, /wo_investigate/);
  assert.deepEqual(ids(U.BLOCKS.jiraPayload({ key: 'FXA-1', summary: 's', status: 'New' })), ['wo_investigate']);
  assert.equal(U.BLOCKS.jiraPayload({ key: 'SEC-1', summary: 's' }), null);
  // Sentry sends 25 hourly counts; the card's trend needs the last 24.
  const s = U.BLOCKS.sentryPayload({ id: '9', title: 't', count: 5, userCount: 1, status: 'unresolved', permalink: 'https://mozilla.sentry.io/issues/9/', hourly: [99, ...Array(24).fill(1)] });
  assert.match(JSON.stringify(s), /steady, 2 → 2 per 2h/);
  assert.deepEqual(ids(s), ['wo_investigate', 'wo_open']);
  assert.doesNotMatch(JSON.stringify(U.BLOCKS.sentryPayload({ id: '9', title: 't', hourly: Array(25).fill(0) })), /per 2h/);
  const w = U.BLOCKS.watchPayload({}, { key: 'k', state: 'pr_open', owner: 'U1', status_text: 'Opened the PR', pr_url: pr.url });
  assert.match(JSON.stringify(w), /Pr open.*Opened the PR.*#7/);
  assert.deepEqual(ids(w), []);
  assert.equal(U.BLOCKS.watchPayload({}, undefined), null);
});
