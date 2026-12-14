import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../src/unfurl.js';
const { parseLinks } = U;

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

test('Sentry issue links on the org host get cards, by id or short id', () => {
  const got = parseLinks([
    'https://mozilla.sentry.io/issues/7771266201/?referrer=slack&environment=prod',
    'https://mozilla.sentry.io/issues/FXA-AUTH-3BM/',
    'https://evil.example.com/issues/7771266201/',
    'https://mozilla.sentry.io/issues/?project=6231056',
  ], { ...hosts, sentry: 'https://mozilla.sentry.io' });
  assert.deepEqual(got.map((l) => [l.kind, l.ref]), [['sentry', '7771266201'], ['sentry', 'FXA-AUTH-3BM']]);
});

test('only mozilla/fxa pull request links get PR cards', () => {
  const got = parseLinks(['https://github.com/mozilla/fxa/pull/21423', 'https://github.com/mozilla/fxa/pull/21423/files',
    'https://github.com/evil/fxa/pull/1', 'https://github.com/mozilla/fxa/issues/3'], { ...hosts, github: 'mozilla/fxa' });
  assert.deepEqual(got.map((l) => [l.kind, l.number, l.url]), [['pr', '21423', 'https://github.com/mozilla/fxa/pull/21423'],
    ['pr', '21423', 'https://github.com/mozilla/fxa/pull/21423/files']]);
});

test('visibleLinks: only an allowed reader sees cards, and a watch card only in its own channel', () => {
  const allowed = (c, u) => c === 'CALLOWED' && u === 'UOK';
  const links = [{ kind: 'pr', repo: 'mozilla/fxa', number: 1 }, { kind: 'watch', channel: 'CALLOWED', ts: '1.1' }, { kind: 'watch', channel: 'COTHER', ts: '2.2' }];
  assert.deepEqual(U.visibleLinks('CALLOWED', 'UOK', links, allowed).map((l) => l.kind + (l.channel ?? '')), ['pr', 'watchCALLOWED']);
  assert.deepEqual(U.visibleLinks('CALLOWED', 'USTRANGER', links, allowed), []);
  assert.deepEqual(U.visibleLinks('COTHER', 'UOK', links, allowed), []);
  assert.deepEqual(U.visibleLinks('CALLOWED', undefined, links, allowed), []);
});

test('CARDS: the bot\'s own cards from the same data, with only buttons that work without a session', () => {
  process.env.JIRA_URL = hosts.jira; // no SENTRY_URL: the bot's default must give the Open button
  const ids = (p) => [...JSON.stringify(p).matchAll(/"action_id":"(\w+)"/g)].map((m) => m[1]);
  const pr = { number: 7, title: 'Fix <it>', url: 'https://github.com/mozilla-services/merino-py/pull/7', state: 'OPEN', draft: false, review: 'REVIEW_REQUIRED',
    approvers: [], changers: ['bob'], ci: 'fail', checks: 3, failed: 1, running: 0, failing: ['lint'], additions: 1, deletions: 2, files: 1, jira: null };
  const bad = U.CARDS.pr(pr);
  assert.deepEqual(Object.keys(bad), ['blocks']);
  assert.deepEqual(ids(bad), ['wo_investigate', 'wo_open']);
  assert.match(JSON.stringify(bad), /"value":"pr:7"/);
  assert.match(JSON.stringify(bad), /Open · mozilla-services\/merino-py · /);
  assert.match(JSON.stringify(U.CARDS.pr({ ...pr, ci: 'running', running: 2 })), /CI running · 2 checks left/);
  const merged = JSON.stringify(U.CARDS.pr({ ...pr, state: 'MERGED', review: 'APPROVED', changers: [] }));
  assert.match(merged, /Merged · /);
  assert.match(merged, /"Approved/);
  assert.doesNotMatch(merged, /wo_investigate/);
  assert.deepEqual(ids(U.CARDS.jira({ key: 'FXA-1', summary: 's', status: 'New' })), ['wo_investigate']);
  assert.equal(U.CARDS.jira({ key: 'SEC-1', summary: 's' }), null);
  // Sentry sends 25 hourly counts; the card's trend needs the last 24.
  const s = U.CARDS.sentry({ id: '9', title: 't', count: 5, userCount: 1, status: 'unresolved', permalink: 'https://mozilla.sentry.io/issues/9/', hourly: [99, ...Array(24).fill(1)] });
  assert.match(JSON.stringify(s), /steady, 2 → 2 per 2h/);
  assert.deepEqual(ids(s), ['wo_investigate', 'wo_open']);
  assert.doesNotMatch(JSON.stringify(U.CARDS.sentry({ id: '9', title: 't', hourly: Array(25).fill(0) })), /per 2h/);
  const w = U.CARDS.watch({ key: 'k', state: 'pr_open', owner: 'U1', status_text: 'Opened the PR', pr_url: pr.url });
  assert.match(JSON.stringify(w), /Pr open.*Opened the PR.*#7/);
  assert.deepEqual(ids(w), []);
});
