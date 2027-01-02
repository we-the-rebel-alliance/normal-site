/** Honest five-face disposition map for docs hub product pages. */

import { escapeHtml } from "./html.ts";

export const FACE_NAMES = ["http", "sdk", "cli", "mcp", "plugin"] as const;
export type FaceName = (typeof FACE_NAMES)[number];
export type FaceDisposition = "direct" | "indirect" | "intentionally-absent" | "unsupported" | "unknown";

export const FACE_LABELS: Readonly<Record<FaceName, string>> = {
  http: "HTTP API",
  sdk: "SDK",
  cli: "CLI",
  mcp: "MCP server",
  plugin: "Plugin",
};

export const FACE_DISPOSITION_LABELS: Readonly<Record<FaceDisposition, string>> = {
  direct: "Direct",
  indirect: "Indirect",
  "intentionally-absent": "Intentionally absent",
  unsupported: "Unsupported",
  unknown: "Unknown",
};

export interface FaceDispositionView {
  readonly face: FaceName;
  readonly label: string;
  readonly disposition: FaceDisposition;
  readonly dispositionLabel: string;
  readonly note: string;
}

export interface FiveFaceMap {
  readonly declared: boolean;
  readonly faces: readonly FaceDispositionView[];
}

const FACE_ALIASES = new Map<string, FaceName>([
  ["http", "http"],
  ["api", "http"],
  ["openapi", "http"],
  ["http-api", "http"],
  ["sdk", "sdk"],
  ["cli", "cli"],
  ["mcp", "mcp"],
  ["mcp-server", "mcp"],
  ["plugin", "plugin"],
  ["opencode-plugin", "plugin"],
]);

const DISPOSITION_ALIASES = new Map<string, FaceDisposition>([
  ["direct", "direct"],
  ["indirect", "indirect"],
  ["absent", "intentionally-absent"],
  ["intentionally-absent", "intentionally-absent"],
  ["intentionally_absent", "intentionally-absent"],
  ["intentionally absent", "intentionally-absent"],
  ["intentional-absent", "intentionally-absent"],
  ["intentional absent", "intentionally-absent"],
  ["unsupported", "unsupported"],
  ["unknown", "unknown"],
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function need(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function unknownMap(declared: boolean): FiveFaceMap {
  return {
    declared,
    faces: FACE_NAMES.map((face) => ({
      face,
      label: FACE_LABELS[face],
      disposition: "unknown" as const,
      dispositionLabel: FACE_DISPOSITION_LABELS.unknown,
      note: "Not declared in the profile.",
    })),
  };
}

/** Parse a `rebel.faces/v1` map. Declared dispositions must use an ADR 0094 value. */
export function parseFacesReport(value: unknown, file: string): FiveFaceMap {
  let entries: unknown[];
  if (Array.isArray(value)) entries = value;
  else if (isRecord(value)) {
    if (value.schema !== undefined) {
      need(typeof value.schema === "string" && value.schema.trim() !== "", `${file}: invalid faces schema`);
    }
    if (Array.isArray(value.faces)) entries = value.faces;
    else if (isRecord(value.faces)) {
      entries = Object.entries(value.faces).map(([face, entry]) =>
        isRecord(entry) ? { face, ...entry } : { face, disposition: entry },
      );
    } else {
      entries = Object.entries(value)
        .filter(([key]) => !["schema", "product", "version"].includes(key))
        .map(([face, entry]) => (isRecord(entry) ? { face, ...entry } : { face, disposition: entry }));
    }
  } else {
    throw new Error(`${file}: faces map must be an object or array`);
  }

  const seen = new Set<FaceName>();
  const parsed = new Map<FaceName, FaceDispositionView>();
  entries.forEach((entry, index) => {
    const context = `${file}.faces[${index}]`;
    need(isRecord(entry), `${context}: face entry must be an object`);
    const rawFace = entry.face ?? entry.name ?? entry.id;
    need(typeof rawFace === "string" && rawFace.trim() !== "", `${context}: missing face name`);
    const face = FACE_ALIASES.get(rawFace.trim().toLowerCase());
    need(face !== undefined, `${context}: unknown face ${rawFace}`);
    need(!seen.has(face), `${context}: duplicate face ${face}`);
    seen.add(face);
    const rawDisposition = entry.disposition ?? entry.status;
    need(typeof rawDisposition === "string" && rawDisposition.trim() !== "", `${context}: missing disposition`);
    const disposition = DISPOSITION_ALIASES.get(rawDisposition.trim().toLowerCase());
    need(
      disposition !== undefined,
      `${context}: invalid disposition ${rawDisposition} (expected direct, indirect, intentionally absent or unsupported)`,
    );
    need(
      disposition !== "unknown",
      `${context}: unknown disposition cannot be declared; omit the face or use an ADR 0094 disposition`,
    );
    const noteRaw = entry.note ?? entry.summary ?? entry.description;
    const note =
      typeof noteRaw === "string" && noteRaw.trim() !== "" ? noteRaw.trim() : "";
    parsed.set(face, {
      face,
      label: FACE_LABELS[face],
      disposition,
      dispositionLabel: FACE_DISPOSITION_LABELS[disposition],
      note,
    });
  });

  return {
    declared: true,
    faces: FACE_NAMES.map((face) => {
      const declared = parsed.get(face);
      return (
        declared ?? {
          face,
          label: FACE_LABELS[face],
          disposition: "unknown" as const,
          dispositionLabel: FACE_DISPOSITION_LABELS.unknown,
          note: "Not declared in the profile.",
        }
      );
    }),
  };
}

export function emptyFiveFaceMap(): FiveFaceMap {
  return unknownMap(false);
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-+|-+$/gu, "") || "item";
}

function neutralFaceNote(note: string): string {
  return note
    .replace(/\bOpenCode\s+plugin\b/giu, "Plugin")
    .replace(/\bOpenCode\b/giu, "Plugin");
}

export function renderFiveFaceMap(map: FiveFaceMap): string {
  const rows = map.faces
    .map(
      (entry) =>
        `<tr data-face="${escapeHtml(entry.face)}" data-disposition="${escapeHtml(entry.disposition)}">
      <td><strong>${escapeHtml(entry.label)}</strong></td>
      <td><span class="badge face-${escapeHtml(slug(entry.disposition))}">${escapeHtml(entry.dispositionLabel)}</span></td>
      <td>${escapeHtml(neutralFaceNote(entry.note))}</td>
    </tr>`,
    )
    .join("\n    ");
  return `<section class="section" id="five-faces">
  <div class="section-head"><h2>Five-face map</h2><p>Each face reaches the same core. Dispositions are direct, indirect, intentionally absent or unsupported; they are not runtime or proof claims.</p></div>
  ${map.declared ? "" : '<p class="notice notice-warn">No five-face map is declared in this profile. Every face is reported as Unknown rather than assumed.</p>'}
  <div class="table-wrap"><table class="data-table face-table">
    <thead><tr><th>Face</th><th>Disposition</th><th>Note</th></tr></thead>
    <tbody>
    ${rows}
    </tbody>
  </table></div>
</section>`;
}
