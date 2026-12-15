// An admin's Open PR tap during a turn waits for the turn's end: the ship still goes to the controller as the admin's.
export default {
  title: "A team admin taps Open PR while the agent works; the ship after the turn carries the admin's consent",
  env: { FAKE_CI_S: '0', PROFILE_ADMINS: 'fxa:UADMINX1' },
  people: { A: 'owner, allowed', ADMINX1: 'team admin, allowed' },
  steps: [
    { A: '@bot fix the blur on the verify code input' },
    { advance: 'setup' }, { advance: 'turn', wait: { buttons: /Open PR/ } },
    { A: 'also fix the focus ring', expect: { ctl: { cmd: 'steer', n: 1 } } },
    { ADMINX1: { tap: 'Open PR' }, expect: { noCtl: 'finish' } },
    { advance: 'turn', wait: 'turn_end', expect: { ctl: { cmd: 'finish', match: /"--admin","UADMINX1"/, n: 1 } } },
  ],
  judge: 'The tap is held until the turn ends, then one ship runs with the admin named.',
};
