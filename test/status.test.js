import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statusMessage, doneBlock, withDone, foldRows, ROWS_MAX } from '../src/status.js';

const text = (b) => b.elements[0].elements.map((e) => e.text).join('').split('\n');
const foot = (m) => m.blocks.at(-1).elements[0].text;

test('a live status is plain lines, the running one bold, with what it does now and the time in a small line below', () => {
  const m = statusMessage({ title: 'Looking into it', sub: '2m · for Greg', rows: ['✓ Got ready · 52s', '› I trace the tokens · 1m', '   Reading <a.ts>'] });
  assert.deepEqual(m.blocks.map((b) => b.type), ['rich_text', 'context']);
  assert.deepEqual(text(m.blocks[0]), ['✓ Got ready · 52s', '› I trace the tokens · 1m']);
  assert.deepEqual(m.blocks[0].elements[0].elements.filter((e) => e.style), [{ type: 'text', text: '› I trace the tokens', style: { bold: true } }]);
  assert.deepEqual(m.blocks[1].elements, [{ type: 'plain_text', text: 'Reading <a.ts> · 2m · for Greg' }]);
  assert.match(m.text, /^Looking into it · 2m · for Greg\n✓ Got ready · 52s/);
  // nothing to say about this second: the title takes its place
  assert.equal(foot(statusMessage({ title: 'Looking into it', sub: '2m', rows: ['› a'] })), 'Looking into it · 2m');
});

test('a title that the rows do not say comes first: a note above a todo list, or a warning', () => {
  const m = statusMessage({ title: 'Running the tests', sub: '2m', rows: ['✓ a', '› b', '○ c'], lead: true });
  assert.deepEqual(m.blocks.map((b) => b.type), ['section', 'rich_text', 'context']);
  assert.equal(m.blocks[0].text.text, 'Running the tests');
  assert.equal(foot(m), '2m');
  assert.deepEqual(statusMessage({ title: 'Lost contact', rows: ['› b'], lead: true }).blocks.map((b) => b.type), ['section', 'rich_text']);
});

test('a finished turn is one small line, below the answer and above its buttons or its question', () => {
  const line = doneBlock('Worked for 8s · 2 steps', '3 files (+6 −2)');
  assert.deepEqual(line, { type: 'context', elements: [{ type: 'plain_text', text: '3 files (+6 −2) · Worked for 8s · 2 steps' }] });
  const md = { type: 'markdown', text: 'x' }, warn = { type: 'context', elements: [] }, row = { type: 'actions' }, q = { type: 'section' };
  assert.deepEqual(withDone([md, warn, row], line), [md, warn, line, row]);
  assert.deepEqual(withDone([md, q, row], line), [md, line, q, row]);
  assert.deepEqual(withDone([md], line), [md, line]);
});

test('a long list folds its oldest done rows only', () => {
  const done = Array.from({ length: 20 }, (_, i) => `✓ Step ${i}`);
  const r = foldRows([...done, '› Now', '○ Next']);
  assert.equal(r.length, ROWS_MAX);
  assert.equal(r[0], '✓ Earlier · 18 finished steps');
  assert.deepEqual(r.slice(-2), ['› Now', '○ Next']);
  const open = ['○ a', ...done];
  assert.deepEqual(foldRows(open), open);
});

test('a status with no rows is the title alone', () => {
  const m = statusMessage({ title: 'In line for Greg · 2nd in line', rows: [] });
  assert.deepEqual(m.blocks, [{ type: 'section', text: { type: 'mrkdwn', text: 'In line for Greg · 2nd in line' } }]);
  assert.equal(m.text, 'In line for Greg · 2nd in line');
});
