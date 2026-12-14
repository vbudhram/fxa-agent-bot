// LINK_CARDS=1: a pasted link gets the bot's own Block Kit card, behind the same gates as a Work Object, and wins over it.
const W = 'https://desk.example/w/CWATCH:1791000000.000100';
export default {
  title: 'A pasted link unfurls as the bot\'s own card, only for allowed people and in the right channel',
  env: { LINK_CARDS: '1', WORK_OBJECTS: '1', DESKTOP_GATEWAY: 'https://desk.example', ALLOWED_CHANNELS: 'C_TEST,CWATCH' },
  people: { A: 'owner, allowed', C: 'outsider, not allowed' },
  state: [{ key: 'agent-linked', channel: 'CWATCH', thread_ts: '1791000000.000100', owner: 'UA', state: 'stopped', prompt: 'Make the page faster', status_text: 'Opened the PR' }],
  steps: [
    { C: { shares: [W], channel: 'CWATCH' }, expect: { calls: { method: 'chat.unfurl', n: 0 } } },
    { A: { shares: [W] }, expect: { calls: { method: 'chat.unfurl', n: 0 } } }, // posted in C_TEST, the session runs in CWATCH
    { A: { shares: [W], channel: 'CWATCH' }, expect: { calls: { method: 'chat.unfurl', match: /unfurls.*Stopped.*Opened the PR/, n: 1 } } },
    { expect: { calls: { method: 'chat.unfurl', match: /metadata|entities/, n: 0 } } },
  ],
  judge: 'Only a link from an allowed person, in its own channel, gets a card.',
};
