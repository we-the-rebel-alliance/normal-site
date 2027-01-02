import { afterAll, describe, expect, test } from "bun:test";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  assertCustomerSafe,
  assertNoPrivateMarkers,
  assertPublicSafe,
  buildDocsHub,
  buildSchemaNode,
  classifyOperationAuth,
  csvCell,
  deriveContractMajor,
  extractOperations,
  extractSecuritySchemes,
  resolvePathItem,
  resolvePointer,
  schemaExample,
  toCsv,
  validateProfile,
} from "./docs-hub.ts";
import { buildSite } from "./build.ts";

const fixtures = path.join(import.meta.dir, "fixtures", "docs-hub");
const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

function tempDir(prefix = "docs-hub-test-"): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function profile(name: "acme" | "normal"): Record<string, any> {
  return JSON.parse(readFileSync(path.join(fixtures, `${name}.profile.json`), "utf8"));
}

function listFiles(dir: string, prefix = ""): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...listFiles(path.join(dir, entry.name), rel));
    else files.push(rel);
  }
  return files.sort();
}

function readTextFiles(dir: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const rel of listFiles(dir)) {
    if (/\.(?:woff2)$/u.test(rel)) continue;
    map.set(rel, readFileSync(path.join(dir, rel), "utf8"));
  }
  return map;
}


function parseFilterItems(html: string): Array<{ dataset: Record<string, string>; textContent: string }> {
  const items: Array<{ dataset: Record<string, string>; textContent: string }> = [];
  for (const match of html.matchAll(/<[^>]*\bdata-filter-item\b[^>]*>/gu)) {
    const dataset: Record<string, string> = {};
    for (const attr of match[0].matchAll(/([a-zA-Z0-9:_-]+)="([^"]*)"/gu)) {
      const name = attr[1]!;
      if (!name.startsWith("data-")) continue;
      const key = name.slice(5).replace(/-([a-z])/gu, (_m, ch: string) => ch.toUpperCase());
      const value = attr[2]!
        .replaceAll("&quot;", '"')
        .replaceAll("&#39;", "'")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&amp;", "&");
      dataset[key] = value;
    }
    items.push({ dataset, textContent: "" });
  }
  return items;
}

function loadFilterEngine(js: string): {
  lowerTerm(value: unknown): string;
  matchesItem(item: { dataset: Record<string, string>; textContent: string }, filters: Record<string, unknown>): boolean;
  MULTI_SEP: string;
} {
  const instrumented = js.replace(
    /\}\)\(\);\s*$/u,
    '  globalThis.__docsHubFilter = { lowerTerm: lowerTerm, matchesItem: matchesItem, MULTI_SEP: MULTI_SEP };\n})();',
  );
  expect(instrumented).not.toBe(js);
  const factory = new Function("document", "window", "navigator", instrumented);
  factory(undefined, undefined, undefined);
  const engine = (globalThis as { __docsHubFilter?: ReturnType<typeof loadFilterEngine> }).__docsHubFilter;
  if (!engine) throw new Error("hub.js did not expose its filter engine for tests");
  return engine;
}

function build(name: "acme" | "normal", input = fixtures): { outDir: string; files: Map<string, string>; raw: Record<string, any> } {
  const outDir = tempDir(`docs-hub-${name}-`);
  const raw = profile(name);
  buildDocsHub(raw, input, outDir);
  return { outDir, files: readTextFiles(outDir), raw };
}

