// A team stack: one session over several repos (fxa-sandbox-ctl lib/trees.sh). The pure
// parts live here: the !stack picker cards, the turn-end buttons for each repo, and the
// follow state of each repo's PR.

import { mayStart } from './profile.js';

const SLUG = /^[\w.-]+\/[\w.-]+$/;
const PR = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)\/?$/;

// "!stack", "!stack <team>", "!stack <team> [repos=a,b] <task>", "!stack checkout <PR link>",
// "!stack help". Slack wraps a link as <url> or <url|label>. "add" and "help" are words, not teams.
export const STACK_ADD = '`!team add` is not a command. To add a repo to this thread\'s session:\n1. If the session runs, send `!stop`.\n2. Send `!team` and pick the same team.\n3. Tick the new repo.\n4. Tag me. The session continues with the new repo added.';
// !team is the name people see; !stack, its first name, still works the same.
export const teamAlias = (text) => String(text ?? '').replace(/^!team(?=\s|$)/i, '!stack');

export function parseStack(text) {
  const [, sub = '', rest = ''] = String(text ?? '').trim().match(/^!stack(?:\s+(\S+))?(?:\s+([\s\S]*))?$/i) ?? [];
  const arg = rest.trim().split(/\s+/)[0];
  if (!sub) return { sub: 'pick' };
  if (sub.toLowerCase() === 'add') return { sub: 'add', error: STACK_ADD };
  if (sub.toLowerCase() === 'help') return { sub: 'help' };
  if (sub.toLowerCase() !== 'checkout') {
    // The rest is the task: the pick and the tag in one message, with the team's defaults or the named repos.
    // A runtime flag (--codex, --claude) may come before repos=: it stays with the task, where the start reads it.
    const fm = rest.trim().match(/^((?:--|\u2014|\u2013)(?:codex|claude))(?=\s|$)\s*/i), body = rest.trim().slice(fm ? fm[0].length : 0);
    const team = sub.toLowerCase(), rm = body.match(/^repos=(\S+)\s*/i);
    // A flag with no task is no task: the start strips the flag, and an empty prompt gets no reply.
    const repos = rm ? rm[1].split(',').filter(Boolean) : undefined, words = body.slice(rm ? rm[0].length : 0).trim();
    // The flag can also come after repos= (the start strips it anywhere); only the other words make a task.
    if (words.replace(/(^|\s)(?:--|\u2014|\u2013)(?:codex|claude)(?=\s|$)/i, ' ').trim()) return { sub: 'start', team, repos, task: `${fm ? `${fm[1]} ` : ''}${words}` };
    return repos ? { sub: 'pick', team, error: `Add the task after the repos: \`!team ${team} repos=${rm[1]} <task>\`.` } : { sub: 'pick', team };
  }
  const url = arg.replace(/^<([^|>]+)(\|[^>]*)?>$/, '$1');
  const m = url.match(PR);
  return m ? { sub: 'checkout', url: url.replace(/\/$/, ''), slug: m[1] } : { sub: 'checkout', error: 'Give me a GitHub PR link: `!team checkout https://github.com/<owner>/<repo>/pull/<n>`.' };
}

// The one PR, or Actions run, a tag links to, for a start on that PR's branch; null for none or several.
const LINKS = /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:pull\/(\d+)|actions\/runs\/(\d+))[^\s|>]*/g;
export function linkedWork(text) {
  const all = [...String(text ?? '').matchAll(LINKS)];
  const keys = new Set(all.map((m) => `${m[1]}#${m[2] ?? `run${m[3]}`}`));
  if (keys.size !== 1) return null;
  const [, slug, pr, run] = all[0];
  return pr ? { url: `https://github.com/${slug}/pull/${pr}`, slug } : { run: `https://github.com/${slug}/actions/runs/${run}`, slug };
}

