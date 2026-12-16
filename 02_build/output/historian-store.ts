import { createHash, randomBytes } from "node:crypto";
import { lstat, mkdir, open, realpath, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DATASET_REVISION,
  historianCatalog,
  isCanonicalUtcMs,
  mappingByPoint,
  readArrivalsAt,
  scenarioById,
  syntheticArrivals,
  type HistorianRead,
  type HistorianScenarioId,
  type StoredScenarioArrival,
} from "./historian.ts";

export const STORE_SCHEMA = "newport.historian-store.v1";
const REPO_ROOT = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const LOCAL_ROOT = resolve(REPO_ROOT, ".local");
const DEFAULT_DIR = resolve(LOCAL_ROOT, "historian");
const DEFAULT_FILE = "synthetic-v1.ndjson";
const MAX_STORE_BYTES = 4 * 1024 * 1024;
const WINDOWS_RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const INVALID_DIR_CHAR = /[<>:"|?*]/;

function isUnsafeDirSegment(segment: string): boolean {
  if (
    segment.length === 0 ||
    segment !== segment.trim() ||
    segment.endsWith(".") ||
    INVALID_DIR_CHAR.test(segment)
  ) {
    return true;
  }
  for (let i = 0; i < segment.length; i += 1) {
    const code = segment.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return WINDOWS_RESERVED_NAME.test(segment.replace(/[.\s]+$/, ""));
}

function isStrictlyInside(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

function ensureDisposablePath(dir: string, filename: string): { dirPath: string; filePath: string } {
  if (
    typeof filename !== "string" ||
    filename.includes("..") ||
    !/^[a-z0-9][a-z0-9._-]{0,63}\.ndjson$/i.test(filename) ||
    WINDOWS_RESERVED_NAME.test(filename)
  ) {
    throw new Error(`Invalid disposable historian filename: ${String(filename)}`);
  }
  if (typeof dir !== "string" || dir.trim().length === 0) {
    throw new Error("Historian store directory must be a valid non-empty path");
  }
  if (dir.includes("\0")) {
    throw new Error("Historian store directory cannot use an invalid or reserved path segment");
  }
  const dirPath = resolve(dir);
  if (!isStrictlyInside(LOCAL_ROOT, dirPath)) {
    throw new Error("Historian store must stay inside a disposable .local subdirectory");
  }
  const relSegments = relative(LOCAL_ROOT, dirPath).split(/[\\/]+/);
  if (relSegments.some(isUnsafeDirSegment)) {
    throw new Error("Historian store directory cannot use an invalid or reserved path segment");
  }
  const filePath = resolve(dirPath, filename);
  const fileRel = relative(dirPath, filePath);
  if (fileRel !== filename) {
    throw new Error(`Invalid disposable historian filename: ${filename}`);
  }
  return { dirPath, filePath };
}

async function ensureRealSubdirectory(dirPath: string): Promise<void> {
  await mkdir(LOCAL_ROOT, { recursive: true });
  const realLocalRoot = await realpath(LOCAL_ROOT);

  // Verify the deepest existing ancestor stays inside real .local before mkdir creates anything.
  let probe = dirPath;
  const localRootKey = storeLockKey(LOCAL_ROOT);
  while (storeLockKey(probe) !== localRootKey) {
    try {
      const st = await lstat(probe);
      if (st.isSymbolicLink() || !st.isDirectory()) {
        throw new Error("Historian store directory cannot traverse a symlink or non-directory");
      }
      const realProbe = await realpath(probe);
      if (!isStrictlyInside(realLocalRoot, realProbe)) {
        throw new Error("Historian store must stay inside a disposable .local subdirectory");
      }
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        const parent = dirname(probe);
        if (parent === probe) break;
        probe = parent;
        continue;
      }
      throw err;
    }
  }

  await mkdir(dirPath, { recursive: true });
  const realDir = await realpath(dirPath);
  if (!isStrictlyInside(realLocalRoot, realDir)) {
    throw new Error("Historian store must stay inside a disposable .local subdirectory");
  }
}

function serializeSyntheticDataset(): string {
  const header = JSON.stringify({
    type: "header",
    schema: STORE_SCHEMA,
    provenance: "synthetic-fixture",
    datasetRevision: DATASET_REVISION,
  });
  const lines = syntheticArrivals.map((entry) =>
    JSON.stringify({
      type: "arrival",
      scenario: entry.scenario,
      pointId: entry.pointId,
      receivedAt: entry.receivedAt,
      raw: entry.raw,
    }),
  );
  return `${[header, ...lines].join("\n")}\n`;
}

function parseStoreContent(text: string): readonly StoredScenarioArrival[] {
  const lines = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => line.length > 0);
  if (lines.length < 2) {
    throw new Error("Corrupt historian store: missing header or arrival records");
  }
  let header: unknown;
  try {
    header = JSON.parse(lines[0]);
  } catch {
    throw new Error("Corrupt historian store: invalid JSON header");
  }
  const headerObj =
    header && typeof header === "object" && !Array.isArray(header)
      ? (header as Record<string, unknown>)
      : null;
  if (
    !headerObj ||
    Object.keys(headerObj).length !== 4 ||
    headerObj.type !== "header" ||
    headerObj.schema !== STORE_SCHEMA ||
    headerObj.provenance !== "synthetic-fixture" ||
    headerObj.datasetRevision !== DATASET_REVISION
  ) {
    throw new Error("Corrupt historian store: unsupported header or dataset revision");
  }

  const arrivals: StoredScenarioArrival[] = [];
  const seenScenarios = new Set<HistorianScenarioId>();
  for (let i = 1; i < lines.length; i += 1) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(lines[i]);
    } catch {
      throw new Error(`Corrupt historian store: invalid JSON at line ${i + 1}`);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`Corrupt historian store: invalid record at line ${i + 1}`);
    }
    const row = parsed as Record<string, unknown>;
    if (
      Object.keys(row).length !== 5 ||
      row.type !== "arrival" ||
      typeof row.scenario !== "string" ||
      !scenarioById.has(row.scenario as HistorianScenarioId) ||
      typeof row.pointId !== "string" ||
      !mappingByPoint.has(row.pointId) ||
      !isCanonicalUtcMs(row.receivedAt) ||
      !row.raw ||
      typeof row.raw !== "object" ||
      Array.isArray(row.raw)
    ) {
      throw new Error(`Corrupt historian store: invalid arrival payload at line ${i + 1}`);
    }
    const scenarioId = row.scenario as HistorianScenarioId;
    seenScenarios.add(scenarioId);
    arrivals.push({
      scenario: scenarioId,
      pointId: row.pointId,
      receivedAt: row.receivedAt,
      raw: row.raw as Record<string, unknown>,
    });
  }
  for (const scenarioId of scenarioById.keys()) {
    if (!seenScenarios.has(scenarioId)) {
      throw new Error(`Corrupt historian store: missing scenario ${scenarioId}`);
    }
  }
  return arrivals;
}

