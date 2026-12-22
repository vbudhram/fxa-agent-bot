export default {
  title: '"don\'t open a PR, ..." with more words while the bot opens it: the PR stops and the rest goes to the agent',
  people: { A: 'owner, allowed' },
  steps: [
    { A: '@bot draw the sign-in flow' },
    { advance: 'setup' }, { advance: 'turn', wait: { buttons: /Open PR/ } },
    { A: { tap: 'Open PR' }, wait: { text: /^Opening the PR · / } },
    { A: "don't open a PR, make the arrows thicker", wait: { text: /Stopped, so I am not opening the PR/ } },
    { advance: 'turn', wait: 'turn_end', expect: { ctl: { cmd: 'steer', match: /arrows thicker/, n: 1 } } },
    { pause: 3, expect: { noText: /pull\/999999/, ctl: { cmd: 'finish', n: 1 } } },
  ],
  judge: 'The PR stops, and the agent does the rest of what A wrote.',
};
