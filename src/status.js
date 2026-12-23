// The live status message every member of the thread sees: plain lines, with no frame, in a normal message the
// bot edits. The agent's notes come first; a small line below says what it does now and for how long.
export const ROWS_MAX = 5; // a live turn stays short on a phone: the oldest done rows fold into one
const pt = (text) => ({ type: 'plain_text', text: text.slice(0, 3000) });
const small = (...bits) => ({ type: 'context', elements: [pt(bits.filter(Boolean).join(' · '))] });

// rows: "✓ done", "› current", "○ open". Only done rows at the top fold, so an open one never hides.
export function foldRows(rows) {
  const open = rows.findIndex((r) => !r.startsWith('✓')), done = open < 0 ? rows.length : open;
  const n = Math.min(done, rows.length - ROWS_MAX + 1);
  return n > 1 ? [`✓ Earlier · ${n} finished steps`, ...rows.slice(n)] : rows;
}
// One line per row, in one section with its own line breaks. The running row's name is bold.
const lines = (rows) => ({ type: 'rich_text', elements: [{ type: 'rich_text_section', elements: rows.flatMap((r, i) => {
  const [, name, rest = ''] = r.match(/^(. .*?)( · .*)?$/s) ?? [null, r], end = i < rows.length - 1 ? '\n' : '';
  return [{ type: 'text', text: name, ...(r.startsWith('›') ? { style: { bold: true } } : {}) }, ...(rest || end ? [{ type: 'text', text: rest + end }] : [])];
}) }] });

// With no rows yet (in line, the first second of setup) the status is its title alone.
// lead: the title says something the rows do not (a note above a todo list, a warning), so it is the first line.
// A row that starts with spaces is what the agent does this second: it takes the title's place in the small line.
export function statusMessage({ title, sub = '', rows = [], lead = false }) {
  const head = [title, sub].filter(Boolean).join(' · '), text = [head, ...rows].join('\n');
  if (!rows.length) return { text, blocks: [{ type: 'section', text: { type: 'mrkdwn', text: head } }] };
  const now = rows.find((r) => r.startsWith('   '))?.trim(), shown = foldRows(rows.filter((r) => !r.startsWith('   ')));
  const foot = [now ?? (lead ? '' : title), sub].filter(Boolean);
  return { text, blocks: [...(lead ? [{ type: 'section', text: pt(title) }] : []), lines(shown), ...(foot.length ? [small(...foot)] : [])] };
}
// The finished turn: one small line. extra: files and tests.
export const doneBlock = (summary, extra = '') => small(extra, summary);
// The line goes below the answer and above its buttons, or its question's options.
export const withDone = (blocks, line) => {
  const i = blocks.findIndex((b) => !['markdown', 'context'].includes(b.type)), at = i < 0 ? blocks.length : i;
  return [...blocks.slice(0, at), line, ...blocks.slice(at)];
};
