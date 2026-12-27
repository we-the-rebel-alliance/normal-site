import { renderPage, type SiteConfig } from "../layout.ts";

export function buildNotFoundPage(config: SiteConfig = {}): string {
  return renderPage({
    path: "404.html",
    navKey: "none",
    title: "Page Not Found | Normal",
    description: "The requested page could not be found on itsnormal.ai.",
    canonicalPath: "/",
    config,
    bodyHtml: `
<section aria-label="Not found">
  <div class="eyebrow">
    <span class="tag">404</span>
    <span>Page not found</span>
  </div>
  <h1>This page does not exist.</h1>
  <p class="lead">
    The link may have moved or the path may be typed incorrectly. Go back to the first page, or read about the Normal Browser extension.
  </p>
  <div class="actions">
    <a class="btn btn-primary" href="/">Return Home</a>
    <a class="btn" href="/browser">Normal Browser</a>
  </div>
</section>
`,
  });
}
