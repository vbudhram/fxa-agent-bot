export default {
  title: 'Attention: an untagged remark between people reaches the agent, which stays silent; an untagged answer to its question gets a reply',
  people: { A: 'owner, allowed', B: 'teammate, allowed' },
  env: { FAKE_TAPE: 'e2e/tapes/attention-silent.json', ATTENTION: '1' },
  steps: [
    { A: '@bot fix the blur' },
    { advance: 'setup' },
    { advance: 'turn', wait: { text: /Which input do you mean/ } },
    { B: 'I think Ana knows, she wrote that form', expect: { ctl: { cmd: 'steer', match: /\(not tagged\) \(From someone else/, n: 1 }, noPublicPost: true, noEphemeral: 'B' } },
    { advance: 'turn', expect: { noPublicPost: true, noText: /Over to you|only its status line/ } },
    { A: 'the email field', expect: { ctl: { cmd: 'steer', match: /\(not tagged\) the email field/ } } },
    { advance: 'turn', wait: { text: /The email field it is/ } },
  ],
  judge: 'The remark between people gets no bot message, no status line and no reaction. The untagged answer to the open question gets the agent\'s reply.',
};
