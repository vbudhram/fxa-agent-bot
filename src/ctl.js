// Thin wrapper over the fxa-sandbox-ctl CLI. Slack text never reaches a shell:
// it goes into a file, and every call uses execFile with an argv array.
import { execFile, spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const CTL = process.env.FXA_CTL || `${process.env.HOME}/Desktop/working2/fxa-sandbox-ctl/fxa-sandbox-ctl`;

function run(args, { timeout = 15 * 60_000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(CTL, ['--backend', 'gce', ...args], { timeout, maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stdout, stderr }));
      else resolve(stdout);
    });
  });
}

// Slack text goes to the ctl in a file, never an argument, and the file is
// deleted once the ctl has read it: it can hold other people's messages.
async function withFile(text, fn) {
  const dir = await mkdtemp(join(tmpdir(), 'fxa-agent-'));
  const file = join(dir, 'message.md');
  try {
    await writeFile(file, text, { mode: 0o600 });
    return await fn(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// MCP_CONNECTORS: the read-only MCP connectors for every Slack session. Unset or empty: none.
const MCP = process.env.MCP_CONNECTORS;

// findings: what a quick answer found before it asked for a sandbox. It goes in a
// second file, deleted with the first; an empty one means none.
// profile: the team profile, passed only for a new session; later calls take it from the record.
// repos: a team stack's picked repos (owner/name); checkout: an open PR to start on.
// words: rows {user, ts, text} of a team admin's own message (--admin-words-file, lib/turn-words.sh).
const wordsFile = (words) => (words?.length ? words.map((w) => JSON.stringify(w)).join('\n') + '\n' : '');
export const task = ({ key, owner, prompt, resumeFrom, fresh, thread, isNew, runtime, profile, link, who, queuedS, findings, inboxDir, repos, checkout, words, asker }) => withFile(prompt, (f) =>
  withFile(wordsFile(words), (wf) => withFile(findings ?? '', (ff) => run([...(profile ? ['--pipeline', profile] : []), 'task', '--source', 'slack', '--id', key, '--owner', owner, '--prompt-file', f,
    ...(thread ? ['--thread', thread, ...(isNew ? ['--new'] : [])] : []),
    ...(resumeFrom ? ['--resume-from', resumeFrom, ...(fresh ? ['--fresh'] : [])] : []), ...(runtime ? ['--runtime', runtime] : []),
    ...(repos?.length ? ['--repos', repos.join(',')] : []), ...(checkout ? ['--checkout', checkout] : []),
    ...(link ? ['--link', link] : []), ...(queuedS ? ['--queued-s', String(queuedS)] : []), ...(findings ? ['--findings-file', ff] : []), ...(inboxDir ? ['--inbox-dir', inboxDir] : []),
    ...(MCP !== undefined ? ['--mcp', MCP.replace(/\s+/g, '')] : []), ...(words?.length ? ['--admin-words-file', wf] : []),
    ...(who?.name ? ['--owner-name', who.name] : []), ...(who?.image ? ['--owner-image', who.image] : []), ...(asker ? ['--asker-name', asker] : [])]))));

// Routines (epic i168). A routine run takes its prompt, repos and owner from its claimed row, so the task
// call passes only where it runs; ctl refuses any other option for --source routine.
export const routineTask = ({ key, profile, run: id, thread, link }) => run(['--pipeline', profile, 'task', '--source', 'routine', '--routine-run', String(id), '--id', key,
  ...(thread ? ['--thread', thread] : []), ...(link ? ['--link', link] : [])]);
// {runs, skips}: the runs to start and the skips to post, for this bot's env (live or dev).
export const routineTick = async (env, resume = false) => JSON.parse(await run(['routine', 'tick', '--env', env, ...(resume ? ['--resume'] : [])], { timeout: 5 * 60_000 }));
// A run's result: {changed, state, post, next}. The report goes in a file, which ctl scans before the bot posts it.
// No session: a run refused before it had one.
export const routineDone = (id, { state, session, pr, reason, report }) => withFile(report ?? '', async (f) => JSON.parse(await run(['routine', 'done', String(id), '--state', state,
  ...(session ? ['--session', session] : []), ...(pr ? ['--pr', pr] : []), ...(reason ? ['--reason', String(reason).replace(/\s+/g, ' ').trim().slice(0, 300)] : []),
  ...(report !== undefined ? ['--report-file', f] : [])], { timeout: 2 * 60_000 })));
// A skip the bot posted: the same reason stays quiet next time.
export const routinePosted = (id) => run(['routine', 'posted', String(id)], { timeout: 60_000 });
// A profile's repos and the write access of each, for the team card.
export const profileInfo = async (profile) => JSON.parse(await run(['--pipeline', profile, 'profile', 'show'], { timeout: 30_000 }));
// Every team with its repos, for the !stack picker.
export const profileList = async () => JSON.parse(await run(['profile', 'list'], { timeout: 60_000 }));
// The newest session that made or worked on a PR: {key, state, profile, thread, owner, live}, or null.
export const runPr = async (url) => (await run(['session', 'run-pr', url], { timeout: 60_000 })).trim() || null;
export const findPr = async (url) => JSON.parse((await run(['session', 'find-pr', url], { timeout: 30_000 })).trim() || 'null');
export const prFork = async (url) => (await run(['session', 'pr-fork', url], { timeout: 30_000 })).trim() === 'true';

// A quick, read-only answer: {id, answer, upgrade, secs, cost_usd, turns, error}.
// Rejects when the answer runner is busy (exit 3) or down; the caller starts a session then.
export const ask = ({ id, prompt, thread }) => withFile(prompt, async (f) =>
  JSON.parse(await run(['answer', 'ask', '--id', id, '--prompt-file', f, ...(thread ? ['--thread', thread] : []), ...(MCP ? ['--mcp', MCP.replace(/\s+/g, '')] : [])], { timeout: 6 * 60_000 })));

// The same answer, streamed: onStep(text) for each tool the agent uses, as it
// uses it; resolves with the answer, rejects with the exit code (3: busy).
export const askStream = ({ id, prompt, thread, onStep }) => withFile(prompt, (f) => new Promise((resolve, reject) => {
  const c = spawn(CTL, ['--backend', 'gce', 'answer', 'ask', '--id', id, '--prompt-file', f, '--stream', ...(thread ? ['--thread', thread] : []),
    ...(MCP ? ['--mcp', MCP.replace(/\s+/g, '')] : [])], { stdio: ['ignore', 'pipe', 'pipe'] });
  let buf = '', err = '', answer = null;
  const timer = setTimeout(() => c.kill('SIGTERM'), 6 * 60_000);
  c.stdout.on('data', (d) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) {
      try { const m = JSON.parse(buf.slice(0, i)); if (m.type === 'step') onStep?.(m.text); else if (m.type === 'answer') answer = m; } catch {}
    }
  });
  c.stderr.on('data', (d) => { err += d; });
  c.on('close', (code) => {
    clearTimeout(timer);
    if (code === 0 && answer) resolve(answer);
    else reject(Object.assign(new Error(`answer ask exited ${code}`), { code, stderr: err }));
  });
}));

// admin: a team admin's tap, which has no words.
export const steer = (key, message, who, words, admin) => withFile(message, (f) => withFile(wordsFile(words), (wf) => run(['steer', key, '--message-file', f,
  ...(words?.length ? ['--admin-words-file', wf] : admin ? ['--admin'] : []), ...(who?.name ? ['--from-name', who.name] : []), ...(who?.image ? ['--from-image', who.image] : [])])));

// Returns { cursor, state, events: [{ type, text, ... }] }.
export async function events(key, since) {
  const out = await run(['events', key, '--since', String(since ?? 0)], { timeout: 60_000 });
  return JSON.parse(out);
}

// repo: one repo of a team stack; without it, every repo.
export const diff = (key, repo) => run(['diff', key, ...(repo ? ['--repo', repo] : [])], { timeout: 60_000 });
// Copies the agent's screenshots and videos off the runner; returns local paths.
// The caller deletes the returned dir once it has uploaded what it needs.
export async function media(key) {
  const dir = await mkdtemp(join(tmpdir(), 'fxa-agent-media-'));
  const out = await run(['media', key, dir], { timeout: 120_000 }).catch(async (e) => { await rm(dir, { recursive: true, force: true }); throw e; });
  return { dir, files: out.split('\n').filter(Boolean) };
}
export const cleanup = (dir) => rm(dir, { recursive: true, force: true });
// Starts the wrap-up in the background; events reports the PR or the failure.
// repo: a stack's repo, or a list of them that the controller ships one after another.
// admin: the team admin who tapped or typed the ship, as the consent to push to a person's PR.
export const finish = (key, noPr = false, repo, admin) => run(['finish', '--session', key, ...(noPr ? ['--no-pr'] : []), ...(admin ? ['--admin', admin] : []), ...[repo ?? []].flat().flatMap((r) => ['--repo', r])], { timeout: 60_000 });
export const stop = (key) => run(['stop', key]);
export const cost = async (key) => { try { return JSON.parse((await run(['session', 'cost', key], { timeout: 60_000 })).trim() || 'null'); } catch { return null; } };
export const jiraCard = async (key) => { try { return JSON.parse((await run(['jira-card', key], { timeout: 30_000 })).trim() || 'null'); } catch { return null; } };
export const sentryCard = async (ref) => { try { return JSON.parse((await run(['sentry-card', ref], { timeout: 30_000 })).trim() || 'null'); } catch { return null; } };
// profile: the team whose repo the PR is in; ctl gives a card only for that team's repos.
export const prCard = async (url, profile) => { try { return JSON.parse((await run([...(profile ? ['--pipeline', profile] : []), 'pr-card', url], { timeout: 30_000 })).trim() || 'null'); } catch { return null; } };
export const threadUsage = async (key) => { try { return JSON.parse((await run(['session', 'thread-usage', key], { timeout: 30_000 })).trim() || 'null'); } catch { return null; } };
export const pause = (key) => run(['session', 'pause', key], { timeout: 5 * 60_000 });
export const plan = async (key) => { try { return JSON.parse((await run(['session', 'plan', key], { timeout: 60_000 })).trim() || 'null'); } catch { return null; } };
export const history = async (key) => { try { return JSON.parse((await run(['session', 'history', key], { timeout: 30_000 })).trim() || '[]'); } catch { return []; } };
export const errorsList = async () => { try { return JSON.parse((await run(['errors', '--json'], { timeout: 60_000 })).trim() || '[]'); } catch { return null; } };
export const attach = (key, paths) => run(['session', 'attach', key, ...paths], { timeout: 5 * 60_000 });
export const errorsPush = () => run(['errors', 'push', '--now'], { timeout: 120_000 });
// One rerun of the PR's CI that failed outside the change: the reason when it reran, else ''.
export const ciRerun = async (key, repo) => { try { return (await run(['session', 'ci-rerun', key, ...(repo ? ['--repo', repo] : [])], { timeout: 120_000 })).trim(); } catch { return ''; } };
export const copilotComments = async (key, repo) => { try { return JSON.parse((await run(['session', 'copilot-comments', key, ...(repo ? ['--repo', repo] : [])], { timeout: 60_000 })).trim() || '[]'); } catch { return []; } };
export const reviewComments = async (key, login, repo) => { try { return JSON.parse((await run(['session', 'review-comments', key, login, ...(repo ? ['--repo', repo] : [])], { timeout: 60_000 })).trim() || '[]'); } catch { return []; } };
export const createJira = async (key, repo) => (await run(['session', 'create-jira', key, ...(repo ? ['--repo', repo] : [])], { timeout: 60_000 })).trim();
// Jira drafts. A person's edit goes on stdin, never in an argument; a refusal's reason is the last stderr line.
function runIn(args, input, timeout = 60_000) {
  return new Promise((resolve, reject) => {
    const c = execFile(CTL, ['--backend', 'gce', ...args], { timeout, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stdout, stderr }));
      else resolve(stdout);
    });
    c.stdin.end(input);
  });
}
// as: the thread's Jira key, when an earlier look in the thread filed under another key.
export const jiraDraft = async (key, edit, as) => { const a = as && as !== key ? ['--as', as] : [];
  return JSON.parse(edit ? await runIn(['session', 'jira-draft', key, '--stdin', ...a], JSON.stringify(edit))
    : await run(['session', 'jira-draft', key, ...a], { timeout: 90_000 })); };
