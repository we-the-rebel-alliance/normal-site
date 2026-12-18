#!/usr/bin/env bun
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { buildSite, ROOT } from "./build.ts";

function sha256File(filePath: string): string {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function resolveCommit(explicit?: string): string {
  const raw =
    explicit ??
    process.env.GITHUB_SHA ??
    execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  const commit = String(raw).trim();
  if (!/^[0-9a-f]{40}$/u.test(commit)) {
    throw new Error(`Invalid commit SHA: ${JSON.stringify(commit)}`);
  }
  return commit;
}

export function packageSiteRelease(options: {
  tag?: string;
  repository?: string;
  commit?: string;
  outDir: string;
}): {
  readonly outDir: string;
  readonly tarFile: string;
  readonly tarSha256: string;
  readonly releaseId: string;
} {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")) as { version: string };
  const tag = options.tag ?? `v${pkg.version}`;
  const version = tag.replace(/^v/u, "");
  if (version !== pkg.version) {
    throw new Error(`Tag ${tag} does not match package.json version ${pkg.version}`);
  }
  const commit = resolveCommit(options.commit);
  const outDir = path.resolve(options.outDir);
  const distDir = path.join(outDir, ".dist");
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  buildSite(distDir);

  const tarName = "normal-site.tar";
  const tarPath = path.join(outDir, tarName);
  execFileSync(
    "tar",
    [
      "--sort=name",
      "--mtime=UTC 2026-01-01",
      "--owner=0",
      "--group=0",
      "--numeric-owner",
      "-cf",
      tarPath,
      "-C",
      distDir,
      ".",
    ],
    { cwd: ROOT },
  );
  rmSync(distDir, { recursive: true, force: true });

  const tarBytes = readFileSync(tarPath);
  const tarSha256 = createHash("sha256").update(tarBytes).digest("hex");
  const releaseId = tarSha256.slice(0, 12);

  const releaseJson = {
    schema: 1,
    product: "normal-site",
    repository: options.repository ?? "we-the-rebel-alliance/normal-site",
    tag,
    version,
    commit,
    siteBundle: {
      file: tarName,
      mountPath: "/",
      releaseId,
    },
    artefacts: [
      {
        kind: "site",
        file: tarName,
        sha256: tarSha256,
        bytes: tarBytes.length,
      },
    ],
  };

  const releaseJsonPath = path.join(outDir, "release.json");
  writeFileSync(releaseJsonPath, `${JSON.stringify(releaseJson, null, 2)}\n`, "utf8");

  const assetNames = [tarName, "release.json"].sort();
  const sums = assetNames.map((name) => `${sha256File(path.join(outDir, name))}  ${name}`).join("\n") + "\n";
  writeFileSync(path.join(outDir, "SHA256SUMS"), sums, "utf8");

  execFileSync("sha256sum", ["--check", "SHA256SUMS"], { cwd: outDir, stdio: "inherit" });

  return { outDir, tarFile: tarName, tarSha256, releaseId };
}

if (import.meta.main) {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      tag: { type: "string" },
      repository: { type: "string" },
      commit: { type: "string" },
      out: { type: "string", default: "release" },
    },
  });
  const res = packageSiteRelease({
    tag: values.tag,
    repository: values.repository,
    commit: values.commit,
    outDir: values.out ?? "release",
  });
  console.log(`packaged ${res.tarFile} (${res.tarSha256}) in ${res.outDir}`);
}
