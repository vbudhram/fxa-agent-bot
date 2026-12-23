// The live status message every member of the thread sees: a collapsible panel (Slack's container
// block) in a normal message the bot edits, with a line per kind of work. A stream would show it
// to one person only. A finished turn keeps its panel, folded, above the answer.
export const ROWS_MAX = 12; // the live panel stays short: the oldest done rows fold into one
const pt = (text) => ({ type: 'plain_text', text: text.slice(0, 150) });

// rows: "✓ done", "› current", "○ open". Only done rows at the top fold, so an open one never hides.
export function foldRows(rows) {
  const open = rows.findIndex((r) => !r.startsWith('✓')), done = open < 0 ? rows.length : open;
  const n = Math.min(done, rows.length - ROWS_MAX + 1);
  return n > 1 ? [`✓ Earlier · ${n} finished steps`, ...rows.slice(n)] : rows;
}
// One line per row, in one section with its own line breaks. The running row's name is bold.
const lines = (rows) => ({ type: 'rich_text', elements: [{ type: 'rich_text_section', elements: rows.flatMap((r, i) => {
  const [, name, rest = ''] = r.match(/^(. .*?)( · .*)?$/s) ?? [null, r], end = i < rows.length - 1 ? '\n' : '';
  return [{ type: 'text', text: name, ...(r.startsWith('›') ? { style: { bold: true } } : r.startsWith('   ') ? { style: { italic: true } } : {}) }, ...(rest || end ? [{ type: 'text', text: rest + end }] : [])];
}) }] });
const panel = (title, sub, rows, block_id, folded) => ({ type: 'container', block_id: block_id.slice(0, 255), title: pt(title), ...(sub ? { subtitle: pt(sub) } : {}),
  is_collapsible: true, default_collapsed: folded, child_blocks: [lines(rows)] });

// With no rows yet (in line, the first second of setup) the status is its title alone.
// id: one block_id for the message's whole life. A new one on an edit reopens a panel someone folded.
export function statusMessage({ title, sub = '', rows = [], id = 'status' }) {
  const head = [title, sub].filter(Boolean).join(' · '), text = [head, ...rows].join('\n');
  if (!rows.length) return { text, blocks: [{ type: 'section', text: { type: 'mrkdwn', text: head } }] };
  return { text, blocks: [panel(title, sub, foldRows(rows), `status-${id}`, false)] };
}
// The finished turn: its panel, folded, or one small line when it had no steps to open.
// extra (files, tests) is the panel's last line: a phone cuts a longer title.
export const doneBlock = (summary, rows, id, extra = '') => (rows.length ? panel(summary, '', extra ? [...rows, extra] : rows, `done-${id}`, true)
  : { type: 'context', elements: [{ type: 'mrkdwn', text: [summary, extra].filter(Boolean).join(' · ') }] });
