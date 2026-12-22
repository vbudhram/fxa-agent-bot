export default {
  title: 'A turn that runs past a minute with no new step still changes its status, so it never looks stuck (the never_silent rule)',
  people: { A: 'owner, allowed' },
  steps: [
    { A: '@bot fix the blur on the verify code input' },
    { advance: 'setup' },
    { advance: 1, pause: 85, expect: { text: /1m \d+s/, log: { match: /thread_quiet/, n: 0 } } },
    { advance: 'turn', wait: 'turn_end' },
  ],
  judge: 'The clock counts on while the agent works.',
};
