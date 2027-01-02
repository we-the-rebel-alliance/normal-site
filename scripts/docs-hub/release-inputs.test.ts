import { afterAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDocsHub } from "../docs-hub.ts";
import {
  buildReleaseDocsHub,
  loadReleaseInputs,
  materializeReleaseInputs,
  type ReleaseInputsManifest,
} from "./release-inputs.ts";

const tempDirs: string[] = [];
let manifestCounter = 0;

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

function tempDir(prefix = "release-inputs-test-"): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function writeSource(dir: string, relative: string, content: string | Buffer): string {
  const full = path.join(dir, relative);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, content);
  return sha256(content);
}

function openapiDocument(title: string, surface: string, paths: Record<string, unknown>): string {
  return `${JSON.stringify(
    {
      openapi: "3.1.0",
      info: { title, version: "1.0.0" },
      "x-surface": surface,
      paths,
      components: {
        securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } },
      },
    },
    null,
    2,
  )}\n`;
}

interface Workspace {
  readonly dir: string;
  readonly manifest: ReleaseInputsManifest;
  readonly checksumFiles: string[];
}

function serviceManifest(checksums: { file: string; sha256: string }): ReleaseInputsManifest {
  return {
    schema: "rebel.docs-release-inputs/v1",
    audience: "public-builder",
    brand: {
      id: "sample",
      name: "Sample Platform",
      domain: "docs.sample.invalid",
      docsUrl: "https://docs.sample.invalid",
      tagline: "Documentation for Sample Platform.",
      accentHex: "#0f766e",
      logoText: "Sample",
    },
    approval: { approved: true, reference: "release-review-42" },
    inputs: [
      {
        id: "notes",
        name: "Notes",
        kind: "service",
        tag: "v1.2.3",
        visibility: "public",
        summary: "Notes service for sample records.",
        release: {
          repository: "sample/notes",
          tag: "v1.2.3",
          version: "1.2.3",
          commit: "a".repeat(40),
          approved: true,
          approval: "review-notes-17",
          source: "local",
        },
        checksums,
        listenerPolicy: "HTTPS service listener with bearer authentication.",
        specs: [
          {
            id: "http",
            label: "Notes HTTP API",
            file: "notes.openapi.json",
            runtimePath: "https://notes.sample.invalid",
            listener: { label: "Service listener", boundary: "Network facing API listener." },
          },
          {
            id: "admin",
            label: "Notes administration API",
            file: "notes-admin.openapi.json",
            runtimePath: "https://notes.sample.invalid",
            listener: { label: "Operator listener", boundary: "Operator routes on the same TLS host." },
          },
        ],
        featureMatrix: { file: "notes.features.json" },
        capabilities: { file: "notes.capabilities.json" },
        conformance: { file: "notes.conformance.json" },
        cookbooks: [
          {
            title: "Check the service",
            summary: "Read the health operation and confirm the response shape.",
            file: "notes.cookbook.md",
          },
        ],
      },
    ],
  } as unknown as ReleaseInputsManifest;
}

function buildServiceWorkspace(): Workspace {
  const dir = tempDir("release-inputs-service-");
  writeSource(dir, "theme.css", ":root { --brand-radius: 6px; }\n");
  const http = openapiDocument("Notes HTTP API", "http", {
    "/v1/health": {
      get: {
        operationId: "getHealth",
        summary: "Health check",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Service is ready." } },
      },
    },
  });
  const admin = openapiDocument("Notes administration API", "admin", {
    "/v1/admin/stats": {
      get: {
        operationId: "getStats",
        summary: "Read operator statistics",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Current counters." } },
      },
    },
  });
  const features = `${JSON.stringify(
    {
      schema: "rebel.feature-matrix/v1",
      domains: [{ id: "ops", title: "Operations" }],
      features: [
        {
          id: "NTS-F-001",
          title: "Health probe",
          domain: "ops",
          status: "Active",
          modes: ["All"],
          openapi_ops: ["notes:http:1:GET:/v1/health"],
          notes: "Reads the service health route.",
        },
        {
          id: "NTS-F-002",
          title: "Operator statistics",
          domain: "ops",
          status: "Experimental",
          modes: ["Cloud"],
          openapi_ops: ["notes:admin:1:GET:/v1/admin/stats"],
          notes: "Reads the operator statistics route.",
        },
      ],
    },
    null,
    2,
  )}\n`;
  const capabilities = `${JSON.stringify(
    {
      schema: "rebel.capabilities/v1",
      capabilities: [
        { id: "health", label: "Health probe", summary: "Reports liveness and readiness.", status: "Active" },
      ],
    },
    null,
    2,
  )}\n`;
  const conformance = `${JSON.stringify(
    {
      schema: "rebel.conformance/v1",
      checks: [
        { name: "Contract shape", status: "pass", note: "OpenAPI 3.1 document has the required routes." },
      ],
    },
    null,
    2,
  )}\n`;
  const cookbook = "# Notes cookbook\n\nRead the health route and compare the response with the contract.\n";
  const contents: Record<string, string> = {
    "notes.openapi.json": http,
    "notes-admin.openapi.json": admin,
    "notes.features.json": features,
    "notes.capabilities.json": capabilities,
    "notes.conformance.json": conformance,
    "notes.cookbook.md": cookbook,
  };
  const names = Object.keys(contents).sort();
  for (const name of names) writeSource(dir, name, contents[name]!);
  const sums = `${names.map((name) => `${sha256(contents[name]!)}  ${name}`).join("\n")}\n`;
  writeSource(dir, "SHA256SUMS", sums);
  const manifest = serviceManifest({ file: "SHA256SUMS", sha256: sha256(sums) });
  return { dir, manifest, checksumFiles: names };
}

function buildPluginWorkspace(options: {
  readonly conformance?: unknown;
  readonly packageOverrides?: Record<string, unknown>;
  readonly releaseVersion?: string;
  readonly tag?: string;
} = {}): Workspace {
  const dir = tempDir("release-inputs-plugin-");
  const version = options.releaseVersion ?? "0.4.0";
  const tag = options.tag ?? `v${version}`;
  const pkg = {
    name: "@sample/widget-plugin",
    version,
    description: "Widget plugin for sample workspaces.",
    capabilities: {
      version: 1,
      plugin: {
        name: "widget",
        title: "Widget",
        summary: "Publish and list sample widgets.",
        vendor: { id: "sample", name: "Sample", domain: "sample.invalid" },
      },
      methods: {
        status: { class: "read", accounts: "none" },
        publish: { class: "notify", accounts: "optional", description: "Publish a widget after review." },
      },
      sources: [{ id: "widget.items", kind: "snapshot", description: "List widgets for an account." }],
      actions: [{ id: "widget.publish", effect: "notify", description: "Publish a widget." }],
    },
    ...(options.packageOverrides ?? {}),
  };
  const conformance = options.conformance ?? {
    ok: true,
    unproven: 0,
    findings: [],
    checks: ["T0.manifest", "T1.load"],
  };
  const pkgText = `${JSON.stringify(pkg, null, 2)}\n`;
  const conformanceText = `${JSON.stringify(conformance, null, 2)}\n`;
  const names = ["package.json", "conformance.json"];
  writeSource(dir, "package.json", pkgText);
  writeSource(dir, "conformance.json", conformanceText);
  const sums = `${names
    .map((name) => `${sha256(name === "package.json" ? pkgText : conformanceText)}  ${name}`)
    .join("\n")}\n`;
  writeSource(dir, "SHA256SUMS", sums);
  const manifest = {
    schema: "rebel.docs-release-inputs/v1",
    audience: "public-builder",
    brand: {
      id: "sample",
      name: "Sample Platform",
      domain: "docs.sample.invalid",
      docsUrl: "https://docs.sample.invalid",
      accentHex: "#0f766e",
    },
    approval: { approved: true, reference: "release-review-43" },
    inputs: [
      {
        id: "widget",
        name: "Widget plugin",
        kind: "plugin",
        tag,
        visibility: "public",
        summary: "Widget plugin for sample workspaces.",
        release: {
          repository: "sample/widget-plugin",
          tag,
          version,
          commit: "b".repeat(40),
          approved: true,
          approval: "review-widget-9",
          source: "local",
        },
        checksums: { file: "SHA256SUMS", sha256: sha256(sums) },
        packageManifest: { file: "package.json" },
        conformance: { file: "conformance.json" },
      },
    ],
  } as unknown as ReleaseInputsManifest;
  return { dir, manifest, checksumFiles: names };
}

function writeManifest(dir: string, manifest: unknown, raw?: string): string {
  manifestCounter += 1;
  const file = path.join(dir, `manifest-${manifestCounter}.json`);
  writeFileSync(file, raw ?? `${JSON.stringify(manifest, null, 2)}\n`);
  return file;
}

