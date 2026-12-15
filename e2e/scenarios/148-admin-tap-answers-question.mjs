// A team admin's tap on an answer button is a Slack-signed act by the admin: the turn keeps the admin role, with no words.
export default {
  title: "A team admin's tap on an answer button reaches the controller as an admin's turn; the owner's tap does not",
  tape: 'tapes/question.json',
  env: { PROFILE_ADMINS: 'fxa:UADMINX1' },
  matrix: { who: ['admin', 'owner'] },
  people: { A: 'owner, allowed', ADMINX1: 'team admin, allowed' },
  steps: [
    { A: '@bot fix the blur on the verify code input' },
    { advance: 'setup' }, { advance: 'turn', wait: { buttons: /^1$/ } },
    { ADMINX1: { tap: '1' }, only: { who: ['admin'] }, expect: { ctl: { cmd: 'steer', match: /"--admin"/, n: 1 } } },
    { A: { tap: '1' }, only: { who: ['owner'] }, expect: { ctl: { cmd: 'steer', n: 1 }, noCtl: { cmd: 'steer', match: /"--admin"/ } } },
  ],
  judge: 'The answer goes to the agent once. Only the admin tap carries the admin role.',
};
