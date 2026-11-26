/**
 * Minimal reader for our hand-written data files (data/*.csv). Semicolon-separated because
 * FCDB names contain commas. Lines starting with # and blank lines are ignored.
 * The first non-comment line is the header.
 */
export function parseSemicolonCsv(text: string): Record<string, string>[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('#'));
  const [headerLine, ...rows] = lines;
  if (!headerLine) return [];
  const header = headerLine.split(';').map((h) => h.trim());
  return rows.map((line, i) => {
    const cells = line.split(';').map((c) => c.trim());
    if (cells.length !== header.length) {
      throw new Error(
        `Line ${i + 2}: expected ${header.length} fields, got ${cells.length}: "${line}"`,
      );
    }
    return Object.fromEntries(header.map((h, j) => [h, cells[j] ?? '']));
  });
}
