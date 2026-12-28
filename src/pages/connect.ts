import { renderPage, type SiteConfig } from "../layout.ts";

interface ServiceGuide {
  readonly name: string;
  readonly href: string;
  readonly steps: string;
  readonly who: string;
  readonly summary: string;
  readonly status: string;
}

const GUIDES: readonly ServiceGuide[] = [
  {
    name: "Google Workspace",
    href: "/connect/google-workspace",
    steps: "9 steps",
    who: "Workspace admin",
    summary:
      "Create a separate Internal OAuth client for your own organisation, trust internal apps in Google Admin, and save it in your operator console.",
    status: "Internal org setup",
  },
  {
    name: "Slack",
    href: "/connect/slack",
    steps: "8 steps",
    who: "Slack admin",
    summary:
      "Create an internal app from a JSON manifest in your own Slack workspace, copy its credentials, and save it in your operator console.",
    status: "Own workspace only",
  },
  {
    name: "GitHub",
    href: "/connect/github",
    steps: "8 steps",
    who: "Org admin",
    summary:
      "Register an OAuth app under your GitHub organisation and save it in your operator console. Computer plugins still use personal tokens today.",
    status: "PAT link on Computers today",
  },
  {
    name: "Affinity",
    href: "/connect/affinity",
    steps: "8 steps",
    who: "Affinity admin",
    summary:
      "Allow our app once by pasting its Client URL (CIMD) in Affinity Manage Apps, or create an OAuth App of your own.",
    status: "Needs one-time admin approval",
  },
  {
    name: "Databricks",
    href: "/connect/databricks",
    steps: "8 steps",
    who: "Account admin",
    summary:
      "Add a custom OAuth connection in the Databricks account console and share the client ID and workspace URL with your members.",
    status: "Manual workspace + client ID",
  },
  {
    name: "Docusign",
    href: "/connect/docusign",
    steps: "8 steps",
    who: "Docusign admin",
    summary:
      "Create an integration key and secret key in Docusign Apps and Keys. Today's plugin uses those keys directly with no OAuth sign-in button.",
    status: "Integration key + secret only",
  },
];

export function buildConnectPage(config: SiteConfig = {}): string {
  const cards = GUIDES.map(
    (g) => `    <a class="card card-link" href="${g.href}">
      <h3>${g.name}</h3>
      <p>${g.summary}</p>
      <div class="card-foot">
        <span>${g.who} &middot; ${g.steps}</span>
        <span>${g.status}</span>
      </div>
    </a>`,
  ).join("\n");

  return renderPage({
    path: "connect/index.html",
    navKey: "connect",
    title: "Connect your organisation's services | Normal",
    description:
      "Administrator guides for connecting Google Workspace, Slack, GitHub, Affinity, Databricks and Docusign to Normal, each in ten steps or fewer.",
    canonicalPath: "/connect",
    config,
    bodyHtml: `
<section aria-label="Connect your organisation's services">
  <div class="eyebrow">
    <span class="tag">Administrators</span>
    <span>6 services &middot; max 10 steps each</span>
  </div>
  <h1>Connect your organisation's services</h1>
  <p class="lead">
    Short step-by-step guides using the exact labels shown on each provider's site. Keep client secrets inside your operator console or secret store only. Never paste secrets into chat, tickets or git.
  </p>
</section>

<div class="callout">
  <strong>Before you begin:</strong> replace <code>&lt;your-identity-address&gt;</code> with the Identity hostname from your deployment, and <code>&lt;your-app-address&gt;</code> with your Normal app address. Do not reuse your sign-in Google Cloud project for Google Workspace.
</div>

<section class="sec" aria-label="Service guides">
  <div class="sec-kicker">Guides</div>
  <h2>Choose a service</h2>
  <div class="grid-4">
${cards}
  </div>
</section>

<section class="sec" aria-label="What happens on staging today">
  <div class="sec-kicker">Current status</div>
  <h2>What each guide assumes</h2>
  <ul class="spec-list">
    <li>
      <span class="spec-key">Separate sign-in</span>
      <span class="spec-val">Google sign-in for Normal itself stays separate from Google Workspace connector apps. Public tester pages remain held until Google sign-in is set to External.</span>
    </li>
    <li>
      <span class="spec-key">Verified domain</span>
      <span class="spec-val">Organisation connectors in your operator console require a verified organisation domain first (DNS TXT record for external organisations, or operator attestation for your own).</span>
    </li>
    <li>
      <span class="spec-key">Per-person consent</span>
      <span class="spec-val">After an administrator saves a connector, each person approves their own access. One member never sees another member's data.</span>
    </li>
    <li>
      <span class="spec-key">Need help?</span>
      <span class="spec-val">Check the <a href="/support">support page</a> or the <a href="/self-host">self-host overview</a>.</span>
    </li>
  </ul>
</section>
`,
  });
}
