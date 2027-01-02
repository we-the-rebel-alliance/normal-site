/** Optional live check against the real OpenAPI documents from GitHub. Not part of the offline test suite. */

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDocsHub, loadSite } from "../docs-hub.ts";

const ROOT = path.resolve(import.meta.dir, "..", "..");
const FIXTURES = path.join(ROOT, "scripts", "fixtures", "docs-hub");

function fetchRepoFile(repo: string, filePath: string): Buffer {
  const result = Bun.spawnSync(
    ["gh", "api", `repos/we-the-rebel-alliance/${repo}/contents/${filePath}`, "-H", "Accept: application/vnd.github.raw"],
    { stdout: "pipe", stderr: "pipe" },
  );
  if (result.exitCode !== 0) {
    throw new Error(`Live fetch failed for ${repo}/${filePath}: ${result.stderr.toString().trim()}`);
  }
  return Buffer.from(result.stdout);
}

const temp = mkdtempSync(path.join(os.tmpdir(), "docs-hub-live-"));
try {
  cpSync(FIXTURES, temp, { recursive: true });
  const liveFiles: ReadonlyArray<{ readonly repo: string; readonly source: string; readonly target: string }> = [
    { repo: "identity", source: "crates/identity-proto/openapi.json", target: "identity.openapi.json" },
    { repo: "models", source: "crates/models-api/src/openapi/openapi.json", target: "models.openapi.json" },
    { repo: "artifacts", source: "openapi.json", target: "artifacts.openapi.json" },
    { repo: "artifacts", source: "apps/console/studio.openapi.json", target: "artifacts-studio.openapi.json" },
    { repo: "messaging", source: "docs/spec/openapi/relay.json", target: "messaging-relay.openapi.json" },
    { repo: "messaging", source: "docs/spec/openapi/messagingd.json", target: "messaging-messagingd.openapi.json" },
    { repo: "artifacts", source: "docs/feature-matrix.json", target: "artifacts.features.json" },
  ];
  for (const item of liveFiles) {
    writeFileSync(path.join(temp, item.target), fetchRepoFile(item.repo, item.source));
  }
  const rawProfile = JSON.parse(readFileSync(path.join(FIXTURES, "acme.profile.json"), "utf8"));
  rawProfile.audience = "private-engineering";
  const loaded = loadSite(rawProfile, temp);
  const identity = loaded.products.find((product) => product.profile.id === "identity")!;
  const models = loaded.products.find((product) => product.profile.id === "models")!;
  const artifacts = loaded.products.find((product) => product.profile.id === "artifacts")!;
  const messaging = loaded.products.find((product) => product.profile.id === "messaging")!;
  const identityWithoutId = identity.operations.filter((operation) => !operation.operationId).length;
  const modelAliases = models.operations.filter((operation) => operation.aliasOf).length;
  const artifactsStudio = artifacts.operations.filter((operation) => operation.surface === "studio").length;
  const artifactsFeatures = artifacts.featureMatrix?.rows.length ?? 0;
  if (identityWithoutId === 0) throw new Error("Expected identity operations without operationId");
  if (modelAliases === 0) throw new Error("Expected models Path Item alias operations");
  if (artifactsStudio === 0) throw new Error("Expected Studio-only artifact operations");
  if (artifactsFeatures < 50) throw new Error("Expected the real artifacts feature matrix rows");
  if (messaging.specs.length !== 2) throw new Error("Expected the relay and daemon specifications");
  const outDir = path.join(temp, "out");
  buildDocsHub(rawProfile, temp, outDir);
  console.log(
    `live docs hub check passed: identity=${identity.operations.length} (without operationId ${identityWithoutId}), models=${models.operations.length} (aliases ${modelAliases}), artifacts=${artifacts.operations.length} (studio ${artifactsStudio}), messaging=${messaging.operations.length} (specs ${messaging.specs.length}), features=${artifactsFeatures}`,
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
