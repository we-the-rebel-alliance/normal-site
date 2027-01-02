import { afterAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { materializeReleaseInputs, type ReleaseInputsManifest } from "./release-inputs.ts";
import { parseConformanceReport } from "./status-axes.ts";

const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

function tempDir(prefix = "conformance-projection-test-"): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function writeSource(dir: string, relative: string, content: string): void {
  const full = path.join(dir, relative);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function writePluginWorkspace(options: {
  readonly conformance: unknown;
  readonly projection: boolean;
}): { readonly dir: string; readonly manifest: ReleaseInputsManifest } {
  const dir = tempDir();
  const pkg = {
    name: "@sample/widget-plugin",
    version: "0.4.0",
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
  };
  const pkgText = `${JSON.stringify(pkg, null, 2)}\n`;
  const conformanceText = `${JSON.stringify(options.conformance, null, 2)}\n`;
  writeSource(dir, "package.json", pkgText);
  writeSource(dir, "conformance.json", conformanceText);
  const sums = `${["package.json", "conformance.json"]
    .sort()
    .map((name) => `${sha256(readFileSync(path.join(dir, name)))}  ${name}`)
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
        tag: "v0.4.0",
        visibility: "public",
        summary: "Widget plugin for sample workspaces.",
        release: {
          repository: "sample/widget-plugin",
          tag: "v0.4.0",
          version: "0.4.0",
          commit: "b".repeat(40),
          approved: true,
          approval: "review-widget-9",
          source: "local",
        },
        checksums: { file: "SHA256SUMS", sha256: sha256(sums) },
        packageManifest: { file: "package.json" },
        conformance: {
          file: "conformance.json",
          ...(options.projection
            ? {
                projection: {
                  mode: "public-check-statuses",
                  approved: true,
                  approval: "projection-review-1",
                },
              }
            : {}),
        },
      },
    ],
  } as unknown as ReleaseInputsManifest;
  return { dir, manifest };
}

function materialize(options: { readonly conformance: unknown; readonly projection: boolean }): {
  readonly text: string;
  readonly report: { readonly schema: string; readonly checks: Array<Record<string, unknown>> };
} {
  const workspace = writePluginWorkspace(options);
  const manifestPath = path.join(workspace.dir, "manifest.json");
  writeFileSync(manifestPath, `${JSON.stringify(workspace.manifest, null, 2)}\n`);
  const stage = path.join(tempDir(), "input");
  materializeReleaseInputs(manifestPath, stage);
  const text = readFileSync(path.join(stage, "widget/conformance.json"), "utf8");
  return { text, report: JSON.parse(text) };
}

function summaryOf(report: { readonly checks: Array<Record<string, unknown>> }): Record<string, unknown> {
  const summary = report.checks.find((check) => check.name === "Release verification summary");
  expect(summary).toBeDefined();
  return summary!;
}

describe("conformance projection counts and resolution", () => {
  test("pairs unnamed mirrors once, preserving different fixes, paths and repeated findings", () => {
    const gap = { path: "widget", message: "Not exercised", fix: "Run again" };
    const warning = { level: "warning", ...gap };
    const raw = {
      ok: true,
      unproven: [gap],
      findings: [warning, warning, { ...warning, path: "other" }, { ...warning, fix: "Check inputs" }],
    };
    expect(parseConformanceReport(raw, "raw.json").unprovenCount).toBe(4);
    for (const projection of [true, false]) {
      const { report } = materialize({ conformance: raw, projection });
      expect(parseConformanceReport(report, "staged.json").unprovenCount).toBe(4);
    }
  });
  test("does not project an ok report with skipped checks as a passing summary", () => {
    const raw = { ok: true, checks: [{ name: "A", status: "skipped" }] };
    const { report } = materialize({ conformance: raw, projection: true });
    expect(report.checks.find((check) => check.name === "A")?.status).toBe("skipped");
    const summary = summaryOf(report);
    expect(summary.status).toBe("unproven");
    expect(summary.note).toContain("1 item");
    expect(parseConformanceReport(report, "projected.json").unprovenCount).toBe(1);
    expect(parseConformanceReport(raw, "raw.json").unprovenCount).toBe(1);
  });

  test("rejects failed statuses matched by the renderer, including blocked and errored", () => {
    for (const status of ["blocked", "errored", "fail", "failed", "error"]) {
      for (const projection of [true, false]) {
        expect(() =>
          materialize({ conformance: { ok: true, checks: [{ name: "A", status }] }, projection }),
        ).toThrow(/conformance check failed/iu);
      }
    }
  });

  test("counts partial and not_proven checks as unproven in the projected summary", () => {
    const raw = {
      ok: true,
      checks: [
        { name: "A", status: "partial" },
        { name: "B", status: "not_proven" },
        { name: "C", status: "pass" },
      ],
    };
    const { report } = materialize({ conformance: raw, projection: true });
    const summary = summaryOf(report);
    expect(summary.status).toBe("unproven");
    expect(summary.note).toContain("2 items reported unproven");
    expect(parseConformanceReport(report, "projected.json").unprovenCount).toBe(2);
  });

  test("never falls back to a passing summary when a projected check status is unknown", () => {
    const raw = { ok: true, checks: [{ name: "A", status: "mystery" }] };
    const { report } = materialize({ conformance: raw, projection: true });
    expect(report.checks.find((check) => check.name === "A")?.status).toBe("mystery");
    const summary = summaryOf(report);
    expect(summary.status).toBe("unproven");
    expect(parseConformanceReport(report, "projected.json").unprovenCount).toBe(1);
  });

  test("resolves mirrored warning and unproven rows before projection without leaking text", () => {
    const raw = {
      ok: true,
      unproven: [
        {
          id: "T1.replay-safe",
          path: "crates/secret/src/lib.rs",
          reason: "Internal reason at /home/person/private.txt.",
          fix: "Run cargo test -p secret.",
        },
      ],
      findings: [
        {
          id: "T1.replay-safe",
          level: "warning",
          path: "crates/secret/src/lib.rs",
          message: "Internal reason at /home/person/private.txt.",
          fix: "Fix src/secret.ts.",
        },
      ],
      checks: [{ name: "T0.manifest", status: "pass", note: "Checked crates/foo/bar." }],
    };
    const { text, report } = materialize({ conformance: raw, projection: true });
    expect(report.checks.filter((check) => check.name === "T1.replay-safe")).toHaveLength(1);
    const summary = summaryOf(report);
    expect(summary.status).toBe("unproven");
    expect(summary.note).toContain("1 item");
    expect(summary.note).not.toContain("warning finding");
    expect(parseConformanceReport(report, "projected.json").unprovenCount).toBe(1);
    expect(parseConformanceReport(raw, "raw.json").unprovenCount).toBe(1);
    for (const secret of [
      "crates/secret",
      "home/person",
      "cargo test",
      "Fix src/secret",
      "Internal reason",
      "private.txt",
      "crates/foo/bar",
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  test("keeps distinct warning and unproven rows that share an ID but differ in path or message", () => {
    const raw = {
      ok: true,
      unproven: [
        { id: "T1.same-id", path: "capabilities.methods.b", reason: "Same message." },
        { id: "T1.other-message", path: "capabilities.methods.p", reason: "Unproven reason." },
      ],
      findings: [
        { id: "T1.same-id", level: "warning", path: "capabilities.methods.a", message: "Same message." },
        {
          id: "T1.other-message",
          level: "warning",
          path: "capabilities.methods.p",
          message: "Different warning message.",
        },
      ],
      checks: [],
    };
    const { report } = materialize({ conformance: raw, projection: true });
    expect(report.checks.filter((check) => check.name === "T1.same-id")).toHaveLength(2);
    expect(report.checks.filter((check) => check.name === "T1.other-message")).toHaveLength(2);
    const summary = summaryOf(report);
    expect(summary.status).toBe("unproven");
    expect(summary.note).toContain("2 items reported unproven");
    expect(summary.note).toContain("2 warning findings");
    expect(parseConformanceReport(report, "projected.json").unprovenCount).toBe(4);
  });

  test("matches mirrored pairs one-to-one and preserves genuine duplicate rows and counts", () => {
    const duplicates = {
      ok: true,
      unproven: [
        { id: "D1", path: "capabilities.methods.publish", reason: "Duplicated issue." },
        { id: "D1", path: "capabilities.methods.publish", reason: "Duplicated issue." },
      ],
      findings: [
        {
          id: "D1",
          level: "warning",
          path: "capabilities.methods.publish",
          message: "Duplicated issue.",
        },
        {
          id: "D1",
          level: "warning",
          path: "capabilities.methods.publish",
          message: "Duplicated issue.",
        },
      ],
      checks: [
        { name: "C", status: "skipped" },
        { name: "C", status: "skipped" },
      ],
    };
    const duplicateProjection = materialize({ conformance: duplicates, projection: true });
    expect(duplicateProjection.report.checks.filter((check) => check.name === "D1")).toHaveLength(2);
    expect(duplicateProjection.report.checks.filter((check) => check.name === "C")).toHaveLength(2);
    const duplicateSummary = summaryOf(duplicateProjection.report);
    expect(duplicateSummary.status).toBe("unproven");
    expect(duplicateSummary.note).toContain("4 items reported unproven");
    expect(parseConformanceReport(duplicateProjection.report, "duplicates.json").unprovenCount).toBe(4);

    const imbalanced = {
      ok: true,
      unproven: [{ id: "M1", path: "capabilities.methods.publish", reason: "Mirrored issue." }],
      findings: [
        {
          id: "M1",
          level: "warning",
          path: "capabilities.methods.publish",
          message: "Mirrored issue.",
        },
        {
          id: "M1",
          level: "warning",
          path: "capabilities.methods.publish",
          message: "Mirrored issue.",
        },
      ],
      checks: [],
    };
    const imbalancedProjection = materialize({ conformance: imbalanced, projection: true });
    expect(imbalancedProjection.report.checks.filter((check) => check.name === "M1")).toHaveLength(2);
    const imbalancedSummary = summaryOf(imbalancedProjection.report);
    expect(imbalancedSummary.status).toBe("unproven");
    expect(imbalancedSummary.note).toContain("1 item reported unproven");
    expect(imbalancedSummary.note).toContain("1 warning finding");
    expect(parseConformanceReport(imbalancedProjection.report, "imbalanced.json").unprovenCount).toBe(2);
  });

  test("keeps distinct unproven rows alongside findings without projection and resolves mirrors", () => {
    const mixed = {
      ok: true,
      unproven: [
        {
          id: "U1",
          path: "capabilities.methods.publish",
          reason: "Distinct unproven row.",
        },
      ],
      findings: [
        {
          id: "W1",
          level: "warning",
          path: "capabilities.methods.status",
          message: "Distinct warning row.",
        },
      ],
      checks: ["T0.manifest"],
    };
    const mixedResult = materialize({ conformance: mixed, projection: false });
    const unprovenRow = mixedResult.report.checks.find((check) => check.name === "U1");
    const warningRow = mixedResult.report.checks.find((check) => check.name === "W1");
    expect(unprovenRow).toMatchObject({ status: "unproven" });
    expect(unprovenRow?.note).toContain("Distinct unproven row.");
    expect(warningRow).toMatchObject({ status: "unproven" });
    expect(warningRow?.note).toContain("Distinct warning row.");
    const mixedSummary = summaryOf(mixedResult.report);
    expect(mixedSummary.status).toBe("unproven");
    expect(parseConformanceReport(mixedResult.report, "mixed.json").unprovenCount).toBe(2);

    const mirrored = {
      ok: true,
      unproven: [
        {
          id: "T1.replay-safe",
          path: "capabilities.methods.publish",
          reason: "Mirrored row was not proven.",
        },
      ],
      findings: [
        {
          id: "T1.replay-safe",
          level: "warning",
          path: "capabilities.methods.publish",
          message: "Mirrored row was not proven.",
        },
      ],
      checks: [],
    };
    const mirroredResult = materialize({ conformance: mirrored, projection: false });
    expect(mirroredResult.report.checks.filter((check) => check.name === "T1.replay-safe")).toHaveLength(1);
    const mirroredSummary = summaryOf(mirroredResult.report);
    expect(mirroredSummary.status).toBe("unproven");
    expect(mirroredSummary.note).toContain("1 item");
  });
});
