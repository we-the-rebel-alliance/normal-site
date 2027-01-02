/** Brand-neutral static docs hub builder: OpenAPI 3.1 explorer and cross-brick feature matrix. */

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadSite, parseJsonStrict } from "./docs-hub/profile.ts";
import { buildInventory, loadAssetFiles, renderSite } from "./docs-hub/render.ts";

export { loadSite, validateProfile, assertPublicSafe, assertNoPrivateMarkers, assertCustomerSafe, parseJsonStrict } from "./docs-hub/profile.ts";
export {
  canonicalOperationKey,
  canonicalPathTemplate,
  classifyOperationAuth,
  deriveContractMajor,
  extractOperations,
  extractSecuritySchemes,
  indexOperations,
  resolveOperationReference,
  resolvePathItem,
  resolvePointer,
  schemaExample,
  buildSchemaNode,
} from "./docs-hub/openapi.ts";
export { csvCell, toCsv } from "./docs-hub/render.ts";
export {
  classifyProofRecord,
  deriveFeatureAxisFields,
  enrichFeatureAxes,
  normalizeLifecycle,
  parseConformanceReport,
  parseEvidenceReport,
  parseProductRelease,
  parseReleaseAvailabilityValue,
  parseRuntimeProbe,
  proofViewFromRecords,
} from "./docs-hub/status-axes.ts";
export { emptyFiveFaceMap, parseFacesReport } from "./docs-hub/five-faces.ts";
export {
  matchBloodproofTrust,
  matchRuntimeProbeTrust,
  sha256Hex,
  validateBloodproofSummary,
  validateEvidenceTrust,
} from "./docs-hub/evidence-trust.ts";

export interface DocsHubBuildResult {
  readonly outDir: string;
  readonly files: readonly string[];
  readonly inventory: string;
}

/** Build a static docs hub into a fresh directory. Validation happens before any write. */
export function buildDocsHub(
  profileInput: unknown,
  inputDir: string,
  outDir: string,
  trustInput?: unknown,
): DocsHubBuildResult {
  const profileRaw =
    typeof profileInput === "string"
      ? parseJsonStrict(readFileSync(profileInput, "utf8"), profileInput)
      : profileInput;
  const site = loadSite(profileRaw, inputDir, trustInput);
  const rendered = renderSite(site);
  const inventory = buildInventory(rendered.files);
  const files = new Map(rendered.files);
  files.set("inventory.json", inventory);
  const destination = path.resolve(outDir);
  if (existsSync(destination)) {
    if (!statSync(destination).isDirectory()) {
      throw new Error("Output destination must be a directory");
    }
    if (readdirSync(destination).length > 0) {
      throw new Error("Use a fresh destination for each docs hub build");
    }
  }
  loadAssetFiles();
  mkdirSync(destination, { recursive: true });
  const names = [...files.keys()].sort();
  for (const name of names) {
    const full = path.join(destination, name);
    mkdirSync(path.dirname(full), { recursive: true });
    const content = files.get(name)!;
    writeFileSync(full, content);
  }
  return { outDir: destination, files: names, inventory };
}

if (import.meta.main) {
  const [profilePath, inputDir, outDir, trustPath] = Bun.argv.slice(2);
  if (!profilePath || !inputDir || !outDir) {
    console.error("Expected profile.json, input directory, fresh output directory and optional trust file");
    process.exit(1);
  }
  const profile = parseJsonStrict(readFileSync(profilePath, "utf8"), profilePath);
  const result = buildDocsHub(profile, inputDir, outDir, trustPath);
  console.log(`built docs hub into ${result.outDir} (${result.files.length} files)`);
}
