import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildSite, ROUTES } from "./build.ts";
import { packageSiteRelease } from "./release.ts";

const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function stripVisibleText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/gu, " ")
    .replace(/<script[\s\S]*?<\/script>/gu, " ")
    .replace(/<style[\s\S]*?<\/style>/gu, " ")
    .replace(/<[^>]+>/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

describe("normal-site build and release checks", () => {
  const outDir = mkdtempSync(path.join(os.tmpdir(), "normal-site-test-"));
  tempDirs.push(outDir);
  buildSite(outDir);

  test("builds every required route, machine file, and self-hosted font", () => {
    const expectedFiles = [
      "index.html",
      "download/index.html",
      "browser/index.html",
      "privacy/index.html",
      "privacy/browser/index.html",
      "terms/index.html",
      "support/index.html",
      "404.html",
      "llms.txt",
      "index.md",
      "robots.txt",
      "sitemap.xml",
      "site.webmanifest",
      ".well-known/security.txt",
      "browse/install",
      "browse/install.ps1",
      "assets/site.css",
      "assets/site.js",
      "assets/favicon.svg",
      "assets/favicon.png",
      "assets/fonts/InterVariable.woff2",
      "assets/fonts/OpenMono-Regular.woff2",
      "assets/fonts/OpenMono-SemiBold.woff2",
    ];
    for (const rel of expectedFiles) {
      expect({ file: rel, exists: existsSync(path.join(outDir, rel)) }).toEqual({ file: rel, exists: true });
    }
  });

  test("loads zero external fonts, scripts, or stylesheets and resolves every internal href", () => {
    const titles = new Set<string>();
    for (const entry of ROUTES) {
      const html = readFileSync(path.join(outDir, entry.file), "utf8");

      expect(html).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr|unpkg\.com/iu);
      expect(html).not.toMatch(/<script[^>]+src="https?:\/\//iu);
      expect(html).not.toMatch(/<link[^>]+rel="stylesheet"[^>]+href="https?:\/\//iu);

      const titleMatch = /<title>([^<]+)<\/title>/u.exec(html);
      expect(titleMatch?.[1]).toBeTruthy();
      titles.add(titleMatch![1]!);

      for (const match of html.matchAll(/href="(\/[^"#?]*)"/gu)) {
        const href = match[1]!;
        const directPath = path.join(outDir, href.replace(/^\/+/u, ""));
        const indexPath = path.join(directPath, "index.html");
        const exists = existsSync(directPath) || existsSync(indexPath);
        expect({ from: entry.route, href, exists }).toEqual({ from: entry.route, href, exists: true });
      }
    }
    expect(titles.size).toBe(ROUTES.length);
  });

  test("enforces British English house style: zero em/en dashes, zero contractions, zero legacy brand leaks", () => {
    const contractions = /\b(don't|doesn't|didn't|won't|can't|couldn't|shouldn't|wouldn't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't|it's|that's|there's|we're|you're|they're|we've|you've|they've|i'm)\b/iu;
    const legacyBrands = /\b(toqan|toqanjelly|jelly|foundry)\b/iu;

    for (const entry of ROUTES) {
      const html = readFileSync(path.join(outDir, entry.file), "utf8");
      const text = stripVisibleText(html);
      expect({ route: entry.route, hasDash: /[—–]/u.test(text) }).toEqual({ route: entry.route, hasDash: false });
      expect({ route: entry.route, contraction: text.match(contractions)?.[0] ?? null }).toEqual({
        route: entry.route,
        contraction: null,
      });
      expect({ route: entry.route, legacy: text.match(legacyBrands)?.[0] ?? null }).toEqual({
        route: entry.route,
        legacy: null,
      });
    }
  });

  test("Normal Browser privacy policy covers all Chrome MV3 permissions and Limited Use disclosure", () => {
    const html = readFileSync(path.join(outDir, "privacy/browser/index.html"), "utf8");
    for (const term of [
      "debugger",
      "tabs",
      "tabGroups",
      "storage",
      "alarms",
      "scripting",
      "webNavigation",
      "webRequest",
      "notifications",
      "&lt;all_urls&gt;",
      "127.0.0.1:19991",
      "Limited Use",
      "support@itsnormal.ai",
    ]) {
      expect(html).toContain(term);
    }
  });

  test("keeps instant hover states with zero hover transition lag", () => {
    const css = readFileSync(path.join(outDir, "assets/site.css"), "utf8");
    expect(css).not.toMatch(/transition:\s*[^;]*\d+m?s/iu);
  });

  test("packages a deterministic normal-site.tar with verified release.json and SHA256SUMS", () => {
    const relA = mkdtempSync(path.join(os.tmpdir(), "normal-site-rel-a-"));
    const relB = mkdtempSync(path.join(os.tmpdir(), "normal-site-rel-b-"));
    tempDirs.push(relA, relB);

    const commit = "0123456789abcdef0123456789abcdef01234567";
    const a = packageSiteRelease({ tag: "v0.1.0", commit, outDir: relA });
    const b = packageSiteRelease({ tag: "v0.1.0", commit, outDir: relB });

    expect(a.tarSha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(a.tarSha256).toBe(b.tarSha256);

    const manifest = JSON.parse(readFileSync(path.join(relA, "release.json"), "utf8"));
    expect(manifest.product).toBe("normal-site");
    expect(manifest.siteBundle.file).toBe("normal-site.tar");
    expect(manifest.siteBundle.mountPath).toBe("/");
    expect(manifest.artefacts[0].sha256).toBe(a.tarSha256);
  });
});
