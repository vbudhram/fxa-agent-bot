import test from 'node:test';
import assert from 'node:assert/strict';
import { doing, stage } from '../src/render.js';

test('a step says what it does in words, never the raw command', () => {
  for (const [step, want] of [
    ['Running cd /w/fxa; git log --oneline | head -3; git grep -il \'bearer\' -- packages', 'Searching for "bearer"'],
    ['Running cd ~/firefox; grep -n -i "hawk\\|bearer\\|hashed_fxa\\|api_end', 'Searching for "hawk", "bearer" and "hashed_fxa"'],
    ['Running ls docs | grep -i "002[0-9]\\|hawk"', 'Searching for "hawk"'],
    ['↳ Reading index.tsx', 'Reading index.tsx'],
    ['Running sleep 30', 'Waiting for a command to finish'],
    ['mcp__fxa__jira__searchJiraIssuesUsingJql', 'Checking Jira'],
    ['Delegating to fxa-explore: find the limiter', 'Subagent: find the limiter'],
    ['Running curl -H "Authorization: Bearer abc" https://example.com', ''],
    ['ToolSearch', ''],
  ]) assert.equal(doing(step), want, step);
  // the controller cuts a step at 90 characters: half a name never shows
  const cut = (t) => t.slice(0, 90);
  assert.equal(doing(cut(`Running cd /workspace/packages/fxa-auth-server/lib; grep -rn ${'-i '.repeat(3)}"disabledAt\\|accountDisabledAndMore" .`)), 'Searching for "disabledAt"');
  assert.equal(doing(cut('Running cd /workspace/packages/fxa-auth-server; cat lib/routes/account.ts lib/routes/utils/password.ts')), 'Reading account.ts');
  assert.equal(stage('Running sleep 30').kind, 'wait');
  assert.equal(stage('Running npx jest a').kind, 'verify');
});
