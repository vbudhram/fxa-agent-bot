// Team records (the controller's lib/teams.sh): the access rules of each team in the host's
// teams cache, index.json. Read again whenever the file changes, so a new or changed team needs
// no restart. A bad file keeps the last good copy; no file means no record team is open.
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const ID = { name: /^[a-z][a-z0-9-]{1,30}$/, user: /^[UW][A-Z0-9]{6,}$/, channel: /^C[A-Z0-9]{6,}$/, prefix: /^[A-Z][A-Z0-9]{1,9}$/,
  site: /^https:\/\/[a-z0-9-]+\.atlassian\.net$/, slug: /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/ };
const only = (v, re) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && re.test(x)) : []);
const one = (v, re) => (typeof v === 'string' && re.test(v) ? v : '');
let cache = { file: '', mtime: -1, teams: {}, disabled: [] };

export const indexFile = (env = process.env) =>
  env.FXA_TEAMS_INDEX || join(env.FXA_TEAMS_DIR || join(homedir(), '.claude', 'state', 'teams'), 'index.json');

// Keep only what the bot needs, in the shapes it checks.
function clean(index) {
  const teams = {};
  for (const [name, t] of Object.entries(index?.teams ?? {})) {
    if (!ID.name.test(name) || typeof t !== 'object' || !t) continue;
    const a = t.access ?? {};
    teams[name] = { label: typeof t.label === 'string' ? t.label : name, status: t.status === 'active' ? 'active' : String(t.status ?? 'draft'),
      open: a.open === true, users: only(a.users, ID.user), channels: only(a.channels, ID.channel),
      admins: only(t.admins, ID.user), prUsers: only(t.pr_users, ID.user),
      reviewRounds: Number.isInteger(t.review_rounds) && t.review_rounds >= 0 && t.review_rounds <= 5 ? t.review_rounds : 2,
      // The team's Jira project and Jira site ('' when unset), and its repos (owner/name).
      jira: one(t.jira, ID.prefix), site: one(t.site, ID.site), repos: only(t.repos, ID.slug), fxaStack: t.fxa_stack === true,
      // A team that takes a project's secret tickets does not claim the project: its key still starts the public team's session.
      prefixes: [...only(a.jira_prefixes, ID.prefix), ...(t.secret !== true && ID.prefix.test(t.jira ?? '') ? [t.jira] : [])] };
  }
  return teams;
}

// teamIndex: { <name>: { label, status, open, users, channels, prefixes, jira, site, repos } } for every record team.
export function teamIndex(env = process.env, fs = { statSync, readFileSync }) {
  const file = indexFile(env);
  let mtime;
  try { mtime = fs.statSync(file).mtimeMs; } catch { cache = { file, mtime: -1, teams: {}, disabled: [] }; return cache.teams; }
  if (file === cache.file && mtime === cache.mtime) return cache.teams;
  try {
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    cache = { file, mtime, teams: clean(index), disabled: only(index?.disabled, ID.user) };
  } catch (e) {
    console.error('teams index', file, e.message);
    cache = { file, mtime, teams: file === cache.file ? cache.teams : {}, disabled: file === cache.file ? cache.disabled : [] };
  }
  return cache.teams;
}

// A user the dashboard's Users page disabled: the bot answers them nowhere, whatever env list names them.
export const disabledUser = (user, env = process.env) => (teamIndex(env), cache.disabled.includes(user));

// The channels that record teams bind: the bot answers there as in ALLOWED_CHANNELS.
// The automatic fix rounds a team's PR gets: pr.review_rounds, 2 for a team with no record.
export const reviewRounds = (profile, env = process.env) => teamIndex(env)[profile || defaultTeam(env)]?.reviewRounds ?? 2;
export const teamChannels = (env = process.env) => Object.values(teamIndex(env)).filter((t) => t.status === 'active').flatMap((t) => t.channels);
// A person an active record lists counts as on ALLOWED_USERS: a team admin adds people with no restart.
export const teamMember = (user, env = process.env) => Object.values(teamIndex(env)).some((t) => t.status === 'active' && [...t.users, ...t.admins, ...t.prUsers].includes(user));
// The active record team that binds a channel.
export const channelTeam = (channel, env = process.env) => Object.entries(teamIndex(env)).find(([, t]) => t.status === 'active' && t.channels.includes(channel))?.[0];

// The team a session with no profile runs as. profile.js exports it too; it lives here so teams.js imports nothing.
export const defaultTeam = (env = process.env) => env.FXA_DEFAULT_TEAM || 'fxa';
export const isDefaultTeam = (profile, env = process.env) => !profile || profile === defaultTeam(env);
// A team with the FxA stack on its runner: the default team, or a record that says so.
export const hasFxaStack = (profile, env = process.env) => isDefaultTeam(profile, env) || teamIndex(env)[profile]?.fxaStack === true;
const active = (env) => Object.values(teamIndex(env)).filter((t) => t.status === 'active');
// Every Jira project the bot knows, each with its Jira site ('': JIRA_URL): FXA, each record team's project
// and prefixes, and the PROFILE_JIRA prefixes. FXA keeps JIRA_URL; only an active team gives a site.
function jiraProjects(env) {
  const out = new Map([['FXA', '']]);
  for (const t of Object.values(teamIndex(env))) for (const p of [t.jira, ...t.prefixes]) if (p && !out.has(p)) out.set(p, t.status === 'active' ? t.site : '');
  for (const p of (env.PROFILE_JIRA || '').split(',').map((x) => x.trim().split(':')[0])) if (ID.prefix.test(p) && !out.has(p)) out.set(p, '');
  return out;
}
const projectOf = (key) => (typeof key === 'string' ? key.match(/^([A-Z][A-Z0-9]+)-\d+$/)?.[1] : undefined);
export const isJiraKey = (key, env = process.env) => jiraProjects(env).has(projectOf(key));
// The Jira site of the active team that has a key's project, '' when no team gives one.
export const teamSite = (key, env = process.env) => jiraProjects(env).get(projectOf(key)) || '';
// The Jira site of a key's project: its team's, else JIRA_URL; '' for an unknown key or no site at all.
export const jiraSite = (key, env = process.env) => (isJiraKey(key, env) ? (teamSite(key, env) || env.JIRA_URL || '').replace(/\/+$/, '') : '');
export const jiraLink = (key, env = process.env) => { const s = jiraSite(key, env); return s ? `${s}/browse/${key}` : ''; };
export const teamSites = (env = process.env) => active(env).map((t) => t.site).filter(Boolean);
// The repos of the active record teams: a PR link in one gets a card, as one in the default repo does.
export const teamRepos = (env = process.env) => [...new Set(active(env).flatMap((t) => t.repos))];
// The active team that has a repo: the default team when it lists it, else the first that does; undefined for none.
export const repoTeam = (repo, env = process.env) => { const has = Object.entries(teamIndex(env)).filter(([, t]) => t.status === 'active' && t.repos.includes(repo)).map(([n]) => n);
  return has.includes(defaultTeam(env)) ? defaultTeam(env) : has[0]; };
// The Jira project a team's tickets go to: its record's, FXA for the default team, '' when the bot cannot tell.
export const teamProject = (profile, env = process.env) => teamIndex(env)[profile || defaultTeam(env)]?.jira || (isDefaultTeam(profile, env) ? 'FXA' : '');
