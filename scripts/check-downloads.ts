#!/usr/bin/env bun
/** Verify external download URLs referenced by the built static site. */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildSite } from "./build.ts";

export interface FoundDownload {
  readonly file: string;
  readonly url: string;
}

export interface DownloadCheckResult {
  readonly url: string;
  readonly ok: boolean;
  readonly status?: number;
  readonly method?: string;
  readonly error?: string;
}

const SKIP_FILE_RE = /\.(?:woff2|png|ico)$/iu;
const SKIP_LICENSE_RE = /(?:^|\/)assets\/fonts\/.*-OFL\.txt$/iu;
const ARCHIVE_EXT_RE = /\.(?:tar\.gz|tar\.xz|tar\.bz2|tgz|tar|zip|dmg|pkg|deb|rpm|AppImage|exe|msi|whl)$/iu;
const HTML_ENTITIES: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&#39;": "'",
};

function listTextFiles(dir: string, prefix = ""): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...listTextFiles(path.join(dir, entry.name), rel));
    } else if (!SKIP_FILE_RE.test(rel) && !SKIP_LICENSE_RE.test(rel)) {
      files.push(rel);
    }
  }
  return files;
}

function unescapeHtmlEntities(value: string): string {
  return value.replace(/&(?:amp|lt|gt|quot|apos|#39);/gu, (entity) => HTML_ENTITIES[entity] ?? entity);
}

function cleanCandidateUrl(raw: string): string {
  return unescapeHtmlEntities(raw).replace(/[.,;)'">]+$/u, "");
}

function parseExternalHttpUrl(url: string): URL | null {
  if (/^https?:\/\/[^/]*<[^>]+>/iu.test(url)) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.hostname === "itsnormal.ai") return null;
  return parsed;
}

function isDownloadUrl(url: string): boolean {
  const parsed = parseExternalHttpUrl(url);
  if (!parsed) return false;
  if (/\/releases\//iu.test(parsed.pathname)) return true;
  if (ARCHIVE_EXT_RE.test(parsed.pathname)) return true;
  return false;
}

export function isMovingLatestReleaseUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return /\/releases\/latest(?:[/?#]|$)/iu.test(url);
  }
  return /\/releases\/latest(?:\/|$)/iu.test(parsed.pathname);
}

export function extractDownloadUrlsFromText(file: string, raw: string): FoundDownload[] {
  const found = new Map<string, FoundDownload>();
  const add = (candidate: string) => {
    const url = cleanCandidateUrl(candidate);
    if (!parseExternalHttpUrl(url)) return;
    if (!found.has(url)) found.set(url, { file, url });
  };

  for (const match of raw.matchAll(/<a\b([^>]*)>/giu)) {
    const attrs = match[1]!;
    if (!/(?:^|\s)download(?:\s|=|$)/iu.test(attrs)) continue;
    const hrefMatch = /(?:^|\s)href=(["'])(https?:\/\/[^"']+)\1/iu.exec(attrs);
    if (hrefMatch) add(hrefMatch[2]!);
  }

  for (const match of raw.matchAll(/(?:^|[\s;&|(`])curl\b((?:\\\r?\n|[^\n])*)/gimu)) {
    const command = match[1]!.replace(/\\\r?\n/gu, " ").replace(/(?:^|\s)(?:-H|--header)\s+(?:"[^"]*"|'[^']*'|\S+)/giu, " ");
    for (const urlMatch of command.matchAll(/https?:\/\/[^\s"'<>\\]+/giu)) {
      add(urlMatch[0]!);
    }
  }

  for (const match of raw.matchAll(/https?:\/\/[^\s"'<>\\]+/giu)) {
    const url = cleanCandidateUrl(match[0]!);
    if (isDownloadUrl(url)) add(url);
  }

  return [...found.values()];
}

export function extractDownloadUrls(outDir: string): FoundDownload[] {
  const byUrl = new Map<string, FoundDownload>();
  for (const rel of listTextFiles(outDir)) {
    const text = readFileSync(path.join(outDir, rel), "utf8");
    for (const item of extractDownloadUrlsFromText(rel, text)) {
      if (!byUrl.has(item.url)) byUrl.set(item.url, item);
    }
  }
  return [...byUrl.values()].sort((a, b) => a.url.localeCompare(b.url));
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

async function requestOnce(
  fetchImpl: FetchLike,
  url: string,
  method: "HEAD" | "GET",
  timeoutMs: number,
): Promise<Response> {
  const headers: Record<string, string> = {
    "user-agent": "normal-site-download-check",
  };
  if (method === "GET") headers.range = "bytes=0-0";
  return fetchImpl(url, {
    method,
    redirect: "follow",
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function checkDownloadUrls(
  urls: readonly FoundDownload[],
  options: {
    readonly fetchImpl?: FetchLike;
    readonly timeoutMs?: number;
    readonly retries?: number;
    readonly retryDelayMs?: number;
  } = {},
): Promise<DownloadCheckResult[]> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const retries = options.retries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 500;
  const results: DownloadCheckResult[] = [];

  for (const item of urls) {
    if (isMovingLatestReleaseUrl(item.url)) {
      results.push({
        url: item.url,
        ok: false,
        error: "unpinned /releases/latest URL is forbidden; pin an explicit release tag",
      });
      continue;
    }

    let last: DownloadCheckResult = { url: item.url, ok: false, error: "no attempt made" };
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      if (attempt > 0 && retryDelayMs > 0) {
        await sleep(retryDelayMs * attempt);
      }
      try {
        let method: "HEAD" | "GET" = "HEAD";
        let res = await requestOnce(fetchImpl, item.url, method, timeoutMs);
        if (res.status === 405 || res.status === 403 || res.status === 400) {
          await res.body?.cancel();
          method = "GET";
          res = await requestOnce(fetchImpl, item.url, method, timeoutMs);
        }
        await res.body?.cancel();
        if (res.ok) {
          last = { url: item.url, ok: true, status: res.status, method };
          break;
        }
        last = { url: item.url, ok: false, status: res.status, method, error: `HTTP ${res.status}` };
        if (res.status < 500 && res.status !== 429) break;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        last = { url: item.url, ok: false, error: message };
      }
    }
    results.push(last);
  }
  return results;
}

if (import.meta.main) {
  const outDir = mkdtempSync(path.join(os.tmpdir(), "normal-site-downloads-"));
  try {
    buildSite(outDir);
    const urls = extractDownloadUrls(outDir);
    if (urls.length === 0) {
      console.error("no download URLs found in built site");
      process.exit(1);
    }
    const results = await checkDownloadUrls(urls);
    let failed = 0;
    for (const r of results) {
      if (r.ok) {
        console.log(`ok   ${r.method} ${r.status} ${r.url}`);
      } else {
        failed += 1;
        console.error(`fail ${r.url}: ${r.error ?? "unknown error"}`);
      }
    }
    if (failed > 0) {
      console.error(`${failed} of ${results.length} download link(s) failed`);
      process.exit(1);
    }
    console.log(`${results.length} download link(s) answered ok`);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}
