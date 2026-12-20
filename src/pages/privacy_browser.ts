import { renderPage } from "../layout.ts";

export function buildPrivacyBrowserPage(): string {
  return renderPage({
    path: "privacy/browser/index.html",
    navKey: "legal",
    title: "Normal Browser Privacy Policy | Normal",
    description:
      "Privacy policy and Chrome Web Store permission disclosures for the Normal Browser Chromium Manifest V3 extension.",
    canonicalPath: "/privacy/browser",
    bodyHtml: `
<article class="prose" aria-label="Normal Browser Privacy Policy">
  <div class="eyebrow">
    <span class="tag">Privacy</span>
    <span>Normal Browser Extension (MV3)</span>
  </div>
  <h1>Normal Browser Privacy Policy</h1>
  <p class="meta-line">Effective date: 18 December 2026 &middot; Publisher: Normal (itsnormal.ai) &middot; Contact: support@itsnormal.ai</p>

  <p>
    <strong>Normal Browser</strong> is a Chromium Manifest V3 extension that lets your paired AI agent inspect and drive browser tabs strictly at your direction, and hand control back to you whenever a sign-in, passkey, two-factor prompt, CAPTCHA, or payment is needed.
  </p>

  <h2>1. Single purpose</h2>
  <p>
    The single purpose of Normal Browser is to connect browser tabs you explicitly share or open for an agent to a locally paired protocol-v3 relay (default <code>127.0.0.1:19991</code>) so your agent can perform browser tasks you request.
  </p>

  <h2>2. Data handled by the extension</h2>
  <ul>
    <li><strong>Website content and tab activity (strictly scoped to authorised tabs):</strong> DOM snapshots, screenshots, visible page URLs, click and typing interactions, and observe-only network settlement counts solely inside tabs opened by an agent or tabs you explicitly share by clicking the Normal toolbar icon.</li>
    <li><strong>Optional tab recordings:</strong> Video capture of an active agent tab only when you explicitly request a recording, accompanied by a visible system notification.</li>
    <li><strong>Local extension state:</strong> Tracked agent tab IDs, tab grouping settings, idle cleanup interval, and the local pairing credential kept in Chrome extension storage (<code>chrome.storage</code>).</li>
    <li><strong>Pairing credentials:</strong> Ephemeral ECDH P-256 key exchange and HMAC session tokens established directly with your paired relay.</li>
  </ul>

  <h2>3. Where your data goes</h2>
  <ul>
    <li>Data captured from agent-authorised tabs is sent <strong>exclusively to the relay you explicitly pair</strong> (by default <code>127.0.0.1:19991</code> on your own machine, or a remote relay host you explicitly configure and pair).</li>
    <li>Normal operates <strong>no central relay proxy, no tracking endpoint, and no analytics server</strong> for the Normal Browser extension.</li>
    <li>Normal does not receive, collect, store, rent, or sell your browsing history or page content from the extension.</li>
  </ul>

  <h2>4. Fail-closed safeguards</h2>
  <ul>
    <li><strong>Explicit per-tab consent:</strong> Ordinary tabs remain completely invisible to agents unless you click the Normal toolbar icon on that tab. Clicking the icon again detaches the debugger immediately.</li>
    <li><strong>Fail-closed CDP deny-list:</strong> Cookie reads, storage extraction, <code>Fetch.*</code> interception, <code>Browser.*</code> commands, and cross-target <code>Target.*</code> attachment are blocked at the extension boundary.</li>
    <li><strong>Cross-origin and header redaction:</strong> Cross-origin child frames detach automatically, and <code>Cookie</code> and <code>Authorization</code> headers are redacted from network events.</li>
    <li><strong>No remote code:</strong> All JavaScript and CSS runs from the signed extension package. No remote code is fetched or executed.</li>
  </ul>

  <h2>5. Permissions disclosure</h2>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Permission</th>
          <th>Justification</th>
        </tr>
      </thead>
      <tbody>
        <tr><td><code>debugger</code></td><td>Drives and inspects strictly agent-opened tabs or tabs explicitly shared by the user via the toolbar button (click, type, navigate, screenshot, snapshot).</td></tr>
        <tr><td><code>tabs</code>, <code>tabGroups</code></td><td>Opens, lists, organises, and cleans up idle agent tabs in a collapsible group.</td></tr>
        <tr><td><code>storage</code></td><td>Persists extension preferences, tracked tab metadata, and the local relay pairing credential inside browser storage.</td></tr>
        <tr><td><code>alarms</code></td><td>Maintains relay heartbeat checks, reconnection after wake, and scheduled cleanup of idle agent tabs.</td></tr>
        <tr><td><code>scripting</code></td><td>Injects the closed-shadow-root handoff card only into active agent tabs so you can complete sensitive steps and click Continue.</td></tr>
        <tr><td><code>webNavigation</code></td><td>Detects popups and navigation targets opened from agent tabs so they stay grouped and tracked cleanly.</td></tr>
        <tr><td><code>webRequest</code></td><td>Observe-only request counting after navigation in agent tabs so the agent waits until pages settle. Nothing is blocked, modified, or stored.</td></tr>
        <tr><td><code>notifications</code></td><td>Displays a system notification when an agent requests a handoff during a tab recording where in-page cards are hidden.</td></tr>
        <tr><td><code>&lt;all_urls&gt;</code></td><td>Allows the agent to operate on any website you direct it to visit or any tab you explicitly lend, and to render the handoff card on that origin.</td></tr>
      </tbody>
    </table>
  </div>

  <h2>6. Chrome Web Store User Data Policy and Limited Use</h2>
  <p>
    Use of information received from Chrome APIs adheres strictly to the Chrome Web Store User Data Policy, including the Limited Use requirements. Extension data is never sold, never transferred to third parties outside your paired relay, never used for personalised advertising, and never used for creditworthiness or lending decisions.
  </p>

  <h2>7. Retention and removal</h2>
  <p>
    Local preferences and pairing state stay solely in Chrome extension storage until you clear them in Settings or uninstall Normal Browser. Uninstalling the extension deletes all local extension storage.
  </p>

  <h2>8. Contact</h2>
  <p>
    For the platform-wide policy across Normal Web and Normal Cloud, see the <a href="/privacy">Normal Privacy Policy</a>. For questions, privacy requests, or security reports, email <a href="mailto:support@itsnormal.ai">support@itsnormal.ai</a> or visit <a href="/support">itsnormal.ai/support</a>.
  </p>
</article>
`,
  });
}
