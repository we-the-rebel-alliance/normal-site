import { escapeHtml, renderPage, type SiteConfig } from "../layout.ts";

export function buildJoinPage(config: SiteConfig = {}): string {
  const appUrlAttr = config.appUrl ? ` data-app-url="${escapeHtml(config.appUrl)}"` : "";
  const signInBlock = config.appUrl
    ? `<div class="actions">
    <a class="btn btn-primary" href="${escapeHtml(config.appUrl)}" rel="noopener">Sign in</a>
    <a class="btn" href="/prices">See prices</a>
  </div>`
    : `<div class="callout">
    <strong>Already have an account?</strong> Open the app address from your invitation message. This public build does not hardcode a sign-in address.
  </div>`;

  return renderPage({
    path: "join/index.html",
    navKey: "join",
    title: "Invitation | Normal",
    description:
      "How to enter Normal with an invitation code and any Google account. There is no open sign-up or email allowlist.",
    canonicalPath: "/join",
    config,
    bodyHtml: `
<section aria-label="Invitation">
  <div class="eyebrow">
    <span class="tag">By invitation</span>
    <span>Code required</span>
  </div>
  <h1>Enter with an invitation code</h1>
  <p class="lead">
    Normal is open by invitation. You enter with a single-use invitation code and any Google account. There is no list of allowed email addresses and no open sign-up yet.
  </p>
  ${signInBlock}
</section>

<section class="sec" aria-label="Use an invitation code">
  <div class="sec-kicker">Your code</div>
  <h2>Open your invitation</h2>
  <p>
    If someone sent you a full link containing <code>#code=...</code>, open that link directly in your browser. If you were given only the code, paste it below to prepare your invitation link locally in this browser.
  </p>
  <form class="invite-form" data-invite-form${appUrlAttr} action="#invite-result">
    <label for="invite-code">Invitation code</label>
    <div class="invite-row">
      <input id="invite-code" data-invite-input type="text" autocomplete="off" spellcheck="false" placeholder="Paste your code">
      <button type="submit" class="btn btn-primary">Prepare link</button>
    </div>
    <p class="form-hint">
      This page is static. Your code stays inside your browser fragment (<code>#code=</code>) and is never sent by this site.
    </p>
    <noscript>
      <p class="form-hint">
        JavaScript is off, so this form will not prepare a link automatically. Add <code>#code=</code> followed by your code to the app address from your invitation message.
      </p>
    </noscript>
    <div class="callout" id="invite-result" data-invite-result hidden></div>
  </form>
</section>

<section class="sec" aria-label="What happens next">
  <div class="sec-kicker">What to expect</div>
  <h2>Before you begin</h2>
  <ul class="spec-list">
    <li>
      <span class="spec-key">Any Google account</span>
      <span class="spec-val">Your code chooses your access, not your email address.</span>
    </li>
    <li>
      <span class="spec-key">One use</span>
      <span class="spec-val">Most invitation codes work once. If yours fails, ask the person who invited you for a new one.</span>
    </li>
    <li>
      <span class="spec-key">No waiting list</span>
      <span class="spec-val">There is no public waiting list form yet. Check back or speak with the person who invited you.</span>
    </li>
    <li>
      <span class="spec-key">Need help?</span>
      <span class="spec-val">Visit the <a href="/support">support page</a> for troubleshooting and current contact status.</span>
    </li>
  </ul>
</section>
`,
  });
}
