export default {
  title: 'A tags the bot in a channel it does not watch: one short private reply per thread, and nothing starts',
  people: { A: 'owner, allowed' },
  env: { ALLOWED_CHANNELS: 'C_OTHER' },
  steps: [
    { A: '@bot fix the blur on the verify code input', expect: { ephemeral: { to: 'A', match: /^I do not work in this channel yet\. A team admin adds the channel on the team's Settings page in the dashboard\.$/ }, noCtl: 'task' } },
    { A: '@bot are you there?', expect: { ephemeralCount: { to: 'A', n: 1 }, noCtl: 'task', log: { match: /channel_not_watched C_TEST/, n: 2 } } },
  ],
  judge: 'The person learns why the bot is quiet, once, and no session starts in a channel it does not watch.',
};
