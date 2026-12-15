import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mayAct } from '../src/access.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');

test('mayAct lets in the owner or a team admin, and nobody without an id', () => {
  assert.equal(mayAct('U1', 'U1'), true);
  assert.equal(mayAct('U1', 'U2', true), true);
  assert.equal(mayAct('U1', 'U2', false), false);
  assert.equal(mayAct(undefined, undefined), false);
  assert.equal(mayAct('U1', null, false), false);
});

// A raw owner comparison skips the team admin. Permission checks use mayAct or boss.
// Each allowed line compares for a label or an identity, not for access.
const NOT_ACCESS = [
  /^const voice = /, // the agent's label for a person's words
  /^const speaker = /, // the same label for a late message
  /byOther = .*writer !== s\.owner/, // whose name the status shows as the asker
  /const line = \{ who: message\.user === s\.owner/, // keepAside's label
  /^const untaggedOwner = /, // STEER=mention: when the owner's untagged reply still counts
  /by === s\.owner\)\) await stopSession/, // the deleted parent was the owner's own message
  /const why = message\.user !== s\.owner/, // the tip's wording
  /admins\.filter\(\(u\) => u !== s\.owner\)/, // ownerOr: the refusal does not name the owner twice
  /const mine = sessions\.all\(\)\.filter\(\(x\) => x\.owner === event\.user\)/, // App Home lists a person's own sessions
];
test('app.js has no raw owner comparison outside the label allowlist', () => {
  const raw = /(===|!==)\s*[\w$]+\??\.owner\b|\.owner\s*(===|!==)/;
  const hits = app.split('\n').map((l, i) => [i + 1, l.trim()]).filter(([, l]) => raw.test(l) && !l.startsWith('//') && !NOT_ACCESS.some((r) => r.test(l)));
  assert.deepEqual(hits, [], 'use mayAct or boss for an owner-or-admin check, or add a label use to NOT_ACCESS');
});

test('an admin message holds a queued ship as the owner one does', () => {
  assert.match(app, /if \(boss\(s, userId\)\) sessions\.patch\(s\.key, \{ last_person_at: /);
  assert.match(app, /if \(queued && boss\(s, userId\)\) sessions\.patch\(s\.key, \{ held: true \}\)/);
});

test('the start card buttons take the owner or an admin, and tell anyone else why', () => {
  assert.match(app, /if \(!p \|\| !await startCardTap\(p, body, client\)\) return;/);
  assert.match(app, /if \(!p \|\| p\.resume_from \|\| !await startCardTap\(p, body, client\)\) return;/);
  assert.match(app, /async function startCardTap[\s\S]{0,120}if \(boss\(p, u\)\) return true;[\s\S]{0,80}postEphemeral/);
});

test('!rebase needs the team PR list, as the rebase_pr button does', () => {
  assert.match(app, /cmd === 'rebase'\) \{\n.*\n\s+if \(steerOnly\(\) \|\| prOnly\(\) \|\| !readyToShip\(\)\) return;/);
});

test('a pause with an open question pings the person who asked', () => {
  assert.match(app, /pauseAsk\(s\.asked_by \?\? s\.owner\)/);
});
