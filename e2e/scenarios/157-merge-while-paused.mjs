// The PR of a paused or stopped session merges: the thread gets the merge as a message, not only a card edit.
export default {
  title: 'The PR merges after its session paused or stopped: one merge message in the thread',
  matrix: { how: ['pause', 'stop'] },
  env: { FAKE_CI_S: '0', FAKE_MERGE_S: '300' },
  people: { A: 'owner, allowed' },
  steps: [
    { A: '@bot fix the blur on the verify code input' },
    { advance: 'setup' }, { advance: 'turn', wait: { buttons: /Open PR/ } },
    { A: { tap: 'Open PR' } },
    { advance: 'finish', wait: { text: /pull\/999999/ } },
    { A: 'also add a test for it', only: { how: ['pause'] }, wait: { ctl: /also add a test for it/ } },
    { advance: 'turn', only: { how: ['pause'] }, wait: 'turn_end' },
    { A: '!pause', only: { how: ['pause'] }, expect: { ctl: { cmd: 'session', match: /pause/ } } },
    { A: '@bot !stop', only: { how: ['stop'] }, wait: { text: /Session ended/ } },
    { advance: 400, pause: 3, wait: { text: /The PR merged\. 🎉/ }, expect: { postCount: { match: /The PR merged\. 🎉/, n: 1 } } },
    { advance: 200, pause: 3, expect: { postCount: { match: /The PR merged\. 🎉/, n: 1 } } },
  ],
  judge: 'One message says that the PR merged. It comes once, and the PR card shows Merged too.',
};
