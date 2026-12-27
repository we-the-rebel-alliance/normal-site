import { escapeHtml, renderPage, type SiteConfig } from "../layout.ts";

export function buildHomePage(config: SiteConfig = {}): string {
  const signInButton = config.appUrl
    ? `\n      <a class="btn" href="${escapeHtml(config.appUrl)}" rel="noopener">Sign in</a>`
    : "";

  return renderPage({
    path: "index.html",
    navKey: "home",
    title: "Normal | An assistant with his own Computer",
    description:
      "Say what you need, and Norm works on it on a Computer that is yours alone. Normal is in development and open by invitation.",
    canonicalPath: "/",
    config,
    bodyHtml: `
<section class="hero" aria-label="Introduction">
  <div class="hero-copy">
    <div class="eyebrow">
      <span class="tag">By invitation</span>
      <span>Normal is in development</span>
    </div>
    <h1>An assistant with his own Computer</h1>
    <p class="lead">
      You say what you need. Norm works on it, on a Computer that is yours alone. You can watch, step in, or close the page and come back later.
    </p>
    <div class="actions">
      <a class="btn btn-primary" href="/join">I have an invitation</a>
      <a class="btn" href="/prices">See prices</a>${signInButton}
    </div>
  </div>
  <figure class="hero-norm" aria-label="Norm">
    <img class="norm-img norm-dark" src="/assets/norm-dark-512.png" alt="Norm" width="220" height="220">
    <img class="norm-img norm-light" src="/assets/norm-light-512.png" alt="Norm" width="220" height="220">
  </figure>
</section>

<div class="callout">
  <strong>Have an invitation code?</strong> Enter through the <a href="/join">invitation page</a> with any Google account. There is no open sign-up or email allowlist.
</div>

<section class="sec" aria-label="What Normal does">
  <div class="sec-kicker">What it does</div>
  <h2>What you can hand over</h2>
  <ul class="spec-list">
    <li>
      <span class="spec-key">Files and code</span>
      <span class="spec-val">Norm writes, runs and corrects things on that Computer.</span>
    </li>
    <li>
      <span class="spec-key">Decisions</span>
      <span class="spec-val">One list of what needs your answer, with the reasons beside it.</span>
    </li>
    <li>
      <span class="spec-key">Pages and documents</span>
      <span class="spec-val">Turn work into pages, decks and sheets that you can keep or share.</span>
    </li>
    <li>
      <span class="spec-key">Memory</span>
      <span class="spec-val">Norm remembers what matters to you. You can read it, correct it and make him forget it.</span>
    </li>
    <li>
      <span class="spec-key">Your browser</span>
      <span class="spec-val">Lend Norm a single tab with the <a href="/browser">Normal Browser extension</a>, and take it back whenever you want.</span>
    </li>
    <li>
      <span class="spec-key">External tools</span>
      <span class="spec-val">Connectors for outside apps are in development. They are not connected automatically yet.</span>
    </li>
  </ul>
</section>

<section class="sec" aria-label="State of development">
  <div class="sec-kicker">Where we are</div>
  <h2>What to expect today</h2>
  <p>
    Normal is an early version for a few invited people. Parts of it change or are missing. Please keep nothing in it that has to stay secret or that you cannot afford to lose.
  </p>
  <p>
    Planned subscription prices and monthly allowances are listed on the <a href="/prices">prices page</a>. Paid checkout is not open yet.
  </p>
  <p>
    Running Normal yourself is planned. There is no public release for that yet. The <a href="/self-host">self-host page</a> says what it will need.
  </p>
</section>
`,
  });
}
