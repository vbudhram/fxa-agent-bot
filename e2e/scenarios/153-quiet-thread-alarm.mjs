export default {
  title: 'Slack takes no edits for a while: the bot records one error for the thread that stopped changing',
  people: { A: 'owner, allowed' },
  env: { E2E_SLOW: 'chat.update=9000', FXA_QUIET_MS: '4000' },
  steps: [
    { A: '@bot fix the blur on the verify code input' },
    { advance: 1, pause: 8, expect: { log: { match: /thread_quiet agent-\w+ the thread showed no change for 4s/, n: 1 } } },
    { advance: 'setup' },
    { advance: 'turn', wait: 'turn_end' },
    { pause: 12 },
  ],
  judge: 'The thread itself shows nothing about the alarm.',
};
