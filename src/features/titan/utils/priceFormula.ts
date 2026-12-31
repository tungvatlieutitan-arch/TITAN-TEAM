export interface PriceFormulaResult {
  value: number | null;
  isFormula: boolean;
  error: string | null;
}

export const FORMULA_CHAR_REGEX = /[=+\-*/()%×÷;A-Za-z]/;

export function hasFormulaSyntax(raw: string): boolean {
  return FORMULA_CHAR_REGEX.test(raw);
}

function formatSingleNumberToken(
  token: string,
  isDeleting = false
): string {
  if (!token) return token;

  // Handle trailing separator while actively typing:
  // always normalize a trailing '.' (e.g. numpad dot) to decimal ','
  if (token.endsWith('.') || token.endsWith(',')) {
    const base = token.slice(0, -1);
    if (!base) return ',';
    const baseFormatted = formatSingleNumberToken(base, false);
    if (baseFormatted.includes(',')) return baseFormatted;
    return `${baseFormatted},`;
  }

  const dotCount = (token.match(/\./g) || []).length;
  const commaCount = (token.match(/,/g) || []).length;

  let intPart = '';
  let decPart: string | null = null;

  if (dotCount > 0 && commaCount > 0) {
    if (token.lastIndexOf(',') > token.lastIndexOf('.')) {
      // Vietnamese format: 1.250,5
      const lastComma = token.lastIndexOf(',');
      intPart = token.slice(0, lastComma).replace(/\D/g, '');
      decPart = token.slice(lastComma + 1).replace(/\D/g, '');
    } else {
      // English format pasted: 1,250.5 -> normalize to 1.250,5
      const lastDot = token.lastIndexOf('.');
      intPart = token.slice(0, lastDot).replace(/\D/g, '');
      decPart = token.slice(lastDot + 1).replace(/\D/g, '');
    }
  } else if (dotCount === 0 && commaCount === 0) {
    intPart = token.replace(/\D/g, '');
  } else if (dotCount > 1) {
    // Multiple dots: check if last dot is a decimal separator (e.g. 285.000.6 or 1.250.000.65)
    const parts = token.split('.');
    const lastPart = parts[parts.length - 1] ?? '';
    const middleAreThousands = parts.slice(1, -1).every((p) => p.length === 3);
    if (!isDeleting && middleAreThousands && lastPart.length > 0 && lastPart.length < 3) {
      intPart = parts.slice(0, -1).join('').replace(/\D/g, '');
      decPart = lastPart.replace(/\D/g, '');
    } else {
      // Otherwise: Vietnamese thousands separators (e.g. 1.000.000)
      intPart = token.replace(/\D/g, '');
    }
  } else if (commaCount > 1) {
    // Multiple commas: strip all and format as integer with Vietnamese dots
    intPart = token.replace(/\D/g, '');
  } else if (commaCount === 1) {
    // Single comma is ALWAYS the Vietnamese decimal separator (e.g. 48,3 or 0,125)
    const [before = '', after = ''] = token.split(',');
    intPart = before.replace(/\D/g, '');
    decPart = after.replace(/\D/g, '');
  } else {
    // dotCount === 1, commaCount === 0
    const [before = '', after = ''] = token.split('.');
    if (/^0+$/.test(before)) {
      // Leading zero (e.g. 0.5, 0.125) is ALWAYS decimal -> 0,5 / 0,125
      intPart = '0';
      decPart = after.replace(/\D/g, '');
    } else if (isDeleting || after.length >= 3) {
      // Thousands grouping & continuing to type into a grouped integer (e.g. 1.000 -> 1.0000 -> 10.000)
      intPart = token.replace(/\D/g, '');
    } else {
      // Single dot with 1-2 fractional digits (e.g. 48.3, 1.08, 1250.5) -> decimal comma (48,3, 1,08, 1.250,5)
      intPart = before.replace(/\D/g, '');
      decPart = after.replace(/\D/g, '');
    }
  }

  intPart = intPart.replace(/^0+(?=\d)/, '') || (decPart !== null ? '0' : intPart);
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decPart !== null ? `${formattedInt},${decPart}` : formattedInt;
}

/**
 * Formats a plain numeric string (no formula operators/letters) using Vietnamese
 * thousands dots (`.`) and decimal comma (`,`), converting `.` decimals like `48.3` to `48,3`.
 */
export function formatPlainNumberInput(raw: string, prevDisplay = ''): string {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) return '';
  if (hasFormulaSyntax(trimmed)) return raw;

  const isDeletingFromThousands =
    Boolean(prevDisplay) &&
    prevDisplay.includes('.') &&
    !trimmed.includes(',') &&
    raw.length < prevDisplay.length;

  return formatSingleNumberToken(trimmed, isDeletingFromThousands);
}

/**
 * Formats numbers inside both plain numeric inputs and formula expressions using
 * Vietnamese thousands dots (`.`) and decimal comma (`,`), converting typed `.`
 * decimals (like `48.3`) to `48,3` while properly grouping integers (like `100.000`).
 */
