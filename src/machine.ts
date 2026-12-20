export function buildMachineFiles(): Record<string, string> {
  const routes = ["/", "/download", "/browser", "/self-host", "/privacy", "/privacy/browser", "/terms", "/support"];
  const sitemapUrls = routes
    .map((r) => `  <url><loc>https://itsnormal.ai${r}</loc></url>`)
    .join("\n");

  return {
    "robots.txt": `User-agent: *
Allow: /
Sitemap: https://itsnormal.ai/sitemap.xml
`,
    "sitemap.xml": `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls}
</urlset>
`,
    "llms.txt": `# Normal (itsnormal.ai)

> Normal is the personal AI workspace for web, desktop, and your browser. Normal Cloud is available today. The self-host composition is in development with no public release yet.

## Pages
- https://itsnormal.ai/ : Product overview
- https://itsnormal.ai/download : Web, Desktop, Console, and Browser builds
- https://itsnormal.ai/browser : Normal Browser Chromium MV3 extension guide
- https://itsnormal.ai/self-host : Self-host status, profiles and operator responsibilities
- https://itsnormal.ai/privacy : Normal platform privacy policy
- https://itsnormal.ai/privacy/browser : Normal Browser extension privacy policy and Chrome Web Store permission disclosures
- https://itsnormal.ai/terms : Terms of Service
- https://itsnormal.ai/support : Support and security disclosure

## Surfaces
- https://app.itsnormal.ai/ : Normal Web application
- https://console.itsnormal.ai/ : Normal Console
- https://status.itsnormal.ai/ : Live system status

<!-- product-guides-link -->
`,
    "index.md": `# Normal

The personal AI workspace for web, desktop, and your browser.

Normal Cloud is available today. The self-host composition is in development with no public release yet.

- Web app: https://app.itsnormal.ai/
- Console: https://console.itsnormal.ai/
- Downloads: https://itsnormal.ai/download
- Normal Browser extension: https://itsnormal.ai/browser
- Self-host status: https://itsnormal.ai/self-host
- Browser extension privacy policy: https://itsnormal.ai/privacy/browser
- Privacy policy: https://itsnormal.ai/privacy
- Terms of service: https://itsnormal.ai/terms
- Support: https://itsnormal.ai/support (support@itsnormal.ai)
- System status: https://status.itsnormal.ai/

<!-- product-guides-link -->
`,
    ".well-known/security.txt": `Contact: mailto:security@itsnormal.ai
Contact: https://itsnormal.ai/support
Preferred-Languages: en
Canonical: https://itsnormal.ai/.well-known/security.txt
Expires: 2027-12-31T23:59:59.000Z
`,
    "site.webmanifest": JSON.stringify(
      {
        name: "Normal",
        short_name: "Normal",
        start_url: "/",
        display: "standalone",
        background_color: "#09090c",
        theme_color: "#09090c",
        icons: [{ src: "/assets/favicon.svg", sizes: "any", type: "image/svg+xml" }],
      },
      null,
      2,
    ) + "\n",
    "browse/install": `#!/usr/bin/env bash
set -euo pipefail
echo "Normal Browser setup guide: https://itsnormal.ai/browser"
echo "Install Normal Desktop or pair your local protocol-v3 relay on 127.0.0.1:19991."
`,
    "browse/install.ps1": `Write-Host "Normal Browser setup guide: https://itsnormal.ai/browser"
Write-Host "Install Normal Desktop or pair your local protocol-v3 relay on 127.0.0.1:19991."
`,
  };
}
