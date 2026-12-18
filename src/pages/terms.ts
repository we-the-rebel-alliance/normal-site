import { renderPage } from "../layout.ts";

export function buildTermsPage(): string {
  return renderPage({
    path: "terms/index.html",
    navKey: "legal",
    title: "Terms of Service | Normal",
    description: "Terms of Service governing access to Normal Web, Normal Desktop, Normal Console, and Normal Browser.",
    canonicalPath: "/terms",
    bodyHtml: `
<article class="prose" aria-label="Terms of Service">
  <div class="eyebrow">
    <span class="tag">Legal</span>
    <span>Normal Terms of Service</span>
  </div>
  <h1>Terms of Service</h1>
  <p class="meta-line">Effective date: 18 December 2026 &middot; Contact: support@itsnormal.ai</p>

  <p>
    These Terms of Service govern your use of Normal software and cloud services provided at <code>itsnormal.ai</code> and its subdomains. By accessing or using Normal, you agree to these terms.
  </p>

  <h2>1. Accounts and eligibility</h2>
  <p>
    You are responsible for maintaining the security of your account credentials, API keys, and connected third-party authorisations, and for activity carried out through your account or organisation workspace.
  </p>

  <h2>2. Your content and outputs</h2>
  <p>
    You retain all ownership rights to the prompts, files, documents, memory pages, and artifacts you submit to or create with Normal. You grant Normal only the limited technical licence necessary to host, process, and transmit your content to deliver the services you request.
  </p>

  <h2>3. Agent actions and approvals</h2>
  <p>
    Normal enables AI agents to interact with connected services and browser tabs on your behalf. You remain responsible for reviewing proposed actions, confirming high-impact decisions, and complying with the terms of any third-party websites or services you connect.
  </p>

  <h2>4. Acceptable use</h2>
  <p>
    You must not use Normal to violate applicable law, bypass authentication or access controls on systems you are not authorised to access, distribute malware, conduct denial-of-service attacks, or attempt to breach host isolation or tenant boundaries.
  </p>

  <h2>5. Service availability and changes</h2>
  <p>
    Normal Cloud is provided on an "as is" and "as available" basis while features evolve. Planned maintenance and live service health are published at <a href="https://status.itsnormal.ai/">status.itsnormal.ai</a>.
  </p>

  <h2>6. Limitation of liability</h2>
  <p>
    To the fullest extent permitted by law, Normal is not liable for indirect, incidental, special, consequential, or punitive damages, or for loss of profits, data, or goodwill arising from your use of the service or actions executed by connected third-party tools.
  </p>

  <h2>7. Termination</h2>
  <p>
    You may stop using Normal and request deletion of your account at any time. Normal may suspend or terminate access if these terms are materially breached or to protect platform security.
  </p>

  <h2>8. Contact</h2>
  <p>
    Questions regarding these terms may be sent to <a href="mailto:support@itsnormal.ai">support@itsnormal.ai</a>.
  </p>
</article>
`,
  });
}
