import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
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

function listFiles(dir: string, prefix = ""): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...listFiles(path.join(dir, entry.name), rel));
    else files.push(rel);
  }
  return files;
}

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
      "self-host/index.html",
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

  test("documents self-host status honestly and links it from home, download, support, sitemap, llms.txt and index.md", () => {
    const selfHost = readFileSync(path.join(outDir, "self-host/index.html"), "utf8");
    for (const term of [
      "in development",
      "no public release",
      "Baseline profile",
      "Full profile",
      "Operator configuration",
      "one-time local-only owner credential",
      "Optional services",
      "Honest probes",
      "Docker Compose",
      "immutable digest",
      "DNS",
      "TLS",
      "Secrets",
    ]) {
      expect({ term, present: selfHost.includes(term) }).toEqual({ term, present: true });
    }
    expect(selfHost).toMatch(/refuses (?:development|dev) sign-in/iu);
    for (const route of ["index.html", "download/index.html", "support/index.html"]) {
      const html = readFileSync(path.join(outDir, route), "utf8");
      expect({ route, selfHostLink: html.includes('href="/self-host"') }).toEqual({
        route,
        selfHostLink: true,
      });
    }
    for (const file of ["sitemap.xml", "llms.txt", "index.md"]) {
      const text = readFileSync(path.join(outDir, file), "utf8");
      expect({ file, selfHostRoute: text.includes("/self-host") }).toEqual({
        file,
        selfHostRoute: true,
      });
    }
  });

  test("keeps public content free of dead documentation and private deployment claims", () => {
    const forbidden =
      /docs\.itsnormal\.ai|private (?:repo(?:sitory)?|registry|profile)|staging (?:registry|profile)|ghcr\.io/iu;
    for (const entry of ROUTES) {
      const html = readFileSync(path.join(outDir, entry.file), "utf8");
      expect({ route: entry.route, forbidden: html.match(forbidden)?.[0] ?? null }).toEqual({
        route: entry.route,
        forbidden: null,
      });
    }
    for (const file of ["llms.txt", "index.md", "sitemap.xml", "robots.txt", "assets/site.js"]) {
      const text = readFileSync(path.join(outDir, file), "utf8");
      expect({ file, forbidden: text.match(forbidden)?.[0] ?? null }).toEqual({
        file,
        forbidden: null,
      });
    }
  });

  test("sends nobody to an address that does not work and promises no app that does not exist", () => {
    const forbidden =
      /[\w-]+\.itsnormal\.ai|@itsnormal\.ai|mailto\s*:|available[-\s]+today|\bnormal[-\s]+(?:desktop|cloud|web|console)\b|\beu[-\s]+resident\b|\bzero[-\s]+retention\b|\bhuddles\b|\b38[-\s]+curated\b|\bopen[-\s]+normal\b/iu;
    const named: Record<string, string> = {
      "&commat;": "@",
      "&period;": ".",
      "&colon;": ":",
      "&nbsp;": " ",
      "&ensp;": " ",
      "&emsp;": " ",
      "&thinsp;": " ",
    };
    const readable = (raw: string) => {
      let text = raw;
      for (let i = 0; i < 3; i += 1) {
        text = text
          .replace(/&#x([0-9a-f]+);/giu, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
          .replace(/&#0*([0-9]+);/gu, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
          .replace(/&(?:commat|period|colon|nbsp|ensp|emsp|thinsp);/giu, (m) => named[m.toLowerCase()] ?? m)
          .replace(/%([0-9a-f]{2})/giu, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      }
      return text
        .replace(/[\u200B-\u200D\uFEFF\u00AD]/gu, "")
        .replace(/<\/?(?:span|b|strong|i|em|a|code|small|u)[^>]*>/giu, "")
        .replace(/<[^>]+>/gu, " ")
        .replace(/\s+/gu, " ");
    };
    const samples = [
      "https://APP.itsnormal.ai/",
      "support&#x40;itsnormal.ai",
      "support&commat;itsnormal.ai",
      "support&#064;itsnormal.ai",
      "app&#x2e;itsnormal.ai",
      "app&period;itsnormal.ai",
      "<span>app</span>.itsnormal.ai",
      "mailto&#58;support&#64;example.com",
      "%6d%61%69%6c%74%6f%3asupport%2540example.com",
      "&#109;ailto:a@b.com",
      "&#x6d;ailto:a@b.com",
      "mail\u200bto:a@b.com",
      "mailto :a@b.com",
      "Normal&#x20;Cloud",
      "Normal&ensp;Web",
      "Normal&nbsp;Desktop",
      "Normal-Desktop",
      "<b>Normal</b> Desktop",
      "available-today",
      "EU-resident",
      "zero-retention",
      "huddles",
      "38 curated",
      "Open Normal",
    ];
    for (const old of samples) {
      expect({ sample: old, matched: forbidden.test(readable(old)) }).toEqual({ sample: old, matched: true });
    }
    const files = listFiles(outDir).filter((file) => !/\.(?:woff2|png)$/u.test(file));
    expect(files.length).toBeGreaterThan(ROUTES.length);
    for (const file of files) {
      const text = readable(readFileSync(path.join(outDir, file), "utf8"));
      expect({ file, forbidden: text.match(forbidden)?.[0] ?? null }).toEqual({ file, forbidden: null });
    }
  });

  test("base public build writes no products or guide assets", () => {
    const files = listFiles(outDir);
    expect(files.filter((file) => file.startsWith("products/") || file.startsWith("assets/guides/"))).toEqual([]);
  });

  test("keeps the product guides marker in every public page for optional composition", () => {
    for (const entry of ROUTES) {
      const html = readFileSync(path.join(outDir, entry.file), "utf8");
      expect({ route: entry.route, marker: html.includes("<!-- product-guides-link -->") }).toEqual({
        route: entry.route,
        marker: true,
      });
    }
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
    ]) {
      expect(html).toContain(term);
    }
  });

  test("keeps instant hover states with zero hover transition lag", () => {
    const css = readFileSync(path.join(outDir, "assets/site.css"), "utf8");
    expect(css).not.toMatch(/transition:\s*[^;]*\d+m?s/iu);
  });

  test("publishes -beta tags as GitHub prereleases", () => {
    const workflow = readFileSync(path.resolve(import.meta.dir, "..", ".github/workflows/release.yml"), "utf8");
    expect(workflow).toContain("*-beta) prerelease_args=(--prerelease)");
    expect(workflow).toContain('"${prerelease_args[@]}"');
  });

  test("packages a deterministic normal-site.tar with verified release.json and SHA256SUMS", () => {
    const relA = mkdtempSync(path.join(os.tmpdir(), "normal-site-rel-a-"));
    const relB = mkdtempSync(path.join(os.tmpdir(), "normal-site-rel-b-"));
    tempDirs.push(relA, relB);

    const commit = "0123456789abcdef0123456789abcdef01234567";
    const a = packageSiteRelease({ tag: "v0.0.0-beta", commit, outDir: relA });
    const b = packageSiteRelease({ tag: "v0.0.0-beta", commit, outDir: relB });

    expect(a.tarSha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(a.tarSha256).toBe(b.tarSha256);

    const manifest = JSON.parse(readFileSync(path.join(relA, "release.json"), "utf8"));
    expect(manifest.product).toBe("normal-site");
    expect(manifest.siteBundle.file).toBe("normal-site.tar");
    expect(manifest.siteBundle.mountPath).toBe("/");
    expect(manifest.artefacts[0].sha256).toBe(a.tarSha256);
  });
});
