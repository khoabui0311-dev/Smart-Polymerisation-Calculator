import { strToU8, zipSync } from 'fflate';
import type { ActualRecord, Formulation } from '../engine/types';
import { calculate, describeConstraint, type CalculationResult } from '../engine';
import { BASIS_LABEL } from '../engine/solver';
import { actualMasses, formulationWithActualStocks, removedMaterials, targetsNotFrozen, type SeriesMember } from '../engine/series';
import { analyzeMasses } from '../engine';
import { formatSig, fromBase } from '../engine/units';

export type Cell = string | number | null | undefined;
export type Rows = Cell[][];

const ROLE_LABEL: Record<string, string> = {
  reactive: 'Reactive',
  catalyst: 'Catalyst',
  initiator: 'Initiator',
  control_agent: 'Control agent',
  polymer: 'Polymer (non-reactive)',
  filler: 'Filler',
  additive: 'Additive',
  solvent: 'Solvent',
};
export const roleLabel = (r: string) => ROLE_LABEL[r] ?? r;

export function formulationRows(f: Formulation, res: CalculationResult, decimals = 4): Rows {
  const ev = res.evaluation;
  const rows: Rows = [
    ['Component', 'Role', 'Molar mass (g/mol)', 'Stock / solids', 'Mass (g)', 'Volume (mL)', 'Moles (mmol)', 'Equivalents (meq)', 'wt% of total', 'Active mass (g)', 'Lot', 'Specification'],
  ];
  f.lines.forEach((l, j) => {
    const a = ev?.lines[j];
    const lc = res.solve.coefficients[j];
    const eqs = a ? Object.values(a.eq).map((e) => (e.A ?? 0) + (e.B ?? 0) + (e.poly ?? 0) + (e.cta ?? 0)) : [];
    const eqTot = eqs.reduce((s, x) => s + x, 0);
    const spec = f.constraints.filter((c) => c.ownerLineId === l.id).map((c) => describeConstraint(c, f)).join('; ');
    const stock = l.stock
      ? `${l.stock.value} ${l.stock.basis === 'wt_percent' ? 'wt%' : l.stock.basis === 'g_per_L' ? 'g/L' : 'mol/L'}${l.stock.solventName ? ' in ' + l.stock.solventName : ''}`
      : l.chemical.solidsContent !== undefined && l.chemical.solidsContent < 100
        ? `${l.chemical.solidsContent} % solids`
        : '';
    rows.push([
      l.chemical.abbreviation ? `${l.chemical.name} (${l.chemical.abbreviation})` : l.chemical.name,
      roleLabel(l.role)+(l.processingFate==='retained_liquid'?' — retained liquid':l.processingFate==='removed'?' — removed':''),
      lc?.molarMass !== undefined ? +lc.molarMass.toFixed(3) : '',
      stock,
      a ? +a.mass.toFixed(decimals) : '',
      a?.volume !== undefined ? +a.volume.toFixed(decimals) : '',
      a?.moles !== undefined ? +(a.moles * 1000).toPrecision(6) : '',
      a && eqTot > 0 ? +(eqTot * 1000).toPrecision(6) : '',
      a ? +a.wtPercentTotal.toFixed(3) : '',
      a ? +a.activeMass.toFixed(decimals) : '',
      l.chemical.lot ?? '',
      spec,
    ]);
  });
  if (ev) {
    rows.push([]);
    rows.push(['Total formulation mass (g)', '', '', '', +ev.totals.total.toFixed(decimals)]);
    rows.push(['Reactive mass (g)', '', '', '', +ev.totals.reactive.toFixed(decimals)]);
    rows.push([ev.totals.retainedLiquid>0||f.reactions.some(r=>ev.models[r.id]?.byproduct)?'Nonvolatile precursor mass (g)':'Dry solids mass (g)', '', '', '', +ev.totals.solids.toFixed(decimals)]);
    rows.push(['Solvent / volatile mass (g)', '', '', '', +ev.totals.solvent.toFixed(decimals)]);
    if(ev.totals.removedNonvolatile>0)rows.push(['Nonvolatile material removed (g)','','','',+ev.totals.removedNonvolatile.toFixed(decimals)]);
    if(ev.totals.retainedLiquid>0)rows.push(['Designated retained liquid (g)','','','',+ev.totals.retainedLiquid.toFixed(decimals)]);
    if(ev.totals.retainedLiquid>0||ev.totals.removedNonvolatile>0||f.reactions.some(r=>ev.models[r.id]?.byproduct))rows.push(['Theoretical final material mass (g)','','','',Number.isFinite(ev.totals.retained)?+ev.totals.retained.toFixed(decimals):'Unknown — state byproduct extent']);
  }
  return rows;
}