export type HistorianStore = Readonly<{
  filePath: string;
  sha256: string;
  recordCount: number;
  catalog: () => ReturnType<typeof historianCatalog>;
  readPoint: (scenario: HistorianScenarioId, pointId: string, atMs?: number) => HistorianRead;
}>;

export type OpenStoreOptions = Readonly<{
  dir?: string;
  filename?: string;
  rebuild?: boolean;
}>;

const storeLocks = new Map<string, Promise<unknown>>();

export function storeLockKey(filePath: string, platform: string = process.platform): string {
  return platform === "win32" ? filePath.toLowerCase() : filePath;
}

function serializePathOp<T>(filePath: string, task: () => Promise<T>): Promise<T> {
  const key = storeLockKey(filePath);
  const prev = storeLocks.get(key) ?? Promise.resolve();
  const next = prev.then(task);
  const tail = next.then(
    () => undefined,
    () => undefined,
  );
  const settled = tail.then(() => {
    if (storeLocks.get(key) === settled) storeLocks.delete(key);
  });
  storeLocks.set(key, settled);
  return next;
}

export async function openHistorianStore(options: OpenStoreOptions = {}): Promise<HistorianStore> {
  if (options === null || typeof options !== "object" || Array.isArray(options)) {
    throw new Error("Invalid historian store options");
  }
  const { dirPath, filePath } = ensureDisposablePath(
    options.dir === undefined ? DEFAULT_DIR : options.dir,
    options.filename === undefined ? DEFAULT_FILE : options.filename,
  );
  return serializePathOp(filePath, async () => {
    await ensureRealSubdirectory(dirPath);

    let exists = false;
    try {
      const existingStat = await lstat(filePath);
      if (existingStat.isSymbolicLink() || !existingStat.isFile()) {
        throw new Error("Historian store target must be a regular file, not a symlink or directory");
      }
      if (!options.rebuild && existingStat.size > MAX_STORE_BYTES) {
        throw new Error("Historian store file exceeds maximum permitted size");
      }
      exists = true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        exists = false;
      } else {
        throw err;
      }
    }

    if (!exists || options.rebuild) {
      const content = serializeSyntheticDataset();
      const tmpPath = `${filePath}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
      try {
        await writeFile(tmpPath, content, "utf8");
        await rename(tmpPath, filePath);
      } catch (err) {
        await unlink(tmpPath).catch(() => undefined);
        throw err;
      }
    }

    const finalStat = await lstat(filePath);
    if (finalStat.isSymbolicLink() || !finalStat.isFile()) {
      throw new Error("Historian store target must be a regular file, not a symlink or directory");
    }
    if (finalStat.size > MAX_STORE_BYTES) {
      throw new Error("Historian store file exceeds maximum permitted size");
    }

    let rawBytes: Buffer;
    const handle = await open(filePath, "r");
    try {
      const fdStat = await handle.stat();
      if (!fdStat.isFile()) {
        throw new Error("Historian store target must be a regular file, not a symlink or directory");
      }
      if (fdStat.size === 0) {
        throw new Error("Corrupt historian store: empty file");
      }
      if (fdStat.size > MAX_STORE_BYTES) {
        throw new Error("Historian store file exceeds maximum permitted size");
      }
      rawBytes = await handle.readFile();
    } finally {
      await handle.close();
    }
    if (rawBytes.byteLength === 0) {
      throw new Error("Corrupt historian store: empty file");
    }
    if (rawBytes.byteLength > MAX_STORE_BYTES) {
      throw new Error("Historian store file exceeds maximum permitted size");
    }
    if (rawBytes.includes(0)) {
      throw new Error("Corrupt historian store: unexpected NUL byte");
    }
    if (rawBytes.length >= 3 && rawBytes[0] === 0xef && rawBytes[1] === 0xbb && rawBytes[2] === 0xbf) {
      throw new Error("Corrupt historian store: unexpected UTF-8 BOM");
    }
    let rawText: string;
    try {
      rawText = new TextDecoder("utf-8", { fatal: true }).decode(rawBytes);
    } catch {
      throw new Error("Corrupt historian store: invalid UTF-8 encoding");
    }
    const arrivals = parseStoreContent(rawText);
    const sha256 = createHash("sha256").update(rawBytes).digest("hex");

    return {
      filePath,
      sha256,
      recordCount: arrivals.length,
      catalog: () => historianCatalog("local-ndjson"),
      readPoint: (scenario, pointId, atMs) => readArrivalsAt(arrivals, scenario, pointId, atMs),
    };
  });
}
