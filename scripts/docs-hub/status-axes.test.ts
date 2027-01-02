import { afterAll, describe, expect, test } from "bun:test";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDocsHub } from "../docs-hub.ts";
import { deriveFeatureAxisFields, parseConformanceReport, parseRuntimeProbe } from "./status-axes.ts";
import { parseFacesReport } from "./five-faces.ts";

const fixtures = path.join(import.meta.dir, "..", "fixtures", "docs-hub");
const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

function tempDir(prefix = "docs-hub-axes-"): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function profile(name: "acme" | "normal" = "acme"): Record<string, any> {
  return JSON.parse(readFileSync(path.join(fixtures, `${name}.profile.json`), "utf8"));
}

function inputCopy(): string {
  const dir = tempDir("docs-hub-axes-input-");
  cpSync(fixtures, dir, { recursive: true });
  return dir;
}

function build(raw: Record<string, any>, input = fixtures): Map<string, string> {
  const out = path.join(tempDir("docs-hub-axes-out-"), "site");
  buildDocsHub(raw, input, out);
  return new Map([
    ["matrix", readFileSync(path.join(out, "matrix/index.html"), "utf8")],
    ["identity", readFileSync(path.join(out, "products/identity/index.html"), "utf8")],
    ["models", readFileSync(path.join(out, "products/models/index.html"), "utf8")],
    ["featuresCsv", readFileSync(path.join(out, "downloads/features.csv"), "utf8")],
    ["llms", readFileSync(path.join(out, "llms.txt"), "utf8")],
  ]);
}

function rowFor(html: string, anchorId: string): string {
  const direct = html.indexOf(`id="${anchorId}"`);
  expect(direct).toBeGreaterThan(-1);
  const start = html.lastIndexOf("<tr", direct);
  const end = html.indexOf("</tr>", direct);
  return html.slice(start, end);
}

