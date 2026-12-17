export type Line = {
  id: string;
  asset: string;
  description: string;
  cents: number;
  year: number;
  kind: "OPEX" | "CAPEX";
};
import { assets } from "./assets.ts";
export function totals(rows: Line[], year: number) {
  const sum = { OPEX: 0, CAPEX: 0 };
  if (!Array.isArray(rows) || !Number.isInteger(year)) return sum;
  for (const row of rows) {
    if (
      !row ||
      typeof row !== "object" ||
      row.year !== year ||
      (row.kind !== "OPEX" && row.kind !== "CAPEX") ||
      typeof row.cents !== "number" ||
      !Number.isSafeInteger(row.cents) ||
      row.cents <= 0
    ) {
      continue;
    }
    sum[row.kind] += row.cents;
  }
  return sum;
}
const LINE_KEYS = new Set(["id", "asset", "description", "cents", "year", "kind"]);
const EXPORT_KEYS = new Set(["currency", "unit", "status", "rows"]);

function hasControlChar(s: string): boolean {
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

export function isValidDraftDescription(s: unknown): s is string {
  return typeof s === "string" && s.trim().length > 0 && s.length <= 96 && !hasControlChar(s);
}

export function validated(value: unknown): Line[] {
  const ids = new Set<string>();
  if (!Array.isArray(value) || value.length > 10000) throw Error("Invalid plan size");
  for (const r of value) {
    const keys = r && typeof r === "object" && !Array.isArray(r) ? Object.keys(r) : null;
    if (
      !keys ||
      keys.length !== LINE_KEYS.size ||
      !keys.every((k) => LINE_KEYS.has(k)) ||
      typeof r.id !== "string" ||
      !r.id.trim() ||
      r.id.length > 64 ||
      hasControlChar(r.id) ||
      ids.has(r.id) ||
      !isValidDraftDescription(r.description) ||
      !Number.isInteger(r.year) ||
      r.year < 2000 ||
      r.year > 2100 ||
      !["CAPEX", "OPEX"].includes(r.kind) ||
      !Number.isSafeInteger(r.cents) ||
      r.cents <= 0 ||
      r.cents > 99999999999 ||
      !assets.some((a) => a.id === r.asset)
    )
      throw Error("Invalid plan entry");
    ids.add(r.id);
  }
  return value;
}
export function parseAmount(input: string): number | null {
  if (typeof input !== "string") return null;
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const value = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return value > 0 ? value : null;
}

export type CostExport = Readonly<{
  currency: "SGD";
  unit: "cents";
  status: "draft";
  rows: Line[];
}>;

export function clampPlanYear(year: number): number {
  if (!Number.isFinite(year)) return 2026;
  return Math.min(2100, Math.max(2000, Math.trunc(year)));
}

export function assetLevelFor(assetId: string): number | null {
  const found = assets.find((a) => a.id === assetId);
  return found ? found.level : null;
}

export function buildCostExport(rows: Line[]): CostExport {
  return {
    currency: "SGD",
    unit: "cents",
    status: "draft",
    rows: validated(rows),
  };
}

export function validateCostExport(pack: CostExport): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!pack || typeof pack !== "object" || Array.isArray(pack)) {
    return { valid: false, errors: ["Cost export payload must be an object"] };
  }
  const keys = Object.keys(pack);
  if (keys.length !== EXPORT_KEYS.size || !keys.every((k) => EXPORT_KEYS.has(k))) {
    errors.push("Cost export payload contains unexpected or missing top-level keys");
  }
  if (pack.currency !== "SGD") errors.push(`Unexpected currency "${String(pack.currency)}"`);
  if (pack.unit !== "cents") errors.push(`Unexpected unit "${String(pack.unit)}"`);
  if (pack.status !== "draft") errors.push(`Cost export status must remain "draft"`);
  try {
    validated(pack.rows);
  } catch (err) {
    errors.push(err instanceof Error ? err.message : "Invalid cost rows");
  }
  return { valid: errors.length === 0, errors };
}
