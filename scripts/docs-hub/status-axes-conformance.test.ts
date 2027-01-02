import { afterAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { materializeReleaseInputs, type ReleaseInputsManifest } from "./release-inputs.ts";
import { parseConformanceReport, type ConformanceReport } from "./status-axes.ts";

const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

function tempDir(prefix = "status-axes-conformance-test-"): string {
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

function adapterReport(conformance: unknown, projection = false): ConformanceReport {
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
      methods: { status: { class: "read", accounts: "none" } },
    },
  };
  const pkgText = `${JSON.stringify(pkg, null, 2)}\n`;
  const conformanceText = `${JSON.stringify(conformance, null, 2)}\n`;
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
    approval: { approved: true, reference: "release-review-44" },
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
          approval: "review-widget-10",
          source: "local",
        },
        checksums: { file: "SHA256SUMS", sha256: sha256(sums) },
        packageManifest: { file: "package.json" },
        conformance: {
          file: "conformance.json",
          ...(projection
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
  const manifestPath = path.join(dir, "manifest.json");
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const stage = path.join(tempDir(), "input");
  materializeReleaseInputs(manifestPath, stage);
  const normalized = JSON.parse(readFileSync(path.join(stage, "widget/conformance.json"), "utf8"));
  return parseConformanceReport(normalized, "adapter.json");
}

function rows(report: ConformanceReport): Array<{ name: string; status: string; note: string }> {
  return report.checks
    .filter((check) => check.name !== "Release verification summary")
    .map((check) => ({ name: check.name, status: check.status, note: check.note }));
}

describe("direct conformance mirror pairing", () => {
  test("keeps distinct warning and unproven entries that share an ID but differ in path or message", () => {
    const cases = [
      {
        name: "different path",
        raw: {
          ok: true,
          unproven: [{ id: "T1.same-id", path: "capabilities.methods.b", reason: "Same message." }],
          findings: [
            {
              id: "T1.same-id",
              level: "warning",
              path: "capabilities.methods.a",
              message: "Same message.",
            },
          ],
          checks: [],
        },
      },
      {
        name: "different message",
        raw: {
          ok: true,
          unproven: [{ id: "T1.same-id", path: "capabilities.methods.a", reason: "Unproven message." }],
          findings: [
            {
              id: "T1.same-id",
              level: "warning",
              path: "capabilities.methods.a",
              message: "Warning message.",
            },
          ],
          checks: [],
        },
      },
    ];
    for (const item of cases) {
      const direct = parseConformanceReport(item.raw, `${item.name}.json`);
      const adapter = adapterReport(item.raw);
      expect({ name: item.name, directCount: direct.unprovenCount, adapterCount: adapter.unprovenCount }).toEqual({
        name: item.name,
        directCount: 2,
        adapterCount: 2,
      });
      expect({ name: item.name, directRows: rows(direct).length, adapterRows: rows(adapter).length }).toEqual({
        name: item.name,
        directRows: 2,
        adapterRows: 2,
      });
      expect({ name: item.name, directRows: rows(direct) }).toEqual({
        name: item.name,
        directRows: rows(adapter),
      });
    }
  });

  test("preserves mirrored equivalents with one-to-one multiplicity", () => {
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
    const directDuplicates = parseConformanceReport(duplicates, "duplicates.json");
    const adapterDuplicates = adapterReport(duplicates);
    expect(directDuplicates.unprovenCount).toBe(4);
    expect(adapterDuplicates.unprovenCount).toBe(4);
    expect(rows(directDuplicates).filter((row) => row.name === "D1")).toHaveLength(2);
    expect(rows(adapterDuplicates).filter((row) => row.name === "D1")).toHaveLength(2);
    expect(rows(directDuplicates).filter((row) => row.name === "C")).toHaveLength(2);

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
    const directImbalanced = parseConformanceReport(imbalanced, "imbalanced.json");
    const adapterImbalanced = adapterReport(imbalanced);
    expect(directImbalanced.unprovenCount).toBe(2);
    expect(adapterImbalanced.unprovenCount).toBe(2);
    expect(rows(directImbalanced)).toEqual(rows(adapterImbalanced));
  });

  test("mirrors one-to-one by ID, path and message, using the unproven entry note", () => {
    const mirrored = {
      ok: true,
      unproven: [
        {
          id: "T1.replay-safe",
          path: "capabilities.methods.publish",
          reason: "Mirrored issue.",
          fix: "Use the entry fix.",
        },
      ],
      findings: [
        {
          id: "T1.replay-safe",
          level: "warning",
          path: "capabilities.methods.publish",
          message: "Mirrored issue.",
          fix: "Use the warning fix.",
        },
      ],
      checks: [],
    };
    const direct = parseConformanceReport(mirrored, "mirrored.json");
    const adapter = adapterReport(mirrored);
    expect(direct.unprovenCount).toBe(1);
    expect(adapter.unprovenCount).toBe(1);
    expect(rows(direct)).toEqual(rows(adapter));
    expect(rows(direct)).toEqual([
      {
        name: "T1.replay-safe",
        status: "unproven",
        note: "capabilities.methods.publish: Mirrored issue. Fix: Use the entry fix.",
      },
    ]);
  });

  test("counts unknown statuses alongside warnings as unresolved", () => {
    const raw = {
      ok: true,
      findings: [{ id: "W1", level: "warning", message: "Warning finding." }],
      checks: [{ name: "A", status: "mystery" }],
    };
    const direct = parseConformanceReport(raw, "raw-mystery.json");
    expect(direct.unprovenCount).toBe(2);

    const projected = adapterReport(raw, true);
    expect(projected.unprovenCount).toBe(2);
    expect(projected.checks.find((check) => check.name === "A")?.status).toBe("mystery");
    expect(projected.checks.some((check) => check.name === "W1" && check.status === "unproven")).toBe(true);
  });

  test("keeps distinct unnamed unproven entries and unnamed warnings separately", () => {
    const direct = parseConformanceReport(
      {
        ok: true,
        unproven: [{ reason: "First unnamed gap." }, { reason: "Second unnamed gap." }],
        findings: [{ level: "warning", message: "Warning only." }],
        checks: [],
      },
      "unnamed.json",
    );
    const present = rows(direct).filter((row) => row.status === "unproven");
    expect(present).toHaveLength(3);
    expect(present.map((row) => row.note)).toContain("First unnamed gap.");
    expect(present.map((row) => row.note)).toContain("Second unnamed gap.");
    expect(present.map((row) => row.note)).toContain("Warning only.");
    expect(direct.unprovenCount).toBe(3);
  });
});
