import { escapeHtml, renderCodeBox, renderPage, type SiteConfig } from "../layout.ts";

export function buildConnectSlackPage(config: SiteConfig = {}): string {
  const identityBase = config.identityUrl ?? "https://<your-identity-address>";
  const callbackUrl = `${identityBase}/v1/connectors/slack/callback`;
  const manifest = `{
  "display_information": {
    "name": "Normal Workspace (Internal)",
    "description": "Connects your own Slack account to your Normal Computer."
  },
  "oauth_config": {
    "redirect_urls": [
      "${callbackUrl}"
    ],
    "scopes": {
      "user": [
        "channels:history",
        "channels:read",
        "channels:write",
        "chat:write",
        "files:write",
        "groups:history",
        "groups:read",
        "groups:write",
        "im:history",
        "im:read",
        "im:write",
        "mpim:history",
        "mpim:read",
        "mpim:write",
        "reactions:write",
        "search:read.im",
        "search:read.mpim",
        "search:read.private",
        "search:read.public",
        "users:read"
      ]
    }
  },
  "settings": {
    "org_deploy_enabled": false,
    "socket_mode_enabled": false,
    "token_rotation_enabled": false
  }
}`;

  const scopeList =
    "channels:history,channels:read,channels:write,chat:write,files:write,groups:history,groups:read,groups:write,im:history,im:read,im:write,mpim:history,mpim:read,mpim:write,reactions:write,search:read.im,search:read.mpim,search:read.private,search:read.public,users:read";

  const step2Text = config.identityUrl
    ? `Pick your own Slack workspace and paste the manifest below (its redirect URL is set to <code>${escapeHtml(callbackUrl)}</code>).`
    : `Pick your own Slack workspace and paste the manifest below, replacing <code>&lt;your-identity-address&gt;</code> with your Identity hostname.`;

  return renderPage({
    path: "connect/slack/index.html",
    navKey: "connect",
    title: "Connect Slack | Normal",
    description:
      "Eight steps for a Slack administrator to create an internal app from a manifest in their own workspace and save it in Normal.",
    canonicalPath: "/connect/slack",
    config,
    bodyHtml: `
<article class="prose" aria-label="Connect Slack">
  <div class="eyebrow">
    <span class="tag"><a href="/connect">Connect</a></span>
    <span>Slack &middot; 8 steps</span>
  </div>
  <h1>Connect Slack</h1>
  <p class="lead">
    Create an internal Slack app from a JSON manifest inside your own workspace. Each member then approves access to their own Slack account.
  </p>

  <div class="callout">
    <strong>Own workspace only:</strong> internal apps created inside your own Slack workspace keep Tier 3 limits. If you also need Slack's MCP server, turn on <kbd>Slack Model Context Protocol (MCP) Server</kbd> under <kbd>Agents</kbd>. Slack treats manifest templates distributed to outside paying customers as commercial distribution requiring a Slack Marketplace or partner agreement.
  </div>

  <h2>Prerequisites</h2>
  <ul>
    <li>Permission to create apps in your Slack workspace.</li>
    <li>Your organisation created in your operator console with a verified domain.</li>
  </ul>

  <h2>Steps</h2>
  <ol class="steps">
    <li>Open Slack app settings (<code>api.slack.com/apps?new_app=1</code>) and choose <kbd>From a manifest</kbd> (or <kbd>Paste a manifest</kbd>, depending on the modal shown).</li>
    <li>${step2Text}</li>
    <li>Click <kbd>Next</kbd>, check that the summary matches the scopes and redirect URL, and click <kbd>Create</kbd>.</li>
    <li>Optional: if you want rotating refresh tokens, open <kbd>OAuth &amp; Permissions</kbd> and enable token rotation (or set <code>"token_rotation_enabled": true</code> in the manifest beforehand). <strong>Warning:</strong> Slack does not let you turn token rotation off once enabled, and rotating user tokens expire every <strong>12 hours</strong> (<code>43200</code> seconds). Identity preserves user scopes on refresh.</li>
    <li>Open <kbd>Basic Information</kbd> in the sidebar and find the <kbd>App Credentials</kbd> section.</li>
    <li>Copy the <kbd>Client ID</kbd> and <kbd>Client Secret</kbd>. Never paste them into chat, tickets or git.</li>
    <li>In your operator console, open <kbd>Identity</kbd> &rarr; <kbd>Organisations</kbd> &rarr; <kbd>Connectors</kbd> &rarr; <kbd>Slack</kbd>. Paste the credentials and the comma-separated user scopes below.</li>
    <li>Click <kbd>Save Connector</kbd>, then click <kbd>Connect for me</kbd>, approve on Slack, and confirm the redirect ends with <code>#connector_connected=true&amp;kind=slack</code>.</li>
  </ol>

  ${renderCodeBox("slack-manifest", "Slack app manifest (20 user scopes, no bot user needed)", manifest)}
  ${renderCodeBox("slack-scopes", "Comma-separated scope list for the operator console", scopeList)}

  <div class="callout">
    <strong>After editing a manifest:</strong> scope changes only apply to existing installs after reinstalling the app in your workspace. To review or edit later, open <kbd>App Manifest</kbd> in your app settings sidebar.
  </div>
  <p><a class="btn" href="/connect">Back to all services</a></p>
</article>
`,
  });
}
