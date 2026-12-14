export default {
  title: 'Routines: when one read brings several turn ends, the last one with text is the report',
  people: { A: 'allowed' },
  tape: 'tapes/routine-burst.json',
  env: { FAKE_ROUTINES: 'e2e/routines/report.json', ROUTINES_ENV: 'live', ROUTINES_TICK_MS: '200', E2E_CHANNELS: JSON.stringify({ C_TEST: { is_private: true } }) },
  steps: [
    { root: /^Security review \(routine for FxA\) started\./ },
    { advance: 'setup' },
    { advance: 'turn', wait: { text: /^Security review: the report is in this thread\./ }, expect: {
      text: /^Finding 1: the account route logs the session token\. All three finders reported\.$/,
      ctl: { cmd: 'routine', match: /"done","42","--state","report"/, n: 1 },
      postCount: { match: /waiting for the three finders/, n: 0 } } },
  ],
  judge: 'The report is the agent\'s last word after its subagents reported, never a "waiting" line or a blank.',
};
