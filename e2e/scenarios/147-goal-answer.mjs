export default {
  title: 'Goals: a turn with no change ends with the answer as its report, for the CLI, and ships nothing',
  people: { A: 'allowed' },
  env: { FAKE_ROUTINES: 'e2e/routines/goal.json', ROUTINES_ENV: 'live', ROUTINES_TICK_MS: '200', FAKE_CHANGES: '0' },
  steps: [
    { wait: { ctl: /"task","--source","routine","--routine-run","46"/ } },
    { advance: 'setup' },
    { advance: 'turn', wait: { ctl: /"argv":\["stop"/ }, expect: { ctl: { cmd: 'routine', match: /"done","46","--state","nochange","--session","agent-[a-z0-9]+","--report-file"/, n: 1 } } },
    { expect: { ctl: { cmd: 'finish', n: 0 } } },
    { expect: { calls: { method: 'chat.postMessage', n: 0 } } },
  ],
  judge: 'A goal leaves Slack untouched; its answer goes to the controller only.',
};
