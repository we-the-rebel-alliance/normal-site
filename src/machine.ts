export function buildMachineFiles(): Record<string, string> {
  const routes = [
    "/",
    "/prices",
    "/join",
    "/download",
    "/browser",
    "/self-host",
    "/connect",
    "/connect/google-workspace",
    "/connect/slack",
    "/connect/github",
    "/connect/affinity",
    "/connect/databricks",
    "/connect/docusign",
    "/privacy",
    "/privacy/browser",
    "/terms",
    "/support",
  ];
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

> Normal is an assistant with his own Computer. It is in development and open by invitation. Paid checkout is not open yet. The self-host composition is in development with no public release yet.

## Pages
- https://itsnormal.ai/ : Product overview
- https://itsnormal.ai/prices : Decided plans, monthly allowances, and extra usage rules (checkout not open yet)
- https://itsnormal.ai/join : How to enter with a single-use invitation code and any Google account
- https://itsnormal.ai/download : What can be downloaded today
- https://itsnormal.ai/browser : Normal Browser Chromium MV3 extension guide
- https://itsnormal.ai/self-host : Self-host status, profiles and operator responsibilities
- https://itsnormal.ai/connect : Administrator setup guides for organisation services
- https://itsnormal.ai/privacy : Normal platform privacy policy
- https://itsnormal.ai/privacy/browser : Normal Browser extension privacy policy and permission disclosures
- https://itsnormal.ai/terms : Terms of Service
- https://itsnormal.ai/support : Support and security disclosure

<!-- product-guides-link -->
`,
    "index.md": `# Normal

An assistant with his own Computer. Normal is in development and open by invitation.

Paid checkout is not open yet. The self-host composition is in development with no public release yet.

- Prices: https://itsnormal.ai/prices
- Invitation: https://itsnormal.ai/join
- Downloads: https://itsnormal.ai/download
- Normal Browser extension: https://itsnormal.ai/browser
- Self-host status: https://itsnormal.ai/self-host
- Administrator service guides: https://itsnormal.ai/connect
- Browser extension privacy policy: https://itsnormal.ai/privacy/browser
- Privacy policy: https://itsnormal.ai/privacy
- Terms of service: https://itsnormal.ai/terms
- Support: https://itsnormal.ai/support

<!-- product-guides-link -->
`,
    ".well-known/security.txt": `Contact: https://itsnormal.ai/support
Preferred-Languages: en
Canonical: https://itsnormal.ai/.well-known/security.txt
Expires: 2027-12-31T23:59:59.000Z
`,
    "site.webmanifest":
      JSON.stringify(
        {
          name: "Normal",
          short_name: "Normal",
          start_url: "/",
          display: "standalone",
          background_color: "#09090c",
          theme_color: "#09090c",
          icons: [
            { src: "/assets/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
            { src: "/assets/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
            { src: "/assets/favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          ],
        },
        null,
        2,
      ) + "\n",
    "browse/install": `#!/usr/bin/env bash
set -euo pipefail
echo "Nothing was installed. Normal Browser is set up by hand: https://itsnormal.ai/browser"
`,
    "browse/install.ps1": `Write-Host "Nothing was installed. Normal Browser is set up by hand: https://itsnormal.ai/browser"
`,
  };
}
