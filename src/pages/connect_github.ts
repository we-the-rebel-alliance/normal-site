import { escapeHtml, renderPage, type SiteConfig } from "../layout.ts";

export function buildConnectGitHubPage(config: SiteConfig = {}): string {
  const identityBase = config.identityUrl ?? "https://<your-identity-address>";
  const callbackUrl = `${identityBase}/v1/connectors/github/callback`;

  return renderPage({
    path: "connect/github/index.html",
    navKey: "connect",
    title: "Connect GitHub | Normal",
    description:
      "Eight steps for a GitHub organisation administrator to register an OAuth app and save it in Normal.",
    canonicalPath: "/connect/github",
    config,
    bodyHtml: `
<article class="prose" aria-label="Connect GitHub">
  <div class="eyebrow">
    <span class="tag"><a href="/connect">Connect</a></span>
    <span>GitHub &middot; 8 steps</span>
  </div>
  <h1>Connect GitHub</h1>
  <p class="lead">
    Register an OAuth app under your GitHub organisation and save it in your operator console.
  </p>

  <div class="callout">
    <strong>Current status:</strong> saving this OAuth app links GitHub inside Identity. On Computers today, the GitHub plugin still opens GitHub's fine-grained personal access token form instead of using the host connector token.
  </div>

  <h2>Prerequisites</h2>
  <ul>
    <li>Administrator access to your GitHub organisation (up to 100 OAuth apps per organisation).</li>
    <li>Your organisation created in your operator console with a verified domain.</li>
  </ul>

  <h2>Steps</h2>
  <ol class="steps">
    <li>On GitHub, click your profile picture in the upper-right corner, select <kbd>Your organizations</kbd>, and click <kbd>Settings</kbd> next to your organisation.</li>
    <li>In the left sidebar, click <kbd>Developer settings</kbd>, then click <kbd>OAuth apps</kbd>.</li>
    <li>Click <kbd>New OAuth App</kbd> (or <kbd>Register a new application</kbd> if no apps exist yet).</li>
    <li>Fill in <kbd>Application name</kbd>, <kbd>Homepage URL</kbd>, and optionally <kbd>Application description</kbd>. Use public information only; do not put internal hostnames in these fields.</li>
    <li>In <kbd>Authorization callback URL</kbd>, enter <code>${escapeHtml(callbackUrl)}</code>. (You can register up to 10 callback URLs with <kbd>Add callback URL</kbd>.)</li>
    <li><strong>Before registering:</strong> if <kbd>Expire user access tokens</kbd> is shown (GitHub enables it by default), <strong>deselect</strong> it while the option remains available. Leaving it checked issues 8-hour access tokens and 6-month refresh tokens, which break Identity's non-refreshing <code>github</code> preset (<code>supportsRefreshToken: false</code>). GitHub documents that new OAuth apps registered from <strong>5 January 2027</strong> only support expiring user tokens.</li>
    <li>Click <kbd>Register application</kbd>. Copy the <kbd>Client ID</kbd>, generate a client secret, and copy the secret straight into your operator console.</li>
    <li>In your operator console, open <kbd>Identity</kbd> &rarr; <kbd>Organisations</kbd> &rarr; <kbd>Connectors</kbd> &rarr; <kbd>GitHub</kbd>, paste the credentials, keep the preset scopes (<code>repo read:org</code>; add <code>notifications</code> only if you want inbox events; defaults keep <code>pkceRequired: true</code> and <code>supportsRefreshToken: false</code>), click <kbd>Save Connector</kbd>, and click <kbd>Connect for me</kbd>.</li>
  </ol>

  <div class="callout">
    <strong>5 January 2027 token expiry change:</strong> once GitHub enforces expiring user tokens on new OAuth apps, do not rely on a non-refreshing preset to keep connections alive. Keep secrets out of chat, tickets and git.
  </div>
  <p><a class="btn" href="/connect">Back to all services</a></p>
</article>
`,
  });
}
