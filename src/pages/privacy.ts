import { renderPage, type SiteConfig } from "../layout.ts";

export function buildPrivacyPage(config: SiteConfig = {}): string {
  return renderPage({
    path: "privacy/index.html",
    navKey: "legal",
    title: "Privacy Policy | Normal",
    description: "How Normal handles account data, workspace content, memory, artifacts, voice processing, encrypted messaging, and telemetry.",
    canonicalPath: "/privacy",
    config,
    bodyHtml: `
<article class="prose" aria-label="Normal Privacy Policy">
  <div class="eyebrow">
    <span class="tag">Legal</span>
    <span>Normal Platform Privacy Policy</span>
  </div>
  <h1>Privacy Policy</h1>
  <p class="meta-line">Changed on 27 December 2026 &middot; Controller: Normal (itsnormal.ai) &middot; Contact: <a href="/support">Support</a></p>

  <p>
    This Privacy Policy explains how Normal collects, uses, protects, and deletes personal data when you use Normal. Normal is in development and open by invitation. For the Chromium extension specifically, see the <a href="/privacy/browser">Normal Browser Privacy Policy</a>.
  </p>

  <h2>1. Account and identity data</h2>
  <p>
    When you sign in to Normal, our Identity service stores your account identifier, email address, display name, profile preferences (locale and timezone), organisation memberships, and OAuth sign-in metadata required to issue scoped resource tokens.
  </p>

  <h2>2. Workspace, memory, artifacts, and decisions</h2>
  <ul>
    <li><strong>Your Computer:</strong> Your files, agent sessions and plugin settings are kept on a separate virtual Computer that is allocated to your account. Services such as sign-in, models, memory and decisions are shared, with a separate space for each account.</li>
    <li><strong>Durable memory:</strong> Personal memory records, commitments, and pages stay in your personal space unless you explicitly share a page or copy a record to a team space.</li>
    <li><strong>Artifacts:</strong> Documents, decks, sheets, and apps you publish follow the visibility and access permissions you set.</li>
    <li><strong>Decisions:</strong> Evidence gathered across connected tools stays scoped to your account or authorised team space. Actions in connected tools ask for your confirmation before they run.</li>
  </ul>

  <h2>3. Voice and speech processing</h2>
  <p>
    Speech is turned into text, and text into speech, by an outside provider. While Normal is in development, that provider works in the United States and may keep records for up to 30 days. The speech service includes voice recognition; shared or labelled voices are not authorised for people outside our organisation until our privacy assessment has been reviewed. Do not speak about anything confidential.
  </p>

  <h2>4. End-to-end encrypted messaging</h2>
  <p>
    Direct messages, group threads and files in Normal Messaging are encrypted on your device. The relay forwards them without being able to read the messages or files. It does see names and email addresses in the directory, group membership, settings and device keys, who writes to whom and when, who is present, and how large a file is. This encryption has not been reviewed by anybody outside Normal yet, so please do not rely on it for secrets.
  </p>

  <h2>5. Connected third-party tools</h2>
  <p>
    When you connect third-party services such as Google Workspace, Slack, GitHub, Linear, or Notion, you approve what Normal may do there. Tokens kept by our Identity service are encrypted. Plugins may also keep sign-in data on your Computer. You can always withdraw access in the settings of the other service.
  </p>

  <h2>6. Telemetry and diagnostics</h2>
  <p>
    Operational measurements, such as response times, error rates and the number of tokens used, are collected to keep Normal running and to count use. They are designed to leave out what you write. The people who run Normal can read them, and so can administrators of an organisation for its members.
  </p>

  <h2>7. No sale of personal data, and what model providers do</h2>
  <p>
    Normal does not sell your personal data, does not share it with data brokers, and does not train models on your private workspace content. What you write, and what an agent reads in order to answer, is sent to the provider of the model. While Normal is in development, some of these providers may keep it and use it to improve their own models. Please enter nothing confidential.
  </p>

  <h2>8. Retention, export, and erasure</h2>
  <p>
    You can export your account data and your memory pages, and delete individual memories. Deleting an account does not yet remove everything by itself: while Normal is in development, the rest is deleted by hand when you ask. See <a href="/support">Support</a>.
  </p>

  <h2>9. Contact</h2>
  <p>
    For questions about privacy or about your data, see <a href="/support">Support</a>.
  </p>
</article>
`,
  });
}