// A quick look's write to Jira or GitHub (session host-write). opts: {words} or {confirmed: true}. Exit 3: the words did not
// name the action and the target, so an admin must confirm on a card (.needsConfirm).
export const hostWrite = async (key, write, by, opts) => {
  try { return JSON.parse(await runIn([...(opts?.profile ? ['--pipeline', opts.profile] : []), 'session', 'host-write', key, '--stdin', '--by', by, ...(opts?.confirmed ? ['--confirmed'] : opts?.check ? ['--check'] : ['--words', String(opts?.words ?? '')])],
    JSON.stringify(write), 90_000)); }
  catch (e) { if (e.code === 3) e.needsConfirm = true; throw e; }
};
export const jiraFile = async (key, sha, user, name, email, fixme) => (await run(['session', 'jira-file', key, sha, user, name,
  ...(email ? [email] : []), ...(fixme ? ['--fixme'] : [])], { timeout: 90_000 })).trim();
export const jiraUndo = (key, ticket, name) => run(['session', 'jira-undo', key, ticket, name], { timeout: 90_000 });
export const jiraEdit = (key, ticket, edit) => runIn(['session', 'jira-edit', key, ticket], JSON.stringify(edit));
export const jiraQueue = (key, ticket) => run(['session', 'jira-queue', key, ticket], { timeout: 60_000 });
export const prReady = (key, repo) => run(['session', 'pr-ready', key, ...(repo ? ['--repo', repo] : [])], { timeout: 60_000 });
export const prBody = (key) => run(['session', 'pr-body', key], { timeout: 60_000 });
// The STE lint the handoff check runs, on a reply's text: its problem lines, [] on any failure.
const STE = join(dirname(CTL), 'skills/fxa-vm-handoff/ste.sh');
export const ste = (text) => new Promise((resolve) => {
  const c = spawn('bash', [STE], { stdio: ['pipe', 'pipe', 'ignore'] });
  let out = '';
  c.stdout.on('data', (d) => { out += d; });
  c.on('error', () => resolve([]));
  c.on('close', () => resolve(out.split('\n').filter((l) => l.startsWith('ste: '))));
  c.stdin.on('error', () => {});
  c.stdin.end(String(text ?? ''));
});
export const prStatus = async (key, repo, url) => { try { return JSON.parse((await run(['session', 'pr-status', key, ...(url ? [url] : []), ...(repo ? ['--repo', repo] : [])], { timeout: 60_000 })).trim() || 'null'); } catch { return null; } };
// A thread target's PR merged or closed: the controller ends that target (lib/targets.sh).
export const targetEnd = (key, url, state) => run(['session', 'target-end', key, url, state], { timeout: 30_000 });
// The desktop's gateway link when the ctl has one (FXA_DESKTOP_GATEWAY), else null.
export const desktop = async (key, email) => {
  const out = await run(['session', 'desktop', key, ...(email ? [email] : [])], { timeout: 300_000 });
  return out.match(/^url=(https:\/\/\S+)$/m)?.[1] ?? null;
};
export const summary = async (key) => { try { return JSON.parse((await run(['session', 'summary', key])).trim() || 'null'); } catch { return null; } };
export const interrupt = (key) => run(['interrupt', key], { timeout: 60_000 });
// A tap on a host action card (ctl asks_confirm); --admin only for a team admin. The one-line result, also on a refusal.
export const confirm = (key, nonce, sha, allow, name, admin) => run(['session', 'confirm', key, nonce, sha, allow ? 'allow' : 'deny', name || 'someone',
  ...(admin ? ['--admin'] : [])], { timeout: 5 * 60_000 }).catch((e) => (e.stdout?.trim() ? e.stdout : Promise.reject(e)));
