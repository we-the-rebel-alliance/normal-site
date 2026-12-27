import { renderPage } from "../layout.ts";

export function buildDownloadPage(): string {
  return renderPage({
    path: "download/index.html",
    navKey: "download",
    title: "Download | Normal",
    description: "Normal runs in your browser. There is no desktop app to download yet. The Normal Browser extension is available.",
    canonicalPath: "/download",
    bodyHtml: `
<section aria-label="Download Normal">
  <div class="eyebrow">
    <span class="tag">Download</span>
    <span>What there is today</span>
  </div>
  <h1>Get Normal</h1>
  <p class="lead">
    Normal runs in your browser, so you need no app. Open the link in your invitation. There is no open sign-up yet.
  </p>
</section>

<section class="sec" aria-label="Desktop app">
  <div class="sec-kicker">Desktop</div>
  <h2>No desktop app to download yet</h2>
  <p>
    An app for Macs with an Apple chip comes first. Versions for Windows and Linux have no date.
  </p>
</section>

<section class="sec" aria-label="Browser extension">
  <div class="sec-kicker">Extension</div>
  <h2>Normal Browser</h2>
  <p>
    The extension lends single tabs of Chrome, Brave, Edge or Arc to an agent. Its release comes with checksums, and the guide shows how to check them.
  </p>
  <div class="actions">
    <a class="btn btn-primary" href="/browser">Extension guide</a>
    <a class="btn" href="/self-host">Self-host status</a>
  </div>
</section>
`,
  });
}
