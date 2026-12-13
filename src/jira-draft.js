// Jira tickets from a session (the controller's FXA_JIRA_DRAFTS). The agent drafts; a person files.
// A clear request from a person files at once with Undo; anything else shows the draft card first.
import { defuse } from './render.js';
import { teamSite } from './teams.js';

// A request that names a ticket, in the person's own words: "file a ticket", "make a Jira for this".
export const JIRA_ASK = /\b(?:file|create|open|make|raise|log|add)\b[^.?!\n]{0,30}\b(?:jiras?|tickets?|bug reports?|issues?|stor(?:y|ies))\b|\b(?:file|open|raise|log)\b[^.?!\n]{0,20}\bbugs?\b/i;
// "file it" after an offer, and a change to a ticket: "add the label x to FXA-12", "rename that ticket".
const JIRA_CONSENT = /\bfile (?:it|that|this|them|both|the (?:first|second|third|next|other|last) one)\b/i;
// A whole reply that agrees to the draft card in the thread: the bot files the card, with no new draft.
export const JIRA_YES = /^\s*(?:yes|yep|yeah|ok(?:ay)?|sure|go ahead|do it|please do|sounds good|lgtm|ship it|file it|create it)\b[\s,.!]*(?:please|thanks?|thank you)?[\s.!]*$/i;
const JIRA_CHANGE = /\b(?:add|remove|drop|change|update|rename|edit|set|relabel|label)\b[^.?!\n]{0,40}\b(?:labels?|ticket|jira|issue|[A-Z][A-Z0-9]+-\d+)\b/i;
// The quoted thread lines and others' text that voice() adds never count: only the person's own text.
export const asksForJira = (text) => [JIRA_ASK, JIRA_CONSENT, JIRA_CHANGE].some((r) => r.test(String(text ?? '')));

