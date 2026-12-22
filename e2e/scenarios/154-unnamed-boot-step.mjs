export default {
  title: 'Setup waits on a log line that has no step name: the bot records one error that quotes the line',
  people: { A: 'owner, allowed' },
  env: { FAKE_BOOT_UNNAMED: 'Rebuilding something new' },
  steps: [
    { A: '@bot fix the blur on the verify code input' },
    { advance: 1, pause: 3, expect: { log: { match: /boot_step_unnamed agent-\w+ .*: Rebuilding something new/, n: 1 } } },
    { advance: 'setup' },
    { advance: 'turn', wait: 'turn_end' },
  ],
  judge: 'The thread itself shows nothing about the alarm.',
};
