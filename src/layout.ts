export interface PageMeta {
  readonly path: string;
  readonly navKey: "home" | "download" | "browser" | "support" | "legal" | "none";
  readonly title: string;
  readonly description: string;
  readonly canonicalPath: string;
  readonly bodyHtml: string;
}

const NAV_ITEMS: ReadonlyArray<{
  readonly key: string;
  readonly num: string;
  readonly label: string;
  readonly href: string;
  readonly external?: boolean;
}> = [
  { key: "home", num: "01", label: "Normal", href: "/" },
  { key: "download", num: "02", label: "Download", href: "/download" },
  { key: "browser", num: "03", label: "Browser", href: "/browser" },
  { key: "support", num: "04", label: "Support", href: "/support" },
  { key: "docs", num: "05", label: "Docs", href: "https://docs.itsnormal.ai/", external: true },
  { key: "console", num: "06", label: "Console", href: "https://console.itsnormal.ai/", external: true },
];

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function renderCodeBox(id: string, label: string, code: string): string {
  return `<div class="code-box">
  <div class="code-head">
    <span>${escapeHtml(label)}</span>
    <button type="button" class="copy-btn" data-copy-target="${escapeHtml(id)}">Copy</button>
  </div>
  <pre><code id="${escapeHtml(id)}">${escapeHtml(code)}</code></pre>
</div>`;
}

function renderNavList(activeKey: string): string {
  const items = NAV_ITEMS.map((item) => {
    const current = item.key === activeKey ? ' aria-current="page"' : "";
    const target = item.external ? ' target="_blank" rel="noopener"' : "";
    const extMark = item.external ? '<span class="ext-mark" aria-hidden="true">&#8599;</span>' : "";
    return `<li><a href="${item.href}"${current}${target}><span class="nav-idx" aria-hidden="true">[${item.num}]</span><span>${item.label}</span>${extMark}</a></li>`;
  }).join("\n            ");
  return `<ul>\n            ${items}\n          </ul>`;
}