// The !stack commands, and the teams this person may pick.
export function stackHelp(teams) {
  return ['`!team`: pick a team and its repos for this thread. Your next tag starts the session with them. (`!stack` works too.)',
    '`!team <team>`: pick that team, then pick its repos.',
    '`!team <team> [repos=a,b] <task>`: start at once, with the team\'s default repos or the named ones.',
    '`!team checkout <PR link>`: continue a PR in this thread.',
    `Your teams: ${teams.map((t) => `\`${t.profile}\``).join(', ')}.`].join('\n');
}

// Why a person may not use an open !team picker, or null. Anyone in the thread may, as anyone may
// tag here; the one who uses it owns the pick. Never over someone else's session, which their pick
// would replace, unless a team admin picks, and never for a team the person is not on.
export function pickerRefusal({ user, profile, label, cur, admin = false, env = process.env }) {
  if (cur && user !== cur.owner && !admin && ['paused', 'stopped', 'failed', 'pr_open'].includes(cur.state) && !['MERGED', 'CLOSED'].includes(cur.pr_seen?.state))
    return `This is <@${cur.owner}>'s session. Only they or a team admin can pick a team here.`;
  if (profile && !mayStart(profile, user, env)) return `You are not on ${label || profile}. Pick another team.`;
  return null;
}

// The teams a person may pick: every profile, less the gated ones they are not on.
export function teamsFor(profiles, user, env = process.env) {
  return profiles.filter((p) => mayStart(p.profile, user, env));
}

// The slugs of the named repos in a team's work repos (a slug or its name, any case), or the
// first name that is not one of them.
export function stackRepos(team, names) {
  const work = (team.repos ?? []).filter((r) => r.role === 'work' && SLUG.test(r.slug));
  if (!names?.length) return { repos: team.defaults?.length ? team.defaults : work.slice(0, 1).map((r) => r.slug) };
  const repos = [];
  for (const n of names) {
    const r = work.find((w) => [w.slug, w.slug.split('/')[1]].some((x) => x.toLowerCase() === n.toLowerCase()));
    if (!r) return { error: `\`${n}\` is not one of ${team.label || team.profile}'s repos: ${work.map((w) => `\`${w.slug}\``).join(', ')}.` };
    if (!repos.includes(r.slug)) repos.push(r.slug);
  }
  return { repos };
}

// Step 1: which team. The select's value is the profile name.
export function stackTeamCard(teams) {
  return {
    text: 'Pick a team for this thread.',
    blocks: [{ type: 'section', text: { type: 'mrkdwn', text: '*Pick a team*, then its repos. Tag me next in this thread to start the session with them.' },
      accessory: { type: 'static_select', action_id: 'stack_team', placeholder: { type: 'plain_text', text: 'Team' },
        options: teams.slice(0, 100).map((t) => ({ text: { type: 'plain_text', text: String(t.label || t.profile).slice(0, 75) }, value: t.profile })) } }],
  };
}

// Step 2: which of the team's repos, its defaults ticked. A repo the App cannot push to ships as a diff.
export function stackRepoCard(team, picked) {
  const work = (team.repos ?? []).filter((r) => r.role === 'work' && SLUG.test(r.slug));
  const option = (r) => ({ text: { type: 'plain_text', text: `${r.slug}${r.write ? '' : ' (diff)'}`.slice(0, 75) }, value: r.slug });
  const chosen = picked ?? (team.defaults?.length ? team.defaults : work.slice(0, 1).map((r) => r.slug));
  const initial = work.filter((r) => chosen.some((c) => c.toLowerCase() === r.slug.toLowerCase())).map(option);
  return {
    text: `Pick ${team.label || team.profile}'s repos.`,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `*${team.label || team.profile}.* Which repos? I open a PR for each repo that I can push to. For the others, I give a diff.` },
        accessory: { type: 'multi_static_select', action_id: 'stack_repos', placeholder: { type: 'plain_text', text: 'Repos' },
          options: work.map(option), ...(initial.length ? { initial_options: initial } : {}) } },
      { type: 'actions', elements: [{ type: 'button', style: 'primary', text: { type: 'plain_text', text: 'Use these' }, action_id: 'stack_go', value: team.profile }] },
    ],
  };
}

