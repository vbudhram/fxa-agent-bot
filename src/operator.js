// The operator's own values, in one place: the Jira site, the Sentry site and the default repo.
// Each reads its env var; the fallback is the value of the operator who runs this bot today.
export const JIRA_URL = process.env.JIRA_URL || 'https://mozilla-hub.atlassian.net';
export const SENTRY_URL = process.env.SENTRY_URL || 'https://mozilla.sentry.io';
export const DEFAULT_REPO = process.env.GITHUB_REPO || 'mozilla/fxa';
