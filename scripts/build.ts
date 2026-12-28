#!/usr/bin/env bun
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { normalizeAppUrl, type SiteConfig } from "../src/layout.ts";
import { buildMachineFiles } from "../src/machine.ts";
import { buildBrowserPage } from "../src/pages/browser.ts";
import { buildConnectPage } from "../src/pages/connect.ts";
import { buildConnectAffinityPage } from "../src/pages/connect_affinity.ts";
import { buildConnectDatabricksPage } from "../src/pages/connect_databricks.ts";
import { buildConnectDocusignPage } from "../src/pages/connect_docusign.ts";
import { buildConnectGitHubPage } from "../src/pages/connect_github.ts";
import { buildConnectGooglePage } from "../src/pages/connect_google.ts";
import { buildConnectSlackPage } from "../src/pages/connect_slack.ts";
import { buildDownloadPage } from "../src/pages/download.ts";
import { buildHomePage } from "../src/pages/home.ts";
import { buildJoinPage } from "../src/pages/join.ts";
import { buildNotFoundPage } from "../src/pages/not_found.ts";
import { buildPricesPage } from "../src/pages/prices.ts";
import { buildPrivacyPage } from "../src/pages/privacy.ts";
import { buildPrivacyBrowserPage } from "../src/pages/privacy_browser.ts";
import { buildSelfHostPage } from "../src/pages/selfhost.ts";
import { buildSupportPage } from "../src/pages/support.ts";
import { buildTermsPage } from "../src/pages/terms.ts";

export const ROOT = path.resolve(import.meta.dir, "..");

export interface BuiltRoute {
  readonly route: string;
  readonly file: string;
  readonly render: (config?: SiteConfig) => string;
}

export const ROUTES: readonly BuiltRoute[] = [
  { route: "/", file: "index.html", render: buildHomePage },
  { route: "/prices", file: "prices/index.html", render: buildPricesPage },
  { route: "/join", file: "join/index.html", render: buildJoinPage },
  { route: "/download", file: "download/index.html", render: buildDownloadPage },
  { route: "/browser", file: "browser/index.html", render: buildBrowserPage },
  { route: "/self-host", file: "self-host/index.html", render: buildSelfHostPage },
  { route: "/connect", file: "connect/index.html", render: buildConnectPage },
  { route: "/connect/google-workspace", file: "connect/google-workspace/index.html", render: buildConnectGooglePage },
  { route: "/connect/slack", file: "connect/slack/index.html", render: buildConnectSlackPage },
  { route: "/connect/github", file: "connect/github/index.html", render: buildConnectGitHubPage },
  { route: "/connect/affinity", file: "connect/affinity/index.html", render: buildConnectAffinityPage },
  { route: "/connect/databricks", file: "connect/databricks/index.html", render: buildConnectDatabricksPage },
  { route: "/connect/docusign", file: "connect/docusign/index.html", render: buildConnectDocusignPage },
  { route: "/privacy", file: "privacy/index.html", render: buildPrivacyPage },
  { route: "/privacy/browser", file: "privacy/browser/index.html", render: buildPrivacyBrowserPage },
  { route: "/terms", file: "terms/index.html", render: buildTermsPage },
  { route: "/support", file: "support/index.html", render: buildSupportPage },
  { route: "/404.html", file: "404.html", render: buildNotFoundPage },
];

export interface BuildOptions {
  readonly appUrl?: string;
  readonly identityUrl?: string;
}

export function buildSite(
  outDir = path.join(ROOT, "dist"),
  options: BuildOptions = {},
): {
  readonly outDir: string;
  readonly files: string[];
  readonly config: SiteConfig;
} {
  const appUrl = normalizeAppUrl(options.appUrl);
  const identityUrl = normalizeAppUrl(options.identityUrl);
  const config: SiteConfig = {
    ...(appUrl ? { appUrl } : {}),
    ...(identityUrl ? { identityUrl } : {}),
  };

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const written: string[] = [];

  for (const entry of ROUTES) {
    const full = path.join(outDir, entry.file);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, entry.render(config), "utf8");
    written.push(entry.file);
  }

  for (const [relPath, content] of Object.entries(buildMachineFiles())) {
    const full = path.join(outDir, relPath);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content, "utf8");
    written.push(relPath);
  }

  const assetsDest = path.join(outDir, "assets");
  cpSync(path.join(ROOT, "src", "assets"), assetsDest, { recursive: true });

  return { outDir, files: written.sort(), config };
}

if (import.meta.main) {
  const outIdx = process.argv.indexOf("--out");
  const outArg = outIdx >= 0 ? process.argv[outIdx + 1] : undefined;
  const appUrlIdx = process.argv.indexOf("--app-url");
  const appUrlArg = appUrlIdx >= 0 ? process.argv[appUrlIdx + 1] : process.env.NORMAL_APP_URL;
  const identityUrlIdx = process.argv.indexOf("--identity-url");
  const identityUrlArg =
    identityUrlIdx >= 0 ? process.argv[identityUrlIdx + 1] : process.env.NORMAL_IDENTITY_URL;
  const outDir = outArg ? path.resolve(outArg) : path.join(ROOT, "dist");
  const result = buildSite(outDir, { appUrl: appUrlArg, identityUrl: identityUrlArg });
  console.log(`built normal-site into ${result.outDir} (${result.files.length} rendered files + assets)`);
}
