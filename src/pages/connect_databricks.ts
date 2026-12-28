import { escapeHtml, renderPage, type SiteConfig } from "../layout.ts";

export function buildConnectDatabricksPage(config: SiteConfig = {}): string {
  const redirectUrl = config.appUrl
    ? `${config.appUrl}/connected`
    : "https://<your-app-address>/connected";

  return renderPage({
    path: "connect/databricks/index.html",
    navKey: "connect",
    title: "Connect Databricks | Normal",
    description:
      "Eight steps for a Databricks account administrator to add a custom OAuth application in the account console.",
    canonicalPath: "/connect/databricks",
    config,
    bodyHtml: `
<article class="prose" aria-label="Connect Databricks">
  <div class="eyebrow">
    <span class="tag"><a href="/connect">Connect</a></span>
    <span>Databricks &middot; 8 steps</span>
  </div>
  <h1>Connect Databricks</h1>
  <p class="lead">
    Register a custom OAuth application in the Databricks account console, then share the client ID and workspace URL with your team.
  </p>

  <div class="callout">
    <strong>Current status:</strong> Databricks has no zero-form sign-in button in the plugin today. Each person fills in their <strong>Workspace URL</strong>, <strong>OAuth client ID</strong>, and <strong>API scopes</strong> (or uses an API token).
  </div>

  <h2>Prerequisites</h2>
  <ul>
    <li>Databricks account administrator access at <code>accounts.cloud.databricks.com</code>.</li>
    <li>Your team's workspace URL (for example <code>https://dbc-a1b2345c-d6e7.cloud.databricks.com</code>).</li>
  </ul>

  <h2>Steps</h2>
  <ol class="steps">
    <li>Sign in to the Databricks account console (<code>accounts.cloud.databricks.com</code>) as an account admin.</li>
    <li>Click the <kbd>Settings</kbd> icon in the sidebar.</li>
    <li>Open the <kbd>App connections</kbd> tab and click <kbd>Add connection</kbd>.</li>
    <li>If <kbd>Connection type</kbd> is shown (Public Preview), choose <kbd>Standard application</kbd> or <kbd>AI agent</kbd>. You cannot change this type later in the UI.</li>
    <li>Enter a name for the connection and add your redirect URLs: <code>${escapeHtml(redirectUrl)}</code> (or the callback URL shown in your plugin form).</li>
    <li>Choose <kbd>Access scopes</kbd> matching what your team needs (<kbd>SQL</kbd> for SQL-only queries, or broader API scopes to match <code>all-apis</code> in the plugin form; <code>openid</code>, <code>email</code>, <code>profile</code> and <code>offline_access</code> are allowed automatically).</li>
    <li>Review the access token TTL (default <code>60</code> minutes) and refresh token TTL (default <code>10080</code> minutes). Leave <kbd>Generate a client secret</kbd> unchecked for public PKCE clients, or check it for confidential clients and save the secret immediately (it cannot be viewed again).</li>
    <li>Copy the generated client ID from the <kbd>Connection created</kbd> dialog and share it with your members alongside the workspace URL. Allow up to <strong>30 minutes</strong> for Databricks to process OAuth application updates.</li>
  </ol>

  <div class="callout">
    <strong>Editing or removing:</strong> click the connection name under <kbd>Settings</kbd> &rarr; <kbd>App connections</kbd> to change redirect URLs or TTLs. Click <kbd>Remove</kbd> (or use the kebab menu next to the app name) to disable it and break existing connections.
  </div>
  <p><a class="btn" href="/connect">Back to all services</a></p>
</article>
`,
  });
}
