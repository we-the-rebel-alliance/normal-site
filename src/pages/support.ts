import { renderPage } from "../layout.ts";

export function buildSupportPage(): string {
  return renderPage({
    path: "support/index.html",
    navKey: "support",
    title: "Support and Security | Normal",
    description: "Get help with Normal Web, Normal Desktop, Normal Console, and the Normal Browser Chrome extension, or report a security issue.",
    canonicalPath: "/support",
    bodyHtml: `
<section aria-label="Support">
  <div class="eyebrow">
    <span class="tag">Support</span>
    <span>Help, troubleshooting, and security</span>
  </div>
  <h1>Support</h1>
  <p class="lead">
    Reach the Normal engineering team directly, check live platform status, or review setup notes for Normal Web, Desktop, and the Normal Browser extension.
  </p>
  <div class="actions">
    <a class="btn btn-primary" href="mailto:support@itsnormal.ai">Email support@itsnormal.ai</a>
    <a class="btn" href="https://status.itsnormal.ai/" target="_blank" rel="noopener">System Status &#8599;</a>
    <a class="btn" href="/self-host">Self-host status</a>
  </div>
</section>

<section class="sec" aria-label="Common questions">
  <div class="sec-kicker">Troubleshooting</div>
  <h2>Quick checks</h2>
  <ul class="spec-list">
    <li>
      <span class="spec-key">Normal Browser not pairing</span>
      <span class="spec-val">Confirm Normal Desktop or your local relay is listening on <code>127.0.0.1:19991</code>, open the Normal Browser settings page, and check that the extension ID matches the allowlisted origin.</span>
    </li>
    <li>
      <span class="spec-key">Revoking a shared tab</span>
      <span class="spec-val">Click the Normal Browser toolbar icon on any active tab to detach the debugger immediately and remove agent access.</span>
    </li>
    <li>
      <span class="spec-key">Privacy and data deletion</span>
      <span class="spec-val">Review the <a href="/privacy">Privacy Policy</a> and <a href="/privacy/browser">Browser Extension Privacy Policy</a>, or email <a href="mailto:support@itsnormal.ai">support@itsnormal.ai</a> to request account export or deletion.</span>
    </li>
    <li>
      <span class="spec-key">Self-host status</span>
      <span class="spec-val">Normal Cloud is available today. The self-host composition is in development with no public release yet. Read the <a href="/self-host">self-host status page</a> for the planned profiles and operator responsibilities.</span>
    </li>
    <li>
      <span class="spec-key">Security disclosure</span>
      <span class="spec-val">Report vulnerabilities privately to <a href="mailto:security@itsnormal.ai">security@itsnormal.ai</a>. Our canonical disclosure metadata is published at <a href="/.well-known/security.txt">/.well-known/security.txt</a>.</span>
    </li>
  </ul>
</section>
`,
  });
}
