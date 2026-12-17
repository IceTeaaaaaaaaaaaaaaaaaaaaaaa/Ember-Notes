// A tiny, safe formula language for balance tables: numbers, column names, + - * / % ^,
// parentheses and a few functions (round, floor, ceil, min, max, abs, sqrt, if).
// Column names are matched ignoring case, spaces and symbols: "Fire Rate" is firerate.

export const colKey = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
    } else if (/[\d.]/.test(c)) {
      const m = src.slice(i).match(/^\d*\.?\d+(e[+-]?\d+)?/i)!;
      if (!m) throw new Error(`Unexpected "${c}"`);
      out.push({ t: "num", v: Number(m[0]) });
      i += m[0].length;
    } else if (/[\p{L}_]/u.test(c)) {
      const m = src.slice(i).match(/^[\p{L}\p{N}_]+/u)!;
      out.push({ t: "id", v: m[0].toLowerCase() });
      i += m[0].length;
    } else if (c === "[") {
      // [Column Name] for names with spaces
      const end = src.indexOf("]", i);
      if (end < 0) throw new Error("Missing ]");
      out.push({ t: "id", v: colKey(src.slice(i + 1, end)) });
      i = end + 1;
    } else if ("+-*/%^(),<>=".includes(c)) {
      const two = src.slice(i, i + 2);
      if (["<=", ">=", "==", "!="].includes(two)) {
        out.push({ t: "op", v: two });
        i += 2;
      } else {
        out.push({ t: "op", v: c });
        i++;
      }
    } else throw new Error(`Unexpected "${c}"`);
  }
  return out;
}

const FNS: Record<string, (...a: number[]) => number> = {
  round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
  floor: Math.floor,
  ceil: Math.ceil,
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
  sqrt: Math.sqrt,
  if: (c, a, b) => (c ? a : b),
};

export function evaluate(src: string, vars: Record<string, number>): number {
  const toks = lex(src);
  let p = 0;
  const peek = () => toks[p];
  const eat = (v?: string) => {
    const t = toks[p++];
    if (!t || (v && (t.t !== "op" || t.v !== v))) throw new Error(v ? `Expected "${v}"` : "Formula ends too early");
    return t;
  };
  const cmp = (): number => {
    let l = add();
    while (peek()?.t === "op" && ["<", ">", "<=", ">=", "==", "!="].includes(peek()!.v as string)) {
      const op = eat().v;
      const r = add();
      l = op === "<" ? +(l < r) : op === ">" ? +(l > r) : op === "<=" ? +(l <= r) : op === ">=" ? +(l >= r) : op === "==" ? +(l === r) : +(l !== r);
    }
    return l;
  };
  const add = (): number => {
    let l = mul();
    while (peek()?.t === "op" && (peek()!.v === "+" || peek()!.v === "-")) l = eat().v === "+" ? l + mul() : l - mul();
    return l;
  };
  const mul = (): number => {
    let l = pow();
    while (peek()?.t === "op" && ["*", "/", "%"].includes(peek()!.v as string)) {
      const op = eat().v;
      const r = pow();
      l = op === "*" ? l * r : op === "/" ? l / r : l % r;
    }
    return l;
  };
  const pow = (): number => {
    const b = unary();
    if (peek()?.t === "op" && peek()!.v === "^") {
      eat();
      return b ** pow();
    }
    return b;
  };
  const unary = (): number => {
    if (peek()?.t === "op" && peek()!.v === "-") {
      eat();
      return -unary();
    }
    return atom();
  };
  const atom = (): number => {
    const t = eat();
    if (t.t === "num") return t.v;
    if (t.t === "op" && t.v === "(") {
      const v = cmp();
      eat(")");
      return v;
    }
    if (t.t === "id") {
      if (peek()?.t === "op" && peek()!.v === "(") {
        const fn = FNS[t.v];
        if (!fn) throw new Error(`Unknown function ${t.v}`);
        eat("(");
        const args: number[] = [];
        if (!(peek()?.t === "op" && peek()!.v === ")")) {
          args.push(cmp());
          while (peek()?.t === "op" && peek()!.v === ",") (eat(), args.push(cmp()));
        }
        eat(")");
        return fn(...args);
      }
      const key = colKey(t.v);
      if (!(key in vars)) throw new Error(`No column "${t.v}"`);
      return vars[key];
    }
    throw new Error(`Unexpected "${t.v}"`);
  };
  const v = cmp();
  if (p < toks.length) throw new Error(`Unexpected "${toks[p].v}"`);
  return v;
}

export interface CalcColumn {
  name: string;
  formula?: string;
}
export interface CalcData {
  columns: CalcColumn[];
  rows: string[][];
}

export const num = (s: string | undefined) => {
  if (s === undefined || s.trim() === "") return NaN;
  return Number(s.replace(/,/g, "").replace(/%$/, ""));
};

/** Every cell's displayed value: typed values, or formula results. */
export function computeTable(d: CalcData): { values: (string | number)[][]; errors: (string | null)[][] } {
  const values: (string | number)[][] = [];
  const errors: (string | null)[][] = [];
  for (const row of d.rows) {
    const vars: Record<string, number> = {};
    const vals: (string | number)[] = [];
    const errs: (string | null)[] = [];
    d.columns.forEach((c, i) => {
      if (!c.formula) {
        const raw = row[i] ?? "";
        const n = num(raw);
        vals.push(isNaN(n) ? raw : n);
        errs.push(null);
        if (!isNaN(n)) vars[colKey(c.name)] = n;
        return;
      }
      try {
        const v = evaluate(c.formula, vars);
        vals.push(Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : v);
        vars[colKey(c.name)] = v;
        errs.push(null);
      } catch (e) {
        vals.push("");
        errs.push(e instanceof Error ? e.message : String(e));
      }
    });
    values.push(vals);
    errors.push(errs);
  }
  return { values, errors };
}

const luauKey = (name: string) => {
  const id = name
    .replace(/[^\p{L}\p{N}]+(.)?/gu, (_m, c: string | undefined) => (c ? c.toUpperCase() : ""))
    .replace(/^\d/, "_$&");
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(id) ? id : `["${name.replace(/"/g, '\\"')}"]`;
};
const luauVal = (v: string | number) => (typeof v === "number" ? (Number.isFinite(v) ? String(v) : "0") : `"${String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`);

/** A ModuleScript body: rows keyed by the first column. */
export function toLuau(d: CalcData, name = "Data"): string {
  const { values } = computeTable(d);
  const lines = [`-- ${name} (exported from Ember)`, "return {"];
  for (const row of values) {
    const key = String(row[0] ?? "").trim();
    if (!key) continue;
    const fields = d.columns
      .slice(1)
      .map((c, i) => `${luauKey(c.name)} = ${luauVal(row[i + 1] ?? "")}`)
      .join(", ");
    lines.push(`\t[${luauVal(key)}] = { ${fields} },`);
  }
  lines.push("}");
  return lines.join("\n");
}

export function toMarkdownTable(d: CalcData): string {
  const { values } = computeTable(d);
  const esc = (v: string | number) => String(v).replace(/\|/g, "\\|").replace(/\n/g, " ");
  const head = `| ${d.columns.map((c) => esc(c.formula ? `${c.name} (= ${c.formula})` : c.name)).join(" | ")} |`;
  const sep = `| ${d.columns.map(() => "---").join(" | ")} |`;
  return [head, sep, ...values.map((r) => `| ${r.map(esc).join(" | ")} |`)].join("\n");
}
