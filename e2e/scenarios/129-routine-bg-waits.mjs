export default {
  title: 'Routines: a turn that ends while a background subagent runs is not the report; the run waits for the next turn end',
  people: { A: 'allowed' },
  tape: 'tapes/routine-bg.json',
  env: { FAKE_ROUTINES: 'e2e/routines/report.json', ROUTINES_ENV: 'live', ROUTINES_TICK_MS: '200', E2E_CHANNELS: JSON.stringify({ C_TEST: { is_private: true } }) },
  steps: [
    { root: /^Security review \(routine for FxA\) started\./ },
    { advance: 'setup' },
    { advance: 'turn', wait: { text: /^Security review: the report is in this thread\./ }, expect: {
      text: /^Finding 1: the account route logs the session token\. The Jira sweep found 3 stale tickets\.$/,
      ctl: { cmd: 'routine', match: /"done","42","--state","report"/, n: 1 },
      postCount: { match: /waiting on the Jira sweep/, n: 0 } } },
  ],
  judge: 'The report is the agent\'s last word after its subagent reported, never the "waiting" line.',
};
