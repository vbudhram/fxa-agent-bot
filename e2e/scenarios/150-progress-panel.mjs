export default {
  title: 'A\'s turn names the job and its files in plain lines; when it ends one small line stays below the answer, and Open PR names itself',
  people: { A: 'owner, allowed' },
  steps: [
    { A: '@bot fix the blur on the verify code input' },
    { advance: 'setup' },
    { advance: 2, wait: { text: /› Reading files\n +Reading index\.tsx/ } },
    { advance: 'turn', wait: 'turn_end', expect: { text: /Fake turn 1[^\n]*\n[^\n]*Worked for \w+ · 4 steps/, noText: /collapsible|✓ Read files/ } },
    { A: '!pr', wait: { text: /Opening the PR · .*for A/ } },
  ],
  judge: 'One message per turn, with no frame. The finished one is the answer with one small line below it. While the PR opens, the status says so.',
};
