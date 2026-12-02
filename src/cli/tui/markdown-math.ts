import katex from "katex";

const symbols: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", theta: "θ",
  lambda: "λ", mu: "μ", pi: "π", rho: "ρ", sigma: "σ", phi: "φ", omega: "ω",
  Delta: "Δ", Sigma: "Σ", Omega: "Ω", sum: "∑", prod: "∏", int: "∫",
  infty: "∞", times: "×", cdot: "·", pm: "±", le: "≤", leq: "≤", ge: "≥",
  geq: "≥", neq: "≠", approx: "≈", to: "→", rightarrow: "→", in: "∈",
};
const superscript = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ";
const subscript = "₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₙ";

export function renderInlineMath(text: string) {
  return text.replace(/\x60+[^]*?\x60+|\\\$|\\\((.+?)\\\)|(?<!\$)\$(?!\$|\s)([^$\r\n]+?)(?<!\s)\$(?![$\d])/g,
    (raw, parens: string | undefined, dollars: string | undefined) => {
      const source = parens ?? dollars;
      return source === undefined ? raw : renderFormula(source) ?? raw;
    });
}

export function renderFormula(source: string): string | null {
  if (!source.trim() || source.length > 2000) return null;
  try {
    katex.renderToString(source, { output: "mathml", throwOnError: true, trust: false, maxExpand: 100 });
  } catch {
    return null;
  }
  let unsupported = false;
  const text = source.trim()
    .replace(/\\(?:left|right|displaystyle)\b/g, "")
    .replace(/\\(?:frac|dfrac|tfrac)\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, "($1)/($2)")
    .replace(/\\sqrt\s*\{([^{}]+)\}/g, "√($1)")
    .replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^{}]+)\}/g, "$1")
    .replace(/\\([A-Za-z]+)\b[ \t]?/g, (raw, command: string) => {
      if (symbols[command]) return symbols[command];
      unsupported = true;
      return raw;
    })
    .replace(/([_^])(?:\{([^{}]+)\}|([A-Za-z0-9]))/g, (_raw, operator: string, group?: string, single?: string) => {
      const script = group ?? single ?? "";
      const alphabet = "0123456789+-=()n";
      const chars = operator === "^" ? superscript : subscript;
      const offsets = Array.from(script, (char) => alphabet.indexOf(char));
      return offsets.some((offset) => offset < 0) ? operator + "(" + script + ")" : offsets.map((offset) => chars[offset]).join("");
    });
  return unsupported || /[\\{}]/.test(text) ? null : text;
}

export function renderMathRows(text: string): string[] {
  return text.replace(/^\s*\$\$([\s\S]+?)\$\$\s*$|^\s*\\\[([\s\S]+?)\\\]\s*$/gm, (raw, dollars, brackets) =>
    renderFormula(dollars ?? brackets) ?? raw).split(/\r?\n/).map(renderInlineMath);
}
