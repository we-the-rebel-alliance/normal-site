import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildSite, ROUTES } from "./build.ts";
import { checkDownloadUrls, extractDownloadUrls, extractDownloadUrlsFromText } from "./check-downloads.ts";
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

function decodePercentUtf8(input: string): string {
  return input.replace(/(?:%[0-9a-f]{2})+/giu, (seq) => {
    try {
      return decodeURIComponent(seq);
    } catch {
      const bytes = Uint8Array.from(seq.match(/[0-9a-f]{2}/giu) ?? [], (h) => parseInt(h, 16));
      return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    }
  });
}

describe("normal-site build and release checks", () => {
  const outDir = mkdtempSync(path.join(os.tmpdir(), "normal-site-test-"));
  tempDirs.push(outDir);
  buildSite(outDir);

  test("builds every required route, machine file, Norm asset, and self-hosted font", () => {
    const expectedFiles = [
      "index.html",
      "prices/index.html",
      "join/index.html",
      "download/index.html",
      "browser/index.html",
      "self-host/index.html",
      "connect/index.html",
      "connect/google-workspace/index.html",
      "connect/slack/index.html",
      "connect/github/index.html",
      "connect/affinity/index.html",
      "connect/databricks/index.html",
      "connect/docusign/index.html",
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
      "assets/favicon-32.png",
      "assets/favicon-16.png",
      "assets/icon-192.png",
      "assets/icon-512.png",
      "assets/norm-dark-512.png",
      "assets/norm-light-512.png",
      "assets/fonts/InterVariable.woff2",
      "assets/fonts/OpenMono-Regular.woff2",
      "assets/fonts/OpenMono-SemiBold.woff2",
    ];
    for (const rel of expectedFiles) {
      expect({ file: rel, exists: existsSync(path.join(outDir, rel)) }).toEqual({ file: rel, exists: true });
    }
  });

  test("uses pure-vector Norm favicon with no embedded PNG data URL", () => {
    const svg = readFileSync(path.join(outDir, "assets/favicon.svg"), "utf8");
    expect(svg).toContain("<svg");
    expect(svg).not.toContain("data:image/");
    expect(svg).not.toContain("<image");

    const home = readFileSync(path.join(outDir, "index.html"), "utf8");
    expect(home).toContain("/assets/norm-dark-512.png");
    expect(home).toContain("/assets/norm-light-512.png");
    expect(home).toContain("/assets/favicon.svg");
    expect(home).toContain("/assets/favicon-32.png");
    expect(home).toContain("/assets/favicon-16.png");
    expect(home).toContain("/assets/favicon.png");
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

  test("shows decided prices and allowances honestly with checkout closed", () => {
    const prices = readFileSync(path.join(outDir, "prices/index.html"), "utf8");
    for (const term of [
      "Paid checkout is not open yet",
      "Prices exclude VAT",
      "$0 / mo",
      "$0.50 / mo",
      "$20 / mo",
      "$6 / mo",
      "$60 / mo",
      "$200 / mo",
      "$75 / mo",
      "$25 / seat / mo",
      "$8 / seat / mo",
      "100 h / mo awake",
      "160 h / mo awake",
      "250 h / mo awake",
      "120 h / seat / mo awake",
      "Every plan includes Norm.",
      "Voice",
      "Counts against allowance",
      "No checkout fee",
      "1.25&times;",
      "$25",
      "14 days",
    ]) {
      expect({ term, present: prices.includes(term) }).toEqual({ term, present: true });
    }
    expect(prices).not.toContain("$30 / mo");
    expect(prices).not.toContain("$150 / mo");
    expect(prices).not.toContain("$600 / mo");
    expect(prices).not.toMatch(/deepseek/iu);
  });

  test("documents invitation-code entry without email allowlists or open sign-up", () => {
    const join = readFileSync(path.join(outDir, "join/index.html"), "utf8");
    for (const term of [
      "invitation code",
      "any Google account",
      "#code=",
      "never sent by this site",
      "no open sign-up",
      "<noscript>",
    ]) {
      expect({ term, present: join.toLowerCase().includes(term.toLowerCase()) }).toEqual({
        term,
        present: true,
      });
    }
    expect(join).not.toMatch(/<input[^>]+name=/iu);
  });

  test("supports a configurable Sign in address and rejects unsafe values", () => {
    const defaultHome = readFileSync(path.join(outDir, "index.html"), "utf8");
    const defaultJoin = readFileSync(path.join(outDir, "join/index.html"), "utf8");
    expect(defaultHome).not.toContain(">Sign in<");
    expect(defaultJoin).not.toContain("data-app-url=");

    const configuredDir = mkdtempSync(path.join(os.tmpdir(), "normal-site-cfg-"));
    tempDirs.push(configuredDir);
    buildSite(configuredDir, { appUrl: "https://example.invalid/app/" });

    const cfgHome = readFileSync(path.join(configuredDir, "index.html"), "utf8");
    const cfgJoin = readFileSync(path.join(configuredDir, "join/index.html"), "utf8");
    expect(cfgHome).toContain('href="https://example.invalid/app"');
    expect(cfgHome).toContain(">Sign in<");
    expect(cfgJoin).toContain('data-app-url="https://example.invalid/app"');

    const badDir = mkdtempSync(path.join(os.tmpdir(), "normal-site-bad-"));
    tempDirs.push(badDir);
    expect(() => buildSite(badDir, { appUrl: "javascript:alert(1)" })).toThrow();
    expect(() => buildSite(badDir, { appUrl: "http://evil.example" })).toThrow();
    expect(() => buildSite(badDir, { appUrl: "https://example.invalid/?code=1" })).toThrow();
  });

  test("does not promise Gmail, Slack, or file sync on product pages", () => {
    const unshipped = /\bgmail\b|\bslack\b|\bfile[-\s]+sync\b/iu;
    for (const file of [
      "index.html",
      "prices/index.html",
      "join/index.html",
      "download/index.html",
      "self-host/index.html",
      "support/index.html",
      "llms.txt",
      "index.md",
    ]) {
      const text = stripVisibleText(readFileSync(path.join(outDir, file), "utf8"));
      expect({ file, match: text.match(unshipped)?.[0] ?? null }).toEqual({ file, match: null });
    }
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
      for (const route of ["/self-host", "/prices", "/join", "/connect"]) {
        expect({ file, route, present: text.includes(route) }).toEqual({
          file,
          route,
          present: true,
        });
      }
    }
  });

  test("publishes six administrator service guides with at most ten steps each", () => {
    const connectIndex = readFileSync(path.join(outDir, "connect/index.html"), "utf8");
    expect(connectIndex).not.toMatch(/staging\.itsnormal\.ai/iu);
    expect(connectIndex).not.toContain('aria-label="What happens on staging today"');
    const guides = [
      "/connect/google-workspace",
      "/connect/slack",
      "/connect/github",
      "/connect/affinity",
      "/connect/databricks",
      "/connect/docusign",
    ];
    for (const route of guides) {
      expect({ route, linkedFromIndex: connectIndex.includes(`href="${route}"`) }).toEqual({
        route,
        linkedFromIndex: true,
      });
      const file = `${route.slice(1)}/index.html`;
      const html = readFileSync(path.join(outDir, file), "utf8");
      const olMatch = /<ol class="steps">([\s\S]*?)<\/ol>/u.exec(html);
      expect({ route, hasSteps: Boolean(olMatch) }).toEqual({ route, hasSteps: true });
      const steps = olMatch![1]!.match(/<li\b/gu)?.length ?? 0;
      expect({ route, stepsInRange: steps >= 1 && steps <= 10, steps }).toEqual({
        route,
        stepsInRange: true,
        steps,
      });
      expect(html).not.toMatch(/staging\.itsnormal\.ai/iu);
    }

    const slackHtml = readFileSync(path.join(outDir, "connect/slack/index.html"), "utf8");
    expect(slackHtml).toContain("does not let you turn token rotation off");
    expect(slackHtml).toContain("12 hours");
    const githubHtml = readFileSync(path.join(outDir, "connect/github/index.html"), "utf8");
    expect(githubHtml).toContain("deselect");

    const cfgDir = mkdtempSync(path.join(os.tmpdir(), "normal-site-connect-cfg-"));
    tempDirs.push(cfgDir);
    buildSite(cfgDir, {
      appUrl: "https://example.invalid/app/",
      identityUrl: "https://id.example.invalid/",
    });
    const cfgAffinity = readFileSync(path.join(cfgDir, "connect/affinity/index.html"), "utf8");
    expect(cfgAffinity).toContain("https://example.invalid/app/oauth/client.json");
    for (const [file, slug] of [
      ["connect/google-workspace/index.html", "gws"],
      ["connect/slack/index.html", "slack"],
      ["connect/github/index.html", "github"],
      ["connect/docusign/index.html", "docusign"],
    ]) {
      const cfgHtml = readFileSync(path.join(cfgDir, file!), "utf8");
      expect(cfgHtml).toContain(`https://id.example.invalid/v1/connectors/${slug}/callback`);
      expect(cfgHtml).not.toContain("<your-identity-address>");
      expect(cfgHtml).not.toContain("&lt;your-identity-address&gt;");
    }
  });

  test("keeps public content free of dead documentation and private deployment claims", () => {
    const forbidden =
      /docs\.itsnormal\.ai|private (?:repo(?:sitory)?|registry|profile)|staging (?:registry|profile)|ghcr\.io|normapp-bench|soulmv/iu;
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
      /[\w-]+\.itsnormal\.ai|@itsnormal\.ai|@itsnormal\/|mailto\s*:|available[-\s]+today|\bnormal[-\s]+(?:desktop|cloud|web|console)\b|\beu[-\s]+resident\b|\bzero[-\s]+retention\b|\bhuddles\b|\b38[-\s]+curated\b|\bopen[-\s]+normal\b/iu;
    const named: Record<string, string> = {
      "&amp;": "&",
      "&commat;": "@",
      "&period;": ".",
      "&colon;": ":",
      "&nbsp;": " ",
      "&ensp;": " ",
      "&emsp;": " ",
      "&thinsp;": " ",
    };
    const readable = (raw: string) => {
      let text = raw.replace(/<!--[\s\S]*?-->/gu, "").replace(/<wbr\s*\/?>/giu, "");
      for (let i = 0; i < 4; i += 1) {
        text = text.replace(
          /&(?:amp|commat|period|colon|nbsp|ensp|emsp|thinsp);/giu,
          (m) => named[m.toLowerCase()] ?? m,
        );
        text = text
          .replace(/&#x([0-9a-f]+);?/giu, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
          .replace(/&#0*([0-9]+);?/gu, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
        text = decodePercentUtf8(text);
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
      "support&#64itsnormal.ai",
      "support&amp;#64;itsnormal.ai",
      "app&#x2e;itsnormal.ai",
      "app&period;itsnormal.ai",
      "app<wbr>.itsnormal.ai",
      "app<!-- -->.itsnormal.ai",
      "<span>app</span>.itsnormal.ai",
      "npx @itsnormal/browse install",
      "mail<!-- -->to:a@b.com",
      "mail%E2%80%8Bto:a@b.com",
      "mailto&#58;support&#64;example.com",
      "mailto&#58a@b.com",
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
    const contractions =
      /\b(don['’]t|doesn['’]t|didn['’]t|won['’]t|can['’]t|couldn['’]t|shouldn['’]t|wouldn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t|it['’]s|that['’]s|there['’]s|we['’]re|you['’]re|they['’]re|we['’]ve|you['’]ve|they['’]ve|i['’]m)\b/iu;
    const usSpellings =
      /\b(organization|organizations|authorization|authorizations|authorized|unauthorized|behavior|color|colors|center|centers|favor|favorable|programing)\b/iu;
    const legacyBrands = /\b(toqan|toqanjelly|jelly|foundry)\b/iu;

    for (const entry of ROUTES) {
      const html = readFileSync(path.join(outDir, entry.file), "utf8");
      const text = stripVisibleText(html);
      const proseOnly = stripVisibleText(
        html.replace(/<code[\s\S]*?<\/code>/giu, " ").replace(/<kbd[\s\S]*?<\/kbd>/giu, " "),
      );
      expect({ route: entry.route, hasDash: /[—–]/u.test(text) }).toEqual({ route: entry.route, hasDash: false });
      expect({ route: entry.route, contraction: text.match(contractions)?.[0] ?? null }).toEqual({
        route: entry.route,
        contraction: null,
      });
      expect({ route: entry.route, usSpelling: proseOnly.match(usSpellings)?.[0] ?? null }).toEqual({
        route: entry.route,
        usSpelling: null,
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

  test("pins browser extension downloads to an explicit tag instead of /releases/latest/", () => {
    const browser = readFileSync(path.join(outDir, "browser/index.html"), "utf8");
    expect(browser).toContain(
      "https://github.com/we-the-rebel-alliance/browser-extension/releases/download/v0.1.2/normal-browser-unpacked-0.1.2.tar.gz",
    );
    expect(browser).toContain(
      "https://github.com/we-the-rebel-alliance/browser-extension/releases/download/v0.1.2/SHA256SUMS",
    );
    expect(browser).not.toContain("/releases/latest/");

    const urls = extractDownloadUrls(outDir);
    expect(urls.map((u) => u.url)).toEqual([
      "https://github.com/we-the-rebel-alliance/browser-extension/releases/download/v0.1.2/normal-browser-unpacked-0.1.2.tar.gz",
      "https://github.com/we-the-rebel-alliance/browser-extension/releases/download/v0.1.2/SHA256SUMS",
    ]);
  });

  test("validates external download links without auth headers and catches /releases/latest and 404", async () => {
    const extracted = extractDownloadUrlsFromText(
      "sample.html",
      `<a download href="https://example.invalid/tool.tar.gz?a=1&amp;b=2">get</a>
       <a href="https://example.invalid/get-app" download>app</a>
       <a download href='https://example.invalid/single.zip'>single</a>
       <a download data-href="https://example.invalid/ignore-data-attr">nope</a>
       curl -fsSL https://example.invalid/install.sh
       curl -fsSLO \\
         https://example.invalid/continued.sh
       curl -H "Origin: https://example.invalid" https://example.invalid/header-test.sh
       curl -fsSL https://&lt;your-host&gt;/install.sh
       Use curl to check https://itsnormal.ai/support.
       &lt;https://example.invalid/org/repo/releases/download/v1.0.0/app.zip&gt;
       https://example.invalid/org/repo/releases/download/v1.0.0/extra.tar.xz
       https://&lt;your-host&gt;/releases/download/v1.0.0/skip.zip`,
    );
    expect(extracted.map((x) => x.url)).toEqual([
      "https://example.invalid/tool.tar.gz?a=1&b=2",
      "https://example.invalid/get-app",
      "https://example.invalid/single.zip",
      "https://example.invalid/install.sh",
      "https://example.invalid/continued.sh",
      "https://example.invalid/header-test.sh",
      "https://example.invalid/org/repo/releases/download/v1.0.0/app.zip",
      "https://example.invalid/org/repo/releases/download/v1.0.0/extra.tar.xz",
    ]);

    const seenHeaders: Array<{ url: string; method: string; auth: string | null }> = [];
    const mockFetch = async (url: string, init: RequestInit): Promise<Response> => {
      const headers = new Headers(init.headers);
      seenHeaders.push({ url, method: String(init.method), auth: headers.get("authorization") });
      if (url.endsWith("/ok.tar.gz")) return new Response(null, { status: 200 });
      if (url.endsWith("/head-405.tar.gz")) {
        return new Response(null, { status: init.method === "HEAD" ? 405 : 206 });
      }
      return new Response(null, { status: 404 });
    };

    const results = await checkDownloadUrls(
      [
        { file: "a.html", url: "https://example.invalid/releases/latest/download/a.tar.gz" },
        { file: "a2.html", url: "https://example.invalid/releases/latest" },
        { file: "b.html", url: "https://example.invalid/ok.tar.gz" },
        { file: "c.html", url: "https://example.invalid/head-405.tar.gz" },
        { file: "d.html", url: "https://example.invalid/missing.tar.gz" },
      ],
      { fetchImpl: mockFetch, retries: 0, retryDelayMs: 0 },
    );

    expect(results[0]?.ok).toBe(false);
    expect(results[0]?.error).toContain("/releases/latest");
    expect(results[1]?.ok).toBe(false);
    expect(results[1]?.error).toContain("/releases/latest");
    expect(results[2]).toEqual({ url: "https://example.invalid/ok.tar.gz", ok: true, status: 200, method: "HEAD" });
    expect(results[3]).toEqual({ url: "https://example.invalid/head-405.tar.gz", ok: true, status: 206, method: "GET" });
    expect(results[4]?.ok).toBe(false);
    expect(results[4]?.status).toBe(404);
    expect(seenHeaders.every((h) => h.auth === null)).toBe(true);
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
