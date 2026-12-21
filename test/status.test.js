import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statusMessage, doneBlock, foldRows, ROWS_MAX } from '../src/status.js';

const text = (b) => b.child_blocks[0].elements[0].elements.map((e) => e.text).join('').split('\n');

test('a live status is one open panel: the job, its facts, and a line per row with the running one bold', () => {
  const m = statusMessage({ title: 'Making the change', sub: '2m · for Greg', rows: ['✓ Got ready · 52s', '› Editing files · a.ts', '○ Post the reply'] });
  assert.equal(m.blocks.length, 1);
  const [p] = m.blocks;
  assert.deepEqual([p.type, p.title.text, p.subtitle.text, p.is_collapsible, p.default_collapsed], ['container', 'Making the change', '2m · for Greg', true, false]);
  assert.deepEqual(text(p), ['✓ Got ready · 52s', '› Editing files · a.ts', '○ Post the reply']);
  assert.deepEqual(p.child_blocks[0].elements[0].elements.filter((e) => e.style), [{ type: 'text', text: '› Editing files', style: { bold: true } }]);
  assert.match(m.text, /^Making the change · 2m · for Greg\n✓ Got ready · 52s/);
});

test('a status keeps one block_id across its edits, and the finished panel has its own, so it folds', () => {
  const a = statusMessage({ title: 'x', rows: ['› a'], id: 'k1' }), b = statusMessage({ title: 'y', rows: ['✓ a', '› b'], id: 'k1' });
  assert.equal(b.blocks[0].block_id, a.blocks[0].block_id);
  const d = doneBlock('Worked for 8s · 2 steps', ['✓ a'], 'k1');
  assert.notEqual(d.block_id, a.blocks[0].block_id);
  assert.deepEqual([d.title.text, d.is_collapsible, d.default_collapsed], ['Worked for 8s · 2 steps', true, true]);
});

test('a finished turn with no steps is one small line, with no empty panel', () => {
  assert.deepEqual(doneBlock('Worked for 8s', [], 'k'), { type: 'context', elements: [{ type: 'mrkdwn', text: 'Worked for 8s' }] });
});

test('the files and tests are the panel\'s last line, so the title fits a phone', () => {
  const d = doneBlock('Worked for 8s · 2 steps', ['✓ a'], 'k', '3 files (+6 −2)');
  assert.equal(d.title.text, 'Worked for 8s · 2 steps');
  assert.deepEqual(text(d), ['✓ a', '3 files (+6 −2)']);
});

test('a long list folds its oldest done rows only', () => {
  const done = Array.from({ length: 20 }, (_, i) => `✓ Step ${i}`);
  const r = foldRows([...done, '› Now', '○ Next']);
  assert.equal(r.length, ROWS_MAX);
  assert.equal(r[0], '✓ Earlier · 11 finished steps');
  assert.deepEqual(r.slice(-2), ['› Now', '○ Next']);
  const open = ['○ a', ...done];
  assert.deepEqual(foldRows(open), open);
});

test('a long title is cut to Slack\'s 150 characters', () => {
  assert.equal(statusMessage({ title: 'x'.repeat(300), rows: ['› a'] }).blocks[0].title.text.length, 150);
});

test('a status with no rows is the title alone, with no panel', () => {
  const m = statusMessage({ title: 'In line for Greg · 2nd in line', rows: [] });
  assert.deepEqual(m.blocks, [{ type: 'section', text: { type: 'mrkdwn', text: 'In line for Greg · 2nd in line' } }]);
  assert.equal(m.text, 'In line for Greg · 2nd in line');
});
