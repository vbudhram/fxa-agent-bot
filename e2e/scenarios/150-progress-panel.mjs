export default {
  title: 'A\'s turn shows a panel that names the job and its files; when it ends the panel stays, folded, above the answer, and Open PR names itself',
  people: { A: 'owner, allowed' },
  steps: [
    { A: '@bot fix the blur on the verify code input' },
    { advance: 'setup' },
    { advance: 2, wait: { text: /› Reading files\n +Reading index\.tsx/ } },
    { advance: 'turn', wait: 'turn_end', expect: { text: /\*Worked for \w+ · 4 steps\* \(collapsible\)\n✓ Got ready[^\n]*\n✓ Read files[^\n]*index\.tsx.*Fake turn 1/s, noText: /Exploring the code/ } },
    { A: '!pr', wait: { text: /Opening the PR · .*for A/ } },
  ],
  judge: 'One panel per turn. The finished one folds and keeps its steps above the answer. While the PR opens, the status says so.',
};