export function seriesRows(members: SeriesMember[], variable: string, decimals = 4): Rows {
  if (!members.length) return [];
  const f0 = members[0].formulation;
  const header: Cell[] = ['Formulation', 'Sample ID', variable, 'Status'];
  f0.lines.forEach((l) => header.push(`${l.chemical.abbreviation || l.chemical.name} (g)`));
  header.push('Total (g)');
  const ratioNames = f0.reactions.map((r) => r.name);
  ratioNames.forEach((n) => header.push(`Ratio (${n})`));
  header.push(`Ideal gel conversion of limiting group (${ratioNames[0] ?? '—'})`);
  const rows: Rows = [header];
  for (const m of members) {
    const ev = m.result.evaluation;
    const row: Cell[] = [m.formulation.name, m.formulation.sampleId ?? '', m.value, m.result.solve.status];
    m.formulation.lines.forEach((_, j) => row.push(ev ? +ev.lines[j].mass.toFixed(decimals) : ''));
    row.push(ev ? +ev.totals.total.toFixed(decimals) : '');
    m.formulation.reactions.forEach((r) => {
      const ratio = ev?.reactions[r.id]?.ratio;
      row.push(ratio !== undefined ? +ratio.toPrecision(6) : '');
    });
    const ra = m.result.reactions?.[0];
    const lim = ev?.reactions[m.formulation.reactions[0]?.id]?.limiting;
    const pc = ra?.sections.flatMap((s) => s.items).find((i) => i.key === (lim === 'B' ? 'pBc' : 'pAc'));
    row.push(pc?.value !== undefined ? +pc.value.toPrecision(5) : 'not reached / n.a.');
    rows.push(row);
  }
  return rows;
}

export function toCSV(rows: Rows): string {
  const esc = (v: Cell) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
}

// --- Minimal XLSX writer (Office Open XML SpreadsheetML) ---------------------------------
const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

function colName(i: number): string {
  let s = '';
  i++;
  while (i > 0) {
    const m = (i - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
}

function sheetXml(rows: Rows): string {
  const body = rows
    .map((r, ri) => {
      const cells = r
        .map((v, ci) => {
          if (v === null || v === undefined || v === '') return '';
          const ref = `${colName(ci)}${ri + 1}`;
          const style = ri === 0 ? ' s="1"' : '';
          if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${style}><v>${v}</v></c>`;
          return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xmlEsc(String(v))}</t></is></c>`;
        })
        .join('');
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

export function toXLSX(sheets: { name: string; rows: Rows }[]): Uint8Array {
  const safe = sheets.map((s, i) => ({ ...s, name: (s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || `Sheet${i + 1}`) }));
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${safe
        .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
        .join('')}</Types>`,
    ),
    '_rels/.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${safe
        .map((s, i) => `<sheet name="${xmlEsc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join('')}</sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${safe
        .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
        .join('')}<Relationship Id="rId${safe.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    'xl/styles.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`,
    ),
  };
  safe.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s.rows))));
  return zipSync(files, { level: 6 });
}

// --- JSON ---------------------------------------------------------------------------------
export function formulationJSON(f: Formulation): string {
  const res = calculate(f);
  return JSON.stringify(
    {
      kind: 'polylab-formulation',
      app: 'PolyLab AI',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      formulation: f,
      computed: res.evaluation ? { status: res.solve.status, massesGram: res.solve.masses } : { status: res.solve.status },
    },
    null,
    2,
  );
}