// The turn-end rows for a stack: one row for each repo with changes. A button's value is
// "<key>|<slug>". No PR buttons on a read-only profile or a repo that ships as a diff.
// With 2 or more PRs to ship: one Open N PRs, one Diff for all, and each repo's own buttons in a
// More menu (an overflow holds only 5). An option's value is "<action_id> <key>|<slug>".
export function treeRows(key, trees, { readOnly = false } = {}) {
  const pt = (text) => ({ type: 'plain_text', text });
  const changed = (trees ?? []).filter((t) => t.changes > 0 && SLUG.test(t.slug ?? ''));
  const own = (t) => {
    const name = String(t.name || t.slug.split('/')[1]).slice(0, 30);
    const ship = readOnly || t.out !== 'pr' ? [] : t.pr ? [[`Update PR · ${name}`, 'open_pr']] : [[`Open PR · ${name}`, 'open_pr'], [`Push · ${name}`, 'push_branch']];
    return [...ship.slice(0, 1), [`Diff · ${name}`, 'diff'], ...ship.slice(1)];
  };
  const prs = changed.filter((t) => own(t).length > 1);
  if (prs.length < 2) return changed.map((t) => ({ type: 'actions', elements: own(t).filter(([, a]) => a !== 'push_branch').map(([label, action]) => ({
    type: 'button', text: pt(label), action_id: action, value: `${key}|${t.slug}`, ...(action === 'open_pr' ? { style: 'primary' } : {}) })) }));
  return [{ type: 'actions', elements: [
    { type: 'button', style: 'primary', text: pt(`${prs.every((t) => t.pr) ? 'Update' : 'Open'} ${prs.length} PRs`), action_id: 'open_prs', value: key },
    { type: 'button', text: pt('Diff'), action_id: 'diff', value: key },
    { type: 'static_select', action_id: 'tree_more', placeholder: pt('More'),
      options: changed.flatMap((t) => own(t).map(([label, action]) => ({ text: pt(label.slice(0, 75)), value: `${action} ${key}|${t.slug}` }))).slice(0, 100) },
  ] }];
}

// The repos a stack ships as PRs now: each with changes that the App can push to.
export const shipRepos = (trees) => (trees ?? []).filter((t) => t.changes > 0 && t.out === 'pr' && SLUG.test(t.slug ?? '')).map((t) => t.slug);

// The agent still writes "Tap Open PR below" for one button; with n PR buttons, name the real ones.
export const shipHint = (text, n) => (n < 2 ? text : String(text ?? '').replace(/\b(t)ap (?:the )?Open PR(?: button)?(?: below)?\.?/gi,
  (_, t) => `${t === 'T' ? 'R' : 'r'}eply \`open PR\`, or tap Open ${n} PRs.`));

// A button row once a ship starts. One repo of a stack (a slug) loses its own Open PR and Push, in
// the buttons and the More menu, and Open N PRs goes; any other ship (no repo, or several) takes every button.
export function afterShip(blocks, repo) {
  const mine = (action, value) => ['open_pr', 'push_branch'].includes(action) && valueRepo(value) === repo;
  const keep = (e) => {
    if (typeof repo !== 'string' || e.action_id === 'open_prs') return null;
    if (e.action_id !== 'tree_more') return mine(e.action_id, e.value) ? null : e;
    const options = (e.options ?? []).filter((o) => !mine(...String(o.value).split(' ')));
    return options.length ? { ...e, options } : null;
  };
  return (blocks ?? []).map((x) => (x.type === 'actions' ? { ...x, elements: (x.elements ?? []).map(keep).filter(Boolean) } : x))
    .filter((x) => x.type !== 'actions' || x.elements.length);
}

