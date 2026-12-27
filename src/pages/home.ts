import { renderPage } from "../layout.ts";

export function buildHomePage(): string {
  return renderPage({
    path: "index.html",
    navKey: "home",
    title: "Normal | An assistant with a Computer of its own",
    description:
      "Say what you need, and Norm works on it on a Computer that is yours alone. Normal is in development and open by invitation.",
    canonicalPath: "/",
    bodyHtml: `
<section aria-label="Introduction">
  <div class="eyebrow">
    <span class="tag">By invitation</span>
    <span>Normal is in development</span>
  </div>
  <h1>An assistant with a Computer of its own</h1>
  <p class="lead">
    You say what you need. Norm works on it, on a Computer that is yours alone. You can watch, step in, or close the page and come back later.
  </p>
  <div class="callout">
    <strong>Have an invitation?</strong> Open the link in it with your ordinary browser. There is no open sign-up yet.
  </div>
</section>

<section class="sec" aria-label="What Normal does">
  <div class="sec-kicker">What it does</div>
  <h2>What you can hand over</h2>
  <ul class="spec-list">
    <li>
      <span class="spec-key">Files and code</span>
      <span class="spec-val">Norm writes, runs and corrects things on his own Computer and not on yours.</span>
    </li>
    <li>
      <span class="spec-key">Your tools</span>
      <span class="spec-val">Connect mail, calendar, code, documents and others one by one with plugins. You can disconnect each of them again.</span>
    </li>
    <li>
      <span class="spec-key">Decisions</span>
      <span class="spec-val">One list of what needs your answer, with the reasons beside it.</span>
    </li>
    <li>
      <span class="spec-key">Pages and documents</span>
      <span class="spec-val">Turn work into pages, decks and sheets that you can share.</span>
    </li>
    <li>
      <span class="spec-key">Memory</span>
      <span class="spec-val">Norm remembers what matters to you. You can read it, correct it and make him forget it.</span>
    </li>
    <li>
      <span class="spec-key">Your browser</span>
      <span class="spec-val">Lend Norm a single tab with the <a href="/browser">Normal Browser extension</a>, and take it back with one click.</span>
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
    Running Normal yourself is planned. There is no public release for that yet. The <a href="/self-host">self-host page</a> says what it will need.
  </p>
</section>
`,
  });
}
