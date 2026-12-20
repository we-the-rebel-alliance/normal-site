#!/usr/bin/env bun
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildMachineFiles } from "../src/machine.ts";
import { buildBrowserPage } from "../src/pages/browser.ts";
import { buildDownloadPage } from "../src/pages/download.ts";
import { buildHomePage } from "../src/pages/home.ts";
import { buildNotFoundPage } from "../src/pages/not_found.ts";
import { buildPrivacyPage } from "../src/pages/privacy.ts";
import { buildPrivacyBrowserPage } from "../src/pages/privacy_browser.ts";
import { buildSelfHostPage } from "../src/pages/selfhost.ts";
import { buildSupportPage } from "../src/pages/support.ts";
import { buildTermsPage } from "../src/pages/terms.ts";

export const ROOT = path.resolve(import.meta.dir, "..");

export interface BuiltRoute {
  readonly route: string;
  readonly file: string;
  readonly render: () => string;
}

export const ROUTES: readonly BuiltRoute[] = [
  { route: "/", file: "index.html", render: buildHomePage },
  { route: "/download", file: "download/index.html", render: buildDownloadPage },
  { route: "/browser", file: "browser/index.html", render: buildBrowserPage },
  { route: "/self-host", file: "self-host/index.html", render: buildSelfHostPage },
  { route: "/privacy", file: "privacy/index.html", render: buildPrivacyPage },
  { route: "/privacy/browser", file: "privacy/browser/index.html", render: buildPrivacyBrowserPage },
  { route: "/terms", file: "terms/index.html", render: buildTermsPage },
  { route: "/support", file: "support/index.html", render: buildSupportPage },
  { route: "/404.html", file: "404.html", render: buildNotFoundPage },
];

export function buildSite(outDir = path.join(ROOT, "dist")): {
  readonly outDir: string;
  readonly files: string[];
} {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const written: string[] = [];

  for (const entry of ROUTES) {
    const full = path.join(outDir, entry.file);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, entry.render(), "utf8");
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

  return { outDir, files: written.sort() };
}

if (import.meta.main) {
  const outIdx = process.argv.indexOf("--out");
  const outArg = outIdx >= 0 ? process.argv[outIdx + 1] : undefined;
  const outDir = outArg ? path.resolve(outArg) : path.join(ROOT, "dist");
  const result = buildSite(outDir);
  console.log(`built normal-site into ${result.outDir} (${result.files.length} rendered files + assets)`);
}
