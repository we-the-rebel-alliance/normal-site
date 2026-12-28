import { escapeHtml, renderCodeBox, renderPage, type SiteConfig } from "../layout.ts";

export function buildConnectGooglePage(config: SiteConfig = {}): string {
  const identityBase = config.identityUrl ?? "https://<your-identity-address>";
  const callbackUrl = `${identityBase}/v1/connectors/gws/callback`;
  const scopes =
    "openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/documents https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/presentations https://www.googleapis.com/auth/tasks https://www.googleapis.com/auth/contacts.readonly https://www.googleapis.com/auth/directory.readonly https://www.googleapis.com/auth/chat.spaces https://www.googleapis.com/auth/chat.memberships https://www.googleapis.com/auth/chat.messages.readonly https://www.googleapis.com/auth/chat.messages.create https://www.googleapis.com/auth/chat.messages.reactions.create https://www.googleapis.com/auth/chat.users.readstate https://www.googleapis.com/auth/chat.users.spacesettings";

  return renderPage({
    path: "connect/google-workspace/index.html",
    navKey: "connect",
    title: "Connect Google Workspace | Normal",
    description:
      "Nine steps for a Google Workspace administrator to create an Internal OAuth client and save it in Normal.",
    canonicalPath: "/connect/google-workspace",
    config,
    bodyHtml: `
<article class="prose" aria-label="Connect Google Workspace">
  <div class="eyebrow">
    <span class="tag"><a href="/connect">Connect</a></span>
    <span>Google Workspace &middot; 9 steps</span>
  </div>
  <h1>Connect Google Workspace</h1>
  <p class="lead">
    Create a dedicated Internal OAuth client inside your Google Workspace organisation. Internal apps skip the unverified-app warning, the 100-user cap and 7-day token expiry.
  </p>

  <div class="callout">
    <strong>Keep sign-in separate:</strong> never reuse the Google Cloud project used for Normal sign-in. That project becomes External for users. Create a new project that stays Internal.
  </div>

  <h2>Prerequisites</h2>
  <ul>
    <li>Google Cloud permission to create a project inside your Workspace organisation.</li>
    <li>Google Admin <kbd>Service Settings</kbd> privilege if your organisation restricts internal apps.</li>
    <li>Your organisation created in your operator console with a verified domain.</li>
  </ul>

  <h2>Steps</h2>
  <ol class="steps">
    <li>Open Google Cloud Console (<code>console.cloud.google.com/projectcreate</code>) and create a new project inside your Google Workspace organisation.</li>
    <li>Open <kbd>APIs &amp; Services</kbd> &rarr; <kbd>Library</kbd> and enable <kbd>Gmail API</kbd>, <kbd>Google Calendar API</kbd>, and any other APIs matching the scopes you keep below (<kbd>Google Drive API</kbd>, <kbd>Google Docs API</kbd>, <kbd>Google Sheets API</kbd>, <kbd>Google Slides API</kbd>, <kbd>Google Tasks API</kbd>, <kbd>People API</kbd>, or <kbd>Google Chat API</kbd>).</li>
    <li>Open <kbd>Google Auth Platform</kbd>. On a brand-new project, complete <kbd>GET STARTED</kbd> under <kbd>Overview</kbd>; otherwise open <kbd>Branding</kbd> and register your app name, contact details and <kbd>Authorized domains</kbd> before adding redirect URIs.</li>
    <li>Open <kbd>Google Auth Platform</kbd> &rarr; <kbd>Audience</kbd> and set user type to <kbd>Internal</kbd>. (Accounts outside your organisation then see <code>org_internal</code>.)</li>
    <li>If your organisation blocks restricted Google APIs, open Google Admin (<code>admin.google.com/ac/owl</code>), go to <kbd>Security</kbd> &rarr; <kbd>Access and data control</kbd> &rarr; <kbd>API controls</kbd> &rarr; <kbd>Settings</kbd>, tick <kbd>Trust internal apps</kbd>, and click <kbd>Save</kbd>.</li>
    <li>Return to <kbd>Google Auth Platform</kbd> &rarr; <kbd>Clients</kbd> and click <kbd>CREATE CLIENT</kbd>. Choose application type <kbd>Web application</kbd>.</li>
    <li>Under <kbd>Authorized redirect URIs</kbd>, add <code>${escapeHtml(callbackUrl)}</code>. If this client is solely for AI agent workflows, tick <kbd>Use this client for an AI-powered agent</kbd> when shown.</li>
    <li>Click <kbd>CREATE</kbd>. Copy the client ID and client secret immediately: Google shows the full client secret only once at creation.</li>
    <li>In your operator console, open <kbd>Identity</kbd> &rarr; <kbd>Organisations</kbd> &rarr; <kbd>Connectors</kbd> &rarr; <kbd>Google Workspace</kbd>, paste the client ID, client secret and scopes below, click <kbd>Save Connector</kbd>, and click <kbd>Connect for me</kbd>. Confirm the redirect ends with <code>#connector_connected=true&amp;kind=gws</code>.</li>
  </ol>

  ${renderCodeBox("gws-scopes", "21-scope preset (trim to the first 6 for mail and calendar only)", scopes)}

  <div class="callout">
    <strong>Note on Google policies:</strong> OAuth client changes typically apply in five minutes to a few hours, while Google Admin API control changes can take up to <strong>24 hours</strong>. Full-rollout External apps using restricted Gmail, Drive or Chat scopes require Google verification and an annual security assessment (CASA). Google's AI Tools policy also restricts agentic workflows to Workspace MCP tools or CLI where applicable, using an isolated agentic client ID.
  </div>
  <p><a class="btn" href="/connect">Back to all services</a></p>
</article>
`,
  });
}
