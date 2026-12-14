import { createHash, randomBytes } from "node:crypto";
import { access, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DATASET_REVISION,
  historianCatalog,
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

function ensureDisposablePath(dir: string, filename: string): { dirPath: string; filePath: string } {
  if (!/^[a-z0-9][a-z0-9._-]{0,63}\.ndjson$/i.test(filename)) {
    throw new Error(`Invalid disposable historian filename: ${filename}`);
  }
  const dirPath = resolve(dir);
  const rel = relative(LOCAL_ROOT, dirPath);
  if (rel.startsWith("..") || isAbsolute(rel) || dirPath === LOCAL_ROOT) {
    throw new Error("Historian store must stay inside a disposable .local subdirectory");
  }
  const filePath = resolve(dirPath, filename);
  const fileRel = relative(dirPath, filePath);
  if (fileRel !== filename) {
    throw new Error(`Invalid disposable historian filename: ${filename}`);
  }
  return { dirPath, filePath };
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
  if (
    !header ||
    typeof header !== "object" ||
    Array.isArray(header) ||
    (header as Record<string, unknown>).type !== "header" ||
    (header as Record<string, unknown>).schema !== STORE_SCHEMA ||
    (header as Record<string, unknown>).provenance !== "synthetic-fixture" ||
    (header as Record<string, unknown>).datasetRevision !== DATASET_REVISION
  ) {
    throw new Error("Corrupt historian store: unsupported header or dataset revision");
  }

  const arrivals: StoredScenarioArrival[] = [];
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
      row.type !== "arrival" ||
      typeof row.scenario !== "string" ||
      !scenarioById.has(row.scenario as HistorianScenarioId) ||
      typeof row.pointId !== "string" ||
      !mappingByPoint.has(row.pointId) ||
      typeof row.receivedAt !== "number" ||
      !Number.isSafeInteger(row.receivedAt) ||
      !row.raw ||
      typeof row.raw !== "object" ||
      Array.isArray(row.raw)
    ) {
      throw new Error(`Corrupt historian store: invalid arrival payload at line ${i + 1}`);
    }
    arrivals.push({
      scenario: row.scenario as HistorianScenarioId,
      pointId: row.pointId,
      receivedAt: row.receivedAt,
      raw: row.raw as Record<string, unknown>,
    });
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

function serializePathOp<T>(filePath: string, task: () => Promise<T>): Promise<T> {
  const prev = storeLocks.get(filePath) ?? Promise.resolve();
  const next = prev.then(task);
  const tail = next.then(
    () => undefined,
    () => undefined,
  );
  const settled = tail.then(() => {
    if (storeLocks.get(filePath) === settled) storeLocks.delete(filePath);
  });
  storeLocks.set(filePath, settled);
  return next;
}

export async function openHistorianStore(options: OpenStoreOptions = {}): Promise<HistorianStore> {
  const { dirPath, filePath } = ensureDisposablePath(
    options.dir ?? DEFAULT_DIR,
    options.filename ?? DEFAULT_FILE,
  );
  return serializePathOp(filePath, async () => {
    await mkdir(dirPath, { recursive: true });

    let exists = false;
    if (!options.rebuild) {
      try {
        await access(filePath);
        exists = true;
      } catch {
        exists = false;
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

    const rawText = await readFile(filePath, "utf8");
    const arrivals = parseStoreContent(rawText);
    const sha256 = createHash("sha256").update(rawText, "utf8").digest("hex");

    return {
      filePath,
      sha256,
      recordCount: arrivals.length,
      catalog: () => historianCatalog("local-ndjson"),
      readPoint: (scenario, pointId, atMs) => readArrivalsAt(arrivals, scenario, pointId, atMs),
    };
  });
}
