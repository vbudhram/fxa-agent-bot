const PR = 'https://github.com/mozilla/fxa/pull/4321', RUN = 'https://github.com/mozilla/fxa/actions/runs/777/job/888';
export default {
  title: 'A tag that links a run of an open PR: a team admin\'s starts on the PR\'s branch; a teammate\'s starts as usual, with a hint',
  env: { PROFILE_ADMINS: 'fxa:UADMINX1', FAKE_RUN_PR: PR },
  people: { B: 'teammate, allowed', ADMINX1: 'team admin, allowed' },
  steps: [
    { ADMINX1: `@bot your PR has a failed test <${RUN}>`, expect: { ctl: { cmd: 'task', match: new RegExp(`"--checkout","${PR}"`), n: 1 } } },
    { B: `@bot your PR has a failed test <${RUN}>`, thread: 'T2',
      expect: { ephemeral: { to: 'B', match: /!team checkout https:\/\/github\.com\/mozilla\/fxa\/pull\/4321/ }, ctl: { cmd: 'task', thread: 'T2' }, noCtl: { cmd: 'task', thread: 'T2', match: /--checkout/ } } },
    { advance: 'setup' }, { advance: 'turn', wait: 'turn_end' },
  ],
  judge: 'The admin\'s session works on the PR the run belongs to. The teammate\'s session starts on the default branch, and only the teammate sees how to move it to the PR.',
};
