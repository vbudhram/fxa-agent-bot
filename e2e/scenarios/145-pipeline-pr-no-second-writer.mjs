const PR = 'https://github.com/mozilla/fxa/pull/4321', RUN = 'https://github.com/mozilla/fxa/actions/runs/777/job/888';
export default {
  title: 'A pipeline ticket\'s PR: a tag that links its run starts on the default branch and says the pipeline runs it; !team checkout of it starts nothing',
  env: { PROFILE_ADMINS: 'fxa:UADMINX1', FAKE_RUN_PR: PR, FAKE_FIND_PR_PIPELINE: 'FXA-777' },
  people: { ADMINX1: 'team admin, allowed' },
  steps: [
    { ADMINX1: `@bot your PR has a failed test <${RUN}>`,
      expect: { ephemeral: { to: 'ADMINX1', match: /FXA-777, which the fxa pipeline runs/ }, ctl: { cmd: 'task', match: /Host note: .*FXA-777/ }, noCtl: { cmd: 'task', match: /--checkout/ } } },
    { advance: 'setup' }, { advance: 'turn', wait: 'turn_end' },
    { ADMINX1: `@bot !team checkout ${PR}`, thread: 'T2', expect: { ephemeral: { to: 'ADMINX1', match: /FXA-777/ }, noCtl: { cmd: 'task', thread: 'T2' } } },
  ],
  judge: 'No session works on the pipeline\'s branch. The admin learns which ticket runs the PR and how to change it.',
};
