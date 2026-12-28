import { escapeHtml, renderPage, type SiteConfig } from "../layout.ts";

export function buildConnectAffinityPage(config: SiteConfig = {}): string {
  const cimdUrl = config.appUrl
    ? `${config.appUrl}/oauth/client.json`
    : "https://<your-app-address>/oauth/client.json";

  return renderPage({
    path: "connect/affinity/index.html",
    navKey: "connect",
    title: "Connect Affinity | Normal",
    description:
      "Eight steps for an Affinity administrator to allow Normal once with Client URL (CIMD) or create a dedicated OAuth App.",
    canonicalPath: "/connect/affinity",
    config,
    bodyHtml: `
<article class="prose" aria-label="Connect Affinity">
  <div class="eyebrow">
    <span class="tag"><a href="/connect">Connect</a></span>
    <span>Affinity &middot; 8 steps</span>
  </div>
  <h1>Connect Affinity</h1>
  <p class="lead">
    An Affinity administrator allows Normal once in <kbd>Manage Apps</kbd>. After that, everyone in your organisation can sign in as themselves.
  </p>

  <div class="callout">
    <strong>Current status:</strong> without this one-time step, Affinity refuses sign-in with <code>Auth Error (SERVER-OAUTH-003): Unknown client_id</code>. The Client URL (CIMD) procedure below matches Affinity's documentation and still awaits live end-to-end confirmation with an Affinity administrator account.
  </div>

  <h2>Prerequisites</h2>
  <ul>
    <li>Affinity plan: <strong>Scale</strong>, <strong>Advanced</strong> or <strong>Enterprise</strong>.</li>
    <li>Permission: <kbd>Manage all OAuth apps</kbd> (Administrators have it by default; configuring an IP allowlist may also require <kbd>Manage IP allowlist</kbd>).</li>
    <li>Our Client URL (CIMD): <code>${escapeHtml(cimdUrl)}</code></li>
  </ul>

  <h2>Steps (recommended: Client URL / CIMD)</h2>
  <ol class="steps">
    <li>Sign in to Affinity as an administrator with <kbd>Manage all OAuth apps</kbd>.</li>
    <li>Go to <kbd>Settings</kbd> &rarr; <kbd>Manage Apps</kbd>.</li>
    <li>Click <kbd>New App</kbd>, then choose <kbd>Client URL (CIMD)</kbd>. (If your account cannot create API keys, click <kbd>Add by Client URL (CIMD)</kbd> instead.)</li>
    <li>Paste <code>${escapeHtml(cimdUrl)}</code> into the metadata URL field.</li>
    <li>Click <kbd>Preview</kbd> and check that the hostname matches your Normal app address.</li>
    <li>Optionally narrow <kbd>Allowed Scopes</kbd> (for example <code>mcp</code> or <code>mcp.read</code>, plus <code>offline_access</code> for background work) or add an <kbd>IP Allowlist</kbd>.</li>
    <li>Click <kbd>Add App</kbd>. Nothing is saved until you press this button.</li>
    <li>Ask a teammate to connect Affinity from Normal and click <kbd>Allow Access</kbd> on Affinity's consent screen.</li>
  </ol>

  <h2>Managing later</h2>
  <ul>
    <li>If the metadata document changes, open the app in <kbd>Manage Apps</kbd> and click <kbd>Refresh Metadata</kbd>.</li>
    <li>To change scopes or allowed IP addresses, click <kbd>Edit Details</kbd>.</li>
    <li>Clicking <kbd>Revoke App</kbd> disconnects everyone in your organisation immediately and deletes an app you created permanently. (A CIMD client can be re-added from the same URL, though members must reconnect.)</li>
  </ul>

  <h2>Alternative: create your own OAuth App</h2>
  <p>
    Go to <kbd>Settings</kbd> &rarr; <kbd>Manage Apps</kbd> &rarr; <kbd>New App</kbd> &rarr; <kbd>OAuth App</kbd> (or <kbd>New OAuth App</kbd>). Enter a <kbd>Name</kbd> and <kbd>Description</kbd>, choose <kbd>Client type</kbd> (defaults to <kbd>Public</kbd>, which uses PKCE with no secret; <kbd>Confidential</kbd> shows its secret only once and it cannot be rotated if lost), enter one <kbd>Redirect URI</kbd> per line, pick <kbd>Allowed scopes</kbd> (<code>api</code>, <code>api.read</code>, <code>mcp</code>, <code>mcp.read</code>, or <code>offline_access</code>), and click <kbd>Add App</kbd>. Copy the <kbd>Client ID</kbd> into your Affinity plugin configuration (<code>accounts.&lt;name&gt;.clientId</code>).
  </p>
  <p><a class="btn" href="/connect">Back to all services</a></p>
</article>
`,
  });
}