// --- Printable laboratory recipe ------------------------------------------------------------
const h = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export function recipeHTML(f: Formulation, res: CalculationResult, opts: { actual?: ActualRecord; removed?: ReturnType<typeof removedMaterials>; decimals?: number } = {}): string {
  const d = opts.decimals ?? 4;
  const ev = res.evaluation;
  const act = opts.actual && res.solve.masses ? actualMasses(f, opts.actual, res.solve.masses) : undefined;
  const actRes = act && act.missing.length === 0 ? analyzeMasses(formulationWithActualStocks(f, opts.actual!), act.masses) : undefined;
  const rows = f.lines
    .map((l, j) => {
      const a = ev?.lines[j];
      const vol = a?.volume !== undefined ? (a.volume < 1 ? `${formatSig(fromBase(a.volume, 'µL'), 4)} µL` : `${a.volume.toFixed(3)} mL`) : '—';
      const stock = l.stock ? `${l.stock.value} ${l.stock.basis === 'wt_percent' ? 'wt%' : l.stock.basis === 'g_per_L' ? 'g/L' : 'mol/L'}${l.stock.solventName ? ' in ' + h(l.stock.solventName) : ''}` : '';
      const actual = act?.deviations[j];
      const used = opts.actual?.entries.find((e) => e.lineId === l.id);
      const lot = [used?.lot, used?.bottle].filter(Boolean).join(', ');
      return `<tr><td>${j + 1}</td><td><b>${h(l.chemical.name)}</b>${l.chemical.abbreviation ? ` (${h(l.chemical.abbreviation)})` : ''}${l.chemical.lot ? `<br><small>${act ? 'Planned lot' : 'Lot'} ${h(l.chemical.lot)}</small>` : ''}${act ? `<br><small>Lot used: ${lot ? h(lot) : 'not recorded'}</small>` : ''}${stock ? `<br><small>Stock: ${stock}</small>` : ''}</td><td>${h(roleLabel(l.role))}${l.processingFate==='retained_liquid'?' — retained liquid':l.processingFate==='removed'?' — removed':''}</td><td class="n">${a ? a.mass.toFixed(d) : '—'}</td><td class="n">${vol}</td><td class="n">${a?.moles !== undefined ? formatSig(a.moles * 1000, 5) : '—'}</td><td class="n">${a ? a.wtPercentTotal.toFixed(2) : '—'}</td>${
        act ? `<td class="n">${actual?.actual !== undefined ? actual.actual.toFixed(d) : '—'}</td><td class="n">${actual?.rel !== undefined ? (Number.isFinite(actual.rel * 100) ? (actual.rel * 100).toFixed(2) + ' %' : 'too large') : '—'}</td>` : ''
      }<td class="chk">☐</td></tr>`;
    })
    .join('');
  const removed =
    (opts.removed?.length
      ? `<h2>Also weighed, no longer in the recipe</h2><ul>${opts.removed.map((e) => `<li>${e.name ? h(e.name) : 'Material not named in this record'}: ${e.mass !== undefined ? `${e.mass.toFixed(d)} g` : `${e.volume} mL`}${e.lot ? `, lot used ${h(e.lot)}` : ''}</li>`).join('')}</ul><p>Not included in the table above.</p>`
      : '') +
    (opts.actual && targetsNotFrozen(opts.actual) ? '<p><b>This record was finalized before recipes were kept with records. Targets and deviations are calculated from the recipe at the time of printing.</b></p>' : '');
  const constraints = f.constraints.map((c) => `<li>${h(describeConstraint(c, f))}</li>`).join('');
  const reactions = f.reactions
    .map((r) => {
      const t = ev?.reactions[r.id];
      const m = res.evaluation?.models[r.id];
      const actRatio = actRes?.evaluation.reactions[r.id]?.ratio;
      return `<li><b>${h(r.name)}</b> — ${h(m?.name ?? r.config.modelId)}${t?.ratio !== undefined ? `; ${h(t.ratioName)} = ${t.ratio.toFixed(4)}${actRatio !== undefined ? ` (actual ${actRatio.toFixed(4)})` : ''}` : ''}${r.conversion !== undefined ? `; stated conversion ${r.conversion}` : ''}</li>`;
    })
    .join('');
  const assumptions = new Set<string>();
  res.diagnostics.filter((x) => x.severity === 'info' && x.code === 'line-note').forEach((x) => assumptions.add(x.message));
  for (const r of f.reactions) {
    const m = res.evaluation?.models[r.id];
    m?.assumptions.forEach((a) => assumptions.add(a));
  }
  const bases = ev
    ? `<table class="kv"><tr><td>Total formulation mass</td><td>${ev.totals.total.toFixed(d)} g</td></tr><tr><td>Reactive component mass</td><td>${ev.totals.reactive.toFixed(d)} g</td></tr><tr><td>${ev.totals.retainedLiquid>0||f.reactions.some(r=>ev.models[r.id]?.byproduct)?'Nonvolatile precursor mass':'Dry solids mass'}</td><td>${ev.totals.solids.toFixed(d)} g</td></tr>${ev.totals.retainedLiquid>0?`<tr><td>Designated retained liquid</td><td>${ev.totals.retainedLiquid.toFixed(d)} g</td></tr>`:''}${ev.totals.retainedLiquid>0||ev.totals.removedNonvolatile>0||f.reactions.some(r=>ev.models[r.id]?.byproduct)?`<tr><td>Theoretical final material mass</td><td>${Number.isFinite(ev.totals.retained)?ev.totals.retained.toFixed(d)+' g':'Unknown — state byproduct extent'}</td></tr>`:''}<tr><td>Solvent / volatile mass</td><td>${ev.totals.solvent.toFixed(d)} g</td></tr>${ev.totals.removedNonvolatile>0?`<tr><td>Nonvolatile material removed</td><td>${ev.totals.removedNonvolatile.toFixed(d)} g</td></tr>`:''}<tr><td>Additive reference basis "${BASIS_LABEL.resin}"</td><td>${ev.totals.resin.toFixed(d)} g</td></tr></table>`
    : '<p><b>Formulation is not solved.</b></p>';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"><title>Recipe — ${h(f.name)}</title><style>
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111;margin:24px;font-size:12px}
h1{font-size:18px;margin:0}h2{font-size:13px;margin:18px 0 6px;border-bottom:1px solid #999;padding-bottom:2px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:4px 6px;vertical-align:top}th{background:#eee;text-align:left}
td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}td.chk{text-align:center;font-size:14px}
.kv{width:auto}.kv td{border:none;padding:1px 12px 1px 0}.meta{color:#444;margin-top:4px}small{color:#555}
ul{margin:4px 0 0 18px;padding:0}@media print{body{margin:10mm}button{display:none}}
</style></head><body>
<h1>${h(f.name)}</h1>
<div class="meta">Sample ID: <b>${h(opts.actual?.sampleId ?? f.sampleId ?? '—')}</b> · Revision ${f.revision} · Printed ${new Date().toLocaleString()}${opts.actual ? ` · Prepared ${h(opts.actual.date)}${opts.actual.operator ? ' by ' + h(opts.actual.operator) : ''}` : ''}</div>
${f.description ? `<p>${h(f.description)}</p>` : ''}
<h2>Components (target quantities${act ? ' and actual weighed amounts' : ''})</h2>
<table><thead><tr><th>#</th><th>Component</th><th>Role</th><th>Mass (g)</th><th>Volume</th><th>mmol</th><th>wt%</th>${act ? '<th>Actual (g)</th><th>Deviation</th>' : ''}<th>✓</th></tr></thead><tbody>${rows}</tbody></table>
${removed}<h2>Calculation bases</h2>${bases}
<h2>Reaction systems and ratios</h2><ul>${reactions || '<li>No reaction model (mass-based)</li>'}</ul>
<h2>Design constraints</h2><ul>${constraints || '<li>—</li>'}</ul>
<h2>Assumptions</h2><ul>${[...assumptions].map((a) => `<li>${h(a)}</li>`).join('') || '<li>—</li>'}</ul>
${opts.actual?.conditions ? `<h2>Preparation conditions</h2><p>${h(opts.actual.conditions)}</p>` : ''}
${opts.actual?.notes ? `<h2>Notes</h2><p>${h(opts.actual.notes)}</p>` : ''}
<p style="margin-top:18px;color:#555">Generated by KPA Formulation and Calculation. Masses are dispensed amounts (stock solutions: mass of solution). Volumes assume the stated densities.</p>
</body></html>`;
}
