/** Plain-code calculator: sums, percentages, averages and unit conversion. Returns null when the text isn't a sum. */

const UNITS: Record<string, [group: string, factor: number]> = {
  mm: ['len', 0.001], cm: ['len', 0.01], m: ['len', 1], km: ['len', 1000],
  in: ['len', 0.0254], ft: ['len', 0.3048], yd: ['len', 0.9144], mi: ['len', 1609.344],
  mg: ['mass', 1e-6], g: ['mass', 0.001], kg: ['mass', 1], oz: ['mass', 0.028349523125], lb: ['mass', 0.45359237],
  ml: ['vol', 0.001], l: ['vol', 1], gal: ['vol', 3.785411784],
  sqft: ['area', 0.09290304], sqm: ['area', 1], acre: ['area', 4046.8564224], hectare: ['area', 10000],
  kb: ['data', 1e3], mb: ['data', 1e6], gb: ['data', 1e9], tb: ['data', 1e12],
  sec: ['time', 1], min: ['time', 60], hr: ['time', 3600], day: ['time', 86400], week: ['time', 604800],
  c: ['temp', 1], f: ['temp', 1],
};
const ALIAS: Record<string, string> = {
  meter: 'm', metre: 'm', kilometer: 'km', kilometre: 'km', centimeter: 'cm', centimetre: 'cm', millimeter: 'mm', millimetre: 'mm',
  inch: 'in', inches: 'in', foot: 'ft', feet: 'ft', yard: 'yd', mile: 'mi',
  gram: 'g', kilogram: 'kg', kilo: 'kg', kgs: 'kg', ounce: 'oz', pound: 'lb', lbs: 'lb',
  litre: 'l', liter: 'l', gallon: 'gal', second: 'sec', minute: 'min', hour: 'hr', celsius: 'c', fahrenheit: 'f',
};
function unit(raw: string): string | null {
  const u = raw.toLowerCase().replace('°', '');
  for (const c of [u, u.replace(/s$/, '')]) {
    if (ALIAS[c]) return ALIAS[c];
    if (Object.hasOwn(UNITS, c)) return c;
  }
  return null;
}

export const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: Math.abs(n) < 1 ? 6 : 4 });

/** Numbers in free text, understanding 1,20,000 and 120,000. */
export function numbersIn(text: string): number[] {
  return (text.match(/(?<![\w.])-?\d[\d,]*(?:\.\d+)?/g) ?? []).map((s) => Number(s.replace(/,/g, ''))).filter(Number.isFinite);
}

function parseSum(src: string): number | null {
  const tokens = src.match(/\d+(?:\.\d+)?|\.\d+|[-+*/^()%]/g) ?? [];
  if (tokens.join('') !== src.replace(/\s+/g, '')) return null;
  // Two numbers side by side ("12 34") is not a sum.
  if (/[\d.]\s+[\d.]/.test(src)) return null;
  let i = 0;
  type V = { n: number; pct: boolean };
  const bad = () => { throw new Error('syntax'); };
  const val = (v: V) => (v.pct ? v.n / 100 : v.n);
  const add = (): V => {
    let a = mul();
    while (tokens[i] === '+' || tokens[i] === '-') {
      const sign = tokens[i++] === '+' ? 1 : -1;
      const b = mul();
      // 4500 + 18% means 18% of the 4500
      const rhs = b.pct && !a.pct ? (a.n * b.n) / 100 : val(b);
      a = { n: val(a) + sign * rhs, pct: false };
    }
    return a;
  };
  const mul = (): V => {
    let a = unary();
    while (tokens[i] === '*' || tokens[i] === '/') {
      const op = tokens[i++];
      const b = unary();
      a = { n: op === '*' ? val(a) * val(b) : val(a) / val(b), pct: false };
    }
    return a;
  };
  const unary = (): V => {
    if (tokens[i] === '-') { i++; const v = unary(); return { ...v, n: -v.n }; }
    if (tokens[i] === '+') { i++; return unary(); }
    return pow();
  };
  const pow = (): V => {
    const a = atom();
    if (tokens[i] === '^') { i++; return { n: val(a) ** val(unary()), pct: false }; }
    return a;
  };
  const atom = (): V => {
    const t = tokens[i++];
    let v: V;
    if (t === '(') { v = add(); if (tokens[i++] !== ')') bad(); }
    else if (t !== undefined && /[\d.]/.test(t)) v = { n: Number(t), pct: false };
    else return bad() as never;
    if (tokens[i] === '%') { i++; v = { n: val(v), pct: true }; }
    return v;
  };
  try {
    const r = val(add());
    return i === tokens.length && Number.isFinite(r) ? r : null;
  } catch { return null; }
}

