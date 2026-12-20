import { renderPage } from "../layout.ts";

export function buildNotFoundPage(): string {
  return renderPage({
    path: "404.html",
    navKey: "none",
    title: "Page Not Found | Normal",
    description: "The requested page could not be found on itsnormal.ai.",
    canonicalPath: "/",
    bodyHtml: `
<section aria-label="Not found">
  <div class="eyebrow">
    <span class="tag">404</span>
    <span>Page not found</span>
  </div>
  <h1>This page does not exist.</h1>
  <p class="lead">
    The link may have moved or the path may be typed incorrectly. Return to the homepage or jump directly to Normal Web, Downloads, or Normal Browser.
  </p>
  <div class="actions">
    <a class="btn btn-primary" href="/">Return Home</a>
    <a class="btn" href="https://app.itsnormal.ai/">Open Normal</a>
    <a class="btn" href="/browser">Normal Browser</a>
  </div>
</section>
`,
  });
}
