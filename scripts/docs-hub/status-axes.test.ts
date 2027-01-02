import { afterAll, describe, expect, test } from "bun:test";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDocsHub } from "../docs-hub.ts";
import {
  deriveFeatureAxisFields,
  parseConformanceReport,
  parseRuntimeProbe,
  proofViewFromRecords,
  renderConformanceSection,
} from "./status-axes.ts";
import { parseFacesReport } from "./five-faces.ts";
import {
  sha256Hex,
  validateBloodproofSummary,
  validateEvidenceTrust,
} from "./evidence-trust.ts";

const fixtures = path.join(import.meta.dir, "..", "fixtures", "docs-hub");
const trustFixture = path.join(fixtures, "identity.trust.json");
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

function build(
  raw: Record<string, any>,
  input = fixtures,
  trustPath?: string,
): Map<string, string> {
  const out = path.join(tempDir("docs-hub-axes-out-"), "site");
  buildDocsHub(raw, input, out, trustPath);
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

function privateProfile(): Record<string, any> {
  const raw = profile();
  raw.audience = "private-engineering";
  return raw;
}

function trustWith(mutator: (trust: any) => void): string {
  const trust = JSON.parse(readFileSync(trustFixture, "utf8"));
  mutator(trust);
  const file = path.join(tempDir("docs-hub-trust-"), "trust.json");
  writeFileSync(file, JSON.stringify(trust));
  return file;
}

describe("four-axis honesty and five-face map", () => {
  test("public fixtures keep proof and runtime Unknown without reading producer evidence", () => {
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
    expect(released).toContain('data-proof="none"');
    expect(released).toContain("Not verified");
    expect(released).not.toContain("proof-verified");
    expect(released).toContain('data-runtime="unknown"');
    expect(released).not.toContain("runtime-available");

    const limited = rowFor(matrix, "feature/identity/IDN-F-002");
    expect(limited).toContain('data-release="Limited"');
    expect(limited).not.toContain("proof-verified");
    expect(limited).toContain("Not verified");

    const conditional = rowFor(matrix, "feature/identity/IDN-F-003");
    expect(conditional).toContain('data-release="Conditional"');
    expect(conditional).not.toContain("proof-verified");
    expect(conditional).toContain("Not verified");

    const degraded = rowFor(matrix, "feature/identity/IDN-F-006");
    expect(degraded).toContain('data-runtime="unknown"');
    expect(degraded).not.toContain("runtime-degraded");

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
    expect(identity).toContain("Live runtime capability: <strong>Unknown</strong>");
    expect(identity).not.toContain("2027-01-02T12:00:00Z");
    expect(identity).toContain("Declared capabilities");
    expect(identity).toContain("do not establish live runtime capability");
    expect(identity).not.toContain("Independently verified proof records");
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
    expect(identity).toContain("<td><strong>Plugin</strong></td>");
    expect(identity).not.toContain("OpenCode");
    expect(identity).not.toContain("OpenCode plugin");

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
    expect(row).toContain("Not verified");
    expect(row).toContain("Unknown");
    const llms = site.get("llms")!;
    expect(llms).toContain("lifecycle: Active; release: Released; proof: Not verified; runtime: Unknown");
  });

  test("arbitrary producer JSON never becomes Verified", () => {
    const cases: Array<{ name: string; proof: unknown }> = [
      { name: "accepted status bloodproof", proof: { kind: "bloodproof", status: "accepted" } },
      { name: "accepted verdict bloodproof", proof: { kind: "bloodproof.acceptance", acceptance_verdict: "accepted" } },
      { name: "unsigned bloodproof", proof: { kind: "bloodproof.acceptance", acceptance_verdict: "accepted", signed: false } },
      { name: "unverified bloodproof", proof: { schema: "bloodproof.evidence-summary/v1", acceptance_verdict: "unverified" } },
      { name: "self-attested bloodproof", proof: { kind: "bloodproof.acceptance", acceptance_verdict: "accepted", provenance_mode: "self-attested" } },
      { name: "raw passing run", proof: { kind: "bloodproof.run", status: "pass", signed: true } },
      { name: "signed evals", proof: { kind: "evals", signed: true } },
      { name: "signed evals scorecard", proof: { kind: "evals.scorecard", signed: true, status: "pass" } },
      { name: "conformance as proof", proof: { schema: "rebel.conformance/v1", ok: true, unproven: 0, checks: [{ name: "ok", status: "pass" }] } },
      { name: "generic verified claim", proof: { verified: true, status: "pass" } },
    ];
    for (const item of cases) {
      const fields = deriveFeatureAxisFields(
        { id: "X-1", title: "X", status: "Active", modes: ["All"], proof: item.proof },
        item.name,
      );
      expect({ name: item.name, verified: fields.proof.verified }).toEqual({
        name: item.name,
        verified: false,
      });
      expect(fields.proof.label).toBe("Not verified");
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
    expect(report.unprovenCount).toBe(2);
    expect(report.checks.some((check) => check.status === "unproven")).toBe(true);
    expect(parseConformanceReport({ ok: true, unproven: 0, checks: ["T0"] }, "c.json").unprovenCount).toBe(0);
    expect(parseConformanceReport({ ok: false, checks: [{ name: "T0", status: "pass" }] }, "c.json").hasFailure).toBe(true);
  });

  test("conformance counts clean, warning, mirrored and multiple unproven entries accurately", () => {
    const clean = parseConformanceReport(
      {
        schema: "rebel.conformance/v1",
        checks: [
          { name: "T0.manifest", status: "performed", note: "Reported as executed." },
          {
            name: "Release verification summary",
            status: "pass",
            note: "The attached report is marked ok with no unproven findings or warnings.",
          },
        ],
      },
      "clean.json",
    );
    expect(clean.unprovenCount).toBe(0);
    expect(renderConformanceSection(clean)).not.toContain("remain unproven");

    const warning = parseConformanceReport(
      {
        ok: true,
        findings: [{ id: "W1", level: "warning", message: "Not recorded." }],
        checks: ["T0.manifest"],
      },
      "warning.json",
    );
    expect(warning.unprovenCount).toBe(1);
    expect(warning.checks.find((check) => check.name === "W1")?.status).toBe("unproven");

    const multiple = parseConformanceReport(
      {
        schema: "rebel.conformance/v1",
        checks: [
          { name: "A", status: "conditional" },
          { name: "B", status: "skipped" },
          { name: "C", status: "pass" },
        ],
      },
      "multiple.json",
    );
    expect(multiple.unprovenCount).toBe(2);

    const array = parseConformanceReport(
      {
        ok: true,
        unproven: [
          { id: "U1", reason: "First case not proven." },
          { id: "U2", message: "Second case not proven.", path: "capabilities.methods.publish", fix: "Record it." },
        ],
        checks: ["T0.manifest"],
      },
      "array.json",
    );
    expect(array.unprovenCount).toBe(2);
    expect(array.checks.map((check) => check.name)).toContain("U1");
    expect(array.checks.map((check) => check.name)).toContain("U2");
    expect(array.checks.find((check) => check.name === "U2")?.note).toContain("capabilities.methods.publish");
    expect(array.checks.find((check) => check.name === "U2")?.note).toContain("Record it.");

    const mirrored = parseConformanceReport(
      {
        ok: true,
        unproven: [{ id: "T1.replay-safe", reason: "Publish case was not proven." }],
        findings: [
          { id: "T1.replay-safe", level: "warning", message: "Publish case was not proven." },
        ],
        checks: [],
      },
      "mirrored.json",
    );
    expect(mirrored.unprovenCount).toBe(1);
    expect(mirrored.checks.filter((check) => check.name === "T1.replay-safe")).toHaveLength(1);

    const unnamed = parseConformanceReport(
      {
        ok: true,
        unproven: [{ reason: "First unnamed gap." }, { reason: "Second unnamed gap." }],
        findings: [],
        checks: [],
      },
      "unnamed.json",
    );
    expect(unnamed.unprovenCount).toBe(2);
    const unnamedChecks = unnamed.checks.filter(
      (check) => check.status === "unproven" && check.name !== "Release verification summary",
    );
    expect(unnamedChecks).toHaveLength(2);
    expect(unnamedChecks.map((check) => check.note)).toEqual(["First unnamed gap.", "Second unnamed gap."]);

    const pairedUnnamed = parseConformanceReport(
      {
        ok: true,
        unproven: [{ reason: "Mirrored unnamed gap." }, { reason: "Another unnamed gap." }],
        findings: [{ level: "warning", message: "Mirrored unnamed gap." }],
        checks: [],
      },
      "paired-unnamed.json",
    );
    expect(pairedUnnamed.unprovenCount).toBe(2);
    const pairedChecks = pairedUnnamed.checks.filter(
      (check) => check.status === "unproven" && check.name !== "Release verification summary",
    );
    expect(pairedChecks).toHaveLength(2);
    expect(pairedChecks.some((check) => check.note === "Another unnamed gap.")).toBe(true);

    expect(() =>
      parseConformanceReport({ ok: true, unproven: [{ id: "U1" }], checks: [] }, "bad-array.json"),
    ).toThrow(/reason or message/iu);
  });

  test("rejected proof records take precedence over verified and not-proof records", () => {
    const record = (status: "verified" | "rejected" | "not-proof" | "unverified") => ({
      source: "record",
      status,
      detail: "detail",
    });
    expect(proofViewFromRecords([record("verified"), record("rejected")])).toMatchObject({
      verified: false,
      state: "rejected",
      label: "Rejected",
    });
    expect(proofViewFromRecords([record("not-proof"), record("rejected")])).toMatchObject({
      verified: false,
      state: "rejected",
    });
    expect(proofViewFromRecords([record("verified"), record("not-proof")])).toMatchObject({
      verified: true,
      state: "verified",
    });
  });

  test("producer runtime probes and inline runtime fields never ground observed availability", () => {
    const validProbe = {
      schema: "rebel.runtime-probe/v1",
      service: "identity",
      endpoint: { method: "GET", path: "/v1/features", auth: "none" },
      observed_at: "2027-01-02T12:00:00Z",
      capabilities: ["oidc", { id: "limited", state: "degraded" }],
    };
    expect(parseRuntimeProbe(validProbe, "identity", "test").grounded).toBe(false);
    expect(parseRuntimeProbe(validProbe, "identity", "test").reason).toContain("operator trust");
    const trusted = parseRuntimeProbe(validProbe, "identity", "test", { trusted: true });
    expect(trusted.grounded).toBe(true);
    expect(trusted.capabilities.get("oidc")).toBe("available");
    expect(trusted.capabilities.get("limited")).toBe("degraded");
    expect(parseRuntimeProbe({ ...validProbe, signed: false }, "identity", "test", { trusted: true }).grounded).toBe(false);
    const inline = deriveFeatureAxisFields(
      {
        status: "Active",
        runtime: {
          state: "available",
          endpoint: { method: "GET", path: "/v1/features", auth: "none" },
          observed_at: "2027-01-02T12:00:00Z",
        },
      },
      "inline",
    );
    expect(inline.runtime.grounded).toBe(false);
    expect(inline.runtime.state).toBe("unknown");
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

  test("private engineering gates and witnesses remain implementation evidence only", () => {
    const raw = privateProfile();
    const artifacts = raw.products.find((product: any) => product.id === "artifacts");
    artifacts.visibility = "private";
    artifacts.featureMatrix.file = "artifacts.private.features.json";
    const site = build(raw, fixtures, trustFixture);
    const matrix = site.get("matrix")!;

    const evals = rowFor(matrix, "feature/artifacts/AF-F-001");
    expect(evals).not.toContain('data-proof="verified"');
    expect(evals).not.toContain("proof-verified");
    expect(evals).toContain("Not verified");
    expect(evals).toContain("crates/artifacts-actions/Cargo.toml");
    expect(evals).toContain("cargo test -p artifacts-actions");
    expect(evals).toContain("Implementation evidence (not independent proof)");

    const unsigned = rowFor(matrix, "feature/artifacts/AF-F-027");
    expect(unsigned).not.toContain("proof-verified");
    expect(unsigned).toContain("Not verified");
    expect(unsigned).toContain("crates/artifacts-proto");
    expect(unsigned).toContain("cargo test -p artifacts-proto");
  });

  test("operator trust alone verifies the exact accepted exporter record and trusted probe", () => {
    const site = build(privateProfile(), fixtures, trustFixture);
    const matrix = site.get("matrix")!;
    const verified = rowFor(matrix, "feature/identity/IDN-F-001");
    expect(verified).toContain('data-proof="verified"');
    expect(verified).toContain("Trusted acceptance record");
    expect(verified).toContain("subject identity");
    expect(verified).toContain("edition v0.0.12");
    expect(verified).toContain("features IDN-F-001");
    expect(verified).toContain("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
    expect(verified).toContain('data-runtime="available"');
    expect(verified).toContain("GET /v1/features (auth: none)");

    const unverified = rowFor(matrix, "feature/identity/IDN-F-002");
    expect(unverified).not.toContain("proof-verified");
    expect(unverified).toContain('data-runtime="available"');
    const unbound = rowFor(matrix, "feature/identity/IDN-F-003");
    expect(unbound).not.toContain("proof-verified");
    expect(unbound).toContain('data-runtime="unknown"');
    const degraded = rowFor(matrix, "feature/identity/IDN-F-006");
    expect(degraded).toContain('data-runtime="degraded"');

    const identity = site.get("identity")!;
    expect(identity).toContain("Independently verified proof records");
    expect(identity).toContain("Trusted acceptance record");
    expect(identity).toContain("2027-01-02T12:00:00Z");
  });

  test("private engineering without operator trust reads details but never verifies or observes", () => {
    const site = build(privateProfile());
    const matrix = site.get("matrix")!;
    const row = rowFor(matrix, "feature/identity/IDN-F-001");
    expect(row).not.toContain("proof-verified");
    expect(row).toContain('data-proof="unverified"');
    expect(row).toContain("Not verified");
    expect(row).toContain("operator trust attestation");
    expect(row).toContain('data-runtime="unknown"');
    const identity = site.get("identity")!;
    expect(identity).toContain("Live runtime capability: <strong>Unknown</strong>");
    expect(identity).toContain("Runtime probe is not bound by an operator trust attestation");
    expect(identity).toContain("Independently verified proof records");
  });

  test("trust bindings fail closed on hash, subject, edition, feature, commit, tree, sequence and tier", () => {
    const cases: Array<{ name: string; mutate: (trust: any) => void }> = [
      { name: "no attestations", mutate: (trust) => { trust.attestations = []; } },
      { name: "file hash", mutate: (trust) => { trust.attestations[0].sha256 = "1".repeat(64); } },
      { name: "subject", mutate: (trust) => { trust.attestations[0].subject = "other"; } },
      { name: "edition", mutate: (trust) => { trust.attestations[0].edition = "v9.9.9"; } },
      { name: "feature", mutate: (trust) => { trust.attestations[0].features[0].feature = "IDN-F-999"; } },
      { name: "commit", mutate: (trust) => { trust.attestations[0].features[0].commit_sha = "1".repeat(40); } },
      { name: "tree", mutate: (trust) => { trust.attestations[0].features[0].tree_oid = "2".repeat(40); } },
      { name: "sequence", mutate: (trust) => { trust.attestations[0].features[0].as_of_seq = 99; } },
      { name: "tier", mutate: (trust) => { trust.attestations[0].features[0].tier = 3; } },
    ];
    for (const item of cases) {
      const site = build(privateProfile(), fixtures, trustWith(item.mutate));
      const row = rowFor(site.get("matrix")!, "feature/identity/IDN-F-001");
      expect({ name: item.name, verified: row.includes('data-proof="verified"') }).toEqual({
        name: item.name,
        verified: false,
      });
      expect({ name: item.name, label: row.includes("Not verified") }).toEqual({
        name: item.name,
        label: true,
      });
    }
    for (const field of ["as_of_seq", "tier"] as const) {
      const missing = trustWith((trust) => {
        delete trust.attestations[0].features[0][field];
      });
      expect(() => build(privateProfile(), fixtures, missing)).toThrow(/invalid (?:as_of_seq|tier)/iu);
    }
  });

  test("tampered evidence files and strict exporter schema violations stay unverified", () => {
    const input = inputCopy();
    const evidencePath = path.join(input, "identity.evidence.json");
    const evidence = JSON.parse(readFileSync(evidencePath, "utf8"));
    evidence.records[0].summary.features_summary.total = 7;
    writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`);
    const tampered = build(privateProfile(), input, trustFixture);
    const tamperedRow = rowFor(tampered.get("matrix")!, "feature/identity/IDN-F-001");
    expect(tamperedRow).not.toContain("proof-verified");
    expect(tamperedRow).toContain("file hash");

    const input2 = inputCopy();
    const evidencePath2 = path.join(input2, "identity.evidence.json");
    const evidence2 = JSON.parse(readFileSync(evidencePath2, "utf8"));
    evidence2.records[0].summary.signed = true;
    writeFileSync(evidencePath2, `${JSON.stringify(evidence2, null, 2)}\n`);
    const trust = JSON.parse(readFileSync(trustFixture, "utf8"));
    trust.attestations[0].sha256 = sha256Hex(readFileSync(evidencePath2));
    const trustPath = path.join(tempDir("docs-hub-trust-"), "trust.json");
    writeFileSync(trustPath, JSON.stringify(trust));
    const invalidSchema = build(privateProfile(), input2, trustPath);
    const schemaRow = rowFor(invalidSchema.get("matrix")!, "feature/identity/IDN-F-001");
    expect(schemaRow).not.toContain("proof-verified");
    expect(schemaRow).toContain("unknown field signed");

    const base = JSON.parse(
      JSON.stringify(JSON.parse(readFileSync(path.join(fixtures, "identity.evidence.json"), "utf8")).records[0].summary),
    );
    expect(validateBloodproofSummary(base, "base").ok).toBe(true);
    expect(validateBloodproofSummary({ ...base, extra: true }, "extra").ok).toBe(false);
    const { tier: _tier, ...missingTier } = base;
    expect(validateBloodproofSummary(missingTier, "missing").ok).toBe(false);
    expect(validateBloodproofSummary({ ...base, tier: null }, "no-tier").ok).toBe(false);
    expect(validateBloodproofSummary({ ...base, commit_sha: "" }, "no-commit").ok).toBe(false);
    expect(validateBloodproofSummary({ ...base, tip_hash: "0".repeat(64) }, "genesis").ok).toBe(false);
  });

  test("malformed trust input fails closed only for private engineering", () => {
    const bad = trustWith((trust) => { trust.unknown = true; });
    expect(() => build(privateProfile(), fixtures, bad)).toThrow(/unknown field unknown/iu);
    expect(() => validateEvidenceTrust({ schema: "rebel.evidence-trust/v1", attestations: [{}] })).toThrow();
    const duplicateFeature = trustWith((trust) => {
      trust.attestations[0].features.push(structuredClone(trust.attestations[0].features[0]));
    });
    expect(() => build(privateProfile(), fixtures, duplicateFeature)).toThrow(/duplicate feature/iu);

    const publicRaw = profile();
    const input = inputCopy();
    const missingTrust = path.join(tempDir("docs-hub-trust-"), "missing.json");
    const publicSite = build(publicRaw, input, missingTrust);
    const row = rowFor(publicSite.get("matrix")!, "feature/identity/IDN-F-001");
    expect(row).not.toContain("proof-verified");
    expect(row).toContain('data-proof="none"');
  });

  test("public-builder never reads sensitive details or names internal proof tools", () => {
    const input = inputCopy();
    const evidencePath = path.join(input, "identity.evidence.json");
    writeFileSync(
      evidencePath,
      JSON.stringify({
        schema: "rebel.evidence/v1",
        records: [
          {
            feature: "IDN-F-001",
            kind: "bloodproof.acceptance",
            acceptance_verdict: "accepted",
            witness: "crates/identity/src/lib.rs",
            commit_sha: "b".repeat(40),
          },
        ],
      }),
    );
    const site = build(profile(), input, trustFixture);
    const combined = [...site.values()].join("\n");
    expect(combined).not.toContain("crates/identity/src/lib.rs");
    expect(combined).not.toContain("b".repeat(40));
    expect(combined).not.toContain("Trusted acceptance record");
    expect(combined).not.toContain("Independently verified proof records");
    expect(combined).not.toContain("2027-01-02T12:00:00Z");
    expect(combined).not.toContain("GET /v1/features (auth: none)");
    expect(combined.toLowerCase()).not.toContain("bloodproof");
    expect(combined.toLowerCase()).not.toContain("evals");
    expect(combined).not.toContain("OpenCode");
    expect(combined).not.toContain("private-engineering");
    const row = rowFor(site.get("matrix")!, "feature/identity/IDN-F-001");
    expect(row).toContain('data-proof="none"');
    expect(row).toContain('data-runtime="unknown"');
    expect(row).not.toContain("proof-verified");
  });

  test("standalone exporter input stays unverified unless operator trust explicitly binds features", () => {
    const input = inputCopy();
    const baseSummary = JSON.parse(
      readFileSync(path.join(fixtures, "identity.evidence.json"), "utf8"),
    ).records[0].summary;
    const evidencePath = path.join(input, "identity.evidence.json");
    writeFileSync(evidencePath, `${JSON.stringify(baseSummary, null, 2)}\n`);

    const noTrust = build(privateProfile(), input);
    const noTrustRow = rowFor(noTrust.get("matrix")!, "feature/identity/IDN-F-001");
    expect(noTrustRow).not.toContain("proof-verified");
    expect(noTrustRow).toContain('data-proof="none"');
    expect(noTrustRow).toContain("Not verified");
    const noTrustPage = noTrust.get("identity")!;
    expect(noTrustPage).toContain("operator trust attestation");
    expect(noTrustPage).not.toContain("Trusted acceptance record");

    const trust = JSON.parse(readFileSync(trustFixture, "utf8"));
    trust.attestations[0].sha256 = sha256Hex(readFileSync(evidencePath));
    const trustPath = path.join(tempDir("docs-hub-trust-"), "standalone.json");
    writeFileSync(trustPath, JSON.stringify(trust));
    const trusted = build(privateProfile(), input, trustPath);
    const trustedRow = rowFor(trusted.get("matrix")!, "feature/identity/IDN-F-001");
    expect(trustedRow).toContain('data-proof="verified"');
    expect(trustedRow).toContain("Trusted acceptance record");
    expect(trustedRow).toContain("features IDN-F-001");

    const wrongBinding = structuredClone(trust);
    wrongBinding.attestations[0].features[0].commit_sha = "9".repeat(40);
    const wrongPath = path.join(tempDir("docs-hub-trust-"), "standalone-wrong.json");
    writeFileSync(wrongPath, JSON.stringify(wrongBinding));
    const wrong = build(privateProfile(), input, wrongPath);
    const wrongRow = rowFor(wrong.get("matrix")!, "feature/identity/IDN-F-001");
    expect(wrongRow).not.toContain("proof-verified");
    expect(wrong.get("identity")!).toContain("No operator trust feature binding explicitly matches");
  });

  test("scope all rejection vetoes an exactly attested acceptance", () => {
    const input = inputCopy();
    const accepted = JSON.parse(
      readFileSync(path.join(fixtures, "identity.evidence.json"), "utf8"),
    ).records[0].summary;
    const rejected = structuredClone(accepted);
    rejected.acceptance_verdict = "rejected";
    rejected.as_of_seq = 8;
    rejected.commit_sha = "e".repeat(40);
    rejected.tree_oid = "f".repeat(40);
    const evidencePath = path.join(input, "identity.evidence.json");
    writeFileSync(
      evidencePath,
      `${JSON.stringify(
        {
          schema: "rebel.evidence/v1",
          records: [
            { feature: "IDN-F-001", summary: accepted },
            { scope: "all", summary: rejected },
          ],
        },
        null,
        2,
      )}\n`,
    );
    const trust = JSON.parse(readFileSync(trustFixture, "utf8"));
    trust.attestations[0].sha256 = sha256Hex(readFileSync(evidencePath));
    const trustPath = path.join(tempDir("docs-hub-trust-"), "veto.json");
    writeFileSync(trustPath, JSON.stringify(trust));
    const site = build(privateProfile(), input, trustPath);
    const matrix = site.get("matrix")!;
    const row = rowFor(matrix, "feature/identity/IDN-F-001");
    expect(row).not.toContain("proof-verified");
    expect(row).toContain('data-proof="rejected"');
    expect(row).toContain("Rejected");
    const other = rowFor(matrix, "feature/identity/IDN-F-002");
    expect(other).toContain('data-proof="rejected"');
  });

  test("exactly bound standalone rejection renders Rejected and unbound rejection renders none", () => {
    const input = inputCopy();
    const accepted = JSON.parse(
      readFileSync(path.join(fixtures, "identity.evidence.json"), "utf8"),
    ).records[0].summary;
    const rejected = structuredClone(accepted);
    rejected.acceptance_verdict = "rejected";
    const evidencePath = path.join(input, "identity.evidence.json");
    writeFileSync(evidencePath, `${JSON.stringify(rejected, null, 2)}\n`);

    const trust = JSON.parse(readFileSync(trustFixture, "utf8"));
    trust.attestations[0].sha256 = sha256Hex(readFileSync(evidencePath));
    const trustPath = path.join(tempDir("docs-hub-trust-"), "standalone-reject.json");
    writeFileSync(trustPath, JSON.stringify(trust));
    const bound = build(privateProfile(), input, trustPath);
    const boundRow = rowFor(bound.get("matrix")!, "feature/identity/IDN-F-001");
    expect(boundRow).toContain('data-proof="rejected"');
    expect(boundRow).toContain("Rejected");
    expect(boundRow).not.toContain("proof-verified");
    const other = rowFor(bound.get("matrix")!, "feature/identity/IDN-F-002");
    expect(other).toContain('data-proof="none"');

    const unboundTrust = structuredClone(trust);
    unboundTrust.attestations[0].features[0].commit_sha = "9".repeat(40);
    const unboundPath = path.join(tempDir("docs-hub-trust-"), "standalone-reject-unbound.json");
    writeFileSync(unboundPath, JSON.stringify(unboundTrust));
    const unbound = build(privateProfile(), input, unboundPath);
    const unboundRow = rowFor(unbound.get("matrix")!, "feature/identity/IDN-F-001");
    expect(unboundRow).toContain('data-proof="none"');
    expect(unboundRow).not.toContain('data-proof="rejected"');
  });

  test("scope all accepted evidence only applies to explicitly trust-bound features", () => {
    const input = inputCopy();
    const accepted = JSON.parse(
      readFileSync(path.join(fixtures, "identity.evidence.json"), "utf8"),
    ).records[0].summary;
    const evidencePath = path.join(input, "identity.evidence.json");
    writeFileSync(
      evidencePath,
      `${JSON.stringify({ scope: "all", summary: accepted }, null, 2)}\n`,
    );
    const trust = JSON.parse(readFileSync(trustFixture, "utf8"));
    trust.attestations[0].sha256 = sha256Hex(readFileSync(evidencePath));
    const trustPath = path.join(tempDir("docs-hub-trust-"), "scope-all.json");
    writeFileSync(trustPath, JSON.stringify(trust));
    const site = build(privateProfile(), input, trustPath);
    const bound = rowFor(site.get("matrix")!, "feature/identity/IDN-F-001");
    expect(bound).toContain('data-proof="verified"');
    const unbound = rowFor(site.get("matrix")!, "feature/identity/IDN-F-002");
    expect(unbound).not.toContain("proof-verified");
    expect(unbound).toContain('data-proof="none"');

    const wildcardPath = path.join(input, "identity.evidence.json");
    writeFileSync(
      wildcardPath,
      `${JSON.stringify({ features: ["*"], summary: accepted }, null, 2)}\n`,
    );
    const wildcardTrust = JSON.parse(readFileSync(trustFixture, "utf8"));
    wildcardTrust.attestations[0].sha256 = sha256Hex(readFileSync(wildcardPath));
    const wildcardTrustPath = path.join(tempDir("docs-hub-trust-"), "wildcard-scope.json");
    writeFileSync(wildcardTrustPath, JSON.stringify(wildcardTrust));
    const wildcard = build(privateProfile(), input, wildcardTrustPath);
    expect(rowFor(wildcard.get("matrix")!, "feature/identity/IDN-F-001")).toContain('data-proof="verified"');
    const wildcardUnbound = rowFor(wildcard.get("matrix")!, "feature/identity/IDN-F-002");
    expect(wildcardUnbound).not.toContain("proof-verified");
    expect(wildcardUnbound).toContain('data-proof="none"');
  });

  test("runtime probe trust fails closed on file hash, edition and service mismatch", () => {
    const cases: Array<{ name: string; mutate?: (trust: any) => void; tamperFile?: boolean }> = [
      { name: "missing runtime attestation", mutate: (trust) => { trust.runtimeProbes = []; } },
      { name: "runtime hash", mutate: (trust) => { trust.runtimeProbes[0].sha256 = "1".repeat(64); } },
      { name: "runtime edition", mutate: (trust) => { trust.runtimeProbes[0].edition = "v9.9.9"; } },
      { name: "runtime service", mutate: (trust) => { trust.runtimeProbes[0].service = "other"; } },
      { name: "runtime file tamper", tamperFile: true },
    ];
    for (const item of cases) {
      let input = fixtures;
      if (item.tamperFile) {
        input = inputCopy();
        const runtimePath = path.join(input, "identity.runtime.json");
        const runtime = JSON.parse(readFileSync(runtimePath, "utf8"));
        runtime.capabilities[0].state = "degraded";
        writeFileSync(runtimePath, JSON.stringify(runtime));
      }
      const trustPath = item.mutate ? trustWith(item.mutate) : trustFixture;
      const site = build(privateProfile(), input, trustPath);
      const row = rowFor(site.get("matrix")!, "feature/identity/IDN-F-001");
      expect({ name: item.name, runtime: row.includes('data-runtime="available"') }).toEqual({
        name: item.name,
        runtime: false,
      });
      expect(row).toContain('data-runtime="unknown"');
    }
  });
});
