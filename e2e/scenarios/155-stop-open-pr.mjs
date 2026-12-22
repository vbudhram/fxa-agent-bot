// Live 2026-12-22: "don't open PR" came 4 s after the wrap-up began, and the bot only kept it for later.
export default {
  title: '"don\'t open PR" while the bot opens it: the PR stops, the buttons come back, and a later ask opens it',
  people: { A: 'owner, allowed' },
  steps: [
    { A: '@bot draw the sign-in flow' },
    { advance: 'setup' }, { advance: 'turn', wait: { buttons: /Open PR/ } },
    { A: { tap: 'Open PR' }, wait: { text: /^Opening the PR · / } },
    { A: 'don’t open PR', wait: { text: /Stopped, so I am not opening the PR/ },
      expect: { ctl: { cmd: 'interrupt', n: 1 }, noCtl: 'steer', buttonRows: 1 } },
    { advance: 'finish' },
    { pause: 3, expect: { noText: /pull\/999999/ } },
    { A: 'open the PR' },
    { advance: 'finish', wait: { text: /pull\/999999/ }, expect: { ctl: { cmd: 'finish', n: 2 } } },
  ],
  judge: 'A stops the PR in plain words: the bot says it stopped, no PR appears, and it opens one only when A asks again.',
};
