import { renderPage, type SiteConfig } from "../layout.ts";

export function buildSupportPage(config: SiteConfig = {}): string {
  return renderPage({
    path: "support/index.html",
    navKey: "support",
    title: "Support and Security | Normal",
    description: "How to get help with Normal and the Normal Browser extension, and how to report a security issue.",
    canonicalPath: "/support",
    config,
    bodyHtml: `
<section aria-label="Support">
  <div class="eyebrow">
    <span class="tag">Support</span>
    <span>Help, troubleshooting, and security</span>
  </div>
  <h1>Support</h1>
  <p class="lead">
    Normal is open by invitation. If something does not work, write to the person who invited you.
  </p>
  <div class="callout">
    <strong>Email:</strong> our addresses at itsnormal.ai do not receive messages yet. This page will name one as soon as it works.
  </div>
  <p>Say what you did, what you saw and when. If the page shows a short number, send it too. Never send a password or a key.</p>
</section>

<section class="sec" aria-label="Common questions">
  <div class="sec-kicker">Troubleshooting</div>
  <h2>Quick checks</h2>
  <ul class="spec-list">
    <li>
      <span class="spec-key">Normal Browser not pairing</span>
      <span class="spec-val">Confirm that your local relay is listening on <code>127.0.0.1:19991</code>, open the Normal Browser settings page, and check that the extension ID matches the allowlisted origin.</span>
    </li>
    <li>
      <span class="spec-key">Revoking a shared tab</span>
      <span class="spec-val">Click the Normal Browser toolbar icon on any active tab to detach the debugger immediately and remove agent access.</span>
    </li>
    <li>
      <span class="spec-key">Privacy and data deletion</span>
      <span class="spec-val">Read the <a href="/privacy">Privacy Policy</a> and the <a href="/privacy/browser">Browser Extension Privacy Policy</a>. To have your account deleted, ask the person who invited you.</span>
    </li>
    <li>
      <span class="spec-key">Self-host status</span>
      <span class="spec-val">The self-host composition is in development with no public release yet. Read the <a href="/self-host">self-host status page</a> for the planned profiles and operator responsibilities.</span>
    </li>
    <li>
      <span class="spec-key">Security disclosure</span>
      <span class="spec-val">Tell the person who invited you, and give no details in public. There is no public address for reports yet.</span>
    </li>
  </ul>
</section>
`,
  });
}
