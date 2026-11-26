/**
 * Prints the structure of the FCDB workbook: sheets, header rows, sample rows,
 * and how values look. Used to design scripts/import-fcdb.ts.
 *
 *   npx tsx scripts/inspect-fcdb.ts [path-to-xlsx]
 */
import ExcelJS from 'exceljs';

const file = process.argv[2] ?? 'data/FCDB_6.1_Dataset.xlsx';

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
    if ('result' in v) return String(v.result);
    if ('text' in v) return String(v.text);
    if (v instanceof Date) return v.toISOString();
    return JSON.stringify(v);
  }
  return String(v);
}

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(file);

for (const ws of wb.worksheets) {
  console.log(`\n=== Sheet "${ws.name}": ${ws.rowCount} rows x ${ws.columnCount} cols`);
  const max = ws.name === 'Readme' ? 30 : 6;
  for (let r = 1; r <= Math.min(max, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const cells: string[] = [];
    for (let c = 1; c <= Math.min(ws.columnCount, 40); c++) {
      const t = cellText(row.getCell(c).value).replace(/\s+/g, ' ').slice(0, 40);
      cells.push(t);
    }
    console.log(`  r${r}: ${cells.join(' | ')}`);
  }
}

// ---- Coverage of candidate columns in Data_Table (row 3 = ParameterID, row 4 = units header) ----
const dt = wb.getWorksheet('Data_Table');
if (dt) {
  const ids = new Map<string, number>(); // ParameterID -> column
  const names = new Map<number, string>();
  dt.getRow(4).eachCell((cell, col) => {
    if (col > 3) ids.set(cellText(cell.value), col);
  });
  dt.getRow(1).eachCell((cell, col) => names.set(col, cellText(cell.value)));
  const units = new Map<number, string>();
  dt.getRow(3).eachCell((cell, col) => units.set(col, cellText(cell.value)));

  const wanted = process.env['FCDB_PARAMS']?.split(',') ?? [];
  const foods: number[] = [];
  for (let r = 5; r <= dt.rowCount; r++) {
    if (cellText(dt.getRow(r).getCell(3).value) !== '') foods.push(r);
  }
  console.log(`\n=== Coverage over ${foods.length} foods`);
  const nonNumeric = new Set<string>();
  for (const pid of wanted) {
    const col = ids.get(pid);
    if (!col) {
      console.log(`  ${pid}: not found`);
      continue;
    }
    let missing = 0;
    let min = Infinity;
    let max = -Infinity;
    for (const r of foods) {
      const raw = dt.getRow(r).getCell(col).value;
      const t = cellText(raw).trim();
      if (t === '') {
        missing++;
        continue;
      }
      const n = Number(t);
      if (Number.isNaN(n)) {
        nonNumeric.add(t);
        missing++;
        continue;
      }
      min = Math.min(min, n);
      max = Math.max(max, n);
    }
    console.log(
      `  ${pid.padEnd(4)} ${names.get(col)?.padEnd(38)} ${units.get(col)?.padEnd(11)} missing ${String(missing).padStart(4)}  range ${min.toFixed(2)}–${max.toFixed(2)}`,
    );
  }
  if (nonNumeric.size) console.log('  non-numeric values seen:', [...nonNumeric].slice(0, 10));
  const sugar = [...names]
    .filter(([, n]) => /sukker|natrium|salt/i.test(n))
    .map(([c, n]) => `${cellText(dt.getRow(4).getCell(c).value)}=${n}`);
  console.log('  sugar/sodium/salt columns:', sugar.join('; '));
  const dkNames = foods.map((r) => cellText(dt.getRow(r).getCell(1).value));
  console.log(
    `  empty Danish names: ${dkNames.filter((n) => !n).length}, duplicate Danish names: ${dkNames.length - new Set(dkNames).size}`,
  );
  console.log(
    '  sample names:',
    dkNames
      .filter((n) => /rugbrød|leverpostej|skyr|mælk/i.test(n))
      .slice(0, 14)
      .join(' · '),
  );
}
