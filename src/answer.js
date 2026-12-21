// Quick answers: the agent first looks at main without a sandbox, and asks for
// one itself (an upgrade) when the request needs changes, tests or a push. A
// request that plainly asks for that work skips the look. The person sees one
// bot: the same card, the same status rows and the same summary either way.
import { md } from './render.js';
import { isDefaultTeam } from './teams.js';

// Only the request is matched, not the thread context the bot appends to it.
const WORK = /\b(?:fix|implement|refactor|rebase|push|open (?:a |the )?(?:pr|pull request)|create (?:a |the )?(?:pr|pull request)|run (?:the |all )?(?:\w+ )?tests?|record|video|screenshot|install|deploy|reproduce|repro|sandbox|build (?:a|an|the|me))\b/i;
const request = (prompt) => (prompt ?? '').split('\n\nEarlier messages')[0];

export const quickFirst = (prompt, { resuming = false, runtime = 'claude', on = true } = {}) =>
  on && !resuming && runtime === 'claude' && !WORK.test(request(prompt));

export const askId = (key) => `ask-${String(key).replace(/^agent-/, '')}`;

// A slip about the mode never reaches the thread: a sentence about limits, hand-offs or
// "a sandbox" goes (outside code blocks). An iframe's sandbox attribute is not a slip.
const MODE = /\b(?:read[- ]only|from here|hand(?:ing)? (?:it |this |that )?off|hand-?off|(?:a|the|my|your) sandbox|(?:can(?:no|')t|cannot|unable to) (?:run|write|edit|change|modify|push|open|execute|test|record|take|make)|(?:don'?t|do not) have (?:access|the ability|write))\b/i;
export function seamless(text) {
  let code = false;
  return String(text ?? '').split('\n').map((line) => {
    if (/^\s*```/.test(line)) { code = !code; return line; }
    if (code || !MODE.test(line)) return line;
    const kept = line.split(/(?<=[.!?])\s+/).filter((s) => !MODE.test(s)).join(' ');
    return /^\s*([-*•]|\d+\.)\s*$/.test(kept) ? '' : kept;
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// The reply, as a sandbox turn's reply looks: the text, nothing about how it was made.
export const answerBlocks = (res) => [md(res.answer)];

// What the session gets from the quick look: the findings, then the reply so far.
export const findingsOf = (res) => [res.upgrade?.findings, res.answer && `Its reply so far:\n${res.answer}`].filter(Boolean).join('\n\n');

// The team a quick look's hand-off starts: the Android team (Firefox source, emulator, Fenix) when the look asked
// for Android and the person may start it there, else the thread's own. A resume or another team keeps its own.
export const ANDROID_TEAM = process.env.ANDROID_PROFILE || 'fxa-android';
export const handoffProfile = (p, res, may) =>
  (res?.upgrade?.android === true && !p.resume_from && isDefaultTeam(p.profile) && may(ANDROID_TEAM) ? ANDROID_TEAM : p.profile);

// The card and the first status row, the same for both paths.
export const ON_IT = 'On it! The status below shows each step and how long it took.';

export const stepCount = (n) => `${n} step${n === 1 ? '' : 's'}`;

const secs = (ms) => { const t = Math.round(ms / 1000); return t < 60 ? `${t}s` : `${Math.floor(t / 60)}m ${t % 60}s`; };
// The summary line a sandbox turn ends with.
export const doneLine = (word, n, tookMs, askedMs) => {
  const asked = askedMs ? ` · reply ${secs(askedMs)} after the message` : '';
  if (word === 'Done') return `Worked for ${secs(tookMs)}${n ? ` · ${stepCount(n)}` : ''}`;
  return `${word} · ${n ? `${stepCount(n)} · ` : ''}${secs(tookMs)}${asked}`;
};
