export type NoteTableColumn = Readonly<{ id: string; label: string }>;
export type NoteTableCell = Readonly<{ id: string; header: string; value: string }>;
export type NoteTableRow = Readonly<{
  id: string;
  label: string;
  cells: readonly NoteTableCell[];
}>;
export type NoteListItem = Readonly<{ id: string; text: string }>;

export type NoteBlock =
  | Readonly<{ kind: "h1"; id: string; text: string }>
  | Readonly<{ kind: "h2"; id: string; text: string }>
  | Readonly<{ kind: "h3"; id: string; text: string }>
  | Readonly<{ kind: "p"; id: string; text: string }>
  | Readonly<{ kind: "ol"; id: string; items: readonly NoteListItem[] }>
  | Readonly<{
      kind: "table";
      id: string;
      label: string;
      headers: readonly NoteTableColumn[];
      rows: readonly NoteTableRow[];
    }>;

function splitPipeRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  return trimmed.split("|").map((cell) => cell.trim());
}

function isSeparatorRow(cells: readonly string[]): boolean {
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

export function clampReplayAge(age: number): number {
  if (!Number.isFinite(age)) return 0;
  return Math.max(0, Math.min(120, Math.round(age)));
}

// Parse only plain prose headings, ordered lists and pipe tables from bundled study notes. No HTML injection.
export function parseNoteBlocks(text: string): readonly NoteBlock[] {
  if (typeof text !== "string") return [];
  const cleaned = text
    .replace(/\r\n?/g, "\n")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*|`/g, "")
    .trim();
  if (!cleaned) return [];
  const rawBlocks = cleaned.split(/\n{2,}/);
  const out: NoteBlock[] = [];
  let sectionTitle = "";
  let seq = 0;

  for (const block of rawBlocks) {
    seq += 1;
    if (block.startsWith("# ")) {
      sectionTitle = block.slice(2).trim();
      out.push({ kind: "h1", id: `b${seq}-h1`, text: sectionTitle });
      continue;
    }
    if (block.startsWith("## ")) {
      sectionTitle = block.slice(3).trim();
      out.push({ kind: "h2", id: `b${seq}-h2`, text: sectionTitle });
      continue;
    }
    if (block.startsWith("### ")) {
      sectionTitle = block.slice(4).trim();
      out.push({ kind: "h3", id: `b${seq}-h3`, text: sectionTitle });
      continue;
    }
    if (block.startsWith("|")) {
      const lines = block
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      if (lines.length >= 2) {
        const rawHeaders = splitPipeRow(lines[0]);
        const separator = splitPipeRow(lines[1]);
        if (rawHeaders.length > 0 && isSeparatorRow(separator)) {
          const headers: NoteTableColumn[] = rawHeaders.map((label, ci) => ({
            id: `b${seq}-h${ci}`,
            label,
          }));
          const rows: NoteTableRow[] = lines.slice(2).map((line, ri) => {
            const rawCells = splitPipeRow(line);
            const label = rawCells[0] ?? "";
            const cells: NoteTableCell[] = [];
            for (let ci = 1; ci < rawHeaders.length; ci += 1) {
              cells.push({
                id: `b${seq}-r${ri}-c${ci}`,
                header: rawHeaders[ci] ?? "",
                value: rawCells[ci] ?? "",
              });
            }
            return { id: `b${seq}-r${ri}`, label, cells };
          });
          out.push({
            kind: "table",
            id: `b${seq}-table`,
            label: sectionTitle || rawHeaders.join(" · "),
            headers,
            rows,
          });
          continue;
        }
      }
    }
    const listLines = block
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (listLines.length > 0 && listLines.every((line) => /^\d+\.\s+\S/.test(line))) {
      out.push({
        kind: "ol",
        id: `b${seq}-ol`,
        items: listLines.map((line, li) => ({
          id: `b${seq}-i${li}`,
          text: line.replace(/^\d+\.\s+/, ""),
        })),
      });
      continue;
    }
    out.push({ kind: "p", id: `b${seq}-p`, text: block });
  }
  return out;
}
