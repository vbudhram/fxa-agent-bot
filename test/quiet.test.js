import { test } from 'node:test';
import assert from 'node:assert/strict';
import { silent } from '../e2e/asserts.mjs';

const at = (...xs) => [{ seq: 2, shown: xs.map(([s, text]) => ({ at: s * 1000, text })) }];
test('a running status that stands still for more than 25 s is found, also when it is the last thing shown', () => {
  assert.match(silent(at([0, 'Getting ready for A · 17s\n› On main at abc'], [60, 'Done']), 60_000)[0], /#2 did not change for 60s: › On main at abc/);
  assert.equal(silent(at([0, 'Making the change · 1m 5s · for A']), 40_000).length, 1);
});
test('a status that moves, and a finished message, are fine', () => {
  assert.deepEqual(silent(at([0, 'Working for A · 1s'], [15, 'Working for A · 16s'], [30, 'The answer']), 900_000), []);
});