// Stops the agent's running Bash command (SIGINT, KILL after 10 s); the turn goes on. Claude only.
export const interruptTool = (key) => run(['session', 'interrupt', '--tool', key], { timeout: 60_000 });
// The agent's output, masked by the ctl. by: the Slack user it is posted for. The word goes on stdin, as all Slack text does.
export const tail = (key, by) => run(['session', 'tail', key, '--by', by], { timeout: 60_000 });
export const logGrep = (key, word, by) => runIn(['session', 'log', key, '--grep', '--by', by], `${word}\n`);
// !sh: one command as the agent, on stdin. --admin only for a team admin. "exit <n> in <s>s" and the masked output,
// or (exit 1) "refused: <why>".
export const sh = (key, cmd, by, admin) => runIn(['session', 'sh', key, '--by', by, ...(admin ? ['--admin'] : [])], `${cmd}\n`, 3 * 60_000);
// Pauses sessions idle past the ctl's threshold; returns the keys it paused.
// The keys the controller deleted under its retention rule (session prune).
export const prune = async () => (await run(['session', 'prune'], { timeout: 10 * 60_000 })).split('\n').filter((k) => /^agent-[a-z0-9]+$/.test(k));
// { paused: keys the sweep paused now, stopped: keys paused for a day that it closed }.
export const idleSweep = async () => {
  const lines = (await run(['session', 'idle-sweep'], { timeout: 10 * 60_000 })).split('\n');
  const keys = (word) => lines.filter((l) => l.startsWith(`${word} `)).map((l) => l.slice(word.length + 1).trim());
  return { paused: keys('paused'), stopped: keys('stopped'), remind: keys('remind').map((l) => l.split(' ')) };
};
// Take a due reminder off its session. With a session to send to, it becomes a host note there; with none, its text comes back.
export const reminderFire = (key, id, to) => run(['session', 'reminder-fire', key, id, ...(to ? [to] : [])]);
// A change on the session's PR: the controller fires the reminders that name that PR.
export const reminderPr = (key, url, what) => run(['session', 'reminder-pr', key, url, what]);

// Stream the running turn's steps. Its own process group, so stop() also ends
// the ssh under it.
export function watch(key, onEvent) {
  const child = spawn(CTL, ['--backend', 'gce', 'watch', key], { detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
  // Without a listener a failed spawn throws and takes the bot down.
  child.on('error', (e) => console.error('watch', key, e.message));
  let buf = '';
  child.stdout.setEncoding('utf8'); // a character split across chunks stays whole
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      try { onEvent(JSON.parse(line)); } catch { /* partial or non-JSON line */ }
    }
  });
  return { child, stop: () => { try { if (child.pid) process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ } } };
}
