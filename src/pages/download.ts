import { renderCodeBox, renderPage } from "../layout.ts";

export function buildDownloadPage(): string {
  const verifyCmd = `sha256sum --check SHA256SUMS`;
  return renderPage({
    path: "download/index.html",
    navKey: "download",
    title: "Download | Normal",
    description: "Use Normal on the web, install Normal Desktop for macOS, Linux, and Windows, or add the Normal Browser Chrome extension.",
    canonicalPath: "/download",
    bodyHtml: `
<section aria-label="Download Normal">
  <div class="eyebrow">
    <span class="tag">Download</span>
    <span>Web, Desktop, Console, and Browser</span>
  </div>
  <h1>Get Normal</h1>
  <p class="lead">
    Start in any modern browser with zero installation, or run Normal Desktop for local files, native audio, and local browser lending.
  </p>
  <div class="actions">
    <a class="btn btn-primary" href="https://app.itsnormal.ai/">Open Normal Web</a>
    <a class="btn" href="https://console.itsnormal.ai/">Open Console</a>
    <a class="btn" href="/browser">Install Normal Browser</a>
    <a class="btn" href="/self-host">Self-host status</a>
  </div>
  <div class="callout">
    <strong>Self-host:</strong> Normal Cloud is available today. The self-host composition is in development with no public release yet. See the <a href="/self-host">self-host status page</a> for the planned profiles and operator responsibilities.
  </div>
</section>

<section class="sec" aria-label="Platforms">
  <div class="sec-kicker">Surfaces</div>
  <h2>Available builds</h2>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Surface</th>
          <th>Platform</th>
          <th>Access</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Normal Web</strong></td>
          <td>Chrome, Edge, Safari, Firefox (WebGPU / WebGL)</td>
          <td><a href="https://app.itsnormal.ai/">app.itsnormal.ai</a></td>
        </tr>
        <tr>
          <td><strong>Normal Console</strong></td>
          <td>Models, hosts, memory, artifacts, decisions, and org admin</td>
          <td><a href="https://console.itsnormal.ai/">console.itsnormal.ai</a></td>
        </tr>
        <tr>
          <td><strong>Normal Browser</strong></td>
          <td>Chrome, Brave, Edge, Arc (Chromium 125+)</td>
          <td><a href="/browser">Extension guide and builds</a></td>
        </tr>
        <tr>
          <td><strong>Normal Desktop</strong></td>
          <td>macOS (Apple Silicon and Intel), Linux (x64 and ARM64), Windows (x64)</td>
          <td><a href="https://releases.itsnormal.ai/">releases.itsnormal.ai</a></td>
        </tr>
      </tbody>
    </table>
  </div>
</section>

<section class="sec" aria-label="Verification">
  <div class="sec-kicker">Integrity</div>
  <h2>Verify every release archive</h2>
  <p>
    Every published Normal archive ships with a <code>release.json</code> provenance manifest and a <code>SHA256SUMS</code> file. Verify downloads before installing.
  </p>
  ${renderCodeBox("verify-checksum", "Shell", verifyCmd)}
</section>
`,
  });
}