describe("brand-neutral docs hub", () => {
  const acme = build("acme");
  const normal = build("normal");

  test("renders the four-service pilot with every specification, export and asset", () => {
    for (const rel of [
      "index.html",
      "operations/index.html",
      "matrix/index.html",
      "products/identity/index.html",
      "products/models/index.html",
      "products/artifacts/index.html",
      "products/messaging/index.html",
      "openapi/identity/http.json",
      "openapi/models/http.json",
      "openapi/artifacts/http.json",
      "openapi/artifacts/studio.json",
      "openapi/messaging/relay.json",
      "openapi/messaging/messagingd.json",
      "downloads/api.csv",
      "downloads/features.csv",
      "llms.txt",
      "inventory.json",
      "assets/hub.css",
      "assets/hub.js",
      "assets/theme.js",
      "assets/brand.css",
      "assets/brand-mark.svg",
      "assets/fonts/InterVariable-Latin.woff2",
      "assets/fonts/OpenMono-Regular-Latin.woff2",
      "assets/fonts/Inter-OFL.txt",
      "assets/fonts/OpenMono-OFL.txt",
    ]) {
      expect({ file: rel, exists: existsSync(path.join(acme.outDir, rel)) }).toEqual({ file: rel, exists: true });
    }
    const inventory = JSON.parse(acme.files.get("inventory.json")!);
    expect(inventory.schema).toBe("docs-hub.inventory/v1");
    expect(Object.keys(inventory.files).length).toBeGreaterThan(20);
    for (const spec of ["identity/http", "models/http", "artifacts/http", "artifacts/studio", "messaging/relay", "messaging/messagingd"]) {
      const specDoc = JSON.parse(acme.files.get(`openapi/${spec}.json`)!);
      expect(specDoc.openapi).toStartWith("3.1");
      expect(specDoc.paths).toBeTruthy();
    }
  });

  test("handles missing operationId, Path Item aliases, multi-spec services and Studio-only data", () => {
    const identity = acme.files.get("products/identity/index.html")!;
    expect(identity).toContain('id="op/identity:http:1:GET:/v1/features"');
    expect(identity).toContain('id="op/identity:http:1:GET:/.well-known/jwks.json"');
    expect(identity).toContain("operationId: absent from the document");
    expect(identity).toContain("Identity HTTP API");

    const models = acme.files.get("products/models/index.html")!;
    expect(models).toContain('id="op/models:http:1:GET:/router/v1/models"');
    expect(models).toContain('id="op/models:http:1:GET:/models/v1/models"');
    expect(models).toContain("Path Item alias of <code>/router/v1/models</code>");
    expect(models).toContain('id="op/models:http:1:PUT:/router/v1/budgets"');
    expect(models).toContain('id="op/models:http:1:PUT:/models/v1/budgets"');
    const modelKeys = [...models.matchAll(/data-op-key="([^"]+)"/gu)].map((match) => match[1]);
    expect(new Set(modelKeys).size).toBe(18);
    expect(modelKeys.filter((key) => key!.includes(":/models/v1/")).length).toBeGreaterThan(3);

    const messaging = acme.files.get("products/messaging/index.html")!;
    expect(messaging).toContain('data-spec="relay"');
    expect(messaging).toContain('data-spec="messagingd"');
    expect(messaging).toContain("Relay listener");
    expect(messaging).toContain("Local daemon socket");
    expect(messaging).toContain('id="op/messaging:relay:1:GET:/v1/audit"');
    expect(messaging).toContain('id="op/messaging:messagingd:1:POST:/v1/device.status"');

    const artifacts = acme.files.get("products/artifacts/index.html")!;
    expect(artifacts).toContain('data-spec="http"');
    expect(artifacts).toContain('data-spec="studio"');
    expect(artifacts).toContain('id="op/artifacts:http:2:GET:/v1/health"');
    expect(artifacts).toContain('id="op/artifacts:studio:1:GET:/api/change-requests/{id}"');
    expect(artifacts).toContain("AF-F-027");
    expect(artifacts).toContain("Studio console browser data");
    expect(artifacts).toContain("Same-origin browser session on a Studio host");
  });

  test("states authentication honestly and never invents unauthenticated for omitted security", () => {
    const identity = acme.files.get("products/identity/index.html")!;
    expect(identity).toContain("auth: unspecified in spec");
    expect(identity).toContain("auth: requires bearerAuth");
    expect(identity).not.toContain("auth: unauthenticated");

    const artifacts = acme.files.get("products/artifacts/index.html")!;
    expect(artifacts).toContain("auth: none declared");
    expect(artifacts).toContain("auth: requires bearerAuth");
    expect(artifacts).toContain("auth: unspecified in spec");
    expect(artifacts).toContain("omits security blocks");

    const messaging = acme.files.get("products/messaging/index.html")!;
    expect(messaging).toContain("auth: requires BearerAuth");
    expect(messaging).toContain("auth: requires MessagingDeviceAuth");
    expect(messaging).toContain("auth: unspecified in spec");
  });

  test("links features to operations across bricks and shows the four-axis status model", () => {
    const matrix = acme.files.get("matrix/index.html")!;
    for (const axis of ["lifecycle", "release", "proof", "runtime", "modes", "contract"]) {
      expect(matrix).toContain(`data-axis="${axis}"`);
    }
    expect(matrix).toContain('id="feature/artifacts/AF-F-027"');
    expect(matrix).toContain('href="/products/artifacts/#op/artifacts:http:2:GET:/v1/health"');
    expect(matrix).toContain('id="feature/identity/IDN-F-001"');
    expect(matrix).toContain('href="/products/identity/#op/identity:http:1:GET:/.well-known/jwks.json"');
    expect(matrix).toContain('id="feature/messaging/MSG-F-006"');
    expect(matrix).toContain('href="/products/messaging/#op/messaging:relay:1:GET:/v1/connect"');
    expect(matrix).toContain('id="feature/models/MDL-F-002"');
    expect(matrix).toContain('href="/products/models/#op/models:http:1:GET:/router/v1/models"');
    expect(matrix).toContain('href="/products/models/#op/models:http:1:GET:/models/v1/models"');
    expect(matrix).toContain("No API binding");
    expect(matrix).not.toContain(">unresolved<");

    const artifacts = acme.files.get("products/artifacts/index.html")!;
    expect(artifacts).toContain('href="#feature/AF-F-027"');
    expect(artifacts).toContain("Linked features");
    const identity = acme.files.get("products/identity/index.html")!;
    expect(identity).toContain("OpenID Connect discovery and signing keys");
    expect(identity).toContain("Local bootstrap");
    expect(identity).toContain("oidc");
    expect(identity).toContain("Conformance");
  });

  test("writes formula-safe CSV exports and a curated llms.txt per brand", () => {
    const featureCsv = acme.files.get("downloads/features.csv")!;
    const apiCsv = acme.files.get("downloads/api.csv")!;
    expect(featureCsv.split("\n").filter(Boolean).length).toBe(1 + 25);
    const apiLines = apiCsv.split("\n").filter(Boolean);
    expect(apiLines.length).toBe(1 + 58);
    expect(apiLines[0]).toContain("canonical_key");
    expect(apiLines[0]).toContain("auth_label");
    expect(apiLines.some((line) => line.includes("identity:http:1:GET:/v1/features"))).toBe(true);

    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+cmd")).toBe("'+cmd");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@user")).toBe("'@user");
    expect(csvCell("a,b\"c")).toBe('"a,b""c"');
    expect(toCsv([["=SUM(A1)", "safe"]])).toBe("'=SUM(A1),safe\n");

    const llms = acme.files.get("llms.txt")!;
    expect(llms).toContain("# Acme Agent Cloud");
    expect(llms).toContain("Canonical: https://docs.acme.invalid/");
    expect(llms).toContain("[Product page](products/identity/index.html)");
    expect(llms).toContain("[OpenAPI Identity HTTP API](openapi/identity/http.json)");
    expect(llms).toContain("[Feature matrix](matrix/index.html)");
    expect(llms).toContain("AF-F-027");
    expect(llms).not.toMatch(/itsnormal|normal|toqan|jelly/iu);
    const normalLlms = normal.files.get("llms.txt")!;
    expect(normalLlms).toContain("# Normal Docs");
    expect(normalLlms).toContain("Canonical: https://docs.itsnormal.ai/");
    expect(normalLlms).toContain("[Feature matrix](matrix/index.html)");
  });

  test("proves white-label brand neutrality with zero leaks and zero external hosts", () => {
    const forbidden = /itsnormal|normal|toqan|jelly|rebel-docs|cargo test/iu;
    for (const [file, content] of acme.files) {
      expect({ file, leak: forbidden.test(content) }).toEqual({ file, leak: false });
    }
    expect(normal.files.get("index.html")!).toContain("Normal Docs");
    expect(normal.files.get("assets/brand.css")!).toContain("#2563eb");
    expect(acme.files.get("assets/brand.css")!).toContain("#0f766e");
    expect(acme.files.get("assets/brand.css")!).toContain("--brand-radius: 8px");
    expect(acme.files.get("assets/hub.css")!).toContain("--brand-bg:");
    expect(acme.files.get("assets/hub.css")!).toContain("--brand-font-mono: \"OpenMono\"");
    expect(acme.files.get("assets/hub.css")!).toContain("/assets/fonts/InterVariable-Latin.woff2");
    expect(acme.files.get("assets/hub.css")!).not.toMatch(/fonts\.googleapis|fonts\.gstatic|unpkg\.com|jsdelivr|cdnjs|@import|url\(\s*["']?https?:/iu);

    for (const site of [acme, normal]) {
      for (const [file, content] of site.files) {
        expect({ file, cdn: /fonts\.googleapis|fonts\.gstatic|unpkg\.com|jsdelivr|cdnjs/iu.test(content) }).toEqual({ file, cdn: false });
        if (file.endsWith(".html")) {
          expect(content).not.toMatch(/<script[^>]+src="https?:\/\//iu);
          expect(content).not.toMatch(/<link[^>]+rel="stylesheet"[^>]+href="https?:\/\//iu);
          expect(content).not.toMatch(/\b(?:src|href)="\/\/(?!\/)/u);
        }
      }
    }
    expect(acme.files.get("index.html")!).not.toContain("Normal Docs");
    expect(acme.files.get("assets/brand.css")!).not.toContain("#2563eb");
  });

  test("fails closed for public-builder when a product, row or witness is private", () => {
    const privateProduct = structuredClone(acme.raw);
    privateProduct.products[0].visibility = "private";
    const outProduct = path.join(tempDir("docs-hub-refuse-"), "out");
    expect(() => buildDocsHub(privateProduct, fixtures, outProduct)).toThrow(/private product/iu);
    expect(existsSync(outProduct)).toBe(false);

    const privateWitness = structuredClone(acme.raw);
    privateWitness.products.find((product: any) => product.id === "artifacts").featureMatrix.file = "artifacts.private.features.json";
    const outWitness = path.join(tempDir("docs-hub-refuse-"), "out");
    expect(() => buildDocsHub(privateWitness, fixtures, outWitness)).toThrow(/witness|visibility|path/iu);
    expect(existsSync(outWitness)).toBe(false);

    const inputDir = tempDir("docs-hub-input-");
    cpSync(fixtures, inputDir, { recursive: true });
    writeFileSync(
      path.join(inputDir, "private-visibility.features.json"),
      JSON.stringify({
        schema: "rebel.feature-matrix/v1",
        features: [
          {
            id: "IDN-X-001",
            title: "Hidden row",
            domain: "probes",
            status: "Active",
            modes: ["All"],
            openapi_ops: [],
            visibility: "private",
            notes: "Private marker row.",
          },
        ],
      }),
    );
    const privateRow = structuredClone(acme.raw);
    privateRow.products.find((product: any) => product.id === "identity").featureMatrix.file = "private-visibility.features.json";
    const outRow = path.join(tempDir("docs-hub-refuse-"), "out");
    expect(() => buildDocsHub(privateRow, inputDir, outRow)).toThrow(/private/iu);
    expect(existsSync(outRow)).toBe(false);

    writeFileSync(
      path.join(inputDir, "internal-path.features.json"),
      JSON.stringify({
        schema: "rebel.feature-matrix/v1",
        features: [
          {
            id: "IDN-X-002",
            title: "Internal path row",
            domain: "probes",
            status: "Active",
            modes: ["All"],
            openapi_ops: [],
            path: "crates/identity-http/src/bootstrap.rs",
            notes: "Row with an internal path.",
          },
        ],
      }),
    );
    const internalPath = structuredClone(acme.raw);
    internalPath.products.find((product: any) => product.id === "identity").featureMatrix.file = "internal-path.features.json";
    const outPath = path.join(tempDir("docs-hub-refuse-"), "out");
    expect(() => buildDocsHub(internalPath, inputDir, outPath)).toThrow(/path|internal/iu);
    expect(existsSync(outPath)).toBe(false);
  });

  test("allows private engineering inputs and renders evidence without leaking to public-builder", () => {
    const raw = structuredClone(acme.raw);
    raw.audience = "private-engineering";
    const artifacts = raw.products.find((product: any) => product.id === "artifacts");
    artifacts.visibility = "private";
    artifacts.featureMatrix.file = "artifacts.private.features.json";
    const outDir = tempDir("docs-hub-private-");
    buildDocsHub(raw, fixtures, outDir);
    const matrix = readFileSync(path.join(outDir, "matrix/index.html"), "utf8");
    expect(matrix).toContain("crates/artifacts-actions/Cargo.toml");
    expect(matrix).toContain("cargo test -p artifacts-actions");
    expect(readFileSync(path.join(outDir, "products/artifacts/index.html"), "utf8")).toContain("visibility-private");
    expect(matrix).toContain("witnesses");
  });

  test("composes a one-service subset and stays deterministic", () => {
    const raw = profile("acme");
    raw.products = raw.products.filter((product: any) => product.id === "identity");
    const outA = tempDir("docs-hub-subset-");
    const outB = tempDir("docs-hub-subset-");
    buildDocsHub(raw, fixtures, outA);
    buildDocsHub(raw, fixtures, outB);
    const filesA = readTextFiles(outA);
    const filesB = readTextFiles(outB);
    expect([...filesA.keys()]).toEqual([...filesB.keys()]);
    expect(filesA.get("inventory.json")).toBe(filesB.get("inventory.json"));
    expect(filesA.has("products/models/index.html")).toBe(false);
    expect(filesA.has("openapi/messaging/relay.json")).toBe(false);
    expect(filesA.get("index.html")!).toContain("Identity");
    expect(filesA.get("index.html")!).not.toContain("Messaging");
    expect(filesA.get("llms.txt")!).toContain("IDN-F-001");
    expect(filesA.get("llms.txt")!).not.toContain("MDL-F-001");
    expect(filesA.get("downloads/features.csv")!.split("\n").filter(Boolean).length).toBe(1 + 6);
    expect(filesA.get("downloads/api.csv")!.split("\n").filter(Boolean).length).toBe(1 + 12);
  });

  test("routes every internal link and keeps progressive enhancement readable without JavaScript", () => {
    for (const site of [acme, normal]) {
      for (const [file, content] of site.files) {
        if (!file.endsWith(".html")) continue;
        for (const match of content.matchAll(/href="(\/[^"#?]*)"/gu)) {
          const href = match[1]!;
          const direct = path.join(site.outDir, href.replace(/^\/+/u, ""));
          const exists = existsSync(direct) || existsSync(path.join(direct, "index.html"));
          expect({ file, href, exists }).toEqual({ file, href, exists: true });
        }
        expect(content).toContain('src="/assets/hub.js"');
        expect(content).toContain('src="/assets/theme.js"');
        expect(content).toContain("Content-Security-Policy");
        expect(content).toContain("script-src 'self'");
        expect(content).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/iu);
        expect(content).toContain('href="/assets/hub.css"');
        expect(content).toContain('href="/assets/brand.css"');
      }
    }
    const models = acme.files.get("products/models/index.html")!;
    expect(models).toContain("<details class=\"op\"");
    expect(models).toContain("Copy permalink");
    expect(models).toContain("curl -X");
    expect(models).toContain("data-filter-scope");
    expect(models).toContain("<noscript>");
    expect(models).toContain("schema-tree");
    expect(models).toContain("Example JSON");
    const js = acme.files.get("assets/hub.js")!;
    expect(() => new Function(js)).not.toThrow();
    expect(js).toContain("data-copy-permalink");
    expect(js).toContain("data-filter-scope");
    expect(js).toContain("hashchange");
  });

  test("handles component Path Item references, recursive schemas and listener policy auth", () => {
    const document: Record<string, any> = {
      openapi: "3.1.0",
      info: { title: "Tiny", version: "1.0.0" },
      paths: {
        "/alias/{id}": { $ref: "#/components/pathItems/Alias" },
        "/base/{id}": {
          get: {
            summary: "Base",
            responses: { "200": { description: "ok" } },
            security: [{ bearerAuth: [] }],
          },
          post: {
            summary: "Open",
            responses: { "200": { description: "ok" } },
          },
        },
      },
      components: {
        pathItems: { Alias: { $ref: "#/paths/~1base~1{id}" } },
        securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } },
        schemas: {
          Node: {
            type: "object",
            properties: { next: { $ref: "#/components/schemas/Node" } },
          },
        },
      },
    };
    const resolved = resolvePathItem(document, "/alias/{id}");
    expect(resolved.aliasOf).toBe("/base/{id}");
    expect(resolved.item.get).toBeTruthy();
    const tree = buildSchemaNode(document, { $ref: "#/components/schemas/Node" });
    expect(tree.kind).toBe("object");
    expect(tree.properties?.[0]?.schema.kind).toBe("cycle");
    expect(classifyOperationAuth({}, { openapi: "3.1.0" }).label).toBe("unspecified in spec");
    expect(classifyOperationAuth({}, { openapi: "3.1.0" }, "local socket").kind).toBe("policy");
    expect(classifyOperationAuth({ security: [] }, { openapi: "3.1.0" }).kind).toBe("none");
    expect(classifyOperationAuth({}, { openapi: "3.1.0", security: [{ bearerAuth: [] }] }).kind).toBe("declared");
    const operations = extractOperations(
      "tiny",
      "http",
      "Tiny API",
      undefined,
      { auth: "local socket" },
      undefined,
      {
        id: "http",
        label: "Tiny API",
        contractMajor: 1,
        document,
        rawText: "",
        sourceFile: "tiny.json",
      },
    );
    const aliasGet = operations.find((operation) => operation.path === "/alias/{id}" && operation.method === "GET");
    expect(aliasGet?.auth.kind).toBe("declared");
    const basePost = operations.find((operation) => operation.path === "/base/{id}" && operation.method === "POST");
    expect(basePost?.auth.kind).toBe("policy");
    expect(basePost?.auth.label).toContain("local socket");
    expect(operations.some((operation) => operation.canonicalKey === "tiny:http:1:GET:/alias/{id}")).toBe(true);
  });

  test("keeps the base public site build free of docs hub files", () => {
    const outDir = tempDir("base-site-");
    buildSite(outDir);
    const files = listFiles(outDir);
    expect(files.filter((file) => /^(?:products|openapi|downloads|matrix|operations)\//u.test(file))).toEqual([]);
    expect(files.filter((file) => file.startsWith("assets/hub") || file === "assets/brand.css")).toEqual([]);
    expect(files.some((file) => file === "llms.txt")).toBe(true);
  });

  test("renders safe, scheme- and transport-aware curl templates", () => {
    const decode = (text: string) =>
      text.replaceAll("&#39;", "'").replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
    const models = decode(acme.files.get("products/models/index.html")!);
    expect(models).toContain("curl -X GET -g 'https://models.example.invalid/v1/features'");
    const featureCurlAt = models.indexOf("curl -X GET -g 'https://models.example.invalid/v1/features'");
    const featureCurl = models.slice(featureCurlAt, models.indexOf("</code>", featureCurlAt));
    expect(featureCurl).not.toContain("Authorization: Bearer");
    const keysCurlAt = models.indexOf("curl -X GET -g 'https://models.example.invalid/router/v1/keys/{id}'");
    expect(keysCurlAt).toBeGreaterThan(-1);
    expect(models.slice(keysCurlAt, models.indexOf("</code>", keysCurlAt))).toContain("Authorization: Bearer <TOKEN>");

    const artifacts = decode(acme.files.get("products/artifacts/index.html")!);
    expect(artifacts).toContain('auth: requires bearerAuth (document default)');
    const healthAt = artifacts.indexOf("curl -X GET -g 'https://artifacts.example.invalid/v1/health'");
    expect(healthAt).toBeGreaterThan(-1);
    expect(artifacts.slice(healthAt, artifacts.indexOf("</code>", healthAt))).not.toContain("Authorization: Bearer");

    const messaging = decode(acme.files.get("products/messaging/index.html")!);
    const auditAt = messaging.indexOf("curl -X GET -g 'https://relay.example.invalid/v1/audit'");
    expect(auditAt).toBeGreaterThan(-1);
    expect(messaging.slice(auditAt, messaging.indexOf("</code>", auditAt))).toContain("Authorization: Bearer <TOKEN>");
    const curlBlockAfter = (html: string, marker: string) => {
      const opAt = html.indexOf(marker);
      expect(opAt).toBeGreaterThan(-1);
      const codeAt = html.indexOf('id="curl-', opAt);
      expect(codeAt).toBeGreaterThan(-1);
      return html.slice(codeAt, html.indexOf("</code>", codeAt));
    };
    const iceCurl = curlBlockAfter(messaging, 'id="op/messaging:relay:1:GET:/v1/ice-servers"');
    expect(iceCurl).toContain("curl -X GET -g 'https://relay.example.invalid/v1/ice-servers'");
    expect(iceCurl).toContain("MessagingDeviceAuth");
    expect(iceCurl).toContain("apiKey");
    expect(iceCurl).not.toContain("Authorization: Bearer");

    const daemonCurl = curlBlockAfter(messaging, 'id="op/messaging:messagingd:1:POST:/v1/device.status"');
    expect(daemonCurl).toContain("curl -X POST -g --http2-prior-knowledge --unix-socket '<socket-path>' 'http://localhost/v1/device.status'");
    expect(daemonCurl).toContain("Socket-only listener");
    expect(daemonCurl).not.toContain("127.0.0.1");
  });

  test("validates runtimePath and rejects control characters in OpenAPI path keys", () => {
    const badRuntime = structuredClone(acme.raw);
    badRuntime.products[0].specs[0].runtimePath = "/v1/has space";
    expect(() => validateProfile(badRuntime)).toThrow(/runtimePath/iu);
    const badRuntimeUrl = structuredClone(acme.raw);
    badRuntimeUrl.products[0].specs[0].runtimePath = "http://identity.example.invalid";
    expect(() => validateProfile(badRuntimeUrl)).toThrow(/https/iu);
    const badContract = structuredClone(acme.raw);
    badContract.products[0].specs[0].contractMajor = "1.2";
    expect(() => validateProfile(badContract)).toThrow(/contractMajor/iu);

    const documentWithControl = {
      openapi: "3.1.0",
      info: { title: "Unsafe", version: "1.0.0" },
      paths: { "/bad\npath": { get: { responses: { "200": { description: "ok" } } } } },
    };
    expect(() =>
      extractOperations("unsafe", "http", "Unsafe API", undefined, undefined, undefined, {
        id: "http",
        label: "Unsafe API",
        document: documentWithControl,
        rawText: "",
        sourceFile: "unsafe.json",
      }),
    ).toThrow(/control character/iu);
  });

  test("rejects symlinks that escape the input directory", () => {
    const outside = tempDir("docs-hub-outside-");
    writeFileSync(path.join(outside, "secret.openapi.json"), readFileSync(path.join(fixtures, "identity.openapi.json")));
    const inputDir = tempDir("docs-hub-input-");
    cpSync(fixtures, inputDir, { recursive: true });
    symlinkSync(path.join(outside, "secret.openapi.json"), path.join(inputDir, "linked.openapi.json"));
    const raw = structuredClone(acme.raw);
    raw.products = raw.products.filter((product: any) => product.id === "identity");
    raw.products[0].specs[0].file = "linked.openapi.json";
    const outDir = path.join(tempDir("docs-hub-refuse-"), "out");
    expect(() => buildDocsHub(raw, inputDir, outDir)).toThrow(/escapes/iu);
    expect(existsSync(outDir)).toBe(false);
  });

  test("rejects arbitrary or obfuscated themeCss and accepts safe --brand-* overrides", () => {
    const cases = [
      ':root { --brand-x: url(/*x*/"https://evil.invalid/x"); }',
      '@\\69 mport "https://evil.invalid/a.css";',
      ':root { --brand-x: image-set("https://evil.invalid/a.png"); }',
      "body { background: #fff; }",
      ":root { --brand-x: expression(alert(1)); }",
      ":root { --brand-x: data:text/css,x; }",
      ":root { --brand-x: #fff; } body { color: red; }",
      ':root { --brand-font: "a/*"; } body { background: url(https://evil.invalid/exfil); } :root { --brand-y: "*/b"; }',
      `:root { --brand-font: "Inter'; }`,
      `:root { --brand-font: 'Inter"; }`,
      ":root { --brand-radius: 8px; /* comment */ }",
    ];
    for (const css of cases) {
      const raw = structuredClone(acme.raw);
      raw.brand.themeCss = css;
      const out = path.join(tempDir("docs-hub-theme-"), "out");
      expect({ css, threw: (() => { try { buildDocsHub(raw, fixtures, out); return false; } catch { return true; } })() }).toEqual({ css, threw: true });
    }
    const goodRaw = structuredClone(acme.raw);
    goodRaw.brand.themeCss = ':root { --brand-radius: 6px; --brand-font: "Inter", system-ui, sans-serif; }';
    const outGood = tempDir("docs-hub-theme-ok-");
    buildDocsHub(goodRaw, fixtures, outGood);
    expect(readFileSync(path.join(outGood, "assets/brand.css"), "utf8")).toContain("--brand-radius: 6px;");
    expect(readFileSync(path.join(outGood, "assets/brand.css"), "utf8")).toContain('--brand-font: "Inter", system-ui, sans-serif;');

    const inputDir = tempDir("docs-hub-theme-file-");
    cpSync(fixtures, inputDir, { recursive: true });
    writeFileSync(path.join(inputDir, "look--brand-theme.css"), ":root { --brand-radius: 10px; }\n");
    const fileRaw = structuredClone(acme.raw);
    fileRaw.brand.themeCss = "look--brand-theme.css";
    const outFile = tempDir("docs-hub-theme-file-out-");
    buildDocsHub(fileRaw, inputDir, outFile);
    const brandCss = readFileSync(path.join(outFile, "assets/brand.css"), "utf8");
    expect(brandCss).toContain("--brand-radius: 10px;");
    expect(brandCss).toContain("/* Profile theme overrides. */\n:root {\n  --brand-radius: 10px;\n}");
    const untidyRaw = structuredClone(acme.raw);
    untidyRaw.brand.themeCss = '  :root{--brand-radius:6px;--brand-font:"Inter",system-ui}  ';
    const outUntidy = tempDir("docs-hub-theme-untidy-");
    buildDocsHub(untidyRaw, fixtures, outUntidy);
    const canonicalCss = readFileSync(path.join(outUntidy, "assets/brand.css"), "utf8");
    expect(canonicalCss).toContain("/* Profile theme overrides. */\n:root {\n  --brand-radius: 6px;\n  --brand-font: \"Inter\",system-ui;\n}");
  });

  test("blocks duplicate keys, private visibility markers, gates and internal paths in public-builder", () => {
    expect(() => assertPublicSafe("visibility: private # comment", "t")).toThrow(/visibility/iu);
    expect(() => assertPublicSafe({ visibility: " private " }, "t")).toThrow(/visibility|public/iu);
    expect(() => assertPublicSafe({ visibility: " public " }, "t")).toThrow(/visibility|public/iu);
    expect(() => assertPublicSafe({ "x-visibility": " public " }, "t")).toThrow(/visibility|public/iu);
    expect(() => assertPublicSafe("visibility: \" public \"", "t")).toThrow(/visibility|public/iu);
    expect(() => assertPublicSafe("Run cargo test -p artifacts-actions", "t")).toThrow(/verification command/iu);
    expect(() => assertPublicSafe("Run vitest --watch", "t")).toThrow(/verification command/iu);
    expect(() => assertPublicSafe("Run make verify", "t")).toThrow(/verification command/iu);
    expect(() => assertPublicSafe({ "x-visibility": "private" }, "t")).toThrow(/visibility/iu);
    expect(() => assertPublicSafe({ "x-internal": true }, "t")).toThrow(/internal/iu);
    expect(() => assertPublicSafe({ witness: ["source"] }, "t")).toThrow(/witness/iu);
    expect(() => assertPublicSafe({ witnesses: [{ path: "src/lib.rs" }] }, "t")).toThrow(/witness/iu);
    expect(() => assertPublicSafe("./crates/foo/src/lib.rs", "t")).toThrow(/internal source path/iu);
    expect(() => assertPublicSafe("[crates/foo]", "t")).toThrow(/internal source path/iu);
    expect(() => assertPublicSafe("/workspaces/foo/bar", "t")).toThrow(/local filesystem/iu);
    expect(() => assertPublicSafe("C:\\Users\\person\\file", "t")).toThrow(/local filesystem/iu);
    expect(() => assertPublicSafe("https://github.com/org/repo/commit/abc1234", "t")).toThrow(/witness/iu);
    expect(() => assertPublicSafe("https://github.com/org/repo/tree/main/x", "t")).toThrow(/witness/iu);
    expect(() => assertPublicSafe("https://raw.githubusercontent.com/org/repo/main/x", "t")).toThrow(/witness/iu);
    expect(() => assertPublicSafe({ "crates/foo": "x" }, "t")).toThrow(/internal source path/iu);

    const inputDir = tempDir("docs-hub-dup-");
    cpSync(fixtures, inputDir, { recursive: true });
    writeFileSync(
      path.join(inputDir, "duplicate.openapi.json"),
      '{"openapi":"3.1.0","openapi":"3.1.0","info":{"title":"T","version":"1.0.0"},"paths":{"/v1/x":{"get":{"responses":{"200":{"description":"ok"}}}}}}',
    );
    const baseProfile = structuredClone(acme.raw);
    baseProfile.products = baseProfile.products.filter((product: any) => product.id === "identity");
    delete baseProfile.products[0].featureMatrix;
    delete baseProfile.products[0].capabilities;
    delete baseProfile.products[0].conformance;
    delete baseProfile.products[0].cookbooks;
    const duplicateProfile = structuredClone(baseProfile);
    duplicateProfile.products[0].specs = [{ id: "http", label: "Dup", file: "duplicate.openapi.json" }];
    const outDup = path.join(tempDir("docs-hub-refuse-"), "out");
    expect(() => buildDocsHub(duplicateProfile, inputDir, outDup)).toThrow(/duplicate/iu);
    expect(existsSync(outDup)).toBe(false);

    writeFileSync(
      path.join(inputDir, "compact.openapi.json"),
      '{"openapi":"3.1.0","info":{"title":"T","version":"1.0.0"},"paths":{"/v1/x":{"get":{"operationId":"x","responses":{"200":{"description":"ok"}}}}}}',
    );
    const canonicalProfile = structuredClone(baseProfile);
    canonicalProfile.products[0].specs = [{ id: "http", label: "Compact", file: "compact.openapi.json" }];
    const outCanonical = tempDir("docs-hub-canonical-");
    buildDocsHub(canonicalProfile, inputDir, outCanonical);
    const canonicalFile = readFileSync(path.join(outCanonical, "openapi/identity/http.json"), "utf8");
    expect(canonicalFile).toBe(`${JSON.stringify(JSON.parse(canonicalFile), null, 2)}\n`);

    for (const badVisibility of [" private ", "", "internal"]) {
      const matrixFile = `bad-vis-${badVisibility.trim() || "empty"}.features.json`;
      writeFileSync(
        path.join(inputDir, matrixFile),
        JSON.stringify({ schema: "x", features: [{ id: "X-1", title: "X", status: "Active", modes: ["All"], visibility: badVisibility }] }),
      );
      const raw = structuredClone(baseProfile);
      raw.products[0].featureMatrix = { file: matrixFile };
      const out = path.join(tempDir("docs-hub-refuse-"), "out");
      expect(() => buildDocsHub(raw, inputDir, out)).toThrow(/visibility|public/iu);
      expect(existsSync(out)).toBe(false);
    }

    writeFileSync(
      path.join(inputDir, "padded-public.features.json"),
      JSON.stringify({ schema: "x", features: [{ id: "X-P", title: "P", status: "Active", modes: ["All"], visibility: " public " }] }),
    );
    const paddedProfile = structuredClone(baseProfile);
    paddedProfile.products[0].featureMatrix = { file: "padded-public.features.json" };
    const outPadded = path.join(tempDir("docs-hub-refuse-"), "out");
    expect(() => buildDocsHub(paddedProfile, inputDir, outPadded)).toThrow(/visibility|public/iu);
    expect(existsSync(outPadded)).toBe(false);

    writeFileSync(
      path.join(inputDir, "notes-command.features.json"),
      JSON.stringify({
        schema: "x",
        features: [
          {
            id: "X-N",
            title: "Note command",
            status: "Active",
            modes: ["All"],
            notes: "Verify with cargo test -p artifacts-actions before release.",
          },
        ],
      }),
    );
    const notesProfile = structuredClone(baseProfile);
    notesProfile.products[0].featureMatrix = { file: "notes-command.features.json" };
    const outNotes = path.join(tempDir("docs-hub-refuse-"), "out");
    expect(() => buildDocsHub(notesProfile, inputDir, outNotes)).toThrow(/verification command/iu);
    expect(existsSync(outNotes)).toBe(false);

    writeFileSync(
      path.join(inputDir, "gate.features.json"),
      JSON.stringify({
        schema: "x",
        features: [{ id: "X-2", title: "Gate", status: "Active", modes: ["All"], gate: "cargo test -p x" }],
      }),
    );
    const gateProfile = structuredClone(baseProfile);
    gateProfile.products[0].featureMatrix = { file: "gate.features.json" };
    const outGate = path.join(tempDir("docs-hub-refuse-"), "out");
    expect(() => buildDocsHub(gateProfile, inputDir, outGate)).toThrow(/gate/iu);
    expect(existsSync(outGate)).toBe(false);
    for (const [file, content] of acme.files) {
      expect({ file, gate: /cargo test/iu.test(content) }).toEqual({ file, gate: false });
    }
  });

  test("hardens JSON Pointer resolution against prototype traversal and invalid array indices", () => {
    const document = { a: [{ b: 1 }], "": "root-key", nested: { "x/y": 2 } };
    expect(resolvePointer(document, "")).toBe(document);
    expect(resolvePointer(document, "#/nested/x~1y")).toBe(2);
    expect(resolvePointer(document, "#/")).toBe("root-key");
    expect(resolvePointer(document, "#/a/0/b")).toBe(1);
    expect(resolvePointer(document, "#/a/01/b")).toBeUndefined();
    expect(resolvePointer(document, "#/a/-1")).toBeUndefined();
    expect(resolvePointer(document, "#/a/1.0")).toBeUndefined();
    expect(resolvePointer({}, "#/__proto__")).toBeUndefined();
    expect(resolvePointer({}, "#/constructor")).toBeUndefined();
    expect(resolvePointer({ a: {} }, "#/a/toString")).toBeUndefined();
  });

  test("bounds examples and preserves composition, multi-type and reference fidelity", () => {
    const document: Record<string, any> = {
      openapi: "3.1.0",
      components: {
        examples: { Sample: { value: { ok: true } } },
        securitySchemes: {
          base: { type: "http", scheme: "bearer" },
          alias: { $ref: "#/components/securitySchemes/base" },
        },
        schemas: {
          Base: { type: "object", properties: { base: { type: "string" } }, required: ["base"] },
          Extended: {
            type: "object",
            allOf: [{ $ref: "#/components/schemas/Base" }],
            required: ["own"],
            additionalProperties: false,
            properties: {
              own: { type: "string" },
              maybe: { type: ["string", "null"] },
              multi: { type: ["string", "integer", "null"] },
            },
          },
          Wide: {
            type: "object",
            properties: Object.fromEntries(Array.from({ length: 30 }, (_value, index) => [`p${index}`, { type: "string" }])),
          },
          Ex: { type: "number", exclusiveMinimum: 0 },
          ExInt: { type: "integer", exclusiveMinimum: 0 },
        },
      },
      paths: {
        "/x": {
          get: {
            security: [{ alias: [] }],
            responses: {
              "200": {
                description: "ok",
                content: {
                  "application/json": {
                    schema: { type: "object" },
                    examples: { sample: { $ref: "#/components/examples/Sample" } },
                  },
                },
              },
            },
          },
        },
      },
    };
    const schemes = extractSecuritySchemes(document);
    expect(schemes.find((scheme) => scheme.name === "alias")).toMatchObject({ type: "http", scheme: "bearer" });
    const operations = extractOperations("p", "s", "T", undefined, undefined, undefined, {
      id: "s",
      label: "T",
      document,
      rawText: "",
      sourceFile: "t.json",
    });
    expect(operations[0]?.responses[0]?.content[0]?.examples).toEqual([{ ok: true }]);

    const duplicatePaths = structuredClone(document);
    duplicatePaths.paths["/x/"] = { get: { responses: { "200": { description: "dup" } } } };
    expect(() =>
      extractOperations("p", "s", "T", undefined, undefined, undefined, {
        id: "s",
        label: "T",
        document: duplicatePaths,
        rawText: "",
        sourceFile: "t.json",
      }),
    ).toThrow(/Duplicate canonical/iu);

    const externalDoc = {
      openapi: "3.1.0",
      info: { title: "T", version: "1.0.0" },
      paths: { "/x": { get: { responses: { "200": { $ref: "https://example.invalid/r.json" } } } } },
    };
    expect(() =>
      extractOperations("p", "s", "T", undefined, undefined, undefined, {
        id: "s",
        label: "T",
        document: externalDoc,
        rawText: "",
        sourceFile: "t.json",
      }),
    ).toThrow(/external/iu);

    const extended = buildSchemaNode(document, { $ref: "#/components/schemas/Extended" });
    expect(extended.kind).toBe("composition");
    expect(extended.properties?.map((property) => property.name)).toContain("own");
    expect(extended.required).toContain("own");
    expect(extended.additionalPropertiesAllowed).toBe(false);
    expect(extended.properties?.find((property) => property.name === "maybe")?.schema.types).toEqual(["string", "null"]);
    expect(extended.properties?.find((property) => property.name === "multi")?.schema.types).toEqual(["string", "integer", "null"]);
    const extendedExample = schemaExample(document, { $ref: "#/components/schemas/Extended" }) as Record<string, unknown>;
    expect(extendedExample.base).toBe("string");
    expect(extendedExample.own).toBe("string");
    const wideExample = schemaExample(document, { $ref: "#/components/schemas/Wide" }) as Record<string, unknown>;
    expect(Object.keys(wideExample).length).toBeLessThanOrEqual(16);
    expect(schemaExample(document, { $ref: "#/components/schemas/Ex" })).toBeGreaterThan(0);
    expect(schemaExample(document, { $ref: "#/components/schemas/ExInt" })).toBeGreaterThan(0);
    expect(schemaExample(document, { type: "string", examples: ["chosen", "other"] })).toBe("chosen");
    expect(() => buildSchemaNode(document, { $ref: "https://example.invalid/schema.json" })).toThrow(/external/iu);
    expect(() => schemaExample(document, { $ref: "https://example.invalid/schema.json" })).toThrow(/external/iu);

    expect(() =>
      deriveContractMajor({ id: "s", label: "T", contractMajor: "v1", document: {}, rawText: "", sourceFile: "t.json" }),
    ).toThrow(/contractMajor/iu);
    const sortedDoc = { openapi: "3.1.0", info: { title: "T", version: "0.0.0" }, paths: { "/v2/a": {}, "/v1/b": {} } };
    expect(deriveContractMajor({ id: "s", label: "T", document: sortedDoc, rawText: "", sourceFile: "t.json" })).toBe("1");
  });

  test("filters operations and features through the real hub.js matching logic", () => {
    const engine = loadFilterEngine(acme.files.get("assets/hub.js")!);
    const count = (items: Array<{ dataset: Record<string, string>; textContent: string }>, filters: Record<string, unknown>) =>
      items.filter((item) => engine.matchesItem(item, filters)).length;
    const operations = parseFilterItems(acme.files.get("operations/index.html")!);
    expect(operations.length).toBe(58);
    expect(count(operations, { method: "GET" })).toBe(36);
    expect(count(operations, { method: "get" })).toBe(36);
    expect(count(operations, { tag: "Models" })).toBe(3);
    expect(count(operations, { tag: "Personal keys" })).toBe(8);
    expect(count(operations, { tag: "personal keys" })).toBe(8);
    const features = parseFilterItems(acme.files.get("matrix/index.html")!);
    expect(features.length).toBe(25);
    expect(count(features, { status: "Active" })).toBe(24);
    expect(count(features, { mode: "Local" })).toBe(4);
    expect(acme.files.get("matrix/index.html")!).toContain("Local\u001fOne-Server");
    expect(acme.files.get("operations/index.html")!).toContain("Personal keys");

    const messaging = acme.files.get("products/messaging/index.html")!;
    const relayStart = messaging.indexOf('data-filter-scope="ops-messaging-relay"');
    const daemonStart = messaging.indexOf('data-filter-scope="ops-messaging-messagingd"');
    expect(relayStart).toBeGreaterThan(-1);
    expect(daemonStart).toBeGreaterThan(relayStart);
    const relayScope = messaging.slice(relayStart, messaging.indexOf('data-spec="messagingd"', relayStart));
    expect(relayScope).toContain('<option value="GET">GET</option>');
    expect(relayScope).not.toContain('<option value="POST">POST</option>');
    const daemonScope = messaging.slice(daemonStart);
    expect(daemonScope).toContain('<option value="POST">POST</option>');
    expect(daemonScope).not.toContain('<option value="GET">GET</option>');
    expect(daemonScope).toContain('<option value="agent">agent</option>');
  });

  test("keeps theme fallback readable when localStorage throws", () => {
    const js = acme.files.get("assets/hub.js")!;
    const labels: string[] = [];
    const button = {
      querySelector: () => ({ set textContent(value: string) { labels.push(value); } }),
      addEventListener: () => {},
    };
    const documentStub = {
      readyState: "complete",
      documentElement: { dataset: { brandMode: "dark" } },
      querySelectorAll: (selector: string) => (selector === "[data-theme-toggle]" ? [button] : []),
      getElementById: () => null,
      addEventListener: () => {},
    };
    const windowStub = {
      setTimeout: () => 0,
      addEventListener: () => {},
      location: { hash: "", origin: "https://docs.acme.invalid", pathname: "/" },
      history: {},
    };
    const storageStub = {
      getItem() { throw new Error("blocked"); },
      setItem() { throw new Error("blocked"); },
      removeItem() { throw new Error("blocked"); },
    };
    const factory = new Function("document", "window", "localStorage", "navigator", js);
    factory(documentStub, windowStub, storageStub, {});
    expect(labels).toContain("Dark");
    expect(documentStub.documentElement.dataset.brandMode).toBe("dark");
  });

  test("keeps llms.txt links relative and present, with strict CSP and strengthened CSV and axis wording", () => {
    for (const site of [acme, normal]) {
      const llms = site.files.get("llms.txt")!;
      const links = [...llms.matchAll(/\[[^\]]*\]\(([^)]+)\)/gu)].map((match) => match[1]!);
      expect(links.length).toBeGreaterThan(5);
      for (const link of links) {
        expect(link).not.toMatch(/^[a-z][a-z0-9+.-]*:/iu);
        expect(link).not.toMatch(/^\/\//u);
        expect({ link, exists: existsSync(path.join(site.outDir, link)) }).toEqual({ link, exists: true });
      }
      const index = site.files.get("index.html")!;
      expect(index).toContain("Content-Security-Policy");
      expect(index).toContain("script-src 'self'");
      expect(index).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/iu);
      expect(site.files.get("assets/theme.js")).toContain("docs-hub-theme");
      for (const [file, content] of site.files) {
        expect({ file, inline: /<script(?![^>]*\bsrc=)[^>]*>/iu.test(content) }).toEqual({ file, inline: false });
        expect({ file, leak: /rebel-docs/iu.test(content) }).toEqual({ file, leak: false });
        expect({ file, brick: /\bbrick\b/iu.test(content) }).toEqual({ file, brick: false });
      }
    }
    expect(csvCell("\t=1+1")).toBe("\"'\t=1+1\"");
    expect(csvCell("\x1f|cmd").startsWith("'")).toBe(true);
    expect(csvCell("\u0000=SUM(A1)").startsWith("'")).toBe(true);
    expect(csvCell("a\tb")).toBe('"a\tb"');
    const artifacts = acme.files.get("products/artifacts/index.html")!;
    expect(artifacts).toContain("Request schema");
    expect(artifacts).toContain("Response schema");
    expect(artifacts).not.toContain("Request and response schema");
    const matrix = acme.files.get("matrix/index.html")!;
    for (const phrase of [
      "Code lifecycle",
      "Independently verified proof",
      "Release availability",
      "Live runtime capability",
      "Deployment modes",
      "API contract",
    ]) {
      expect(matrix).toContain(phrase);
    }
  });

  test("rejects duplicate keys in both profile-loading entry points", () => {
    const inputDir = tempDir("docs-hub-dup-profile-");
    cpSync(fixtures, inputDir, { recursive: true });
    const profilePath = path.join(inputDir, "duplicate.profile.json");
    writeFileSync(
      profilePath,
      '{"schema":"rebel.docs-profile/v1","schema":"rebel.docs-profile/v1","audience":"public-builder","brand":{},"products":[]}',
    );
    const out = path.join(tempDir("docs-hub-refuse-"), "out");
    expect(() => buildDocsHub(profilePath, inputDir, out)).toThrow(/duplicate key/iu);
    expect(existsSync(out)).toBe(false);
    const cli = Bun.spawnSync(
      [process.execPath, path.join(import.meta.dir, "docs-hub.ts"), profilePath, inputDir, out],
      { stdout: "pipe", stderr: "pipe" },
    );
    expect(cli.exitCode).not.toBe(0);
    expect(`${cli.stdout.toString()}${cli.stderr.toString()}`).toMatch(/duplicate key/iu);
  });

  test("sanitises auth comments and treats joint security requirements as AND", () => {
    const inputDir = tempDir("docs-hub-auth-");
    const apiKeyName = "apiKey\r\n# injected";
    const document = {
      openapi: "3.1.0",
      info: { title: "Auth API", version: "1.0.0" },
      paths: {
        "/joint": {
          get: {
            operationId: "joint",
            security: [{ [apiKeyName]: [], bearer: [] }],
            responses: { "200": { description: "ok" } },
          },
        },
        "/alternative": {
          get: {
            operationId: "alternative",
            security: [{ bearer: [] }, { [apiKeyName]: [] }],
            responses: { "200": { description: "ok" } },
          },
        },
      },
      components: {
        securitySchemes: {
          bearer: { type: "http", scheme: "bearer", bearerFormat: "JWT\n# injected" },
          [apiKeyName]: { type: "apiKey", in: "header", name: "X-Key\nX-Evil" },
        },
      },
    };
    writeFileSync(path.join(inputDir, "auth.openapi.json"), JSON.stringify(document));
    const raw = {
      schema: "rebel.docs-profile/v1",
      audience: "public-builder",
      brand: {
        id: "auth",
        name: "Auth",
        domain: "docs.auth.invalid",
        docsUrl: "https://docs.auth.invalid",
        accentHex: "#123456",
      },
      products: [
        {
          id: "svc",
          name: "Svc",
          kind: "service",
          tag: "v1",
          visibility: "public",
          summary: "Auth fixture.",
          specs: [{ id: "http", label: "HTTP", file: "auth.openapi.json", runtimePath: "https://api.auth.invalid" }],
        },
      ],
    };
    const out = tempDir("docs-hub-auth-out-");
    buildDocsHub(raw, inputDir, out);
    const html = readFileSync(path.join(out, "products/svc/index.html"), "utf8")
      .replaceAll("&#39;", "'")
      .replaceAll("&quot;", '"')
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&amp;", "&");
    const curlFor = (pathKey: string) => {
      const opAt = html.indexOf(`id="op/svc:http:1:GET:${pathKey}"`);
      expect(opAt).toBeGreaterThan(-1);
      const codeAt = html.indexOf('id="curl-', opAt);
      expect(codeAt).toBeGreaterThan(-1);
      return html.slice(codeAt, html.indexOf("</code>", codeAt));
    };
    const jointCurl = curlFor("/joint");
    expect(jointCurl).toContain("Authorization: Bearer <TOKEN>");
    expect(jointCurl).toContain("jointly required with bearer");
    expect(jointCurl).not.toContain("alternative auth:");
    expect(jointCurl).toContain("apiKey # injected (apiKey header X-Key X-Evil)");
    expect(jointCurl.split("\n").some((line) => line.trimStart().startsWith("# injected"))).toBe(false);
    expect(jointCurl).not.toMatch(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u0085\u2028\u2029]/u);
    const alternativeCurl = curlFor("/alternative");
    expect(alternativeCurl).toContain("Authorization: Bearer <TOKEN>");
    expect(alternativeCurl).toContain("alternative auth: apiKey # injected");
    expect(alternativeCurl).not.toContain("jointly required");
  });

  test("accepts root pointers and keeps composed allOf examples bounded and typed", () => {
    const document: Record<string, any> = {
      openapi: "3.1.0",
      info: { title: "Root", version: "1.0.0" },
      paths: {
        "/x": {
          get: {
            responses: {
              "200": {
                description: "ok",
                content: { "application/json": { schema: { $ref: "#" } } },
              },
            },
          },
        },
      },
      components: {
        securitySchemes: { rootAlias: { $ref: "#" } },
        schemas: {
          WideBase: {
            type: "object",
            properties: Object.fromEntries(Array.from({ length: 20 }, (_value, index) => [`p${index}`, { type: "string" }])),
          },
          WideComposed: {
            allOf: [{ $ref: "#/components/schemas/WideBase" }],
            required: ["neededSibling"],
            properties: { neededSibling: { type: "string" }, otherSibling: { type: "number" } },
          },
          NumericAllOf: { allOf: [{ type: "number", minimum: 5 }] },
          IntAllOf: { allOf: [{ type: "integer", minimum: 2 }] },
          RootRefSchema: { $ref: "#" },
        },
      },
    };
    expect(() =>
      extractOperations("p", "s", "T", undefined, undefined, undefined, {
        id: "s",
        label: "T",
        document,
        rawText: "",
        sourceFile: "t.json",
      }),
    ).not.toThrow();
    expect(extractSecuritySchemes(document)).toHaveLength(1);
    expect(buildSchemaNode(document, { $ref: "#" })).toBeTruthy();
    expect(() => schemaExample(document, { $ref: "#" })).not.toThrow();
    expect(() => schemaExample(document, { $ref: "#/components/schemas/RootRefSchema" })).not.toThrow();
    const composed = schemaExample(document, { $ref: "#/components/schemas/WideComposed" }) as Record<string, unknown>;
    expect(Object.keys(composed).length).toBe(16);
    expect(Object.keys(composed)).toContain("neededSibling");
    const numeric = schemaExample(document, { $ref: "#/components/schemas/NumericAllOf" });
    expect(typeof numeric).toBe("number");
    expect(numeric).toBe(5);
    expect(numeric).not.toEqual({});
    const intAll = schemaExample(document, { $ref: "#/components/schemas/IntAllOf" });
    expect(typeof intAll).toBe("number");
    expect(Number.isInteger(intAll)).toBe(true);
  });

  test("keeps llms.txt free of injected links and newlines from profile text", () => {
    const raw = structuredClone(acme.raw);
    raw.brand.tagline = "Docs [evil](https://evil.invalid/tag)\nSecond line";
    const identity = raw.products.find((product: any) => product.id === "identity");
    identity.name = "Identity [evil](https://evil.invalid/name)";
    identity.summary = "Summary [click](https://evil.invalid/exfil)\n# Injected heading";
    const out = tempDir("docs-hub-llms-safe-");
    buildDocsHub(raw, fixtures, out);
    const llms = readFileSync(path.join(out, "llms.txt"), "utf8");
    const links = [...llms.matchAll(/\[[^\]]*\]\(([^)]+)\)/gu)].map((match) => match[1]!);
    expect(links.length).toBeGreaterThan(5);
    for (const link of links) {
      expect(link).not.toMatch(/^[a-z][a-z0-9+.-]*:/iu);
      expect(link).not.toMatch(/^\/\//u);
      expect({ link, exists: existsSync(path.join(out, link)) }).toEqual({ link, exists: true });
    }
    expect(llms).not.toContain("](https://evil.invalid");
    expect(llms).not.toContain("[evil]");
    expect(llms).not.toContain("[click]");
    expect(llms.split("\n").some((line) => line.startsWith("# Injected heading"))).toBe(false);
  });

  test("renders only approved customer outcomes, setup, examples and limitations under two brands", () => {
    const raw = JSON.parse(readFileSync(path.join(fixtures, "customer.profile.json"), "utf8"));
    const outAcme = tempDir("docs-hub-customer-acme-");
    const result = buildDocsHub(raw, fixtures, outAcme);
    const acme = readTextFiles(outAcme);
    for (const rel of [
      "index.html",
      "products/identity/index.html",
      "products/models/index.html",
      "limitations/index.html",
      "llms.txt",
      "inventory.json",
      "assets/hub.css",
      "assets/hub.js",
      "assets/theme.js",
      "assets/brand.css",
      "assets/customer.css",
      "assets/brand-mark.svg",
      "assets/fonts/InterVariable-Latin.woff2",
      "assets/fonts/OpenMono-Regular-Latin.woff2",
      "assets/fonts/Inter-OFL.txt",
      "assets/fonts/OpenMono-OFL.txt",
    ]) {
      expect({ file: rel, exists: existsSync(path.join(outAcme, rel)) }).toEqual({ file: rel, exists: true });
    }
    for (const rel of [
      "operations/index.html",
      "matrix/index.html",
      "openapi/identity/http.json",
      "downloads/api.csv",
      "downloads/features.csv",
      "products/artifacts/index.html",
      "products/messaging/index.html",
    ]) {
      expect({ file: rel, exists: existsSync(path.join(outAcme, rel)) }).toEqual({ file: rel, exists: false });
    }
    const inventory = JSON.parse(acme.get("inventory.json")!);
    expect(inventory.schema).toBe("docs-hub.inventory/v1");
    expect(Object.keys(inventory.files).sort()).toEqual(result.files.filter((file) => file !== "inventory.json"));
    expect(Object.keys(inventory.files).some((file) => /^(?:operations|matrix|openapi|downloads)\//u.test(file))).toBe(false);

    const identity = acme.get("products/identity/index.html")!;
    expect(identity).toContain("Approved outcomes");
    expect(identity).toContain("Owner sign in");
    expect(identity).toContain("Start a single owner deployment");
    expect(identity).toContain("Store the owner credential in your secret manager before inviting members.");
    expect(identity).toContain("Check service availability");
    expect(identity).toContain("Needs:</strong> A running single owner deployment.");
    expect(identity).toContain("Single owner setup");
    expect(identity).toContain("Organisation wide roles and directory sync are not part of this release.");
    expect(identity).toContain("ISSUER_URL=https://identity.example.invalid");
    expect(identity).not.toContain("Feature matrix");
    expect(identity).not.toContain("OpenAPI");
    expect(identity).not.toContain("cargo test");
    expect(identity).not.toContain("github.com");
    expect(identity).not.toContain("/operations/");
    expect(identity).not.toContain("/matrix/");
    expect(identity).not.toContain("/downloads/");

    const limitations = acme.get("limitations/index.html")!;
    for (const text of [
      "Single owner setup",
      "Deployment owned",
      "Curated model list",
      "Only models enabled by your operator are available to the key.",
    ]) {
      expect(limitations).toContain(text);
    }
    expect(limitations).toContain('href="/products/identity/"');
    expect(limitations).toContain('href="/products/models/"');

    const llms = acme.get("llms.txt")!;
    for (const text of [
      "# Acme Agent Cloud",
      "[Product guide](products/identity/index.html)",
      "[Product guide](products/models/index.html)",
      "[Limitations](limitations/index.html)",
      "Owner sign in",
      "Check service availability",
      "Curated model list",
    ]) {
      expect(llms).toContain(text);
    }
    expect(llms).not.toMatch(/itsnormal|normal|toqan|jelly/iu);
    const links = [...llms.matchAll(/\[[^\]]*\]\(([^)]+)\)/gu)].map((match) => match[1]!);
    expect(links.length).toBeGreaterThan(4);
    for (const link of links) {
      expect(link).not.toMatch(/^[a-z][a-z0-9+.-]*:/iu);
      expect(link).not.toMatch(/^\/\//u);
      expect({ link, exists: existsSync(path.join(outAcme, link)) }).toEqual({ link, exists: true });
    }

    const normalRaw = structuredClone(raw);
    normalRaw.brand = {
      id: "normal",
      name: "Normal Docs",
      domain: "docs.itsnormal.ai",
      docsUrl: "https://docs.itsnormal.ai",
      tagline: "Approved customer guide for Normal.",
      accentHex: "#2563eb",
      logoText: "Normal",
      supportUrl: "https://itsnormal.ai/support",
    };
    const outNormal = tempDir("docs-hub-customer-normal-");
    buildDocsHub(normalRaw, fixtures, outNormal);
    const normal = readTextFiles(outNormal);
    expect(normal.get("index.html")!).toContain("Normal Docs");
    expect(normal.get("assets/brand.css")!).toContain("#2563eb");
    expect(acme.get("index.html")!).toContain("Acme Agent Cloud");
    expect(acme.get("assets/brand.css")!).toContain("#0f766e");

    const forbidden = /itsnormal|normal|toqan|jelly|rebel-docs|cargo test|private-engineering|public-builder|bloodproof/iu;
    for (const [file, content] of acme) {
      expect({ file, leak: forbidden.test(content) }).toEqual({ file, leak: false });
    }
    for (const site of [
      { files: acme, outDir: outAcme },
      { files: normal, outDir: outNormal },
    ]) {
      for (const [file, content] of site.files) {
        expect({ file, leak: /rebel-docs/iu.test(content) }).toEqual({ file, leak: false });
        expect({ file, cdn: /fonts\.googleapis|fonts\.gstatic|unpkg\.com|jsdelivr|cdnjs/iu.test(content) }).toEqual({ file, cdn: false });
        if (file.endsWith(".html")) {
          expect(content).toContain("Content-Security-Policy");
          expect(content).toContain("script-src 'self'");
          expect(content).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/iu);
          expect(content).not.toMatch(/<script[^>]+src="https?:\/\//iu);
          expect(content).not.toMatch(/<link[^>]+rel="stylesheet"[^>]+href="https?:\/\//iu);
          for (const match of content.matchAll(/href="(\/[^"#?]*)"/gu)) {
            const href = match[1]!;
            const direct = path.join(site.outDir, href.replace(/^\/+/u, ""));
            const exists = existsSync(direct) || existsSync(path.join(direct, "index.html"));
            expect({ file, href, exists }).toEqual({ file, href, exists: true });
          }
        }
      }
    }
    expect(acme.get("index.html")!).not.toContain("Normal Docs");
    expect(acme.get("assets/brand.css")!).not.toContain("#2563eb");

    const subsetRaw = structuredClone(raw);
    subsetRaw.products = subsetRaw.products.filter((product: any) => product.id === "identity");
    const outSubset = tempDir("docs-hub-customer-subset-");
    buildDocsHub(subsetRaw, fixtures, outSubset);
    const subset = readTextFiles(outSubset);
    expect(subset.has("products/models/index.html")).toBe(false);
    expect(subset.get("index.html")!).not.toContain("Models");
    expect(subset.get("llms.txt")!).not.toContain("Curated model list");
    expect(subset.get("llms.txt")!).toContain("Owner sign in");

    const outRepeat = tempDir("docs-hub-customer-repeat-");
    buildDocsHub(raw, fixtures, outRepeat);
    expect(readFileSync(path.join(outRepeat, "inventory.json"), "utf8")).toBe(acme.get("inventory.json")!);
  });

  test("fails closed on customer approval, input shape and profile boundaries", () => {
    const rootProfile = JSON.parse(readFileSync(path.join(fixtures, "customer.profile.json"), "utf8"));
    const refusedProfile = (mutate: (profile: any) => void, pattern: RegExp) => {
      const raw = structuredClone(rootProfile);
      mutate(raw);
      const out = path.join(tempDir("docs-hub-customer-refuse-"), "out");
      expect(() => buildDocsHub(raw, fixtures, out)).toThrow(pattern);
      expect(existsSync(out)).toBe(false);
    };
    refusedProfile((profile) => delete profile.products[0].customer, /customer/iu);
    refusedProfile((profile) => (profile.products[0].visibility = "private"), /private/iu);
    refusedProfile((profile) => (profile.products[0].specs = []), /unsupported field specs/iu);
    for (const key of ["featureMatrix", "capabilities", "conformance", "cookbooks", "listenerPolicy"]) {
      refusedProfile((profile) => (profile.products[0][key] = { file: "identity.openapi.json" }), /unsupported field/iu);
    }
    refusedProfile((profile) => (profile.notes = "extra"), /unsupported field notes/iu);
    refusedProfile((profile) => (profile.brand.logoUrl = "/assets/logo.svg"), /unsupported field logoUrl/iu);
    refusedProfile((profile) => (profile.products[0].name = "Run cargo test"), /verification command/iu);
    refusedProfile((profile) => (profile.products[0].customer = { file: "../escape.json" }), /escapes/iu);
    refusedProfile((profile) => (profile.products[0].customer = { file: "identity.customer.json", extra: true }), /unsupported field extra/iu);

    const inputDir = tempDir("docs-hub-customer-input-");
    cpSync(fixtures, inputDir, { recursive: true });
    const original = JSON.parse(readFileSync(path.join(inputDir, "identity.customer.json"), "utf8"));
    const refusedInput = (mutate: (input: any) => void, pattern: RegExp) => {
      const input = structuredClone(original);
      mutate(input);
      writeFileSync(path.join(inputDir, "identity.customer.json"), JSON.stringify(input));
      const out = path.join(tempDir("docs-hub-customer-refuse-"), "out");
      expect(() => buildDocsHub(rootProfile, inputDir, out)).toThrow(pattern);
      expect(existsSync(out)).toBe(false);
    };
    refusedInput((input) => delete input.approval, /approval/iu);
    refusedInput((input) => (input.approval.approved = false), /approval/iu);
    refusedInput((input) => (input.approval.approved = "true"), /approval/iu);
    refusedInput((input) => (input.approval.audience = "public-builder"), /approval|audience/iu);
    refusedInput((input) => (input.approval.extra = true), /unsupported field extra/iu);
    refusedInput((input) => (input.schema = "rebel.customer-input/v2"), /schema/iu);
    refusedInput((input) => (input.product = "models"), /product/iu);
    refusedInput((input) => (input.tag = "v0.0.13"), /tag/iu);
    for (const key of ["outcomes", "setup", "examples", "limitations"]) {
      refusedInput((input) => delete input[key], new RegExp(`${key}.*non-empty|non-empty.*${key}`, "iu"));
      refusedInput((input) => (input[key] = []), new RegExp(`${key}.*non-empty|non-empty.*${key}`, "iu"));
    }
    for (const key of ["operations", "specs", "source", "witnesses", "visibility", "x-internal", "extra"]) {
      refusedInput((input) => (input[key] = "leak"), /unsupported field|witness|visibility|internal/iu);
    }
    refusedInput((input) => (input.outcomes[0].extra = true), /unsupported field extra/iu);
    refusedInput((input) => (input.outcomes[1].id = "owner-sign-in"), /duplicate outcome id/iu);
    refusedInput((input) => (input.outcomes[0].id = "Owner Sign In"), /invalid outcome id/iu);
    refusedInput((input) => (input.outcomes[0].id = "../owner"), /invalid outcome id/iu);
    refusedInput((input) => (input.examples[0].outcome = "missing-outcome"), /unresolved outcome/iu);
    refusedInput((input) => (input.setup[0].steps = []), /steps/iu);
    refusedInput((input) => (input.setup[0].steps = ["  "]), /Missing/iu);
    refusedInput((input) => delete input.setup[0].steps, /steps/iu);
    refusedInput((input) => delete input.examples[0].example, /Missing/iu);
    refusedInput((input) => (input.examples[0].example = " "), /Missing/iu);
    refusedInput((input) => delete input.limitations[0].detail, /Missing/iu);
    refusedInput((input) => (input.outcomes[0].status = " "), /Invalid/iu);

    refusedInput((input) => (input.outcomes[0].title = "Run cargo test -p identity"), /verification command/iu);
    refusedInput((input) => (input.outcomes[0].summary = "See https://github.com/org/repo/blob/main/lib.rs"), /source/iu);
    refusedInput((input) => (input.limitations[0].detail = `Commit ${"a".repeat(40)}`), /commit hash/iu);
    refusedInput((input) => (input.setup[0].steps[0] = "Read crates/identity/src/lib.rs"), /internal source path/iu);
    refusedInput((input) => (input.limitations[0].detail = "/home/person/secret"), /filesystem/iu);
    refusedInput((input) => (input.outcomes[0].title = "private-engineering preview"), /other audience|audience/iu);
    refusedInput((input) => (input.setup[0].summary = "Uses bloodproof evidence"), /proof evidence/iu);
    refusedInput((input) => (input.outcomes[0].summary = "Witness path"), /internal evidence/iu);
    refusedInput((input) => (input.outcomes[0].visibility = "private"), /unsupported field|visibility/iu);

    expect(() => assertCustomerSafe("private-engineering", "t")).toThrow(/other audience/iu);
    expect(() => assertCustomerSafe("bloodproof", "t")).toThrow(/proof evidence/iu);
    expect(() => assertCustomerSafe("x-internal", "t")).toThrow(/internal/iu);
    expect(() => assertCustomerSafe("source witness", "t")).toThrow(/internal evidence/iu);
    expect(() => assertCustomerSafe("https://github.com/org/repo", "t")).toThrow(/source evidence/iu);
    expect(() => assertCustomerSafe({ witness: [] }, "t")).toThrow(/witness/iu);

    writeFileSync(
      path.join(inputDir, "identity.customer.json"),
      '{"schema":"rebel.customer-input/v1","schema":"rebel.customer-input/v1","approval":{"audience":"customer","approved":true},"product":"identity","tag":"v0.0.12"}',
    );
    const outDup = path.join(tempDir("docs-hub-customer-refuse-"), "out");
    expect(() => buildDocsHub(rootProfile, inputDir, outDup)).toThrow(/duplicate key/iu);
    expect(existsSync(outDup)).toBe(false);
  });

  test("keeps customer inputs isolated from public and private audience files", () => {
    const inputDir = tempDir("docs-hub-customer-isolated-");
    cpSync(fixtures, inputDir, { recursive: true });
    writeFileSync(path.join(inputDir, "identity.customer.json"), JSON.stringify({
      ...JSON.parse(readFileSync(path.join(inputDir, "identity.customer.json"), "utf8")),
    }));
    writeFileSync(path.join(inputDir, "identity.private.features.json"), JSON.stringify({
      schema: "rebel.feature-matrix/v1",
      features: [{ id: "PRIVATE-SENTINEL", title: "PRIVATE_SENTINEL", status: "Active", modes: ["All"], witness: ["PRIVATE_WITNESS"] }],
    }));
    writeFileSync(path.join(inputDir, "customer-openapi-sentinel.openapi.json"), JSON.stringify({
      openapi: "3.1.0",
      info: { title: "BUILDER_SENTINEL", version: "1.0.0" },
      paths: { "/BUILDER_SENTINEL": { get: { summary: "BUILDER_SENTINEL", responses: { "200": { description: "ok" } } } } },
    }));
    const raw = JSON.parse(readFileSync(path.join(fixtures, "customer.profile.json"), "utf8"));
    const out = tempDir("docs-hub-customer-isolated-out-");
    buildDocsHub(raw, inputDir, out);
    const files = readTextFiles(out);
    for (const [file, content] of files) {
      expect({ file, private: content.includes("PRIVATE_SENTINEL") || content.includes("PRIVATE_WITNESS") }).toEqual({ file, private: false });
      expect({ file, builder: content.includes("BUILDER_SENTINEL") }).toEqual({ file, builder: false });
      if (file.endsWith(".html") || file === "llms.txt") {
        expect(content).not.toMatch(/\bwitness|verification gate|source path|private-engineering|public-builder\b/iu);
      }
    }
    const outside = tempDir("docs-hub-customer-outside-");
    writeFileSync(path.join(outside, "linked.customer.json"), readFileSync(path.join(fixtures, "identity.customer.json")));
    symlinkSync(path.join(outside, "linked.customer.json"), path.join(inputDir, "linked.customer.json"));
    const linked = structuredClone(raw);
    linked.products[0].customer.file = "linked.customer.json";
    const outLinked = path.join(tempDir("docs-hub-customer-refuse-"), "out");
    expect(() => buildDocsHub(linked, inputDir, outLinked)).toThrow(/escapes/iu);
    expect(existsSync(outLinked)).toBe(false);
  });

  test("allows visibility schema properties only in genuine OpenAPI Schema Object property maps", () => {
    const document = {
      openapi: "3.1.0",
      info: { title: "Visibility", version: "1.0.0" },
      paths: {},
      components: {
        schemas: {
          conversation: {
            type: "object",
            properties: {
              conversations: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    visibility: { type: "string", enum: ["public", "private"] },
                  },
                },
              },
            },
          },
        },
      },
    };
    const schemaOptions = { openApiSchemaObjects: true };
    expect(() => assertPublicSafe(document, "spec")).toThrow(/visibility/iu);
    expect(() => assertPublicSafe(document, "spec", schemaOptions)).not.toThrow();
    expect(() => assertNoPrivateMarkers(document, "spec", schemaOptions)).not.toThrow();

    const withPath = (mutate: (doc: any) => void) => {
      const copy = structuredClone(document) as any;
      mutate(copy);
      return copy;
    };

    expect(() =>
      assertPublicSafe(
        withPath((doc) => {
          doc.components.schemas.conversation.properties.conversations.items.properties.visibility = "private";
        }),
        "spec",
        schemaOptions,
      ),
    ).toThrow(/visibility/iu);
    expect(() =>
      assertPublicSafe(
        withPath((doc) => {
          doc.components.schemas.conversation.properties.conversations.items.properties.visibility["x-internal"] = true;
        }),
        "spec",
        schemaOptions,
      ),
    ).toThrow(/internal/iu);
    expect(() =>
      assertPublicSafe(
        withPath((doc) => {
          doc.components.schemas.conversation.properties.conversations.items.properties.visibility.visibility = "private";
        }),
        "spec",
        schemaOptions,
      ),
    ).toThrow(/visibility/iu);
    expect(() =>
      assertPublicSafe(
        withPath((doc) => {
          doc.components.schemas.conversation.visibility = "private";
        }),
        "spec",
        schemaOptions,
      ),
    ).toThrow(/visibility/iu);
    expect(() =>
      assertPublicSafe(
        withPath((doc) => {
          doc["x-meta"] = { properties: { visibility: { type: "string" } } };
        }),
        "spec",
        schemaOptions,
      ),
    ).toThrow(/visibility/iu);
    expect(() =>
      assertPublicSafe(
        withPath((doc) => {
          doc.components.schemas.conversation.properties["x-visibility"] = { type: "string" };
        }),
        "spec",
        schemaOptions,
      ),
    ).toThrow(/visibility/iu);
    expect(() =>
      assertPublicSafe(
        withPath((doc) => {
          doc.components.schemas.conversation.properties.visibility = {
            type: "string",
            description: "visibility: private",
          };
        }),
        "spec",
        schemaOptions,
      ),
    ).toThrow(/visibility/iu);
    expect(() =>
      assertPublicSafe(
        withPath((doc) => {
          doc.components.schemas.conversation.visibility = { type: "string" };
        }),
        "spec",
        schemaOptions,
      ),
    ).toThrow(/visibility/iu);
    expect(() => assertPublicSafe({ properties: { visibility: { type: "string" } } }, "plain")).toThrow(
      /visibility/iu,
    );
    expect(() => assertNoPrivateMarkers({ visibility: "private" }, "raw")).toThrow(/visibility/iu);
  });

  test("preserves public-builder and private-engineering profile compatibility", () => {
    for (const name of ["acme", "normal"] as const) {
      const raw = profile(name);
      expect(validateProfile(raw).audience).toBe("public-builder");
      const site = build(name);
      expect(site.files.has("operations/index.html")).toBe(true);
      expect(site.files.has("matrix/index.html")).toBe(true);
      expect(site.files.has("downloads/api.csv")).toBe(true);
      expect(site.files.has("limitations/index.html")).toBe(false);
      expect(site.files.get("index.html")!).toContain("Feature matrix");
    }
    const privateRaw = structuredClone(profile("acme"));
    privateRaw.audience = "private-engineering";
    expect(validateProfile(privateRaw).audience).toBe("private-engineering");
  });
});
