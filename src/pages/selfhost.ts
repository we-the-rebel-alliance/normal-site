import { renderPage } from "../layout.ts";

export function buildSelfHostPage(): string {
  return renderPage({
    path: "self-host/index.html",
    navKey: "selfhost",
    title: "Self-host | Normal",
    description:
      "Normal Cloud is available today. The self-host composition is in development with no public release yet.",
    canonicalPath: "/self-host",
    bodyHtml: `
<section aria-label="Self-host status">
  <div class="eyebrow">
    <span class="tag">Self-host</span>
    <span>Status and planned composition</span>
  </div>
  <h1>Self-host is in development</h1>
  <p class="lead">
    Normal Cloud is available today. The self-host composition is in development and has no public release yet. There is no download, image tag, support commitment or production readiness claim at this time.
  </p>
  <div class="actions">
    <a class="btn btn-primary" href="https://app.itsnormal.ai/">Open Normal Cloud</a>
    <a class="btn" href="/support">Support</a>
  </div>
  <div class="callout">
    <strong>No public release yet:</strong> This page describes the intended design for operators. Availability may change before a public release.
  </div>
</section>

<section class="sec" aria-label="Profiles">
  <div class="sec-kicker">Profiles</div>
  <h2>Baseline and full profiles</h2>
  <p>The planned composition has two profiles so operators can choose the services they run.</p>
  <ul class="spec-list">
    <li>
      <span class="spec-key">Baseline profile</span>
      <span class="spec-val">Core workspace services needed for a single Normal deployment, including the web application, identity, API and required storage.</span>
    </li>
    <li>
      <span class="spec-key">Full profile</span>
      <span class="spec-val">Everything in the baseline profile plus optional services such as speech and meeting capture, browser pairing and organisation connectors.</span>
    </li>
    <li>
      <span class="spec-key">Operator configuration</span>
      <span class="spec-val">The operator supplies one configuration file that selects the profile, hostnames, storage and optional services. Public pages do not include a configuration file or secret values.</span>
    </li>
    <li>
      <span class="spec-key">Optional services</span>
      <span class="spec-val">Optional services are off unless the operator enables them and supplies their configuration. A deployment remains usable without them.</span>
    </li>
  </ul>
</section>

<section class="sec" aria-label="Security model">
  <div class="sec-kicker">Security</div>
  <h2>Honest defaults for access and health</h2>
  <ul class="spec-list">
    <li>
      <span class="spec-key">Owner credential</span>
      <span class="spec-val">First start issues a one-time local-only owner credential for the initial administrator. The credential is shown only on the local host and cannot be recovered after it is used or discarded.</span>
    </li>
    <li>
      <span class="spec-key">Production sign-in</span>
      <span class="spec-val">Production mode refuses development sign-in. Operators use the one-time owner credential and then configure a real identity method before exposing the deployment.</span>
    </li>
    <li>
      <span class="spec-key">Honest probes</span>
      <span class="spec-val">Health and readiness probes report actual state. Disabled optional services report as disabled, a missing dependency fails readiness, and no endpoint claims a service is healthy when it is not running.</span>
    </li>
  </ul>
</section>

<section class="sec" aria-label="Deployment">
  <div class="sec-kicker">Deployment</div>
  <h2>Docker Compose and operator responsibilities</h2>
  <p>The planned deployment uses Docker Compose with every container image pinned by immutable digest. The composition does not bundle a public ingress, certificate manager or secret store.</p>
  <ul class="spec-list">
    <li>
      <span class="spec-key">Digest pinning</span>
      <span class="spec-val">Operators review and update each image digest explicitly. Mutable tags are not used for production deployments.</span>
    </li>
    <li>
      <span class="spec-key">DNS and TLS</span>
      <span class="spec-val">The operator owns DNS records, TLS certificates and termination, and any reverse proxy in front of the deployment.</span>
    </li>
    <li>
      <span class="spec-key">Secrets</span>
      <span class="spec-val">The operator owns secret storage, file permissions and rotation. No secrets ship with the composition.</span>
    </li>
  </ul>
</section>
`,
  });
}