export function renderPage(meta: PageMeta): string {
  const canonicalUrl = `https://itsnormal.ai${meta.canonicalPath}`;
  const navHtml = renderNavList(meta.navKey);
  return `<!doctype html>
<html lang="en" data-theme="system">
<!--
  NORMAL · https://itsnormal.ai

  FOR PEOPLE
  - Home             /
  - App              https://app.itsnormal.ai/
  - Download         /download
  - Normal Browser   /browser
  - Console          https://console.itsnormal.ai/
  - Docs             https://docs.itsnormal.ai/
  - Status           https://status.itsnormal.ai/
  - Support          /support
  - Privacy          /privacy
  - Browser Privacy  /privacy/browser
  - Terms            /terms

  FOR AGENTS
  - Index            /llms.txt
  - Markdown         /index.md
  - Sitemap          /sitemap.xml
  - Security         /.well-known/security.txt
-->
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${escapeHtml(meta.title)}</title>
  <meta name="description" content="${escapeHtml(meta.description)}">
  <link rel="canonical" href="${canonicalUrl}">
  <meta name="color-scheme" content="dark light">
  <meta name="theme-color" content="#09090c" media="(prefers-color-scheme: dark)">
  <meta name="theme-color" content="#f2f3f7" media="(prefers-color-scheme: light)">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Normal">
  <meta property="og:title" content="${escapeHtml(meta.title)}">
  <meta property="og:description" content="${escapeHtml(meta.description)}">
  <meta property="og:url" content="${canonicalUrl}">
  <link rel="icon" type="image/png" sizes="180x180" href="/assets/favicon.png">
  <link rel="icon" type="image/svg+xml" sizes="any" href="/assets/favicon.svg">
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/favicon.png">
  <link rel="manifest" href="/site.webmanifest">
  <link rel="alternate" type="text/markdown" href="/index.md">
  <link rel="describedby" type="text/plain" href="https://itsnormal.ai/llms.txt">
  <link rel="preload" href="/assets/fonts/InterVariable-Latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/assets/fonts/OpenMono-Regular-Latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/assets/site.css">
  <script>(function(){try{var t=localStorage.getItem("normal-site-theme");if(t==="dark"||t==="light"||t==="system"){document.documentElement.dataset.theme=t;}}catch(e){}})();</script>
</head>
<body>
  <a class="skip-link" href="#content">Skip to content</a>

  <header class="topbar">
    <a class="brand-lockup" href="/" aria-label="Normal Home">
      <img class="brand-orb" src="/assets/favicon.svg" alt="" width="22" height="22">
      <span>normal</span>
    </a>
    <div class="topbar-right">
      <a class="btn btn-primary" href="https://app.itsnormal.ai/" style="height:32px;padding:0 12px;font-size:12.5px;">Open Normal</a>
      <button type="button" class="menu-btn" data-menu-toggle aria-expanded="false" aria-controls="mobile-drawer" aria-label="Toggle navigation">
        <span></span>
        <span></span>
      </button>
    </div>
  </header>

  <div class="drawer" id="mobile-drawer" data-drawer data-open="false">
    <nav class="rail-nav" aria-label="Mobile navigation">
      ${navHtml}
    </nav>
    <div class="rail-foot" style="margin-top:24px;">
      <button type="button" class="theme-btn" data-theme-toggle>
        <span>Theme</span>
        <span data-theme-label>System</span>
      </button>
      <a class="status-link" href="https://status.itsnormal.ai/" target="_blank" rel="noopener">
        <span class="status-dot" aria-hidden="true"></span>
        <span>System status</span>
      </a>
    </div>
  </div>

  <div class="frame">
    <aside class="sidebar">
      <a class="brand-lockup" href="/" aria-label="Normal Home">
        <img class="brand-orb" src="/assets/favicon.svg" alt="" width="22" height="22">
        <span>normal</span>
      </a>
      <nav class="rail-nav" aria-label="Primary">
        ${navHtml}
      </nav>
      <div class="rail-foot">
        <button type="button" class="theme-btn" data-theme-toggle>
          <span>Theme</span>
          <span data-theme-label>System</span>
        </button>
        <a class="status-link" href="https://status.itsnormal.ai/" target="_blank" rel="noopener">
          <span class="status-dot" aria-hidden="true"></span>
          <span>System status</span>
        </a>
      </div>
    </aside>

    <main class="content" id="content" tabindex="-1">
      <div class="page">
        ${meta.bodyHtml}

        <footer class="site-footer">
          <div class="footer-grid">
            <div class="footer-col">
              <h4>Product</h4>
              <ul>
                <li><a href="https://app.itsnormal.ai/">Normal Web</a></li>
                <li><a href="/download">Desktop and Downloads</a></li>
                <li><a href="/browser">Normal Browser Extension</a></li>
                <li><a href="https://console.itsnormal.ai/">Console</a></li>
              </ul>
            </div>
            <div class="footer-col">
              <h4>Resources</h4>
              <ul>
                <li><a href="https://docs.itsnormal.ai/">Documentation</a></li>
                <li><a href="https://status.itsnormal.ai/">System Status</a></li>
                <li><a href="/support">Support and Security</a></li>
                <li><a href="/llms.txt">llms.txt</a></li>
              </ul>
            </div>
            <div class="footer-col">
              <h4>Legal</h4>
              <ul>
                <li><a href="/privacy">Privacy Policy</a></li>
                <li><a href="/privacy/browser">Browser Extension Privacy</a></li>
                <li><a href="/terms">Terms of Service</a></li>
                <li><a href="/.well-known/security.txt">security.txt</a></li>
              </ul>
            </div>
          </div>
          <div class="footer-bottom">
            <span>&copy; 2026 Normal. All rights reserved.</span>
            <span><a href="/index.md">View as Markdown</a> &middot; <a href="mailto:support@itsnormal.ai">support@itsnormal.ai</a></span>
          </div>
        </footer>
      </div>
    </main>
  </div>

  <script src="/assets/site.js" defer></script>
</body>
</html>
`;
}