describe("four-axis honesty and five-face map", () => {
  test("fixtures expose separate lifecycle, release, proof and runtime axes with explicit Unknown defaults", () => {
    const site = build(profile());
    const matrix = site.get("matrix")!;
    for (const phrase of [
      "Code lifecycle",
      "Active, Skeleton, Experimental, Deprecated or Removed",
      "Release availability",
      "Released, Limited or Conditional",
      "Independently verified proof",
      "Live runtime capability",
      "Unknown unless grounded by a recorded capability probe",
    ]) {
      expect(matrix).toContain(phrase);
    }

    const released = rowFor(matrix, "feature/identity/IDN-F-001");
    expect(released).toContain('data-lifecycle="Active"');
    expect(released).toContain('data-release="Released"');
    expect(released).toContain('data-axis="release"');
    expect(released).toContain("tag v0.0.12");
    expect(released).toContain('data-proof="verified"');
    expect(released).toContain('data-runtime="available"');

    const limited = rowFor(matrix, "feature/identity/IDN-F-002");
    expect(limited).toContain('data-release="Limited"');
    expect(limited).toContain('data-proof="unverified"');
    expect(limited).not.toContain("proof-verified");
    expect(limited).toContain("Not verified");

    const conditional = rowFor(matrix, "feature/identity/IDN-F-003");
    expect(conditional).toContain('data-release="Conditional"');
    expect(conditional).toContain('data-proof="unverified"');
    expect(conditional).not.toContain("proof-verified");
    expect(conditional).toContain("unsigned");

    const runtimeUnknown = rowFor(matrix, "feature/identity/IDN-F-003");
    expect(runtimeUnknown).toContain('data-runtime="unknown"');
    expect(runtimeUnknown).toContain("Unknown");
    expect(runtimeUnknown).not.toContain("runtime-available");

    const degraded = rowFor(matrix, "feature/identity/IDN-F-006");
    expect(degraded).toContain('data-runtime="degraded"');
    expect(degraded).toContain("GET /v1/features (auth: none)");

    const modelsUnknown = rowFor(matrix, "feature/models/MDL-F-001");
    expect(modelsUnknown).toContain('data-release="Unknown"');
    expect(modelsUnknown).toContain('data-proof="none"');
    expect(modelsUnknown).toContain('data-runtime="unknown"');
    expect(modelsUnknown).toContain("Not verified");
  });

  test("conformance report with conditional checks is not independent proof", () => {
    const site = build(profile());
    const identity = site.get("identity")!;
    expect(identity).toContain("Conformance report");
    expect(identity).toContain("A conformance report is not independent proof.");
    expect(identity).toContain("1 item remains unproven");
    expect(identity).toContain('class="badge status-conditional"');
    expect(identity).toContain("Live runtime capability");
    expect(identity).toContain("GET /v1/features");
    expect(identity).toContain("2027-01-02T12:00:00Z");
    expect(identity).toContain("Declared capabilities");
    expect(identity).toContain("do not establish live runtime capability");
  });

  test("five-face map renders all five faces and all four declared dispositions", () => {
    const site = build(profile());
    const identity = site.get("identity")!;
    for (const face of ["http", "sdk", "cli", "mcp", "plugin"]) {
      expect(identity).toContain(`data-face="${face}"`);
    }
    for (const disposition of ["direct", "indirect", "intentionally-absent", "unsupported"]) {
      expect(identity).toContain(`data-disposition="${disposition}"`);
    }
    expect(identity).toContain("Intentionally absent");
    expect(identity).toContain("HTTP API");
    expect(identity).toContain("OpenCode plugin");

    const models = site.get("models")!;
    expect(models).toContain("No five-face map is declared in this profile.");
    expect(models).toContain('data-face="plugin" data-disposition="unknown"');
    expect(models).toContain("reported as Unknown rather than assumed");
  });

  test("CSV and llms exports keep the axes separate", () => {
    const site = build(profile());
    const csv = site.get("featuresCsv")!;
    const header = csv.split("\n")[0]!;
    for (const column of ["status", "lifecycle", "release_availability", "verified_proof", "runtime_capability"]) {
      expect(header).toContain(column);
    }
    const row = csv.split("\n").find((line) => line.includes("IDN-F-001"))!;
    expect(row).toContain("Released");
    expect(row).toContain("Verified");
    expect(row).toContain("Available");
    const llms = site.get("llms")!;
    expect(llms).toContain("lifecycle: Active; release: Released; proof: Verified; runtime: Available");
  });

  test("unsigned and unproven evidence never become Verified", () => {
    const cases: Array<{ name: string; proof: unknown; verified: boolean }> = [
      { name: "unsigned bloodproof", proof: { kind: "bloodproof.acceptance", acceptance_verdict: "accepted", signed: false }, verified: false },
      { name: "unverified bloodproof", proof: { schema: "bloodproof.evidence-summary/v1", acceptance_verdict: "unverified" }, verified: false },
      { name: "self-attested bloodproof", proof: { kind: "bloodproof.acceptance", acceptance_verdict: "accepted", provenance_mode: "self-attested" }, verified: false },
      { name: "raw passing run", proof: { kind: "bloodproof.run", status: "pass", signed: true }, verified: false },
      { name: "unsigned evals", proof: { kind: "evals.scorecard", status: "pass" }, verified: false },
      { name: "signed evals", proof: { kind: "evals.scorecard", signed: true, status: "pass" }, verified: true },
      { name: "conformance as proof", proof: { schema: "rebel.conformance/v1", ok: true, unproven: 0, checks: [{ name: "ok", status: "pass" }] }, verified: false },
      { name: "generic verified claim", proof: { verified: true, status: "pass" }, verified: false },
    ];
    for (const item of cases) {
      const fields = deriveFeatureAxisFields(
        { id: "X-1", title: "X", status: "Active", modes: ["All"], proof: item.proof },
        item.name,
      );
      expect({ name: item.name, verified: fields.proof.verified }).toEqual({
        name: item.name,
        verified: item.verified,
      });
      if (!item.verified) expect(fields.proof.label).toBe("Not verified");
    }
  });

  test("conformance top-level ok and unproven cannot ground proof", () => {
    const report = parseConformanceReport(
      {
        ok: true,
        unproven: 2,
        findings: [{ id: "T1", level: "warning", message: "Not recorded" }],
        checks: [{ name: "T0", status: "pass" }],
      },
      "conformance.json",
    );
    expect(report.independentProof).toBe(false);
    expect(report.reportOk).toBe(true);
    expect(report.unprovenCount).toBe(3);
    expect(report.checks.some((check) => check.status === "unproven")).toBe(true);
    expect(parseConformanceReport({ ok: true, unproven: 0, checks: ["T0"] }, "c.json").unprovenCount).toBe(0);
    expect(parseConformanceReport({ ok: false, checks: [{ name: "T0", status: "pass" }] }, "c.json").hasFailure).toBe(true);
  });

  test("ungrounded or unsigned runtime probes stay Unknown", () => {
    for (const probe of [
      { status: "available" },
      { schema: "rebel.runtime-probe/v1", capabilities: ["oidc"] },
      {
        schema: "rebel.runtime-probe/v1",
        endpoint: { method: "GET", path: "/v1/features", auth: "none" },
        observed_at: "2027-01-02T12:00:00Z",
        capabilities: ["oidc"],
        signed: false,
      },
      {
        schema: "rebel.runtime-probe/v1",
        service: "other",
        endpoint: { method: "GET", path: "/v1/features", auth: "none" },
        observed_at: "2027-01-02T12:00:00Z",
        capabilities: ["oidc"],
      },
    ]) {
      expect(parseRuntimeProbe(probe, "identity", "test").grounded).toBe(false);
    }
    const grounded = parseRuntimeProbe(
      {
        schema: "rebel.runtime-probe/v1",
        service: "identity",
        endpoint: { method: "GET", path: "/v1/features", auth: "none" },
        observed_at: "2027-01-02T12:00:00Z",
        capabilities: ["oidc", { id: "limited", state: "degraded" }],
      },
      "identity",
      "test",
    );
    expect(grounded.grounded).toBe(true);
    expect(grounded.capabilities.get("oidc")).toBe("available");
    expect(grounded.capabilities.get("limited")).toBe("degraded");
  });

  test("rejects invalid lifecycle, release availability and face dispositions", () => {
    expect(() => deriveFeatureAxisFields({ status: "Preview" }, "feature")).toThrow(/code lifecycle/iu);
    expect(() =>
      deriveFeatureAxisFields({ status: "Active", releaseAvailability: "Beta" }, "feature"),
    ).toThrow(/release availability/iu);
    expect(() => parseFacesReport({ faces: [{ face: "http", disposition: "maybe" }] }, "faces.json")).toThrow(
      /disposition/iu,
    );
    expect(() =>
      parseFacesReport(
        { faces: [{ face: "http", disposition: "direct" }, { face: "http", disposition: "indirect" }] },
        "faces.json",
      ),
    ).toThrow(/duplicate face/iu);
    expect(() => parseFacesReport({ faces: [{ face: "telepathy", disposition: "direct" }] }, "faces.json")).toThrow(
      /unknown face/iu,
    );
  });

  test("private engineering keeps gates and witnesses as implementation evidence, not proof", () => {
    const raw = structuredClone(profile());
    raw.audience = "private-engineering";
    const artifacts = raw.products.find((product: any) => product.id === "artifacts");
    artifacts.visibility = "private";
    artifacts.featureMatrix.file = "artifacts.private.features.json";
    const site = build(raw);
    const matrix = site.get("matrix")!;

    const verified = rowFor(matrix, "feature/artifacts/AF-F-001");
    expect(verified).toContain('data-proof="verified"');
    expect(verified).toContain("evals-42");
    expect(verified).toContain("crates/artifacts-actions/Cargo.toml");
    expect(verified).toContain("cargo test -p artifacts-actions");
    expect(verified).toContain("Implementation evidence (not independent proof)");

    const unsigned = rowFor(matrix, "feature/artifacts/AF-F-027");
    expect(unsigned).toContain('data-proof="unverified"');
    expect(unsigned).not.toContain("proof-verified");
    expect(unsigned).toContain("unsigned");
    expect(unsigned).toContain("crates/artifacts-proto");
    expect(unsigned).toContain("cargo test -p artifacts-proto");
  });

  test("an ungrounded probe file leaves every feature runtime Unknown", () => {
    const input = inputCopy();
    writeFileSync(
      path.join(input, "identity.runtime.json"),
      JSON.stringify({
        schema: "rebel.runtime-probe/v1",
        service: "identity",
        observed_at: "2027-01-02T12:00:00Z",
        capabilities: ["oidc"],
      }),
    );
    const site = build(profile(), input);
    const matrix = site.get("matrix")!;
    {
      const row = rowFor(matrix, "feature/identity/IDN-F-001");
      expect(row).toContain('data-runtime="unknown"');
      expect(row).not.toContain("runtime-available");
    }
    const identity = site.get("identity")!;
    expect(identity).toContain("Live runtime capability: <strong>Unknown</strong>");
    expect(identity).toContain("probe needs a method, a path and an authentication statement");
  });

  test("public-builder still refuses a proof record that leaks source witnesses", () => {
    const input = inputCopy();
    writeFileSync(
      path.join(input, "identity.evidence.json"),
      JSON.stringify({
        schema: "rebel.evidence/v1",
        records: [
          {
            feature: "IDN-F-001",
            kind: "bloodproof.acceptance",
            acceptance_verdict: "accepted",
            witness: "crates/identity/src/lib.rs",
          },
        ],
      }),
    );
    const out = path.join(tempDir("docs-hub-axes-refuse-"), "site");
    expect(() => buildDocsHub(profile(), input, out)).toThrow(/witness|internal source path/iu);
    expect(existsSync(out)).toBe(false);
  });
});
