import { renderPage } from "../layout.ts";

const WEB_SVG = `<svg viewBox="0 0 280 112" width="280" height="112" fill="none" aria-hidden="true">
  <rect x="20" y="14" width="240" height="84" rx="6" stroke="currentColor" stroke-opacity="0.22"/>
  <line x1="20" y1="30" x2="260" y2="30" stroke="currentColor" stroke-opacity="0.16"/>
  <circle cx="32" cy="22" r="2.5" fill="currentColor" fill-opacity="0.35"/>
  <circle cx="41" cy="22" r="2.5" fill="currentColor" fill-opacity="0.25"/>
  <circle cx="50" cy="22" r="2.5" fill="currentColor" fill-opacity="0.18"/>
  <line x1="76" y1="30" x2="76" y2="98" stroke="currentColor" stroke-opacity="0.14"/>
  <rect x="30" y="40" width="36" height="5" rx="2" fill="currentColor" fill-opacity="0.28"/>
  <rect x="30" y="51" width="28" height="4" rx="2" fill="currentColor" fill-opacity="0.14"/>
  <rect x="30" y="60" width="32" height="4" rx="2" fill="currentColor" fill-opacity="0.14"/>
  <rect x="90" y="40" width="96" height="6" rx="2" fill="#a78bfa" fill-opacity="0.72"/>
  <rect x="90" y="52" width="144" height="5" rx="2" fill="currentColor" fill-opacity="0.22"/>
  <rect x="90" y="62" width="118" height="5" rx="2" fill="currentColor" fill-opacity="0.14"/>
  <rect x="90" y="76" width="154" height="14" rx="4" stroke="currentColor" stroke-opacity="0.24"/>
</svg>`;

const DESKTOP_SVG = `<svg viewBox="0 0 280 112" width="280" height="112" fill="none" aria-hidden="true">
  <rect x="24" y="14" width="232" height="76" rx="6" stroke="currentColor" stroke-opacity="0.24"/>
  <line x1="112" y1="90" x2="168" y2="90" stroke="currentColor" stroke-opacity="0.32" stroke-width="2"/>
  <line x1="94" y1="98" x2="186" y2="98" stroke="currentColor" stroke-opacity="0.22" stroke-width="2"/>
  <rect x="36" y="26" width="66" height="52" rx="4" stroke="currentColor" stroke-opacity="0.16"/>
  <rect x="112" y="26" width="132" height="52" rx="4" stroke="currentColor" stroke-opacity="0.2"/>
  <circle cx="69" cy="48" r="10" fill="#a78bfa" fill-opacity="0.35" stroke="#a78bfa" stroke-opacity="0.8"/>
  <rect x="124" y="38" width="74" height="5" rx="2" fill="currentColor" fill-opacity="0.3"/>
  <rect x="124" y="49" width="102" height="4" rx="2" fill="currentColor" fill-opacity="0.16"/>
  <rect x="124" y="59" width="84" height="4" rx="2" fill="currentColor" fill-opacity="0.14"/>
</svg>`;

const BROWSER_SVG = `<svg viewBox="0 0 280 112" width="280" height="112" fill="none" aria-hidden="true">
  <rect x="20" y="14" width="240" height="84" rx="6" stroke="currentColor" stroke-opacity="0.22"/>
  <line x1="20" y1="34" x2="260" y2="34" stroke="currentColor" stroke-opacity="0.16"/>
  <rect x="30" y="20" width="54" height="10" rx="3" fill="#a78bfa" fill-opacity="0.26" stroke="#a78bfa" stroke-opacity="0.7"/>
  <rect x="90" y="20" width="44" height="10" rx="3" stroke="currentColor" stroke-opacity="0.18"/>
  <circle cx="242" cy="25" r="5" fill="#a78bfa" fill-opacity="0.85"/>
  <rect x="148" y="46" width="98" height="40" rx="5" fill="currentColor" fill-opacity="0.06" stroke="#a78bfa" stroke-opacity="0.65"/>
  <rect x="158" y="55" width="46" height="4" rx="2" fill="currentColor" fill-opacity="0.45"/>
  <rect x="158" y="64" width="74" height="3.5" rx="1.5" fill="currentColor" fill-opacity="0.2"/>
  <rect x="198" y="73" width="38" height="8" rx="3" fill="currentColor" fill-opacity="0.72"/>
  <rect x="34" y="48" width="94" height="6" rx="2" fill="currentColor" fill-opacity="0.18"/>
  <rect x="34" y="60" width="76" height="5" rx="2" fill="currentColor" fill-opacity="0.12"/>
  <rect x="34" y="71" width="84" height="5" rx="2" fill="currentColor" fill-opacity="0.12"/>
</svg>`;