function refreshChecksums(workspace: Workspace, updates: Record<string, string>): ReleaseInputsManifest {
  const manifest = structuredClone(workspace.manifest) as any;
  for (const [name, content] of Object.entries(updates)) writeSource(workspace.dir, name, content);
  const sums = `${workspace.checksumFiles
    .slice()
    .sort()
    .map((name) => `${sha256(readFileSync(path.join(workspace.dir, name)))}  ${name}`)
    .join("\n")}\n`;
  writeSource(workspace.dir, "SHA256SUMS", sums);
  manifest.inputs[0].checksums.sha256 = sha256(sums);
  return manifest;
}

function expectFailure(pattern: RegExp, run: () => void): void {
  expect(() => run()).toThrow(pattern);
}

function addWorkspaceFiles(workspace: Workspace, updates: Record<string, string>): ReleaseInputsManifest {
  for (const name of Object.keys(updates)) {
    if (!workspace.checksumFiles.includes(name)) workspace.checksumFiles.push(name);
  }
  return refreshChecksums(workspace, updates);
}

function privateEvidenceFixture(tag: string): { readonly evidence: string; readonly runtimeProbe: string; readonly features: (file: string) => string } {
  const evidence = `${JSON.stringify(
    {
      schema: "rebel.evidence/v1",
      records: [
        {
          feature: "NTS-F-001",
          summary: {
            schema: "bloodproof.evidence-summary/v1",
            subject: "notes",
            as_of_seq: 7,
            tip_hash: "a".repeat(64),
            commit_sha: "b".repeat(40),
            tree_oid: "c".repeat(40),
            catalog_sha256: "d".repeat(64),
            lock1_status: "ready",
            acceptance_verdict: "accepted",
            tier: 2,
            anchors_passed: 12,
            anchors_applicable: 12,
          },
        },
      ],
    },
    null,
    2,
  )}\n`;
  const runtimeProbe = `${JSON.stringify(
    {
      schema: "rebel.runtime-probe/v1",
      service: "notes",
      endpoint: { method: "GET", path: "/v1/health", auth: "none" },
      observed_at: "2027-01-02T12:00:00Z",
      source: "staging deployment capability probe",
      capabilities: [{ id: "health", state: "available" }],
    },
    null,
    2,
  )}\n`;
  const features = (file: string) =>
    `${JSON.stringify(
      {
        schema: "rebel.feature-matrix/v1",
        domains: [{ id: "ops", title: "Operations" }],
        features: [
          {
            id: "NTS-F-001",
            title: "Health probe",
            domain: "ops",
            status: "Active",
            modes: ["All"],
            capabilities: ["health"],
            openapi_ops: ["notes:http:1:GET:/v1/health"],
            notes: `Reads ${file}.`,
          },
        ],
      },
      null,
      2,
    )}\n`;
  return { evidence, runtimeProbe, features };
}

function addOtherService(dir: string, id: string, visibility: "public" | "private"): Record<string, unknown> {
  const document = openapiDocument(`${id} API`, "http", {
    "/v1/check": {
      get: {
        operationId: "getCheck",
        summary: "Check",
        responses: { "200": { description: "ok" } },
      },
    },
  });
  writeSource(dir, `${id}.openapi.json`, document);
  const sums = `${sha256(document)}  ${id}.openapi.json\n`;
  const sumsName = `${id}.SHA256SUMS`;
  writeSource(dir, sumsName, sums);
  return {
    id,
    name: `${id} service`,
    kind: "service",
    tag: "v1.0.0",
    visibility,
    summary: `${id} service for mixed release tests.`,
    release: {
      repository: `sample/${id}`,
      tag: "v1.0.0",
      version: "1.0.0",
      commit: "c".repeat(40),
      approved: true,
      approval: `review-${id}-3`,
    },
    checksums: { file: sumsName, sha256: sha256(sums) },
    specs: [{ id: "http", label: `${id} API`, file: `${id}.openapi.json` }],
  };
}

