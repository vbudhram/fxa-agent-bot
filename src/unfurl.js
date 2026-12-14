// Cards for links the bot knows: a watch link shows its thread's session,
// a Jira link its ticket, a Sentry link its issue. Pure: app.js fetches them and posts the card.

import * as cards from './cards.js';
import { isJiraKey, jiraSite, teamRepos } from './teams.js';

const host = (u) => { try { return new URL(u).host; } catch { return ''; } };

// The links a card can be made for: { kind: 'watch', url, channel, ts }, { kind: 'jira', url, key }
// or { kind: 'sentry', url, ref } (an issue id or short id), or { kind: 'pr', url, number } on github (owner/repo).
// jira: the default Jira site; a team's own site serves its keys. github: the default repo; an active team's repos count too.
export function parseLinks(urls, { gateway, jira, sentry, github }, env = process.env) {
  const out = [], repos = [github, ...teamRepos(env)].filter(Boolean);
  for (const url of urls) {
    let u; try { u = new URL(url); } catch { continue; }
    let m, repo;
    if (gateway && u.host === host(gateway) && (m = u.pathname.match(/^\/w\/([A-Z0-9]+):(\d+\.\d+)\/?$/))) {
      out.push({ kind: 'watch', url, channel: m[1], ts: m[2] });
    } else if ((m = u.pathname.match(/^\/browse\/([A-Z][A-Z0-9]+-\d+)\/?$/)) && isJiraKey(m[1], env) && u.host === host(jiraSite(m[1], { ...env, JIRA_URL: jira }))) {
      out.push({ kind: 'jira', url, key: m[1] });
    } else if (sentry && u.host === host(sentry) && (m = u.pathname.match(/^\/issues\/(\d+|[A-Z0-9]+(?:-[A-Z0-9]+)+)\/?$/i))) {
      out.push({ kind: 'sentry', url, ref: m[1] });
    } else if (u.host === 'github.com' && (repo = repos.find((r) => u.pathname.toLowerCase().startsWith(`/${r.toLowerCase()}/pull/`)))
      && (m = u.pathname.match(/\/pull\/(\d+)(?:\/[a-z]*)?\/?$/))) {
      out.push({ kind: 'pr', url, number: m[1], repo });
    }
  }
  return out;
}

const firstLine = (t) => (String(t ?? '').split('\n').find((l) => l.trim()) ?? '').trim().slice(0, 120);

// The links a reader may see as cards: none unless the bot's gates allow that reader in that
// channel, and a watch card (a session's live state) only in the channel the session runs in.
export const visibleLinks = (channel, user, links, allowed) =>
  (user && allowed(channel, user) ? links.filter((l) => l.kind !== 'watch' || l.channel === channel) : []);

// Each link kind's card (cards.js) from its data, for chat.unfurl's unfurls; null: no card.
const blocks = (c) => (c ? { blocks: c.blocks } : null);
export const CARDS = {
  // Facts only: the thread has the session's buttons.
  watch: (s) => blocks({ blocks: cards.status({ key: s.key, state: String(s.state ?? 'unknown').replace('_', ' '), owner: s.owner, now: firstLine(s.status_text ?? s.last_act),
    minutes: s.started_at ? Math.round((Date.now() - s.started_at) / 60_000) : 0, pr: s.pr_url ? { url: s.pr_url, number: Number(String(s.pr_url).match(/\/pull\/(\d+)$/)?.[1]) || 0 } : null })
    .blocks.filter((b) => b.type !== 'actions') }),
  jira: (card) => blocks(cards.jira(card)),
  sentry: (issue) => blocks(cards.sentry({ ...issue, hourly: (issue.hourly ?? []).slice(-24) })),
  pr: (pr) => blocks(cards.pr({ ...pr, state: String(pr.state).toLowerCase(), ci: pr.ci === 'running' ? 'pending' : pr.ci,
    repo: String(pr.url).match(/github\.com\/([^/]+\/[^/]+)\/pull/)?.[1] })),
};
