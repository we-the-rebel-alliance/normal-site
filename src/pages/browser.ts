import { renderCodeBox, renderPage } from "../layout.ts";

export function buildBrowserPage(): string {
  const unpackedCmd = `mkdir -p normal-browser && cd normal-browser
curl -fsSLO https://github.com/we-the-rebel-alliance/browser-extension/releases/latest/download/normal-browser-unpacked-0.1.2.tar.gz
curl -fsSLO https://github.com/we-the-rebel-alliance/browser-extension/releases/latest/download/SHA256SUMS
sha256sum --ignore-missing --check SHA256SUMS
mkdir -p unpacked && tar -xzf normal-browser-unpacked-0.1.2.tar.gz -C unpacked`;

  return renderPage({
    path: "browser/index.html",
    navKey: "browser",
    title: "Normal Browser Extension | Normal",
    description: "Install the white-labelled Normal Browser Chromium MV3 extension so your Normal agent can use tabs you lend it and hand logins back cleanly.",
    canonicalPath: "/browser",
    bodyHtml: `
<section aria-label="Normal Browser extension">
  <div class="eyebrow">
    <span class="tag">Normal Browser</span>
    <span>Chromium Manifest V3 &middot; Protocol v3 &middot; Port 19991</span>
  </div>
  <h1>Your browser, under your hand</h1>
  <p class="lead">
    Normal Browser lets your paired Normal agent open tabs, inspect pages, and take screenshots while keeping logins, 2FA, passkeys, and payments under your direct control.
  </p>
  <div class="actions">
    <a class="btn btn-primary" href="#install">Install Normal Browser</a>
    <a class="btn" href="/privacy/browser">Privacy Policy</a>
    <a class="btn" href="/support">Support</a>
  </div>
</section>

<section class="sec" aria-label="Security design">
  <div class="sec-kicker">Safety model</div>
  <h2>Isolated by default, explicit at every step</h2>
  <ul class="spec-list">
    <li>
      <span class="spec-key">Explicit tab consent</span>
      <span class="spec-val">Agents can only access tabs they opened themselves or tabs where you click the Normal toolbar icon. Click the icon again to revoke access immediately.</span>
    </li>
    <li>
      <span class="spec-key">ECDH P-256 pairing</span>
      <span class="spec-val">Every browser pairs with its local relay on <code>127.0.0.1:19991</code> using an ephemeral ECDH P-256 key exchange and HMAC-authenticated sessions.</span>
    </li>
    <li>
      <span class="spec-key">Fail-closed CDP deny-list</span>
      <span class="spec-val">Cookie reads, storage dumps, <code>Fetch.*</code> interception, <code>Browser.*</code> commands, and cross-target <code>Target.*</code> calls are blocked at the extension boundary, and cross-origin child frames detach automatically.</span>
    </li>
    <li>
      <span class="spec-key">Human handoff card</span>
      <span class="spec-val">When a page needs sign-in, 2FA, a passkey, a CAPTCHA, or payment confirmation, Normal pauses and shows an isolated top-layer handoff card until you click Continue.</span>
    </li>
    <li>
      <span class="spec-key">Zero extension telemetry</span>
      <span class="spec-val">Normal operates no external relay proxy or analytics collector for the extension. Traffic stays strictly between Chrome and your paired relay.</span>
    </li>
  </ul>
</section>

<section class="sec" id="install" aria-label="Installation">
  <div class="sec-kicker">Install</div>
  <h2>Chrome Web Store and unpacked setup</h2>
  <div class="callout">
    <strong>Hosted staging browser:</strong> Inside Normal Web on Normal Cloud, Normal Browser is already pre-installed in your isolated cloud browser. No local installation is needed unless you want to lend your own local Chrome tabs through Normal Desktop.
  </div>
  <p>
    <strong>Chrome Web Store:</strong> The signed <strong>Normal Browser</strong> listing is packaged for Chrome Web Store distribution (unlisted preview for early testers, then public).
  </p>
  <p>
    <strong>Load unpacked today (Chrome, Brave, Edge, Arc 125+):</strong> Download the verified unpacked release archive and load it in Developer Mode. Its manifest carries the pinned Normal public key, so Chromium assigns the allowlisted extension ID <code>nlcijaokigjjfdofpodlpjfbkhhdkelm</code> automatically.
  </p>
  ${renderCodeBox("install-unpacked", "Download and verify unpacked bundle", unpackedCmd)}
  <ol>
    <li>Open <code>chrome://extensions</code> in Chrome, Brave, Edge, or Arc.</li>
    <li>Enable <strong>Developer mode</strong> in the top-right corner.</li>
    <li>Click <strong>Load unpacked</strong> and select the <code>normal-browser/unpacked</code> folder.</li>
    <li>Pin <strong>Normal Browser</strong> to your toolbar and pair it with Normal Desktop on port <code>19991</code>.</li>
  </ol>
</section>

<section class="sec" aria-label="Permissions">
  <div class="sec-kicker">Transparency</div>
  <h2>Permissions at a glance</h2>
  <p>
    Every permission requested in <code>manifest.json</code> is enforced against the checked-in permission contract. Read the full <a href="/privacy/browser">Normal Browser Privacy Policy</a> for the complete Chrome Web Store disclosure.
  </p>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Permission</th>
          <th>Why Normal Browser requests it</th>
        </tr>
      </thead>
      <tbody>
        <tr><td><code>debugger</code></td><td>Drive and inspect only agent-opened tabs or tabs you explicitly grant via the toolbar button.</td></tr>
        <tr><td><code>tabs</code>, <code>tabGroups</code></td><td>Open, list, group, and clean up idle agent tabs in a collapsible group.</td></tr>
        <tr><td><code>storage</code></td><td>Save local preferences, tracked agent tab state, and the local pairing credential.</td></tr>
        <tr><td><code>alarms</code></td><td>Keep the local relay connection healthy and close idle agent tabs on schedule.</td></tr>
        <tr><td><code>scripting</code></td><td>Display the isolated closed-shadow-root handoff card in active agent tabs.</td></tr>
        <tr><td><code>webNavigation</code></td><td>Keep popups and new navigation targets spawned by agent tabs grouped and tracked.</td></tr>
        <tr><td><code>webRequest</code></td><td>Observe-only request counting during page settle windows. Nothing is modified, blocked, or stored.</td></tr>
        <tr><td><code>notifications</code></td><td>Notify you when an agent requests a handoff during a tab recording.</td></tr>
        <tr><td><code>&lt;all_urls&gt;</code></td><td>Allow agents to work on whichever website you direct them to open or share.</td></tr>
      </tbody>
    </table>
  </div>
</section>
`,
  });
}
