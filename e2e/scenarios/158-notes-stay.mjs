export default {
  title: 'While A\'s turn runs the panel keeps each note the agent wrote, with what it reads, searches or thinks under the newest',
  people: { A: 'owner, allowed' },
  tape: 'tapes/notes.json',
  steps: [
    { A: '@bot what does it take to move off hawk?' },
    { advance: 'setup' },
    { advance: 2, wait: { text: /› Waiting\n +Waiting for the stack to finish setting up/ } },
    { advance: 2, wait: { text: /✓ Waited[^\n]*\n› I'll trace how the token server issues its tokens[^\n]*\n +Reading auth\.rs/ } },
    { advance: 3, wait: { text: /✓ I'll trace how[^\n]*\n› The signed id is almost a bearer token[^\n]*\n +(Searching for "hawk" and "bearer"|Thinking: Then I compare the two schemes)/ } },
    { advance: 1, wait: { text: /\n +Thinking: Then I compare the two schemes/ } },
    { advance: 'turn', wait: 'turn_end', expect: { text: /✓ I'll trace how[^\n]*\n✓ The signed id is almost[^\n]*.*Here is what it takes/s } },
  ],
  judge: 'The live panel reads as a train of thought: each note stays, and one line below the newest says what happens now.',
};
