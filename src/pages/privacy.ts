import { renderPage } from "../layout.ts";

export function buildPrivacyPage(): string {
  return renderPage({
    path: "privacy/index.html",
    navKey: "legal",
    title: "Privacy Policy | Normal",
    description: "How Normal handles account data, workspace content, memory, artifacts, voice processing, encrypted messaging, and telemetry.",
    canonicalPath: "/privacy",
    bodyHtml: `
<article class="prose" aria-label="Normal Privacy Policy">
  <div class="eyebrow">
    <span class="tag">Legal</span>
    <span>Normal Platform Privacy Policy</span>
  </div>
  <h1>Privacy Policy</h1>
  <p class="meta-line">Effective date: 18 December 2026 &middot; Controller: Normal (itsnormal.ai) &middot; Contact: support@itsnormal.ai</p>

  <p>
    This Privacy Policy explains how Normal collects, uses, protects, and deletes personal data when you use Normal Web (<code>app.itsnormal.ai</code>), Normal Console (<code>console.itsnormal.ai</code>), Normal Desktop, and Normal Cloud services. For the Chromium extension specifically, see the <a href="/privacy/browser">Normal Browser Privacy Policy</a>.
  </p>

  <h2>1. Account and identity data</h2>
  <p>
    When you sign in to Normal, our Identity service stores your account identifier, email address, display name, profile preferences (locale and timezone), organisation memberships, and OAuth / passkey authentication metadata required to issue scoped resource tokens.
  </p>

  <h2>2. Workspace, memory, artifacts, and decisions</h2>
  <ul>
    <li><strong>Isolated compute hosts:</strong> Your personal workspace files, agent sessions, and installed plugin configurations run on an isolated host allocated to your account.</li>
    <li><strong>Durable memory:</strong> Personal memory records, commitments, and pages stay in your personal space unless you explicitly share a page or copy a record to a team space.</li>
    <li><strong>Artifacts:</strong> Documents, decks, sheets, and apps you publish follow the exact visibility and access permissions you set.</li>
    <li><strong>Decisions:</strong> Evidence gathered across connected tools stays scoped to your account or authorised team space and requires your explicit confirmation before external actions are committed.</li>
  </ul>

  <h2>3. Voice and speech processing</h2>
  <p>
    Speech transcription and synthesis on Normal Cloud are routed through EU-resident zero-retention speech endpoints with model training opt-out enabled. Audio streams are processed solely to fulfil your request and are not used to train external AI models.
  </p>

  <h2>4. End-to-end encrypted messaging</h2>
  <p>
    Direct messages, group threads, encrypted files, and huddles in Normal Messaging use client-side end-to-end encryption. The relay forwards ciphertext and cannot read message plaintext.
  </p>

  <h2>5. Connected third-party tools</h2>
  <p>
    When you connect third-party services such as Google Workspace, Slack, GitHub, Linear, or Notion, OAuth tokens are stored encrypted and scoped to the permissions you approve. You may disconnect an account or revoke access at any time in Settings.
  </p>

  <h2>6. Telemetry and diagnostics</h2>
  <p>
    Operational health metrics (such as service latency, error rates, and token usage) are collected for reliability and billing. Prompt and message content is excluded from telemetry unless you explicitly enable content diagnostics.
  </p>

  <h2>7. No sale of personal data and no model training on your private workspace</h2>
  <p>
    Normal does not sell your personal data, does not share it with data brokers, and does not use your private workspace content to train general-purpose foundation models.
  </p>

  <h2>8. Retention, export, and erasure</h2>
  <p>
    You can export your memory pages and workspace files, delete individual memories with explicit forget controls, or request full account deletion at <a href="mailto:support@itsnormal.ai">support@itsnormal.ai</a>. Verified deletion requests are processed within 30 days in accordance with GDPR and applicable privacy laws.
  </p>

  <h2>9. Contact</h2>
  <p>
    For privacy enquiries, Data Processing Agreements, or data subject requests, email <a href="mailto:support@itsnormal.ai">support@itsnormal.ai</a>.
  </p>
</article>
`,
  });
}
