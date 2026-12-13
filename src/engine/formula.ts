/**
 * Molar mass from a molecular formula using IUPAC conventional/abridged standard atomic
 * weights (CIAAW 2021, abridged to 5 significant figures where an interval is given).
 * Supports nested parentheses and hydrate dots, e.g. "C6H18N4", "Cu(OAc)2" is NOT supported
 * (abbreviations), "CuBr", "C2H4O2·H2O" and "(C2H4O)n" style without n.
 */
export const ATOMIC_WEIGHTS: Record<string, number> = {
  H: 1.008, He: 4.0026, Li: 6.94, Be: 9.0122, B: 10.81, C: 12.011, N: 14.007, O: 15.999, F: 18.998,
  Ne: 20.18, Na: 22.99, Mg: 24.305, Al: 26.982, Si: 28.085, P: 30.974, S: 32.06, Cl: 35.45, Ar: 39.95,
  K: 39.098, Ca: 40.078, Ti: 47.867, V: 50.942, Cr: 51.996, Mn: 54.938, Fe: 55.845, Co: 58.933,
  Ni: 58.693, Cu: 63.546, Zn: 65.38, Ga: 69.723, Ge: 72.63, As: 74.922, Se: 78.971, Br: 79.904,
  Rb: 85.468, Sr: 87.62, Zr: 91.224, Mo: 95.95, Ru: 101.07, Rh: 102.91, Pd: 106.42, Ag: 107.87,
  Cd: 112.41, In: 114.82, Sn: 118.71, Sb: 121.76, Te: 127.6, I: 126.9, Cs: 132.91, Ba: 137.33,
  La: 138.91, Ce: 140.12, Hf: 178.49, W: 183.84, Ir: 192.22, Pt: 195.08, Au: 196.97, Hg: 200.59,
  Pb: 207.2, Bi: 208.98,
};

export function parseFormula(formula: string): Record<string, number> {
  const s = formula.replace(/\s+/g, '');
  if (!s) throw new Error('Empty formula');
  const parts = s.split(/[·•.*]/);
  const total: Record<string, number> = {};
  for (const part of parts) {
    const m = /^(\d+)?(.*)$/.exec(part)!;
    const mult = m[1] ? parseInt(m[1], 10) : 1;
    const counts = parseGroup(m[2], { i: 0 });
    for (const [el, n] of Object.entries(counts)) total[el] = (total[el] ?? 0) + n * mult;
  }
  return total;
}

function parseGroup(s: string, pos: { i: number }): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (el: string, n: number) => (out[el] = (out[el] ?? 0) + n);
  while (pos.i < s.length) {
    const ch = s[pos.i];
    if (ch === '(' || ch === '[') {
      pos.i++;
      const inner = parseGroup(s, pos);
      const close = s[pos.i];
      if (close !== ')' && close !== ']') throw new Error(`Unbalanced parentheses in "${s}"`);
      pos.i++;
      const n = readNumber(s, pos) ?? 1;
      for (const [el, c] of Object.entries(inner)) add(el, c * n);
    } else if (ch === ')' || ch === ']') {
      return out;
    } else if (/[A-Z]/.test(ch)) {
      let el = ch;
      pos.i++;
      while (pos.i < s.length && /[a-z]/.test(s[pos.i])) el += s[pos.i++];
      if (!(el in ATOMIC_WEIGHTS)) throw new Error(`Unknown element "${el}"`);
      add(el, readNumber(s, pos) ?? 1);
    } else {
      throw new Error(`Unexpected character "${ch}" in formula`);
    }
  }
  return out;
}

function readNumber(s: string, pos: { i: number }): number | undefined {
  const m = /^\d+(\.\d+)?/.exec(s.slice(pos.i));
  if (!m) return undefined;
  pos.i += m[0].length;
  return parseFloat(m[0]);
}

export function molarMassFromFormula(formula: string): number {
  const counts = parseFormula(formula);
  return Object.entries(counts).reduce((s, [el, n]) => s + ATOMIC_WEIGHTS[el] * n, 0);
}

export function tryMolarMass(formula: string | undefined): number | undefined {
  if (!formula) return undefined;
  try {
    return molarMassFromFormula(formula);
  } catch {
    return undefined;
  }
}