// Text in a code block, escaped: no markup, mention or hidden link can render, and the card shows what Jira gets.
const code = (t) => `\`\`\`${String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/```/g, "'''") || ' '}\`\`\``;
const esc = (t) => defuse(String(t ?? '')).replace(/[<>&*_~`]/g, ' ').replace(/\s+/g, ' ').trim();
const btn = (text, action_id, value, style) => ({ type: 'button', text: { type: 'plain_text', text }, action_id, value, ...(style ? { style } : {}) });
// A ticket's link: on its team's Jira site when the team has one, else on jiraUrl.
const ticketLink = (t, jiraUrl) => { const base = teamSite(t) || jiraUrl; return base ? `<${base}/browse/${t}|${t}>` : t; };
const dupLine = (dups, jiraUrl) => (dups?.length
  ? `Possible duplicates: ${dups.map((d) => `${ticketLink(d.key, jiraUrl)} ${esc(d.summary).slice(0, 80)}`).join(' · ')}`
  : null);
const PRIVATE_NOTE = (p) => `:lock: This thread is private. Everyone who can read ${p} in Jira can read the ticket.`;
const labelLine = (l) => (l?.length ? `Labels: ${l.map(esc).join(', ')}` : null);

// What a change does, one line each.
export const changeLines = (d) => [
  d.type && `Type: ${d.type}`, d.summary && `Summary: ${esc(d.summary)}`,
  d.labels?.length && `Add labels: ${d.labels.map(esc).join(', ')}`, d.remove_labels?.length && `Remove labels: ${d.remove_labels.map(esc).join(', ')}`,
  d.description && 'New description:',
].filter(Boolean);
const changeBlocks = (d) => [
  { type: 'section', text: { type: 'mrkdwn', text: changeLines(d).join('\n') } },
  ...(d.description ? [{ type: 'section', text: { type: 'mrkdwn', text: code(d.description) } }] : []),
];
// A change that waits for a tap: Apply or Discard.
function changeCard(d, key, jiraUrl) {
  const v = `${key}|${d.sha}`;
  return {
    text: `Jira change for ${d.key}`,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `:pencil2: *Jira change* · ${ticketLink(d.key, jiraUrl)}` } },
      ...changeBlocks(d),
      { type: 'actions', elements: [btn('Apply', 'jira_create', v, 'primary'), btn('Discard', 'jira_discard', v)] },
    ],
  };
}
// The change once applied, with no buttons.
export const changedCard = (d, by, jiraUrl) => ({
  text: `Changed ${d.key}`,
  blocks: [{ type: 'section', text: { type: 'mrkdwn', text: `:pencil2: Changed ${ticketLink(d.key, jiraUrl)} by <@${by}>` } }, ...changeBlocks(d)],
});

// draftCard(d, key, { privateChannel, jiraUrl })   d is the controller's frozen draft, or a change (op: change).
export function draftCard(d, key, { privateChannel = false, jiraUrl = '' } = {}) {
  if (d.op === 'change') return changeCard(d, key, jiraUrl);
  const v = `${key}|${d.sha}`;
  const notes = [labelLine(d.labels), dupLine(d.dups, jiraUrl), privateChannel ? PRIVATE_NOTE(d.project) : null].filter(Boolean);
  return {
    text: `Jira draft for ${d.project}: ${esc(d.summary)}`,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `:memo: *Jira draft* · ${d.project} · ${d.type}\n*${esc(d.summary)}*` } },
      { type: 'section', text: { type: 'mrkdwn', text: code(d.description) } },
      ...(notes.length ? [{ type: 'context', elements: notes.map((t) => ({ type: 'mrkdwn', text: t })) }] : []),
      { type: 'actions', elements: [btn(`Create in ${d.project}`, 'jira_create', v, 'primary'), btn('Create and queue for ai-fixme', 'jira_create_fixme', v),
        btn('Edit', 'jira_edit', v), btn('Discard', 'jira_discard', v)] },
    ],
  };
}

// filedCard(f)   f: {key, ticket, project, summary, labels, by, fixme, dups, privateChannel, jiraUrl, undo}. undo: false once it is too late.
export function filedCard(f) {
  const link = ticketLink(f.ticket, f.jiraUrl);
  const v = `${f.key}|${f.ticket}|${f.by}`;
  const notes = [labelLine(f.labels), dupLine(f.dups, f.jiraUrl), f.privateChannel ? PRIVATE_NOTE(f.project) : null].filter(Boolean);
  return {
    text: `Filed ${f.ticket}: ${esc(f.summary)}`,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `:white_check_mark: Filed ${link} by <@${f.by}>${f.fixme ? ', queued for ai-fixme' : ''}\n${esc(f.summary)}` } },
      ...(notes.length ? [{ type: 'context', elements: notes.map((t) => ({ type: 'mrkdwn', text: t })) }] : []),
      { type: 'actions', elements: [...(f.undo === false ? [] : [btn('Undo', 'jira_undo', v)]), btn('Edit', 'jira_edit_filed', v),
        ...(f.fixme ? [] : [btn('Queue for ai-fixme', 'jira_queue', v)])] },
    ],
  };
}

// The Edit form. meta goes back on submit: {key, sha | ticket, channel, ts}.
export function editModal(d, meta) {
  const input = (block_id, label, element, optional = false) => ({ type: 'input', block_id, optional, label: { type: 'plain_text', text: label }, element: { action_id: 'v', ...element } });
  const labels = (d.labels ?? []).join(', ');
  const opt = (t) => ({ text: { type: 'plain_text', text: t }, value: t });
  return {
    type: 'modal', callback_id: 'jira_edit_submit', private_metadata: JSON.stringify(meta),
    title: { type: 'plain_text', text: meta.ticket ? `Edit ${meta.ticket}` : 'Edit the Jira draft' },
    submit: { type: 'plain_text', text: 'Save' },
    blocks: [
      input('type', 'Type', { type: 'static_select', options: ['Task', 'Bug', 'Story'].map(opt), initial_option: opt(['Task', 'Bug', 'Story'].includes(d.type) ? d.type : 'Task') }),
      input('summary', 'Summary', { type: 'plain_text_input', max_length: 200, initial_value: String(d.summary ?? '').slice(0, 200) }),
      input('description', 'Description', { type: 'plain_text_input', multiline: true, max_length: 2800, initial_value: String(d.description ?? '').slice(0, 2800) }),
      input('labels', meta.ticket ? 'Labels to add (comma separated)' : 'Labels (comma separated)', { type: 'plain_text_input', max_length: 300, ...(labels ? { initial_value: labels } : {}) }, true),
    ],
  };
}

// The submitted form's values as a draft.
export const readEdit = (values) => ({ type: values.type?.v?.selected_option?.value ?? 'Task',
  summary: values.summary?.v?.value ?? '', description: values.description?.v?.value ?? '',
  labels: String(values.labels?.v?.value ?? '').split(/[,\s]+/).filter(Boolean) });

// A quick look's write to Jira or GitHub (host_write): a comment on a ticket or a PR, or a new PR description.
const HOST_WHAT = { 'jira-comment': 'Jira comment', 'pr-comment': 'PR comment', 'pr-body': 'PR description' };
const PR_URL = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)$/;
// The write when its shape is one the controller takes, else null: a bad target never reaches a card or a link.
export const hostWriteOf = (w) => (w && HOST_WHAT[w.op] && typeof w.body === 'string' && w.body.trim()
  && (w.op === 'jira-comment' ? /^[A-Z][A-Z0-9]+-\d+$/.test(w.key ?? '') : PR_URL.test(w.url ?? '')) ? w : null);
const hostTarget = (w, jiraUrl) => (w.op === 'jira-comment' ? ticketLink(w.key, jiraUrl) : `<${w.url}|${w.url.replace(PR_URL, '$1#$2')}>`);
export const HOST_MAX = 2800;
// The card that waits for a team admin's Apply. It shows the exact text, cut to HOST_MAX characters after the escape, with a note.
export function hostCard(w, key, id, jiraUrl = '') {
  const v = `${key}|${id}`, body = w.body;
  let n = 0;
  for (let len = 0; n < body.length && (len += '&<>'.includes(body[n]) ? 5 : 1) <= HOST_MAX; n++);
  return {
    text: `${HOST_WHAT[w.op]} for ${w.key ?? w.url}`,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `:pencil2: *${HOST_WHAT[w.op]}* · ${hostTarget(w, jiraUrl)}` } },
      { type: 'section', text: { type: 'mrkdwn', text: code(body.slice(0, n)) } },
      { type: 'context', elements: [{ type: 'mrkdwn', text: [n < body.length ? `The card shows the first ${n} of ${body.length} characters. Apply writes all of it.` : '',
        'Only a team admin can apply this.'].filter(Boolean).join(' ') }] },
      { type: 'actions', elements: [btn('Apply', 'host_apply', v, 'primary'), btn('Discard', 'host_discard', v)] },
    ],
  };
}
// The one line after a write, with the controller's link.
export const hostDone = (w, r) => {
  const t = w.op === 'jira-comment' ? w.key : w.url.replace(PR_URL, '$1#$2'), link = r?.url ? `<${r.url}|${t}>` : t;
  return w.op === 'pr-body' ? `Updated the PR description on ${link}.` : `Posted the comment on ${link}.`;
};

// The line for a failed write. Only the controller's stderr shows: Node's own message holds the command line.
export const hostFail = (e) => (e?.killed || e?.signal ? 'The write timed out, but it may have worked. Check the ticket or PR before you ask again.'
  : `I did not write it: ${String(e?.stderr ?? '').trim().split('\n').filter(Boolean).at(-1)?.replace(/^ERROR: */, '') || 'the write did not finish.'}`);

// A new ticket's key goes to the live session: a request like "file it and link it in the PR" needs the key to finish.
export const filedSteer = (d, ticket, state) => (d?.op !== 'change' && ticket && state === 'active'
  ? `The bot filed ${ticket}. Do any part of the request that needed the key; otherwise reply in one line.` : null);