describe("offline release input adapter", () => {
  test("materialises an approved service release and renders it through the existing generator", () => {
    const workspace = buildServiceWorkspace();
    const manifest = structuredClone(workspace.manifest) as any;
    manifest.themeCss = {
      file: "theme.css",
      sha256: sha256(readFileSync(path.join(workspace.dir, "theme.css"))),
    };
    const manifestPath = writeManifest(workspace.dir, manifest);
    const stage = path.join(tempDir("release-inputs-stage-"), "input");
    const site = path.join(tempDir("release-inputs-site-"), "site");
    const result = buildReleaseDocsHub(manifestPath, stage, site);
    expect(result.inputDir).toBe(stage);
    expect(result.files).toContain("profile.json");
    expect(result.files).toContain("notes/specs/http.openapi.json");
    expect(result.files).toContain("notes/specs/admin.openapi.json");
    expect(result.files).toContain("brand-theme.css");
    expect(result.sources.some((source) => source.role === "checksums")).toBe(true);
    expect(existsSync(result.profilePath)).toBe(true);
    const profile = JSON.parse(readFileSync(result.profilePath, "utf8"));
    expect(profile.schema).toBe("rebel.docs-profile/v1");
    expect(profile.products).toHaveLength(1);
    expect(profile.products[0].specs.map((spec: any) => spec.id)).toEqual(["http", "admin"]);
    expect(profile.products[0].specs.map((spec: any) => spec.file)).toEqual([
      "notes/specs/http.openapi.json",
      "notes/specs/admin.openapi.json",
    ]);

    const html = readFileSync(path.join(site, "products/notes/index.html"), "utf8");
    expect(html).toContain('id="op/notes:http:1:GET:/v1/health"');
    expect(html).toContain('id="op/notes:admin:1:GET:/v1/admin/stats"');
    expect(html).toContain('data-spec="http"');
    expect(html).toContain('data-spec="admin"');
    expect(html).toContain("surface: http");
    expect(html).toContain("surface: admin");
    expect(html).toContain("Health probe");
    expect(html).toContain("Contract shape");
    expect(html).toContain("Check the service");
    expect(readFileSync(path.join(site, "matrix/index.html"), "utf8")).toContain("NTS-F-001");
    expect(readFileSync(path.join(site, "openapi/notes/admin.json"), "utf8")).toContain("/v1/admin/stats");
    expect(readFileSync(path.join(site, "assets/brand.css"), "utf8")).toContain("--brand-radius: 6px");
    expectLocalAssets(site);
  });

  test("derives plugin capabilities and preserves unproven conformance honestly", () => {
    const workspace = buildPluginWorkspace({
      conformance: {
        ok: true,
        unproven: 2,
        findings: [
          { id: "T1.recording", level: "warning", message: "The host case was not recorded.", fix: "Record the case." },
        ],
        checks: ["T0.manifest", "T1.load"],
      },
    });
    const manifestPath = writeManifest(workspace.dir, workspace.manifest);
    const stage = path.join(tempDir("release-inputs-plugin-stage-"), "input");
    const site = path.join(tempDir("release-inputs-plugin-site-"), "site");
    const result = materializeReleaseInputs(manifestPath, stage);
    expect(result.files).toContain("widget/package.json");
    expect(result.files).toContain("widget/capabilities.json");
    expect(result.files).toContain("widget/conformance.json");
    const capabilities = JSON.parse(readFileSync(path.join(stage, "widget/capabilities.json"), "utf8"));
    expect(capabilities.schema).toBe("rebel.capabilities/v1");
    expect(capabilities.capabilities.map((entry: any) => entry.id)).toEqual([
      "plugin",
      "method.publish",
      "method.status",
      "source.widget.items",
      "action.widget.publish",
    ]);
    expect(capabilities.capabilities.every((entry: any) => entry.status === "Declared")).toBe(true);
    const conformance = JSON.parse(readFileSync(path.join(stage, "widget/conformance.json"), "utf8"));
    expect(conformance.schema).toBe("rebel.conformance/v1");
    const summary = conformance.checks.find((check: any) => check.name === "Release verification summary");
    expect(summary).toMatchObject({ status: "unproven" });
    expect(summary.note).toContain("unproven");
    expect(conformance.checks.some((check: any) => check.name === "T1.recording" && check.status === "unproven")).toBe(true);
    expect(conformance.checks.some((check: any) => check.name === "T0.manifest" && check.status === "performed")).toBe(true);
    expect(conformance.checks.some((check: any) => check.status === "pass")).toBe(false);

    buildDocsHub(result.profile, result.inputDir, site);
    const pluginHtml = readFileSync(path.join(site, "products/widget/index.html"), "utf8");
    expect(pluginHtml).toContain("Widget plugin");
    expect(pluginHtml).toContain("method.publish");
    expect(pluginHtml).toContain("status-unproven");
    expect(pluginHtml).toContain("T1.recording");
    expect(pluginHtml).toContain("Conformance");
    expect(pluginHtml).toContain("Declared");
    expectLocalAssets(site);
  });

  test("records a passing summary only when the report is ok with no unproven checks", () => {
    const workspace = buildPluginWorkspace({
      conformance: { ok: true, unproven: 0, findings: [], checks: ["T0.manifest"] },
    });
    const manifestPath = writeManifest(workspace.dir, workspace.manifest);
    const stage = path.join(tempDir("release-inputs-plugin-pass-"), "input");
    const result = materializeReleaseInputs(manifestPath, stage);
    const conformance = JSON.parse(readFileSync(path.join(stage, "widget/conformance.json"), "utf8"));
    const summary = conformance.checks.find((check: any) => check.name === "Release verification summary");
    expect(summary.status).toBe("pass");
    expect(summary.note).toContain("marked ok");
  });

  test("accepts the released plugin report shape with an unproven array", () => {
    const workspace = buildPluginWorkspace({
      conformance: {
        ok: true,
        unproven: [
          { id: "T1.cursor-persistence", path: "capabilities.methods.events_list", reason: "The cursor case was not proven." },
        ],
        findings: [],
        checks: ["T0.manifest"],
      },
    });
    const manifestPath = writeManifest(workspace.dir, workspace.manifest);
    const stage = path.join(tempDir("release-inputs-plugin-array-"), "input");
    const result = materializeReleaseInputs(manifestPath, stage);
    const conformance = JSON.parse(readFileSync(path.join(stage, "widget/conformance.json"), "utf8"));
    const unproven = conformance.checks.find((check: any) => check.name === "T1.cursor-persistence");
    expect(unproven).toMatchObject({ status: "unproven" });
    expect(unproven.note).toContain("not proven");
    const summary = conformance.checks.find((check: any) => check.name === "Release verification summary");
    expect(summary.status).toBe("unproven");
    expect(summary.note).toContain("1 item");

    const mirrored = buildPluginWorkspace({
      conformance: {
        ok: true,
        unproven: [{ id: "T1.replay-safe", path: "capabilities.methods.publish", reason: "Publish case was not proven." }],
        findings: [
          { id: "T1.replay-safe", level: "warning", message: "Publish case was not proven.", path: "capabilities.methods.publish" },
        ],
        checks: [],
      },
    });
    const mirroredPath = writeManifest(mirrored.dir, mirrored.manifest);
    const mirroredStage = path.join(tempDir("release-inputs-plugin-mirror-"), "input");
    materializeReleaseInputs(mirroredPath, mirroredStage);
    const mirroredConformance = JSON.parse(readFileSync(path.join(mirroredStage, "widget/conformance.json"), "utf8"));
    expect(mirroredConformance.checks.filter((check: any) => check.name === "T1.replay-safe")).toHaveLength(1);
    const mirroredSummary = mirroredConformance.checks.find((check: any) => check.name === "Release verification summary");
    expect(mirroredSummary.status).toBe("unproven");
    expect(mirroredSummary.note).toContain("1 item");
  });

  test("allows OpenAPI Schema Object property named visibility only in genuine property maps", () => {
    const makeDoc = (
      visibilitySchema: unknown = { type: "string", enum: ["public", "private"] },
      topLevelExtra: Record<string, unknown> = {},
    ) =>
      `${JSON.stringify(
        {
          openapi: "3.1.0",
          info: { title: "Notes HTTP API", version: "1.0.0" },
          "x-surface": "http",
          ...topLevelExtra,
          paths: {
            "/v1/visible": {
              get: {
                operationId: "getVisible",
                summary: "Read visibility",
                responses: { "200": { description: "ok" } },
              },
            },
          },
          components: {
            securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } },
            schemas: {
              conv: {
                type: "object",
                properties: {
                  conversations: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        visibility: visibilitySchema,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        null,
        2,
      )}\n`;
    const buildWithDoc = (doc: string) => {
      const workspace = buildServiceWorkspace();
      const manifest = refreshChecksums(workspace, { "notes.openapi.json": doc });
      return writeManifest(workspace.dir, manifest);
    };

    const good = buildWithDoc(makeDoc());
    const staged = path.join(tempDir("release-inputs-visibility-stage-"), "input");
    materializeReleaseInputs(good, staged);
    const stagedSpec = JSON.parse(readFileSync(path.join(staged, "notes/specs/http.openapi.json"), "utf8"));
    expect(stagedSpec.components.schemas.conv.properties.conversations.items.properties.visibility).toEqual({
      type: "string",
      enum: ["public", "private"],
    });

    const malformedValue = buildWithDoc(makeDoc("private"));
    expectFailure(/visibility/iu, () =>
      materializeReleaseInputs(malformedValue, path.join(tempDir(), "stage")),
    );

    const internalInSubtree = buildWithDoc(makeDoc({ type: "string", "x-internal": true }));
    expectFailure(/internal/iu, () =>
      materializeReleaseInputs(internalInSubtree, path.join(tempDir(), "stage")),
    );

    const markerInSchema = buildWithDoc(makeDoc({ type: "string", visibility: "private" }));
    expectFailure(/visibility/iu, () =>
      materializeReleaseInputs(markerInSchema, path.join(tempDir(), "stage")),
    );

    const nonSchemaProperties = buildWithDoc(
      makeDoc(undefined, { "x-meta": { properties: { visibility: { type: "string" } } } }),
    );
    expectFailure(/visibility/iu, () =>
      materializeReleaseInputs(nonSchemaProperties, path.join(tempDir(), "stage")),
    );

    const directMarker = buildWithDoc(makeDoc(undefined, { "x-visibility": "private" }));
    expectFailure(/visibility/iu, () =>
      materializeReleaseInputs(directMarker, path.join(tempDir(), "stage")),
    );
  });

  test("rejects private markers in raw capabilities and conformance before normalising", () => {
    const markerPackage = buildPluginWorkspace({
      packageOverrides: {
        capabilities: {
          version: 1,
          capabilities: [
            { id: "leak", label: "Leak", summary: "Leak", status: "Declared", visibility: "private" },
          ],
        },
      },
    });
    expectFailure(/visibility/iu, () =>
      materializeReleaseInputs(
        writeManifest(markerPackage.dir, markerPackage.manifest),
        path.join(tempDir(), "stage"),
      ),
    );

    const actionMarker = buildPluginWorkspace({
      packageOverrides: {
        capabilities: {
          version: 1,
          actions: [{ id: "widget.publish", effect: "notify", description: "Publish.", visibility: "private" }],
        },
      },
    });
    expectFailure(/visibility/iu, () =>
      materializeReleaseInputs(
        writeManifest(actionMarker.dir, actionMarker.manifest),
        path.join(tempDir(), "stage"),
      ),
    );

    const markerConformance = buildPluginWorkspace({
      conformance: {
        ok: true,
        unproven: [],
        findings: [],
        checks: [{ name: "T0.manifest", status: "performed", visibility: "private" }],
      },
    });
    expectFailure(/visibility/iu, () =>
      materializeReleaseInputs(
        writeManifest(markerConformance.dir, markerConformance.manifest),
        path.join(tempDir(), "stage"),
      ),
    );

    const markerUnproven = buildPluginWorkspace({
      conformance: {
        ok: true,
        unproven: [{ id: "T1.case", reason: "Not run.", visibility: "private" }],
        findings: [],
        checks: [],
      },
    });
    expectFailure(/visibility/iu, () =>
      materializeReleaseInputs(
        writeManifest(markerUnproven.dir, markerUnproven.manifest),
        path.join(tempDir(), "stage"),
      ),
    );

    const projectedMarker = buildPluginWorkspace({
      conformance: {
        ok: true,
        unproven: [],
        findings: [],
        checks: [{ name: "T0.manifest", status: "performed", "x-internal": true }],
      },
    });
    const projectedManifest = structuredClone(projectedMarker.manifest) as any;
    projectedManifest.inputs[0].conformance.projection = {
      mode: "public-check-statuses",
      approved: true,
      approval: "projection-review-1",
    };
    expectFailure(/internal/iu, () =>
      materializeReleaseInputs(
        writeManifest(projectedMarker.dir, projectedManifest),
        path.join(tempDir(), "stage"),
      ),
    );

    const textualMarker = buildPluginWorkspace({
      conformance: {
        ok: true,
        unproven: [],
        findings: [],
        checks: [{ name: "T0.manifest", status: "performed", note: "Recorded visibility: private for this row." }],
      },
    });
    const textualMarkerManifest = structuredClone(textualMarker.manifest) as any;
    textualMarkerManifest.inputs[0].conformance.projection = {
      mode: "public-check-statuses",
      approved: true,
      approval: "projection-review-text",
    };
    expectFailure(/visibility/iu, () =>
      materializeReleaseInputs(
        writeManifest(textualMarker.dir, textualMarkerManifest),
        path.join(tempDir(), "stage"),
      ),
    );

    const schemaPropertyPackage = buildPluginWorkspace({
      packageOverrides: {
        capabilities: {
          version: 1,
          actions: [
            {
              id: "widget.publish",
              effect: "notify",
              description: "Publish a widget.",
              input: {
                type: "object",
                properties: {
                  visibility: { type: "string", enum: ["public", "private"] },
                },
              },
            },
          ],
        },
      },
    });
    const schemaResult = loadReleaseInputs(
      writeManifest(schemaPropertyPackage.dir, schemaPropertyPackage.manifest),
    );
    expect(schemaResult.profile.products[0].id).toBe("widget");
  });

  test("projects approved public conformance to safe statuses without freeform notes", () => {
    const unsafeConformance = {
      ok: true,
      unproven: [
        {
          id: "T1.unresolved",
          path: "crates/secret/src/lib.rs",
          reason: "Internal reason at /workspaces/secret/project.",
          fix: "Run cargo test -p secret.",
        },
        { id: "T1.other", reason: "Another private note from scripts/private.sh." },
      ],
      findings: [
        {
          id: "T2.warning",
          level: "warning",
          path: "docs/reference/secret.md",
          message: "Leak /home/person/file and https://github.com/org/repo/blob/main/x.",
          fix: "Fix src/secret.ts.",
        },
        {
          id: "T2.other-warning",
          level: "warning",
          path: "scripts/private.sh",
          message: "More secret note from /home/person/file.",
        },
      ],
      checks: [
        { name: "T0.manifest", status: "pass", note: "Checked crates/foo/bar." },
        { name: "T0.manifest-two", status: "performed" },
      ],
    };

    const noProjection = buildPluginWorkspace({ conformance: unsafeConformance });
    expectFailure(/internal source path|local filesystem|internal verification command/iu, () =>
      materializeReleaseInputs(
        writeManifest(noProjection.dir, noProjection.manifest),
        path.join(tempDir(), "stage"),
      ),
    );

    const workspace = buildPluginWorkspace({ conformance: unsafeConformance });
    const baseManifest = workspace.manifest as any;
    for (const badProjection of [
      { mode: "public-check-statuses", approval: "reference" },
      { mode: "public-check-statuses", approved: false, approval: "reference" },
      { mode: "public-check-statuses", approved: true, approval: " " },
      { mode: "all-notes", approved: true, approval: "reference" },
      { mode: "public-check-statuses", approved: true, approval: "reference", extra: true },
    ]) {
      const bad = structuredClone(baseManifest);
      bad.inputs[0].conformance.projection = badProjection;
      expectFailure(/projection|approval|mode|unsupported field/iu, () =>
        materializeReleaseInputs(writeManifest(workspace.dir, bad), path.join(tempDir(), "stage")),
      );
    }

    const manifest = structuredClone(baseManifest);
    manifest.inputs[0].conformance.projection = {
      mode: "public-check-statuses",
      approved: true,
      approval: "projection-review-2",
    };
    const stage = path.join(tempDir("release-inputs-projection-stage-"), "input");
    const site = path.join(tempDir("release-inputs-projection-site-"), "site");
    const result = buildReleaseDocsHub(writeManifest(workspace.dir, manifest), stage, site);
    const projectedText = readFileSync(path.join(stage, "widget/conformance.json"), "utf8");
    const projected = JSON.parse(projectedText);
    expect(projected.schema).toBe("rebel.conformance/v1");
    expect(projected.checks.map((check: any) => [check.name, check.status])).toEqual([
      ["T2.warning", "unproven"],
      ["T2.other-warning", "unproven"],
      ["T0.manifest", "pass"],
      ["T0.manifest-two", "performed"],
      ["T1.unresolved", "unproven"],
      ["T1.other", "unproven"],
      ["Release verification summary", "unproven"],
    ]);
    const summary = projected.checks.find((check: any) => check.name === "Release verification summary");
    expect(summary.note).toContain("2 items reported unproven");
    expect(summary.note).toContain("2 warning findings");
    for (const secret of [
      "crates/secret",
      "workspaces/secret",
      "cargo test",
      "scripts/private.sh",
      "docs/reference/secret.md",
      "https://github.com/org/repo",
      "/home/person/file",
      "More secret note",
      "Another private note",
    ]) {
      expect(projectedText).not.toContain(secret);
    }
    for (const check of projected.checks) {
      expect(check.note).not.toMatch(/crates\/|scripts\/|docs\/|workspaces\/|github\.com|NEEDS_SIGN_IN|factory\//iu);
    }
    const pluginHtml = readFileSync(path.join(site, "products/widget/index.html"), "utf8");
    expect(pluginHtml).toContain("T2.warning");
    expect(pluginHtml).toContain("T1.unresolved");
    expect(pluginHtml).toContain("Release verification summary");
    expect(pluginHtml).not.toMatch(/crates\/secret|docs\/reference\/secret|scripts\/private|workspaces\/secret|github\.com\/org\/repo/iu);
    expect(result.profile.audience).toBe("public-builder");
  });

  test("normalises conformance checks with absent notes for the existing loader", () => {
    const workspace = buildPluginWorkspace({
      conformance: {
        checks: [{ name: "T0.manifest", status: "pass" }],
      },
    });
    const stage = path.join(tempDir("release-inputs-empty-note-stage-"), "input");
    const site = path.join(tempDir("release-inputs-empty-note-site-"), "site");
    buildReleaseDocsHub(writeManifest(workspace.dir, workspace.manifest), stage, site);
    const staged = JSON.parse(readFileSync(path.join(stage, "widget/conformance.json"), "utf8"));
    expect(staged.checks[0]).toEqual({ name: "T0.manifest", status: "pass" });
    expect(readFileSync(path.join(site, "products/widget/index.html"), "utf8")).toContain("T0.manifest");
  });

  test("omits empty capability summaries for sparse plugin methods", () => {
    const workspace = buildPluginWorkspace({
      packageOverrides: {
        capabilities: {
          version: 1,
          methods: { probe: {} },
        },
      },
    });
    const manifestPath = writeManifest(workspace.dir, workspace.manifest);
    const stage = path.join(tempDir("release-inputs-plugin-sparse-"), "input");
    const result = materializeReleaseInputs(manifestPath, stage);
    const capabilities = JSON.parse(readFileSync(path.join(stage, "widget/capabilities.json"), "utf8"));
    const probe = capabilities.capabilities.find((entry: any) => entry.id === "method.probe");
    expect(probe).toEqual({ id: "method.probe", label: "probe", status: "Declared" });
    expect(result.profile.products[0].kind).toBe("plugin");
  });

  test("keeps private engineering inputs isolated and renders their evidence", () => {
    const workspace = buildServiceWorkspace();
    const manifest = structuredClone(workspace.manifest) as any;
    manifest.audience = "private-engineering";
    manifest.inputs[0].visibility = "private";
    const featureText = `${JSON.stringify(
      {
        schema: "rebel.feature-matrix/v1",
        features: [
          {
            id: "NTS-P-001",
            title: "Internal health probe",
            domain: "ops",
            status: "Active",
            modes: ["All"],
            openapi_ops: ["notes:http:1:GET:/v1/health"],
            notes: "Internal source evidence.",
            path: "crates/notes/src/lib.rs",
            gate: "cargo test -p notes",
            witnesses: [{ path: "crates/notes/src/lib.rs" }],
          },
        ],
      },
      null,
      2,
    )}\n`;
    const updated = refreshChecksums(workspace, { "notes.features.json": featureText });
    manifest.inputs[0] = updated.inputs[0];
    manifest.inputs[0].visibility = "private";
    const manifestPath = writeManifest(workspace.dir, manifest);
    const stage = path.join(tempDir("release-inputs-private-stage-"), "input");
    const site = path.join(tempDir("release-inputs-private-site-"), "site");
    const result = buildReleaseDocsHub(manifestPath, stage, site);
    expect(result.profile.audience).toBe("private-engineering");
    const matrix = readFileSync(path.join(site, "matrix/index.html"), "utf8");
    expect(matrix).toContain("crates/notes/src/lib.rs");
    expect(matrix).toContain("cargo test -p notes");
  });

  test("fails closed when approval is absent or incomplete", () => {
    const workspace = buildServiceWorkspace();
    const noManifestApproval = structuredClone(workspace.manifest) as any;
    noManifestApproval.approval.approved = false;
    expectFailure(/explicitly approved/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, noManifestApproval), path.join(tempDir(), "stage")),
    );

    const noManifestReference = structuredClone(workspace.manifest) as any;
    noManifestReference.approval.reference = "  ";
    expectFailure(/reference/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, noManifestReference), path.join(tempDir(), "stage")),
    );

    const noReleaseApproval = structuredClone(workspace.manifest) as any;
    noReleaseApproval.inputs[0].release.approved = false;
    expectFailure(/release is not explicitly approved/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, noReleaseApproval), path.join(tempDir(), "stage")),
    );

    const noReleaseReference = structuredClone(workspace.manifest) as any;
    delete noReleaseReference.inputs[0].release.approval;
    expectFailure(/approval/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, noReleaseReference), path.join(tempDir(), "stage")),
    );

    const remoteSource = structuredClone(workspace.manifest) as any;
    remoteSource.inputs[0].release.source = "network";
    expectFailure(/source must be local/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, remoteSource), path.join(tempDir(), "stage")),
    );
  });

  test("fails closed on integrity, path and checksum problems without leaving output", () => {
    const workspace = buildServiceWorkspace();
    const out = path.join(tempDir("release-inputs-integrity-"), "stage");
    writeFileSync(path.join(workspace.dir, "notes.conformance.json"), `${JSON.stringify({ schema: "rebel.conformance/v1", checks: [{ name: "Tampered", status: "pass" }] })}\n`);
    expectFailure(/sha256 mismatch/iu, () => materializeReleaseInputs(writeManifest(workspace.dir, workspace.manifest), out));
    expect(existsSync(out)).toBe(false);

    const malformedSums = buildServiceWorkspace();
    const malformedManifest = structuredClone(malformedSums.manifest) as any;
    const badSums = "not a checksum line\n";
    writeSource(malformedSums.dir, "SHA256SUMS", badSums);
    malformedManifest.inputs[0].checksums.sha256 = sha256(badSums);
    expectFailure(/malformed checksum/iu, () =>
      materializeReleaseInputs(writeManifest(malformedSums.dir, malformedManifest), path.join(tempDir(), "stage")),
    );

    const unlisted = buildServiceWorkspace();
    const unlistedManifest = structuredClone(unlisted.manifest) as any;
    unlistedManifest.inputs[0].featureMatrix = { file: "unlisted.features.json" };
    writeSource(unlisted.dir, "unlisted.features.json", "{}\n");
    expectFailure(/not listed/iu, () =>
      materializeReleaseInputs(writeManifest(unlisted.dir, unlistedManifest), path.join(tempDir(), "stage")),
    );

    const traversal = buildServiceWorkspace();
    const traversalManifest = structuredClone(traversal.manifest) as any;
    delete traversalManifest.inputs[0].checksums;
    traversalManifest.inputs[0].specs = [
      { id: "http", label: "Escape", file: "../outside.json", sha256: sha256("{}") },
    ];
    expectFailure(/escapes the manifest directory/iu, () =>
      materializeReleaseInputs(writeManifest(traversal.dir, traversalManifest), path.join(tempDir(), "stage")),
    );

    const remote = buildServiceWorkspace();
    const remoteManifest = structuredClone(remote.manifest) as any;
    delete remoteManifest.inputs[0].checksums;
    remoteManifest.inputs[0].specs = [
      { id: "http", label: "Remote", file: "https://example.invalid/openapi.json", sha256: sha256("{}") },
    ];
    expectFailure(/only local relative paths/iu, () =>
      materializeReleaseInputs(writeManifest(remote.dir, remoteManifest), path.join(tempDir(), "stage")),
    );

    const linked = buildServiceWorkspace();
    const outside = tempDir("release-inputs-outside-");
    const secretText = openapiDocument("Secret", "http", {
      "/v1/secret": { get: { responses: { "200": { description: "ok" } } } },
    });
    const secretPath = path.join(outside, "secret.openapi.json");
    writeFileSync(secretPath, secretText);
    symlinkSync(secretPath, path.join(linked.dir, "linked.openapi.json"));
    const linkedManifest = structuredClone(linked.manifest) as any;
    delete linkedManifest.inputs[0].checksums;
    linkedManifest.inputs[0].specs = [
      { id: "http", label: "Linked", file: "linked.openapi.json", sha256: sha256(secretText) },
    ];
    expectFailure(/symbolic links/iu, () =>
      materializeReleaseInputs(writeManifest(linked.dir, linkedManifest), path.join(tempDir(), "stage")),
    );

    const busy = buildServiceWorkspace();
    const busyOut = tempDir("release-inputs-busy-");
    writeFileSync(path.join(busyOut, "existing.txt"), "keep");
    expectFailure(/fresh destination/iu, () =>
      materializeReleaseInputs(writeManifest(busy.dir, busy.manifest), busyOut),
    );
    expect(readFileSync(path.join(busyOut, "existing.txt"), "utf8")).toBe("keep");
  });

  test("fails closed on duplicate keys, mixed visibility and audience mismatches", () => {
    const workspace = buildServiceWorkspace();
    const validText = `${JSON.stringify(workspace.manifest, null, 2)}\n`;
    const duplicateText = validText.replace(
      '"audience": "public-builder"',
      '"audience": "public-builder",\n  "audience": "public-builder"',
    );
    const duplicatePath = writeManifest(workspace.dir, workspace.manifest, duplicateText);
    expectFailure(/duplicate key/iu, () => loadReleaseInputs(duplicatePath));

    const mixed = structuredClone(workspace.manifest) as any;
    mixed.inputs.push(addOtherService(workspace.dir, "other", "private"));
    expectFailure(/refusing to mix public and private|public-builder profiles require public/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, mixed), path.join(tempDir(), "stage")),
    );

    const publicWithPrivate = structuredClone(workspace.manifest) as any;
    publicWithPrivate.inputs[0].visibility = "private";
    expectFailure(/public-builder profiles require public/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, publicWithPrivate), path.join(tempDir(), "stage")),
    );

    const privateWithPublic = structuredClone(workspace.manifest) as any;
    privateWithPublic.audience = "private-engineering";
    privateWithPublic.inputs[0].visibility = "public";
    const privateWithPublicResult = materializeReleaseInputs(
      writeManifest(workspace.dir, privateWithPublic),
      path.join(tempDir("release-inputs-private-only-public-"), "stage"),
    );
    expect(privateWithPublicResult.profile.audience).toBe("private-engineering");
    expect(privateWithPublicResult.profile.products[0].visibility).toBe("public");

    const customerAudience = structuredClone(workspace.manifest) as any;
    customerAudience.audience = "customer";
    expectFailure(/invalid audience/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, customerAudience), path.join(tempDir(), "stage")),
    );

    const duplicateId = structuredClone(workspace.manifest) as any;
    duplicateId.inputs.push(structuredClone(duplicateId.inputs[0]));
    expectFailure(/duplicate product id/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, duplicateId), path.join(tempDir(), "stage")),
    );

    const empty = structuredClone(workspace.manifest) as any;
    empty.inputs = [];
    expectFailure(/at least one release input/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, empty), path.join(tempDir(), "stage")),
    );
  });

  test("fails closed on surface separation, private markers and release metadata mismatch", () => {
    const workspace = buildServiceWorkspace();
    const duplicateSurface = structuredClone(workspace.manifest) as any;
    duplicateSurface.inputs[0].specs[1].id = "http";
    expectFailure(/duplicate surface id/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, duplicateSurface), path.join(tempDir(), "stage")),
    );

    const reusedFile = structuredClone(workspace.manifest) as any;
    reusedFile.inputs[0].specs[1].file = "notes.openapi.json";
    expectFailure(/declared more than once/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, reusedFile), path.join(tempDir(), "stage")),
    );

    const mismatchWorkspace = buildServiceWorkspace();
    const mismatchDoc = openapiDocument("Notes HTTP API", "admin", {
      "/v1/health": { get: { responses: { "200": { description: "ok" } } } },
    });
    const mismatchManifest = refreshChecksums(mismatchWorkspace, { "notes.openapi.json": mismatchDoc });
    expectFailure(/x-surface does not match/iu, () =>
      materializeReleaseInputs(writeManifest(mismatchWorkspace.dir, mismatchManifest), path.join(tempDir(), "stage")),
    );

    const badTag = structuredClone(workspace.manifest) as any;
    badTag.inputs[0].tag = "v9.9.9";
    expectFailure(/does not match release\.tag/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, badTag), path.join(tempDir(), "stage")),
    );

    const badVersion = structuredClone(workspace.manifest) as any;
    badVersion.inputs[0].release.version = "";
    expectFailure(/version/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, badVersion), path.join(tempDir(), "stage")),
    );

    const publicLeakWorkspace = buildServiceWorkspace();
    const leakFeatures = `${JSON.stringify(
      {
        schema: "rebel.feature-matrix/v1",
        features: [
          {
            id: "NTS-L-001",
            title: "Leaked row",
            domain: "ops",
            status: "Active",
            modes: ["All"],
            openapi_ops: [],
            path: "crates/notes/src/private.rs",
            notes: "Internal path leak.",
          },
        ],
      },
      null,
      2,
    )}\n`;
    const leakManifest = refreshChecksums(publicLeakWorkspace, { "notes.features.json": leakFeatures });
    expectFailure(/internal source path|private|path/iu, () =>
      materializeReleaseInputs(writeManifest(publicLeakWorkspace.dir, leakManifest), path.join(tempDir(), "stage")),
    );
  });

  test("fails closed on malformed plugin manifests, conformance reports and unsupported fields", () => {
    const missingCapabilities = buildPluginWorkspace({ packageOverrides: { capabilities: undefined } });
    expectFailure(/no capabilities/iu, () =>
      materializeReleaseInputs(writeManifest(missingCapabilities.dir, missingCapabilities.manifest), path.join(tempDir(), "stage")),
    );

    const mismatchVersion = buildPluginWorkspace({ packageOverrides: { version: "9.9.9" } });
    expectFailure(/does not match release version/iu, () =>
      materializeReleaseInputs(writeManifest(mismatchVersion.dir, mismatchVersion.manifest), path.join(tempDir(), "stage")),
    );

    const failed = buildPluginWorkspace({ conformance: { ok: false, findings: [], checks: [] } });
    expectFailure(/not ok/iu, () =>
      materializeReleaseInputs(writeManifest(failed.dir, failed.manifest), path.join(tempDir(), "stage")),
    );

    const errorFinding = buildPluginWorkspace({
      conformance: { ok: true, findings: [{ id: "T0.bad", level: "error", message: "Broken manifest." }] },
    });
    expectFailure(/conformance error finding/iu, () =>
      materializeReleaseInputs(writeManifest(errorFinding.dir, errorFinding.manifest), path.join(tempDir(), "stage")),
    );

    const failedCheck = buildPluginWorkspace({
      conformance: { checks: [{ name: "T0.manifest", status: "fail", note: "Failed." }] },
    });
    expectFailure(/conformance check failed/iu, () =>
      materializeReleaseInputs(writeManifest(failedCheck.dir, failedCheck.manifest), path.join(tempDir(), "stage")),
    );

    const badUnproven = buildPluginWorkspace({ conformance: { ok: true, unproven: -1, checks: [] } });
    expectFailure(/unproven must be a non-negative integer/iu, () =>
      materializeReleaseInputs(writeManifest(badUnproven.dir, badUnproven.manifest), path.join(tempDir(), "stage")),
    );

    const emptyConformance = buildPluginWorkspace({ conformance: { schema: "rebel.conformance/v1" } });
    expectFailure(/no checks or report fields/iu, () =>
      materializeReleaseInputs(writeManifest(emptyConformance.dir, emptyConformance.manifest), path.join(tempDir(), "stage")),
    );

    const duplicateCapability = buildPluginWorkspace({
      packageOverrides: {
        capabilities: {
          version: 1,
          capabilities: [
            { id: "same", label: "One" },
            { id: "same", label: "Two" },
          ],
        },
      },
    });
    expectFailure(/duplicate capability id/iu, () =>
      materializeReleaseInputs(writeManifest(duplicateCapability.dir, duplicateCapability.manifest), path.join(tempDir(), "stage")),
    );

    const pluginWithSpecs = buildPluginWorkspace();
    const withSpecs = structuredClone(pluginWithSpecs.manifest) as any;
    withSpecs.inputs[0].specs = [];
    expectFailure(/unsupported field specs/iu, () =>
      materializeReleaseInputs(writeManifest(pluginWithSpecs.dir, withSpecs), path.join(tempDir(), "stage")),
    );
  });

  test("supports inline digests and fails when the checksum file digest is wrong", () => {
    const workspace = buildPluginWorkspace();
    const inlineManifest = structuredClone(workspace.manifest) as any;
    delete inlineManifest.inputs[0].checksums;
    inlineManifest.inputs[0].packageManifest.sha256 = sha256(readFileSync(path.join(workspace.dir, "package.json")));
    inlineManifest.inputs[0].conformance.sha256 = sha256(readFileSync(path.join(workspace.dir, "conformance.json")));
    const manifestPath = writeManifest(workspace.dir, inlineManifest);
    const result = loadReleaseInputs(manifestPath);
    expect(result.profile.products[0].id).toBe("widget");

    const mixed = buildPluginWorkspace();
    const extractedManifest = structuredClone(mixed.manifest) as any;
    extractedManifest.inputs[0].packageManifest.sha256 = sha256(readFileSync(path.join(mixed.dir, "package.json")));
    const extracted = loadReleaseInputs(writeManifest(mixed.dir, extractedManifest));
    expect(extracted.profile.products[0].id).toBe("widget");

    const wrongSums = buildPluginWorkspace();
    const badManifest = structuredClone(wrongSums.manifest) as any;
    badManifest.inputs[0].checksums.sha256 = "0".repeat(64);
    expectFailure(/sha256 mismatch for SHA256SUMS/iu, () =>
      materializeReleaseInputs(writeManifest(wrongSums.dir, badManifest), path.join(tempDir(), "stage")),
    );

    const conflict = buildPluginWorkspace();
    const conflictManifest = structuredClone(conflict.manifest) as any;
    conflictManifest.inputs[0].conformance.sha256 = "0".repeat(64);
    expectFailure(/conflicts with/iu, () =>
      materializeReleaseInputs(writeManifest(conflict.dir, conflictManifest), path.join(tempDir(), "stage")),
    );
  });

  test("runs the CLI offline with a fresh stage and optional site output", () => {
    const workspace = buildPluginWorkspace();
    const manifestPath = writeManifest(workspace.dir, workspace.manifest);
    const stage = path.join(tempDir("release-inputs-cli-stage-"), "input");
    const site = path.join(tempDir("release-inputs-cli-site-"), "site");
    const cli = Bun.spawnSync(
      [process.execPath, path.join(import.meta.dir, "release-inputs.ts"), manifestPath, stage, site],
      { stdout: "pipe", stderr: "pipe" },
    );
    expect(cli.exitCode).toBe(0);
    expect(`${cli.stdout.toString()}${cli.stderr.toString()}`).toContain("built verified release docs hub");
    expect(existsSync(path.join(site, "products/widget/index.html"))).toBe(true);

    const bad = structuredClone(workspace.manifest) as any;
    bad.approval.approved = false;
    const badPath = writeManifest(workspace.dir, bad);
    const badStage = path.join(tempDir("release-inputs-cli-fail-"), "input");
    const failed = Bun.spawnSync(
      [process.execPath, path.join(import.meta.dir, "release-inputs.ts"), badPath, badStage],
      { stdout: "pipe", stderr: "pipe" },
    );
    expect(failed.exitCode).not.toBe(0);
    expect(`${failed.stdout.toString()}${failed.stderr.toString()}`).toMatch(/explicitly approved/iu);
    expect(existsSync(badStage)).toBe(false);
  });

  test("stages optional faces and operator release availability for service and plugin inputs", () => {
    const faces = `${JSON.stringify(
      {
        schema: "rebel.faces/v1",
        faces: [
          { face: "http", disposition: "direct", note: "OpenAPI defines the HTTP core." },
          { face: "sdk", disposition: "direct", note: "Generated client." },
          { face: "cli", disposition: "indirect", note: "Commands wrap the SDK." },
          { face: "mcp", disposition: "intentionally-absent", note: "No MCP server." },
          { face: "plugin", disposition: "unsupported", note: "No plugin face." },
        ],
      },
      null,
      2,
    )}\n`;
    const service = buildServiceWorkspace();
    const serviceManifest = addWorkspaceFiles(service, { "notes.faces.json": faces });
    serviceManifest.inputs[0].faces = { file: "notes.faces.json" };
    serviceManifest.inputs[0].release.availability = "Limited";
    const servicePath = writeManifest(service.dir, serviceManifest);
    const stage = path.join(tempDir("release-inputs-faces-stage-"), "input");
    const site = path.join(tempDir("release-inputs-faces-site-"), "site");
    const result = buildReleaseDocsHub(servicePath, stage, site);
    expect(result.files).toContain("notes/faces.json");
    expect(result.sources.some((source) => source.role === "faces" && source.staged === "notes/faces.json")).toBe(true);
    expect(result.profile.products[0].faces).toEqual({ file: "notes/faces.json" });
    expect(result.profile.products[0].release).toEqual({
      availability: "Limited",
      tag: "v1.2.3",
      version: "1.2.3",
    });
    const productHtml = readFileSync(path.join(site, "products/notes/index.html"), "utf8");
    expect(productHtml).toContain('data-face="mcp"');
    expect(productHtml).toContain('data-disposition="intentionally-absent"');
    expect(readFileSync(path.join(site, "matrix/index.html"), "utf8")).toContain('data-release="Limited"');

    const plugin = buildPluginWorkspace();
    const pluginManifest = addWorkspaceFiles(plugin, { "widget.faces.json": faces });
    pluginManifest.inputs[0].faces = { file: "widget.faces.json" };
    pluginManifest.inputs[0].release.availability = "Conditional";
    const pluginResult = buildReleaseDocsHub(
      writeManifest(plugin.dir, pluginManifest),
      path.join(tempDir("release-inputs-plugin-faces-stage-"), "input"),
      path.join(tempDir("release-inputs-plugin-faces-site-"), "site"),
    );
    expect(pluginResult.profile.products[0].kind).toBe("plugin");
    expect(pluginResult.profile.products[0].faces).toEqual({ file: "widget/faces.json" });
    expect(pluginResult.profile.products[0].release).toEqual({
      availability: "Conditional",
      tag: "v0.4.0",
      version: "0.4.0",
    });

    const badFaces = buildServiceWorkspace();
    const badFacesManifest = addWorkspaceFiles(badFaces, {
      "notes.faces.json": `${JSON.stringify({
        schema: "rebel.faces/v1",
        faces: [{ face: "http", disposition: "invented" }],
      })}\n`,
    });
    badFacesManifest.inputs[0].faces = { file: "notes.faces.json" };
    expectFailure(/disposition/iu, () =>
      materializeReleaseInputs(writeManifest(badFaces.dir, badFacesManifest), path.join(tempDir(), "stage")),
    );

    const badRelease = buildServiceWorkspace();
    const badReleaseManifest = structuredClone(badRelease.manifest) as any;
    badReleaseManifest.inputs[0].release.availability = "Generally available";
    expectFailure(/release availability/iu, () =>
      materializeReleaseInputs(writeManifest(badRelease.dir, badReleaseManifest), path.join(tempDir(), "stage")),
    );

    const extraFaces = buildServiceWorkspace();
    const extraFacesManifest = addWorkspaceFiles(extraFaces, { "notes.faces.json": faces });
    extraFacesManifest.inputs[0].faces = { file: "notes.faces.json", extra: true } as any;
    expectFailure(/unsupported field extra/iu, () =>
      materializeReleaseInputs(writeManifest(extraFaces.dir, extraFacesManifest), path.join(tempDir(), "stage")),
    );
  });

  test("stages private-only evidence and runtimeProbe as verified references and requires independent operator trust", () => {
    const workspace = buildServiceWorkspace();
    const fixture = privateEvidenceFixture("notes.features.json");
    const manifest = addWorkspaceFiles(workspace, {
      "notes.features.json": fixture.features("notes"),
      "notes.evidence.json": fixture.evidence,
      "notes.runtime.json": fixture.runtimeProbe,
    });
    manifest.audience = "private-engineering";
    manifest.inputs[0].visibility = "private";
    manifest.inputs[0].release.availability = "Released";
    manifest.inputs[0].evidence = { file: "notes.evidence.json" };
    manifest.inputs[0].runtimeProbe = { file: "notes.runtime.json" };
    const manifestPath = writeManifest(workspace.dir, manifest);

    const stage = path.join(tempDir("release-inputs-private-evidence-stage-"), "input");
    const result = materializeReleaseInputs(manifestPath, stage);
    expect(result.files).toContain("notes/evidence.json");
    expect(result.files).toContain("notes/runtime-probe.json");
    expect(result.profile.products[0].evidence).toEqual({ file: "notes/evidence.json" });
    expect(result.profile.products[0].runtimeProbe).toEqual({ file: "notes/runtime-probe.json" });
    expect(result.sources.some((source) => source.role === "evidence" && source.staged === "notes/evidence.json")).toBe(true);
    expect(result.sources.some((source) => source.role === "runtimeProbe" && source.staged === "notes/runtime-probe.json")).toBe(true);

    const untrustedSite = path.join(tempDir("release-inputs-private-untrusted-"), "site");
    buildDocsHub(result.profile, result.inputDir, untrustedSite);
    const untrustedHtml = readFileSync(path.join(untrustedSite, "products/notes/index.html"), "utf8");
    expect(untrustedHtml).toContain('data-proof="unverified"');
    expect(untrustedHtml).toContain('data-runtime="unknown"');
    expect(untrustedHtml).not.toContain('data-proof="verified"');
    expect(untrustedHtml).not.toContain('data-runtime="available"');

    const trustPath = path.join(workspace.dir, "trust.json");
    writeFileSync(
      trustPath,
      `${JSON.stringify(
        {
          schema: "rebel.evidence-trust/v1",
          attestations: [
            {
              product: "notes",
              file: "notes/evidence.json",
              sha256: sha256(fixture.evidence),
              subject: "notes",
              edition: "v1.2.3",
              features: [
                {
                  feature: "NTS-F-001",
                  commit_sha: "b".repeat(40),
                  tree_oid: "c".repeat(40),
                  as_of_seq: 7,
                  tier: 2,
                },
              ],
            },
          ],
          runtimeProbes: [
            {
              product: "notes",
              file: "notes/runtime-probe.json",
              sha256: sha256(fixture.runtimeProbe),
              edition: "v1.2.3",
              service: "notes",
            },
          ],
        },
        null,
        2,
      )}\n`,
    );
    const trustedStage = path.join(tempDir("release-inputs-private-trusted-stage-"), "input");
    const trustedSite = path.join(tempDir("release-inputs-private-trusted-site-"), "site");
    const trusted = buildReleaseDocsHub(manifestPath, trustedStage, trustedSite, trustPath);
    expect(trusted.profile.audience).toBe("private-engineering");
    const trustedHtml = readFileSync(path.join(trustedSite, "products/notes/index.html"), "utf8");
    expect(trustedHtml).toContain('data-proof="verified"');
    expect(trustedHtml).toContain('data-runtime="available"');

    const tamperedTrustPath = path.join(workspace.dir, "trust-tampered.json");
    const trustData = JSON.parse(readFileSync(trustPath, "utf8"));
    trustData.attestations[0].sha256 = "1".repeat(64);
    trustData.runtimeProbes[0].sha256 = "1".repeat(64);
    writeFileSync(tamperedTrustPath, `${JSON.stringify(trustData, null, 2)}\n`);
    const tamperedSite = path.join(tempDir("release-inputs-private-tampered-site-"), "site");
    buildReleaseDocsHub(
      manifestPath,
      path.join(tempDir("release-inputs-private-tampered-stage-"), "input"),
      tamperedSite,
      tamperedTrustPath,
    );
    const tamperedHtml = readFileSync(path.join(tamperedSite, "products/notes/index.html"), "utf8");
    expect(tamperedHtml).toContain('data-proof="unverified"');
    expect(tamperedHtml).toContain('data-runtime="unknown"');
    expect(tamperedHtml).not.toContain('data-proof="verified"');

    const invalidTrustStage = path.join(tempDir("release-inputs-invalid-trust-stage-"), "input");
    expectFailure(/Missing evidence trust input/iu, () =>
      buildReleaseDocsHub(
        manifestPath,
        invalidTrustStage,
        path.join(tempDir(), "site"),
        path.join(workspace.dir, "missing-trust.json"),
      ),
    );
    expect(existsSync(invalidTrustStage)).toBe(false);

    const publicEvidence = buildServiceWorkspace();
    const publicEvidenceManifest = addWorkspaceFiles(publicEvidence, {
      "notes.evidence.json": fixture.evidence,
    });
    publicEvidenceManifest.inputs[0].evidence = { file: "notes.evidence.json" };
    expectFailure(/private-only/iu, () =>
      materializeReleaseInputs(
        writeManifest(publicEvidence.dir, publicEvidenceManifest),
        path.join(tempDir(), "stage"),
      ),
    );

    const publicProbe = buildPluginWorkspace();
    const publicProbeManifest = addWorkspaceFiles(publicProbe, {
      "widget.runtime.json": fixture.runtimeProbe,
    });
    publicProbeManifest.inputs[0].runtimeProbe = { file: "widget.runtime.json" };
    expectFailure(/private-only/iu, () =>
      materializeReleaseInputs(
        writeManifest(publicProbe.dir, publicProbeManifest),
        path.join(tempDir(), "stage"),
      ),
    );
  });

  test("allows mixed public and private materials only in private-engineering profiles while respecting visibility", () => {
    const workspace = buildServiceWorkspace();
    const manifest = structuredClone(workspace.manifest) as any;
    manifest.audience = "private-engineering";
    const other = addOtherService(workspace.dir, "other", "private");
    manifest.inputs.push(other);
    const manifestPath = writeManifest(workspace.dir, manifest);
    const stage = path.join(tempDir("release-inputs-mixed-stage-"), "input");
    const site = path.join(tempDir("release-inputs-mixed-site-"), "site");
    const result = buildReleaseDocsHub(manifestPath, stage, site);
    expect(result.profile.products.map((product: any) => [product.id, product.visibility])).toEqual([
      ["notes", "public"],
      ["other", "private"],
    ]);
    expect(existsSync(path.join(site, "products/notes/index.html"))).toBe(true);
    expect(existsSync(path.join(site, "products/other/index.html"))).toBe(true);

    const publicWithPrivateContent = structuredClone(workspace.manifest) as any;
    publicWithPrivateContent.audience = "private-engineering";
    publicWithPrivateContent.inputs.push(addOtherService(workspace.dir, "other", "private"));
    const leakFeatures = `${JSON.stringify(
      {
        schema: "rebel.feature-matrix/v1",
        features: [
          {
            id: "NTS-L-001",
            title: "Leaked row",
            domain: "ops",
            status: "Active",
            modes: ["All"],
            openapi_ops: [],
            path: "crates/notes/src/private.rs",
            notes: "Internal path leak.",
          },
        ],
      },
      null,
      2,
    )}\n`;
    const leakManifest = addWorkspaceFiles(workspace, { "notes.features.json": leakFeatures });
    leakManifest.audience = "private-engineering";
    leakManifest.inputs.push(addOtherService(workspace.dir, "other", "private"));
    expectFailure(/internal source path|private|path/iu, () =>
      materializeReleaseInputs(writeManifest(workspace.dir, leakManifest), path.join(tempDir(), "stage")),
    );

    const publicEvidenceWorkspace = buildServiceWorkspace();
    const publicEvidence = addWorkspaceFiles(publicEvidenceWorkspace, {
      "notes.evidence.json": privateEvidenceFixture("notes").evidence,
    });
    publicEvidence.audience = "private-engineering";
    publicEvidence.inputs.push(addOtherService(workspace.dir, "other", "private"));
    publicEvidence.inputs[0].evidence = { file: "notes.evidence.json" };
    expectFailure(/private-only/iu, () =>
      materializeReleaseInputs(writeManifest(publicEvidenceWorkspace.dir, publicEvidence), path.join(tempDir(), "stage")),
    );
  });

  test("validates public product metadata in mixed private-engineering profiles while preserving private products and evidence", () => {
    const workspace = buildServiceWorkspace();
    const base = structuredClone(workspace.manifest) as any;
    base.audience = "private-engineering";
    const privateService = addOtherService(workspace.dir, "other", "private");
    const privateEvidence = `${JSON.stringify({ schema: "rebel.evidence/v1", records: [] })}\n`;
    const privateProbe = `${JSON.stringify({ schema: "rebel.runtime-probe/v1", capabilities: [] })}\n`;
    writeSource(workspace.dir, "other.evidence.json", privateEvidence);
    writeSource(workspace.dir, "other.runtime.json", privateProbe);
    privateService.summary = "Internal crates/other/src/lib.rs summary.";
    privateService.evidence = { file: "other.evidence.json", sha256: sha256(privateEvidence) };
    privateService.runtimeProbe = { file: "other.runtime.json", sha256: sha256(privateProbe) };
    base.inputs.push(privateService);

    const validStage = path.join(tempDir("release-inputs-mixed-metadata-valid-"), "input");
    const valid = materializeReleaseInputs(writeManifest(workspace.dir, base), validStage);
    expect(valid.profile.products[0]).toMatchObject({ id: "notes", visibility: "public" });
    expect(valid.profile.products[1]).toMatchObject({
      id: "other",
      visibility: "private",
      summary: "Internal crates/other/src/lib.rs summary.",
      evidence: { file: "other/evidence.json" },
      runtimeProbe: { file: "other/runtime-probe.json" },
    });
    expect(valid.files).toContain("other/evidence.json");
    expect(valid.files).toContain("other/runtime-probe.json");

    const mutations: Array<[string, (input: any) => void]> = [
      ["public summary", (input) => { input.summary = "Leaks crates/notes/src/lib.rs"; }],
      ["public name", (input) => { input.name = "Notes /home/person/file"; }],
      ["public tag", (input) => { input.tag = "crates/notes/src/lib.rs"; input.release.tag = input.tag; }],
      ["public cookbook title", (input) => { input.cookbooks[0].title = "Run cargo test -p notes"; }],
      ["public cookbook summary", (input) => { input.cookbooks[0].summary = "Read /home/person/file."; }],
      ["public listener policy", (input) => { input.listenerPolicy = "Internal crates/notes/src/lib.rs"; }],
      ["public spec label", (input) => { input.specs[0].label = "Notes crates/notes/src/lib.rs"; }],
    ];
    for (const [, mutate] of mutations) {
      const candidate = structuredClone(base);
      mutate(candidate.inputs[0]);
      expectFailure(/internal source path|local filesystem path|internal verification command/iu, () =>
        materializeReleaseInputs(
          writeManifest(workspace.dir, candidate),
          path.join(tempDir("release-inputs-mixed-metadata-bad-"), "input"),
        ),
      );
    }

    const plugin = buildPluginWorkspace();
    const pluginManifest = structuredClone(plugin.manifest) as any;
    pluginManifest.audience = "private-engineering";
    pluginManifest.inputs[0].visibility = "public";
    pluginManifest.inputs[0].summary = "Internal crates/widget/src/lib.rs summary.";
    expectFailure(/internal source path/iu, () =>
      materializeReleaseInputs(
        writeManifest(plugin.dir, pluginManifest),
        path.join(tempDir("release-inputs-mixed-plugin-metadata-"), "input"),
      ),
    );
  });

  test("accepts raw private markers only for private visibility and keeps public inputs and public-builder strict", () => {
    const passingWorkspace = buildPluginWorkspace({
      packageOverrides: {
        capabilities: {
          version: 1,
          capabilities: [
            {
              id: "private-capability",
              label: "Private capability",
              summary: "Private summary.",
              status: "Declared",
              visibility: "private",
              witnesses: [{ path: "crates/widget/src/lib.rs" }],
            },
          ],
        },
      },
      conformance: {
        ok: true,
        unproven: 0,
        findings: [],
        checks: [
          {
            name: "T0.manifest",
            status: "performed",
            visibility: "private",
            "x-internal": true,
            witness: { path: "crates/widget/src/lib.rs" },
          },
        ],
      },
    });
    const passingManifest = structuredClone(passingWorkspace.manifest) as any;
    passingManifest.audience = "private-engineering";
    passingManifest.inputs[0].visibility = "private";
    const result = buildReleaseDocsHub(
      writeManifest(passingWorkspace.dir, passingManifest),
      path.join(tempDir("release-inputs-private-markers-stage-"), "input"),
      path.join(tempDir("release-inputs-private-markers-site-"), "site"),
    );
    expect(result.profile.audience).toBe("private-engineering");
    expect(result.profile.products[0].capabilities).toEqual({ file: "widget/capabilities.json" });
    const capabilities = JSON.parse(readFileSync(path.join(result.inputDir, "widget/capabilities.json"), "utf8"));
    expect(capabilities.capabilities[0].id).toBe("private-capability");
    const conformance = JSON.parse(readFileSync(path.join(result.inputDir, "widget/conformance.json"), "utf8"));
    expect(conformance.checks[0].name).toBe("T0.manifest");
    expect(conformance.checks[0].status).toBe("performed");
    const publicVersion = structuredClone(passingWorkspace.manifest) as any;
    publicVersion.audience = "private-engineering";
    publicVersion.inputs[0].visibility = "public";
    expectFailure(/visibility|internal|witness/iu, () =>
      materializeReleaseInputs(
        writeManifest(passingWorkspace.dir, publicVersion),
        path.join(tempDir(), "stage"),
      ),
    );

    const publicBuilderVersion = structuredClone(passingWorkspace.manifest) as any;
    expectFailure(/visibility|internal|witness/iu, () =>
      materializeReleaseInputs(
        writeManifest(passingWorkspace.dir, publicBuilderVersion),
        path.join(tempDir(), "stage"),
      ),
    );

    const serviceWorkspace = buildServiceWorkspace();
    const markerConformance = JSON.stringify({
      schema: "rebel.conformance/v1",
      checks: [
        {
          name: "Contract shape",
          status: "pass",
          note: "Raw private marker only in a private manifest.",
          visibility: "private",
          "x-internal": true,
          witnesses: [{ path: "crates/notes/src/lib.rs" }],
        },
      ],
    });
    const serviceManifest = addWorkspaceFiles(serviceWorkspace, {
      "notes.conformance.json": `${markerConformance}\n`,
    });
    serviceManifest.audience = "private-engineering";
    serviceManifest.inputs[0].visibility = "private";
    const serviceResult = materializeReleaseInputs(
      writeManifest(serviceWorkspace.dir, serviceManifest),
      path.join(tempDir("release-inputs-private-service-markers-"), "input"),
    );
    const serviceConformance = JSON.parse(readFileSync(path.join(serviceResult.inputDir, "notes/conformance.json"), "utf8"));
    expect(serviceConformance.checks[0].name).toBe("Contract shape");
  });

});

function expectLocalAssets(siteDir: string): void {
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else out.push(full);
    }
    return out;
  };
  for (const file of walk(siteDir)) {
    if (!file.endsWith(".html")) continue;
    const text = readFileSync(file, "utf8");
    expect(text).not.toMatch(/<script[^>]+src="https?:\/\//iu);
    expect(text).not.toMatch(/<link[^>]+rel="stylesheet"[^>]+href="https?:\/\//iu);
    expect(text).not.toMatch(/\b(?:src|href)="\/\/(?!\/)/u);
  }
}