export type Answer = { text: string; note?: string };

export function calculate(input: string): Answer | null {
  const s = input.trim().toLowerCase().replace(/=\s*$/, '').replace(/[₹$€£]/g, '')
    .replace(/(\d),(?=\d)/g, '$1').replace(/(\d),(?=\d)/g, '$1');

  let m = s.match(/^(?:what is |what's )?([\d.]+)\s*(?:%|percent)\s*of\s*([\d.]+)$/);
  if (m) return { text: fmt((+m[1] * +m[2]) / 100) };

  m = s.match(/^([\d.]+)\s*(?:out of|\/)\s*([\d.]+)\s*(?:in|as|to)\s*(?:%|percent(?:age)?)$/);
  if (m && +m[2]) return { text: fmt((+m[1] / +m[2]) * 100) + '%' };

  m = s.match(/^([\d.]+)\s*cgpa(?:\s*(?:in|to|as)\s*(?:%|percent(?:age)?))?$/) ?? s.match(/^cgpa\s*([\d.]+)$/);
  if (m && +m[1] <= 10) return { text: fmt(+m[1] * 9.5) + '%', note: 'CGPA x 9.5. Some universities use a different formula.' };

  m = s.match(/^(avg|average|mean|sum|total)(?:\s+of)?[\s:]+(.+)$/);
  if (m) {
    // Commas were already removed between digits, so read the list from the original text.
    const list = input.replace(/^\D+/, '').split(/[\s,;+]+|and/).map(Number).filter((n) => Number.isFinite(n));
    if (list.length > 1) {
      const sum = list.reduce((a, b) => a + b, 0);
      return { text: fmt(/^(sum|total)/.test(m[1]) ? sum : sum / list.length), note: `${list.length} numbers` };
    }
  }

  m = s.match(/^(-?[\d.]+)\s*°?\s*([a-z]+)\s+(?:in|to|as)\s+°?([a-z]+)$/);
  if (m) {
    const a = unit(m[2]), b = unit(m[3]), n = +m[1];
    if (a && b && UNITS[a][0] === UNITS[b][0]) {
      if (a === b) return { text: `${fmt(n)} ${b}` };
      if (UNITS[a][0] === 'temp') return { text: a === 'c' ? `${fmt((n * 9) / 5 + 32)} °F` : `${fmt(((n - 32) * 5) / 9)} °C` };
      return { text: `${fmt((n * UNITS[a][1]) / UNITS[b][1])} ${b}` };
    }
  }

  const expr = s.replace(/[×]/g, '*').replace(/÷/g, '/').replace(/(\d)\s*x\s*(?=[\d(])/g, '$1*').replace(/\*\*/g, '^');
  if (!/\d/.test(expr) || !/[-+*/^%]/.test(expr.replace(/^-/, ''))) return null;
  const r = parseSum(expr);
  return r === null ? null : { text: fmt(r) };
}

/** "500 usd in inr" */
export function currencyQuery(input: string): { amount: number; from: string; to: string } | null {
  const m = input.trim().replace(/,/g, '').match(/^([\d.]+)\s*([a-z]{3}|\$|₹|€|£)\s+(?:in|to)\s+([a-z]{3}|\$|₹|€|£|rupees|dollars)$/i)
    ?? input.trim().replace(/,/g, '').replace(/^([$₹€£])\s*([\d.]+)/, '$2 $1').match(/^([\d.]+)\s*([a-z]{3}|\$|₹|€|£)\s+(?:in|to)\s+([a-z]{3}|\$|₹|€|£|rupees|dollars)$/i);
  if (!m) return null;
  const code = (c: string) => ({ $: 'USD', '₹': 'INR', '€': 'EUR', '£': 'GBP', rupees: 'INR', dollars: 'USD' } as Record<string, string>)[c.toLowerCase()] ?? c.toUpperCase();
  return { amount: +m[1], from: code(m[2]), to: code(m[3]) };
}