const CONSOLE_SVG = `<svg viewBox="0 0 280 112" width="280" height="112" fill="none" aria-hidden="true">
  <rect x="20" y="14" width="240" height="84" rx="6" stroke="currentColor" stroke-opacity="0.22"/>
  <rect x="32" y="26" width="66" height="26" rx="4" stroke="currentColor" stroke-opacity="0.2"/>
  <rect x="107" y="26" width="66" height="26" rx="4" stroke="currentColor" stroke-opacity="0.2"/>
  <rect x="182" y="26" width="66" height="26" rx="4" stroke="currentColor" stroke-opacity="0.2"/>
  <rect x="40" y="36" width="28" height="6" rx="2" fill="#a78bfa" fill-opacity="0.8"/>
  <rect x="115" y="36" width="34" height="6" rx="2" fill="currentColor" fill-opacity="0.35"/>
  <rect x="190" y="36" width="24" height="6" rx="2" fill="#4ade80" fill-opacity="0.7"/>
  <polyline points="34,82 74,74 114,78 154,65 194,69 244,58" stroke="#a78bfa" stroke-width="1.6" stroke-opacity="0.85"/>
  <line x1="34" y1="86" x2="246" y2="86" stroke="currentColor" stroke-opacity="0.14"/>
</svg>`;

