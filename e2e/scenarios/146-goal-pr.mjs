export default {
  title: 'Goals: a goal of the fxa-agent CLI ships its PR as a routine run does, and posts nothing in Slack',
  people: { A: 'allowed' },
  env: { FAKE_ROUTINES: 'e2e/routines/goal.json', ROUTINES_ENV: 'live', ROUTINES_TICK_MS: '200' },
  steps: [
    { wait: { ctl: /"task","--source","routine","--routine-run","46"/ }, expect: { ctl: { cmd: 'task', match: /"--thread"/, n: 0 } } },
    { advance: 'setup' },
    { advance: 'turn', wait: { ctl: /^\["finish"|"finish"/ }, expect: { ctl: { cmd: 'finish', n: 1 }, noCtl: 'stop' } },
    { advance: 'finish', wait: { ctl: /"argv":\["stop"/ }, expect: { ctl: { cmd: 'routine', match: /"done","46","--state","ok","--session","agent-[a-z0-9]+","--pr","https:/, n: 1 }, ctlOrder: [/"finish"/, /"routine","done","46"/, /^\["stop"/] } },
    { expect: { calls: { method: 'chat.postMessage', n: 0 } } },
    { expect: { calls: { method: 'chat.update', n: 0 } } },
  ],
  judge: 'A goal leaves Slack untouched.',
};