// A short reply that only asks to ship: "open PR", "open both PRs", "ship it", "open PR for docs", "where is the PR?".
// {repo: the repo word, or null for every repo, where: true for a question}, or null when the text says anything more.
const SHIP_LEAD = /^(?:(?:ok|okay|yes|yep|great|cool|thanks|thank you|please|pls|now|go ahead and|go ahead,?|can you|could you|would you|let'?s)\s+)+/;
const SHIP_TAIL = /(?:\s+(?:please|pls|now|thanks|thank you|then))+$/;
const SHIP_ASK = /^(?:(?:open|ship|create|raise|make|send)(?:\s+(?:the|a|both|all|all the|2|two|those|these|my|our))?\s+(?:prs?|pull requests?)|ship\s+(?:it|them|both))(?:\s+(?:for|in|on)\s+(?:the\s+)?([\w./-]+)(?:\s+repo)?)?$/;
const SHIP_WHERE = /^(?:where(?:'s|’s| is)|is there)\s+(?:the|a|my|our)\s+(?:prs?|pull requests?)(?:\s+(?:for|in|on)\s+(?:the\s+)?([\w./-]+)(?:\s+repo)?)?$/;
// Words that ask for a PR inside a longer message ("looks good, open a PR"): the steer goes to the agent, and
// a refusal for its 'ship: pr' is then an answer to what the person asked.
export const asksForPr = (text) => !noShip(text) && /\b(pr|pull request)s?\b/i.test(String(text ?? '')) && /\b(open|make|create|ship|raise|send|put up)\b/i.test(String(text ?? ''));
// Words that want no PR, or no push, now: "don't open PR", "no PR yet", "cancel the PR", "don't push it".
// {only: true} when the message says nothing more; null for any other text.
const PR_WORD = "(?:prs?|pull requests?)\\b(?!\\s+(?:description|title|body|text|template|comments?)\\b)";
const NO_SHIP = new RegExp([
  `\\b(?:don['’]?t|do not)\\s+(?:\\w+\\s+){0,2}?(?:open|create|make|raise|send|submit|update|ship|push|put up)\\s+(?:(?:a|an|any|the|this|that|my|your|draft|new|another)\\s+)*${PR_WORD}`,
  "\\b(?:don['’]?t|do not)\\s+(?:\\w+\\s+)?(?:open|ship|push)(?:\\s+(?:it|this|that|them|anything|the branch|yet|now|please))*\\s*(?=$|[.,!;:\\n])",
  `^\\s*(?:(?:please|wait|actually|ok|okay|no)[\\s,]+)*(?:no|cancel|stop|abort|hold off on|hold)\\s+(?:(?:opening|the|that|this|a|my|draft)\\s+)*${PR_WORD}(?=(?:\\s+(?:yet|now|please|for now|thanks))*\\s*(?:$|[.,!;:\\n]))`,
].join('|'), 'i');
const NO_SHIP_FILLER = /\b(?:no|wait|stop|oh|hey|hold on|actually|please|pls|yet|now|for now|right now|just|sorry|ok|okay|thanks|thank you)\b/gi;
export function noShip(text) {
  const t = String(text ?? ''), m = t.match(NO_SHIP);
  return m ? { only: !t.replace(m[0], ' ').replace(NO_SHIP_FILLER, ' ').replace(/[^\p{L}\p{N}]+/gu, '') } : null;
}
export function shipAsk(text) {
  const t = String(text ?? '').toLowerCase().replace(/[.!?,;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 60) return null;
  const s = t.replace(SHIP_LEAD, '').replace(SHIP_TAIL, ''), m = s.match(SHIP_ASK), w = !m && s.match(SHIP_WHERE);
  return m ? { repo: m[1] ?? null } : w ? { repo: w[1] ?? null, where: true } : null;
}

// The tree a word names: its name, slug, or one of the team's aliases for it (any case). null for none.
export function treeFor(trees, word, aliases = {}) {
  const w = String(word ?? '').toLowerCase();
  if (!w) return null;
  return (trees ?? []).find((t) => [t.name, t.slug, ...(aliases[t.slug] ?? [])].some((x) => String(x ?? '').toLowerCase() === w))?.slug ?? null;
}

// A plain @mention in a team with several work repos: its default repos, plus each work repo that
// the task names by slug, short name or alias (a whole word, any case). null when it names none more.
export function namedRepos(team, text) {
  const work = (team?.repos ?? []).filter((r) => r.role === 'work' && SLUG.test(r.slug));
  if (work.length < 2) return null;
  const base = stackRepos(team).repos;
  const t = String(text ?? '').toLowerCase();
  const esc = (w) => w.toLowerCase().replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
  const said = (w) => new RegExp(`(^|[^\\w/-])${esc(w)}($|[^\\w/-])`).test(t);
  const add = work.filter((r) => !base.some((b) => b.toLowerCase() === r.slug.toLowerCase())
    && [r.slug, r.slug.split('/')[1], ...(r.aliases ?? [])].some(said)).map((r) => r.slug);
  return add.length ? [...base, ...add] : null;
}

// A button value's repo: "<key>|<slug>" or "<key>|<login>|<slug>"; null for none.
export function valueRepo(value) {
  const parts = String(value ?? '').split('|');
  const r = parts.length >= 3 ? parts[2] : parts[1];
  return r && SLUG.test(r) ? r : null;
}

// The PR fields the follower reads and writes. A stack keeps one set for each repo in .prs.
export const PR_FIELDS = ['pr_url', 'pr_seen', 'pr_follow_since', 'pr_pushed_at', 'pr_card_ts', 'pr_card_head', 'pr_card_text',
  'ci_seen', 'ci_pass_at', 'copilot_seen_at', 'auto_rounds', 'all_rounds', 'nudged_at', 'ready_seen', 'pr_follow_done', 'pr_ended', 'round_text', 'round_ship'];

// The session as the follower sees one repo's PR: its PR fields over the session's. No repo: the session.
export const prView = (s, repo) => (s && repo ? { ...s, ...Object.fromEntries(PR_FIELDS.map((f) => [f, s.prs?.[repo]?.[f]])), repo } : s);

// The card a PR event changes in place: the view's card, when it is for that same PR. null: post one.
export const prCardFor = (view, url) => (view?.pr_card_ts && url && view.pr_url === url ? view.pr_card_ts : null);

// The patch that writes PR fields for a view: into .prs[repo] for a stack, else at the top.
// Other fields (state, then_wrap) always go to the top.
export function prPatch(cur, repo, fields) {
  if (!repo) return fields;
  const pr = {}, top = {};
  for (const [k, v] of Object.entries(fields)) (PR_FIELDS.includes(k) ? pr : top)[k] = v;
  return { ...top, prs: { ...(cur?.prs ?? {}), [repo]: { ...(cur?.prs?.[repo] ?? {}), ...pr } } };
}

// The repos whose PRs the follower watches: each in .prs, or the session's one PR.
export const followTargets = (s) => (s.prs && Object.keys(s.prs).length ? Object.keys(s.prs).map((r) => prView(s, r)) : [s]);

// A move to another thread: the PR state carries over, but each card stays in the old thread.
export function carryPrs(prs, moved) {
  if (!prs) return undefined;
  return Object.fromEntries(Object.entries(prs).map(([r, p]) => [r, moved ? { ...p, pr_card_ts: null, pr_card_head: null, pr_card_text: null } : { ...p }]));
}

// Thread targets (the controller's lib/targets.sh): a one-repo thread holds several PRs or branches.
// The follower reads the current one through the top-level PR fields, as before; each other target
// keeps its PR fields parked in .targets[i].pr until a switch makes it current again.
export function targetSwitch(s, ev) {
  const park = Object.fromEntries(PR_FIELDS.map((f) => [f, s?.[f] ?? null]));
  const list = (s?.targets?.length ? s.targets : [{ url: s?.pr_url ?? null, branch: ev.from ?? null, state: 'open' }]).map((t) => ({ ...t }));
  const was = s?.target_cur ?? 0;
  if (list[was]) { list[was].pr = park; if (park.pr_ended) list[was].state = park.pr_ended; }
  let i = list.findIndex((t) => (ev.url ? t.url === ev.url : t.branch === ev.branch));
  if (i < 0) { list.push({ url: ev.url || null, branch: ev.branch ?? null, state: 'open' }); i = list.length - 1; }
  const back = list[i].pr ?? {};
  delete list[i].pr;
  return { ...Object.fromEntries(PR_FIELDS.map((f) => [f, back[f] ?? null])), pr_url: ev.url || null,
    ...(ev.url && !back.pr_follow_since ? { pr_follow_since: Date.now() } : {}), targets: list, target_cur: i };
}

// The targets that are still open, other than the current one.
export const otherOpen = (s) => (s?.targets ?? []).filter((t, i) => i !== (s.target_cur ?? 0) && t.state === 'open');

// The thread's targets card: one line for each, the current one marked.
export function targetsText(s) {
  const prNo = (u) => u?.match(/\/pull\/(\d+)$/)?.[1];
  const line = (t, i) => `• ${t.url ? `<${t.url}|PR ${prNo(t.url) ?? t.url}>` : 'no PR yet'}${t.branch ? ` \`${String(t.branch).replace(/`/g, '')}\`` : ''} · ${
    i === (s.target_cur ?? 0) && t.state === 'open' ? 'current' : t.state === 'open' ? 'open' : `ended (${String(t.state).toLowerCase()})`}`;
  return `*This thread's work*\n${(s.targets ?? []).map(line).join('\n')}`;
}