export function buildHomePage(): string {
  return renderPage({
    path: "index.html",
    navKey: "home",
    title: "Normal | The personal AI workspace",
    description:
      "Normal brings personal AI agents, decisions, durable memory, live artifacts, voice, encrypted messaging, and browser control into one fast workspace.",
    canonicalPath: "/",
    bodyHtml: `
<section aria-label="Introduction">
  <div class="eyebrow">
    <span class="tag">Normal</span>
    <span>Personal AI workspace for web, desktop, and your browser</span>
  </div>
  <h1>The personal AI workspace</h1>
  <p class="lead">
    Work with agents across chat, decisions, documents, voice, encrypted messaging, and your real browser. Normal Cloud is available today, and a self-host composition is in development.
  </p>
  <div class="actions">
    <a class="btn btn-primary" href="https://app.itsnormal.ai/">Open Normal</a>
    <a class="btn" href="/download">Download</a>
    <a class="btn" href="/browser">Normal Browser</a>
    <a class="btn" href="/self-host">Self-host</a>
  </div>
</section>

<section class="sec" aria-label="Products">
  <div class="sec-kicker">Products</div>
  <h2>One workspace, four surfaces</h2>
  <div class="grid-4">
    <a class="card card-link" href="https://app.itsnormal.ai/">
      <div class="card-diagram">${WEB_SVG}</div>
      <h3>Web</h3>
      <p>Fast Rune WebGPU workspace in your browser with managed cloud compute, live artifacts, and decisions.</p>
      <div class="card-foot"><span>app.itsnormal.ai</span><span>&#8599;</span></div>
    </a>
    <a class="card card-link" href="/download">
      <div class="card-diagram">${DESKTOP_SVG}</div>
      <h3>Desktop</h3>
      <p>Native desktop client for macOS, Linux, and Windows with local tools, microphone capture, and browser lending.</p>
      <div class="card-foot"><span>All builds</span><span>&#8594;</span></div>
    </a>
    <a class="card card-link" href="/browser">
      <div class="card-diagram">${BROWSER_SVG}</div>
      <h3>Normal Browser</h3>
      <p>Chromium MV3 extension with ECDH pairing, fail-closed tab isolation, and human handoff cards for logins and payments.</p>
      <div class="card-foot"><span>Chrome extension</span><span>&#8594;</span></div>
    </a>
    <a class="card card-link" href="https://console.itsnormal.ai/">
      <div class="card-diagram">${CONSOLE_SVG}</div>
      <h3>Console</h3>
      <p>Manage models, usage, organisation connectors, memory spaces, hosts, and policy across your deployment.</p>
      <div class="card-foot"><span>console.itsnormal.ai</span><span>&#8599;</span></div>
    </a>
  </div>
</section>

<section class="sec" aria-label="Capabilities">
  <div class="sec-kicker">What is Normal</div>
  <h2>Built for real work, kept under your control</h2>
  <ul class="spec-list">
    <li>
      <span class="spec-key">Agents and plugins</span>
      <span class="spec-val">Run multi-session agents on isolated compute with a selection of plugins across mail, calendar, code, docs, CRM, and data tools.</span>
    </li>
    <li>
      <span class="spec-key">Decisions</span>
      <span class="spec-val">A ranked attention queue that pulls read-only evidence across connected tools and pauses for your explicit confirmation before acting.</span>
    </li>
    <li>
      <span class="spec-key">Artifacts</span>
      <span class="spec-val">Turn agent work into live interactive pages, decks, sheets, and shared folders with deterministic workspace sync.</span>
    </li>
    <li>
      <span class="spec-key">Memory</span>
      <span class="spec-val">Durable personal and team memory, topic pages, and commitments with full history and explicit forget controls.</span>
    </li>
    <li>
      <span class="spec-key">Voice and meetings</span>
      <span class="spec-val">Dictate text, listen to spoken replies and capture meetings with a configured speech provider.</span>
    </li>
    <li>
      <span class="spec-key">Encrypted messaging</span>
      <span class="spec-val">End-to-end encrypted direct threads, huddles, and shared team channels with client-held keys.</span>
    </li>
    <li>
      <span class="spec-key">Your browser</span>
      <span class="spec-val">Lend individual tabs to an agent through Normal Browser, with automatic handoff back to you for logins, 2FA, passkeys, and checkout.</span>
    </li>
    <li>
      <span class="spec-key">Cloud or self-hosted</span>
      <span class="spec-val">Normal Cloud is available today. The self-host composition is in development with no public release yet.</span>
    </li>
  </ul>
</section>

<section class="sec" aria-label="Browser extension">
  <div class="sec-kicker">Normal Browser</div>
  <h2>Your browser, under your hand</h2>
  <p>
    The Normal Browser extension pairs directly with your local or hosted Normal agent over ECDH P-256 on port <code>19991</code>. Agents cannot touch ordinary tabs unless you click the Normal toolbar icon, and a fail-closed debugger policy blocks cookie and storage extraction.
  </p>
  <div class="actions">
    <a class="btn" href="/browser">Install Normal Browser</a>
    <a class="btn" href="/privacy/browser">Browser Privacy Policy</a>
  </div>
</section>

<section class="sec" aria-label="Get started">
  <div class="sec-kicker">Get started</div>
  <h2>Open Normal in seconds</h2>
  <p>
    Sign in on the web to launch your isolated workspace, open Console to manage models and organisation connectors, or review the self-host status page.
  </p>
  <div class="actions">
    <a class="btn btn-primary" href="https://app.itsnormal.ai/">Open Normal</a>
    <a class="btn" href="https://console.itsnormal.ai/">Open Console</a>
    <a class="btn" href="/self-host">Self-host status</a>
  </div>
</section>
`,
  });
}
