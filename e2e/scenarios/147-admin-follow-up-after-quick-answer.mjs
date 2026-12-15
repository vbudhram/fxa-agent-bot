// A team admin's follow-up to a quick answer starts a sandbox: the controller must learn that an admin asked.
export default {
  title: "A team admin's reply after a quick answer reaches the controller with their own words",
  env: { QUICK_ANSWERS: '1', FAKE_ANSWER: 'The verify code input checks the code on submit only.', PROFILE_ADMINS: 'fxa:UADMINX1' },
  people: { ADMINX1: 'team admin, allowed' },
  steps: [
    { ADMINX1: '@bot why does the verify code input validate on blur?', wait: { text: /on submit only/ } },
    { ADMINX1: 'fix it so that it validates on blur too', expect: { ctl: { cmd: 'task', match: /"admin-words-file":"\{\\"user\\":\\"UADMINX1\\".*validates on blur too/, n: 1 } } },
    { advance: 'setup' }, { advance: 'turn', wait: 'turn_end' },
  ],
  judge: 'The follow-up starts one session, and the admin role goes with it.',
};
