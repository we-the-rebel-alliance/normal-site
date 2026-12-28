import { escapeHtml, renderPage, type SiteConfig } from "../layout.ts";

export function buildConnectDocusignPage(config: SiteConfig = {}): string {
  const redirectUrl = config.appUrl
    ? `${config.appUrl}/connected`
    : "https://<your-app-address>/connected";

  return renderPage({
    path: "connect/docusign/index.html",
    navKey: "connect",
    title: "Connect Docusign | Normal",
    description:
      "Eight steps for a Docusign administrator to create an integration key and secret key in Apps and Keys.",
    canonicalPath: "/connect/docusign",
    config,
    bodyHtml: `
<article class="prose" aria-label="Connect Docusign">
  <div class="eyebrow">
    <span class="tag"><a href="/connect">Connect</a></span>
    <span>Docusign &middot; 8 steps</span>
  </div>
  <h1>Connect Docusign</h1>
  <p class="lead">
    Create an integration key and secret key on Docusign's <kbd>Apps and Keys</kbd> page.
  </p>

  <div class="callout">
    <strong>Current status:</strong> the Docusign plugin uses an integration key and secret key directly (separate entries for demo and production). There is no one-click OAuth sign-in button in the current plugin release.
  </div>

  <h2>Prerequisites</h2>
  <ul>
    <li>Access to Docusign Admin for your developer (sandbox) or production account.</li>
    <li>Note that apps and their integration keys cannot be deleted once created.</li>
  </ul>

  <h2>Steps</h2>
  <ol class="steps">
    <li>Sign in to Docusign Admin and open the <kbd>Apps and Keys</kbd> page.</li>
    <li>Click to add a new app and enter a clear, recognisable app name (users see this name on consent screens).</li>
    <li>Select <kbd>ADD</kbd>. Docusign assigns an immutable integration key (GUID).</li>
    <li>In the apps list, open <kbd>ACTIONS</kbd> next to your new app and select <kbd>EDIT</kbd>.</li>
    <li>Under <kbd>User Application</kbd>, select <kbd>Yes</kbd> so the app can use a confidential secret key.</li>
    <li>Select <kbd>ADD SECRET KEY</kbd> and copy the generated secret key immediately. It is masked and cannot be revealed again after you save.</li>
    <li>If you also configure a redirect URI for OAuth flows, select <kbd>ADD URI</kbd> and enter <code>${escapeHtml(redirectUrl)}</code> (or <code>https://&lt;your-identity-address&gt;/v1/connectors/docusign/callback</code> if using your operator console).</li>
    <li>Select <kbd>SAVE</kbd>. Changes can take up to <strong>5 minutes</strong> to propagate across Docusign. Paste the integration key and secret key only into your secure store or the plugin's key prompt (demo or production).</li>
  </ol>

  <div class="callout">
    <strong>Moving to production:</strong> Docusign duplicates your integration key into production during Go-Live rather than moving it. Keep separate secret keys for demo and production, and rotate them periodically.
  </div>
  <p><a class="btn" href="/connect">Back to all services</a></p>
</article>
`,
  });
}
