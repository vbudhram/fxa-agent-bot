const line = (status, n) => ({ method: 'assistant.threads.setStatus', match: new RegExp(`"status":"${status}"`), n });
export default {
  title: "Slack's own \"is working…\" line shows from the tag to the end of the turn, then goes",
  people: { A: 'owner, allowed' },
  steps: [
    { A: '@bot fix the blur on the verify code input' },
    { advance: 'setup', expect: { calls: line('is working…', 1) } },
    { advance: 'turn', wait: 'turn_end' },
    { advance: 1, pause: 2, expect: { calls: line('', 1) } },
  ],
  judge: 'The thread always shows that the bot works while a turn runs.',
};
