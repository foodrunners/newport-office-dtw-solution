export const SECTIONS = [
  "building",
  "systems",
  "simulation",
  "site",
  "green",
  "cost",
  "review",
] as const;

export type AppSection = (typeof SECTIONS)[number];

export type ParsedHashRoute = Readonly<{
  section: AppSection;
  floor: number;
  sub: string | undefined;
  item: string | undefined;
  device: string | undefined;
  mode: string | undefined;
}>;

const SECTION_SET = new Set<string>(SECTIONS);
const PRESERVED_REVIEW_TABS = new Set(["assets", "historian", "travel", "investigation"]);

export function decodeHashSegment(segment: string | undefined): string | undefined {
  if (typeof segment !== "string") return undefined;
  if (!segment.includes("%")) return segment;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function parseHashRoute(hash: string): ParsedHashRoute {
  const safeHash = typeof hash === "string" ? hash : "";
  const trimmed = safeHash.startsWith("#") ? safeHash.slice(1) : safeHash;
  const parts = trimmed.length === 0 ? [] : trimmed.split("/").map(decodeHashSegment);
  const [route, sub, item, rawDevice, rawMode] = parts;
  const section: AppSection =
    route && SECTION_SET.has(route) ? (route as AppSection) : "building";
  const floor =
    section === "building" && sub && /^[1-9]\d?$/.test(sub) && Number(sub) <= 45
      ? Number(sub)
      : 0;
  // Support both clean #systems/<layer>/<zone>/3d and legacy #systems/<layer>/<zone>//3d routes.
  const systemsDirectCutaway = section === "systems" && rawDevice === "3d" && rawMode === undefined;
  const device = systemsDirectCutaway ? undefined : rawDevice;
  const mode = systemsDirectCutaway ? "3d" : rawMode;
  return { section, floor, sub, item, device, mode };
}

export function shouldPreserveScroll(oldHash: string, newHash: string): boolean {
  const from = parseHashRoute(oldHash);
  const to = parseHashRoute(newHash);
  if (from.section !== to.section) return false;
  if (to.section === "building" || to.section === "systems" || to.section === "green") {
    return true;
  }
  if (to.section === "site") {
    return Boolean(from.sub && from.sub === to.sub);
  }
  if (to.section === "review") {
    return Boolean(from.sub && from.sub === to.sub && PRESERVED_REVIEW_TABS.has(to.sub));
  }
  return false;
}