export function formatFormulaInput(raw: string, prevDisplay = ''): string {
  if (!raw.trim()) return '';
  if (!hasFormulaSyntax(raw)) {
    return formatPlainNumberInput(raw, prevDisplay);
  }
  const isDeleting = Boolean(prevDisplay) && raw.length < prevDisplay.length;
  let out = '';
  let i = 0;

  while (i < raw.length) {
    const ch = raw[i];
    if (!ch) break;

    const prevCh = i > 0 ? raw[i - 1] ?? '' : '';
    const startsNumericToken =
      /\d/.test(ch) && !/[A-Za-z_]/.test(prevCh);

    if (startsNumericToken) {
      const start = i;
      while (i < raw.length && /[\d.,]/.test(raw[i] ?? '')) {
        i++;
      }
      const token = raw.slice(start, i);
      const tokenWasGrouped =
        isDeleting &&
        token.includes('.') &&
        !token.includes(',') &&
        prevDisplay.includes('.');
      out += formatSingleNumberToken(token, tokenWasGrouped);
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

type Token =
  | { type: 'number'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '%' }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'sep' }
  | { type: 'ident'; value: string };

/**
 * Single source of truth for parsing Vietnamese-formatted numeric inputs across
 * prices, formulas, supplier weights, material dimensions, and densities (KLR).
 * Rules:
 * - Both `.` and `,` present: whichever appears last is the decimal separator.
 * - Multiple dots (e.g. `285.000.6` vs `1.250.000`): if middle groups are 3 digits
 *   and the last group has 1-2 digits, treat the last dot as decimal; otherwise thousands.
 * - Single dot: leading zero (`0.5`, `0.125`) or 1-2 fractional digits (`7.93`, `1250.5`)
 *   is decimal; non-zero integer with >= 3 trailing digits (`1.000`, `785.000`) is thousands.
 * - Single comma: always decimal separator.
 * - Multiple commas: strip as thousands separators.
 */
export function parseVietnameseNumberLiteral(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return Number.NaN;

  const dotCount = (cleaned.match(/\./g) || []).length;
  const commaCount = (cleaned.match(/,/g) || []).length;

  let normalized = cleaned;
  if (dotCount > 0 && commaCount > 0) {
    // Both present: whichever appears last is the decimal separator
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (dotCount > 1) {
    // Multiple dots: detect decimal tail (e.g. 285.000.6) vs thousands (e.g. 1.250.000)
    const parts = cleaned.split('.');
    const lastPart = parts[parts.length - 1] ?? '';
    const middleAreThousands = parts.slice(1, -1).every((p) => p.length === 3);
    if (middleAreThousands && lastPart.length > 0 && lastPart.length < 3) {
      normalized = `${parts.slice(0, -1).join('')}.${lastPart}`;
    } else {
      normalized = cleaned.replace(/\./g, '');
    }
  } else if (dotCount === 1) {
    // Single dot with non-zero integer part and >= 3 trailing digits (e.g. 785.000, 1.0000) -> thousands separator
    const [before = '', after = ''] = cleaned.split('.');
    if (!/^0+$/.test(before) && after.length >= 3) {
      normalized = cleaned.replace('.', '');
    }
  } else if (commaCount > 1) {
    normalized = cleaned.replace(/,/g, '');
  } else if (commaCount === 1) {
    normalized = cleaned.replace(',', '.');
  }

  return Number.parseFloat(normalized);
}

/** Format a parsed number in Vietnamese locale (up to 4 fractional digits) for interpreted-value hints. */
export function formatInterpretedNumber(raw?: string, maxFractionDigits = 4): string | null {
  const s = (raw ?? '').trim();
  if (!s || (!s.includes('.') && !s.includes(','))) return null;
  const parsed = parseVietnameseNumberLiteral(s);
  if (!Number.isFinite(parsed)) return null;
  return new Intl.NumberFormat('vi-VN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  }).format(parsed);
}

function parseNumberLiteral(raw: string): number {
  return parseVietnameseNumberLiteral(raw);
}

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (!ch) break;

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/\d/.test(ch) || (ch === '.' && i + 1 < expr.length && /\d/.test(expr[i + 1] ?? ''))) {
      const start = i;
      while (i < expr.length && /[\d.,]/.test(expr[i] ?? '')) {
        i++;
      }
      const numStr = expr.slice(start, i);
      const parsed = parseNumberLiteral(numStr);
      if (!Number.isFinite(parsed)) {
        throw new Error('Số không hợp lệ');
      }
      tokens.push({ type: 'number', value: parsed });
      continue;
    }

    if (/[A-Za-z]/.test(ch)) {
      const start = i;
      while (i < expr.length && /[A-Za-z0-9_]/.test(expr[i] ?? '')) {
        i++;
      }
      tokens.push({ type: 'ident', value: expr.slice(start, i).toUpperCase() });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }

    if (ch === ';') {
      tokens.push({ type: 'sep' });
      i++;
      continue;
    }

    throw new Error(`Ký tự không hợp lệ "${ch}"`);
  }

  return tokens;
}

function evaluateTokens(tokens: Token[]): number {
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token | undefined => {
    const tok = tokens[pos];
    pos++;
    return tok;
  };

  function parseExpression(): number {
    let left = parseTerm();
    while (true) {
      const next = peek();
      if (next?.type === 'op' && (next.value === '+' || next.value === '-')) {
        consume();
        const right = parseTerm();
        left = next.value === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (true) {
      const next = peek();
      if (next?.type === 'op' && (next.value === '*' || next.value === '/')) {
        consume();
        const right = parseUnary();
        if (next.value === '/') {
          if (right === 0) throw new Error('Không thể chia cho 0');
          left = left / right;
        } else {
          left = left * right;
        }
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary(): number {
    const next = peek();
    if (next?.type === 'op' && (next.value === '+' || next.value === '-')) {
      consume();
      const operand = parseUnary();
      return next.value === '-' ? -operand : operand;
    }
    return parsePostfix();
  }

  function parsePostfix(): number {
    let value = parsePrimary();
    while (true) {
      const next = peek();
      if (next?.type === 'op' && next.value === '%') {
        consume();
        value = value / 100;
      } else {
        break;
      }
    }
    return value;
  }

  function parseFunctionCall(name: string): number {
    const open = consume();
    if (open?.type !== 'paren' || open.value !== '(') {
      throw new Error(`Thiếu dấu "(" sau hàm ${name}`);
    }

    const args: number[] = [];
    const next = peek();
    if (!(next?.type === 'paren' && next.value === ')')) {
      args.push(parseExpression());
      while (peek()?.type === 'sep') {
        consume();
        args.push(parseExpression());
      }
    }

    const close = consume();
    if (close?.type !== 'paren' || close.value !== ')') {
      throw new Error(`Thiếu dấu ")" cho hàm ${name}`);
    }

    switch (name) {
      case 'SUM':
        return args.reduce((acc, v) => acc + v, 0);
      case 'AVG':
      case 'AVERAGE':
        if (args.length === 0) throw new Error(`Hàm ${name} cần ít nhất 1 giá trị`);
        return args.reduce((acc, v) => acc + v, 0) / args.length;
      case 'MIN':
        if (args.length === 0) throw new Error('Hàm MIN cần ít nhất 1 giá trị');
        return Math.min(...args);
      case 'MAX':
        if (args.length === 0) throw new Error('Hàm MAX cần ít nhất 1 giá trị');
        return Math.max(...args);
      case 'ROUND': {
        if (args.length === 0) throw new Error('Hàm ROUND cần giá trị');
        const val = args[0] ?? 0;
        const digits = Math.trunc(args[1] ?? 0);
        const factor = 10 ** digits;
        return Math.round(val * factor) / factor;
      }
      default:
        throw new Error(`Không hỗ trợ hàm ${name}`);
    }
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('Công thức chưa đầy đủ');

    if (tok.type === 'number') {
      consume();
      return tok.value;
    }

    if (tok.type === 'ident') {
      consume();
      return parseFunctionCall(tok.value);
    }

    if (tok.type === 'paren' && tok.value === '(') {
      consume();
      const val = parseExpression();
      const close = consume();
      if (close?.type !== 'paren' || close.value !== ')') {
        throw new Error('Thiếu dấu đóng ngoặc ")"');
      }
      return val;
    }

    throw new Error('Công thức chưa hợp lệ');
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error('Công thức có phần dư không hợp lệ');
  }
  return result;
}

export function evaluatePriceFormula(rawInput?: string, maxDecimals = 2): PriceFormulaResult {
  const raw = (rawInput ?? '').trim();
  if (!raw) {
    return { value: null, isFormula: false, error: null };
  }

  const startsWithEquals = raw.startsWith('=');
  const expr = (startsWithEquals ? raw.slice(1) : raw)
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/–|−/g, '-')
    .trim();

  if (!expr) {
    return { value: null, isFormula: startsWithEquals, error: 'Chưa nhập công thức' };
  }

  const isFormula = startsWithEquals || /[+\-*/()%A-Za-z;]/.test(expr);

  try {
    const tokens = tokenize(expr);
    if (tokens.length === 0) {
      return { value: null, isFormula, error: 'Công thức chưa đầy đủ' };
    }
    const result = evaluateTokens(tokens);
    if (!Number.isFinite(result)) {
      return { value: null, isFormula, error: 'Kết quả không hợp lệ' };
    }
    const factor = 10 ** Math.max(0, Math.min(6, Math.trunc(maxDecimals)));
    return {
      value: Math.round(result * factor) / factor,
      isFormula,
      error: null,
    };
  } catch (err) {
    return {
      value: null,
      isFormula,
      error: err instanceof Error ? err.message : 'Công thức chưa hợp lệ',
    };
  }
}
