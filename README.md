# fxa-agent

A Slack front door for `fxa-sandbox-ctl`. An engineer tags `@fxa-agent` in a thread and steers the agent by replying. The bot keeps no session state of its own. It calls the ctl CLI and posts what the CLI reports.

## Setup (personal workspace)

1. Create the app from `manifest.yml` at api.slack.com/apps. After a change to `manifest.yml`, update each app (live and dev) from it and reinstall it: an installed app keeps its old scopes until then.
2. Install it to the workspace. Copy the `xoxb-` bot token.
3. Create an app-level token with `connections:write`. Copy the `xapp-` token.
4. Copy `.env.example` to `.env` and fill it in.
5. Invite the bot to a channel, then put the channel ID in `ALLOWED_CHANNELS`.
6. Run `npm install`, then `npm start`.

Socket Mode connects outbound, so the bot needs no public URL.

## ctl contract

The bot calls every command with `--backend gce` first. These are the core commands. It also calls `answer ask`, `watch`, `interrupt`, `media`, `errors`, and `session <subcommand>` (for example `cost`, `pause`, `plan`, `idle-sweep`, `prune`, `desktop`). Every Slack text goes in a file, never in an argument.

| Command | Returns |
|---|---|
| `task --source slack --id <key> --owner <slack-user> --prompt-file <f> [--mcp <connectors>]` | exit 0 when the runner is booting |
| `steer <key> --message-file <f>` | exit 0 when the turn runs or is queued |
| `events <key> --since <cursor>` | JSON `{cursor, state, events: [{type, text, status?, options?}]}` |
| `diff <key>` | the working diff as text |
| `finish --session <key> [--no-pr]` | exit 0 once the wrap-up starts; `events` later reports a `pr` or an `error` |
| `stop <key>` | exit 0 when the runner is gone |

Event types: `question` (with `options`), `turn_end` (with `status`: `needs-input` or `ready`), `pr` (with `url`), `error`. `state` is one of `starting`, `active`, `wrapping`, `pr_open`, `paused`, `stopped`, `failed`.

## Who can do what

- Anyone in `ALLOWED_USERS` (`*` for everyone) in an `ALLOWED_CHANNELS` channel can start a session and steer any session in that channel, as in Claude Tag. The agent is told when a message is not from the person who started the session.
- `CHANNEL_GATES=CPUBLIC:CPRIVATE` limits one channel further: in `CPUBLIC`, only members of `CPRIVATE` can start, steer or answer a session. The bot must be in `CPRIVATE`.
- Team profiles pick the repo and setup a new session runs with (the controller's `profiles/<name>/`). The first rule that matches wins: `profile:<name>` (or `team:<name>`) as the first word of the mention, a Jira key by prefix (`PROFILE_JIRA=MNTOR:monitor`), the channel (`PROFILE_CHANNELS=C123:monitor`), else FxA. Only the people `PROFILE_USERS=monitor:U1+U2` lists can start a session with a profile other than `fxa`; anyone else gets a refusal. A resume keeps its session's profile, and only FxA sessions get a quick answer first. A team record (the controller's `profile create`) adds its own rules from the teams cache's `index.json`, read again when it changes: an active record is open or lists its users, and its channels and Jira prefixes route to it. Access is checked again at every start and resume.
- A session's owner is the person who started the thread, even when someone else's tag started the session. The owner and the session's team can use the PR buttons (Open PR, Push branch, Mark ready, Fix review, Rebase, Create Jira), unless `STEER=owner`. Only the owner can use Desktop, Diff and Stop. Anyone else who taps one is told so privately. A message sent while the session wraps up is kept as context, not lost.
- `JIRA_OFFER=1` offers to create an FXA task when a session's PR names no ticket. `WORK_OBJECTS=1` turns Jira and watch links into Work Object cards (needs Work Object Previews on in the Slack app). `LINK_CARDS=1` shows pasted GitHub PR, Jira, Sentry and watch links as the bot's own Block Kit cards instead; it needs only the app's unfurl domains, and wins when both are on. All are off by default.
- Jira tickets from a session: with `FXA_JIRA_DRAFTS=1` in the controller's `.env`, the agent writes a ticket draft when someone asks for a ticket or it finds follow-up work. A clear request in a person's own words ("file a ticket for this") files the draft at once, as them, with Undo for 10 minutes. Any other draft waits on a card with Create, Edit and Discard. Only someone who may steer can file, a secret team never files, and each session files at most 3 tickets. Off by default.
- `STEER` sets who steers a session. `mention` (the default): the person who started it, and anyone else allowed who tags the bot; an untagged reply from someone else is kept as context for the next turn. The owner must tag the bot too once another person writes in the thread, or the owner tags a person, and after the owner stops the session. The first session's owner stays the thread's owner, also when someone else tags the bot. `anyone`: untagged replies steer too. `owner` also limits `!mute` and 👎 to the person who started the session. Anyone allowed in the channel may interrupt (the Interrupt button or `!interrupt`), whatever the mode or team: it stops a turn and keeps the work. An interrupt sent while the sandbox boots stops the first turn as soon as it starts.
- The Open PR, Push branch, Stop, Diff, desktop, Mark ready for review, Rebase onto main, and Fix these buttons, and `!pr`, `!push`, `!rebase`, `!diff`, `!pause`, `!stop`, `!new`, `!restart`, and `!desktop`, are always owner-only.
- `!watch` is for anyone in the thread. It gives the gateway's read-only page for the thread, `/w/<channel>:<thread ts>`, which anyone that IAP lets in can open.

## Not in v0

- Take over, Tests.
- The voice model. The messages come from templates.
- Google group checks. `ALLOWED_USERS` is a static list.
