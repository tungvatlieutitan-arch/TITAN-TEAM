export interface PriceFormulaResult {
  value: number | null;
  isFormula: boolean;
  error: string | null;
}

export const FORMULA_CHAR_REGEX = /[=+\-*/()%×÷;A-Za-z]/;

export function hasFormulaSyntax(raw: string): boolean {
  return FORMULA_CHAR_REGEX.test(raw);
}

/**
 * Formats a plain numeric string (no formula operators/letters) using Vietnamese
 * thousands dots (`.`) and decimal comma (`,`), preserving active typing and backspace.
 */
export function formatPlainNumberInput(raw: string, prevDisplay = ''): string {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) return '';
  if (hasFormulaSyntax(trimmed)) return raw;

  const dotCount = (trimmed.match(/\./g) || []).length;
  const commaCount = (trimmed.match(/,/g) || []).length;

  let intPart = '';
  let decPart: string | null = null;

  if (commaCount > 0) {
    const lastComma = trimmed.lastIndexOf(',');
    intPart = trimmed.slice(0, lastComma).replace(/\D/g, '');
    decPart = trimmed.slice(lastComma + 1).replace(/\D/g, '');
  } else if (dotCount === 0 || dotCount > 1) {
    intPart = trimmed.replace(/\D/g, '');
  } else {
    const [before = '', after = ''] = trimmed.split('.');
    const isDeletingFromThousands =
      prevDisplay.includes('.') &&
      !prevDisplay.includes(',') &&
      raw.length < prevDisplay.length;
    const isValidThousandsShape =
      before.length >= 1 && before.length <= 3 && after.length === 3;
    const isSingleDotTypedDecimal =
      !isDeletingFromThousands &&
      !isValidThousandsShape &&
      (after.length <= 2 || before.length > 3);

    if (isSingleDotTypedDecimal) {
      intPart = before.replace(/\D/g, '');
      decPart = after.replace(/\D/g, '');
    } else {
      intPart = trimmed.replace(/\D/g, '');
    }
  }

  intPart = intPart.replace(/^0+(?=\d)/, '') || (decPart !== null ? '0' : '');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decPart !== null ? `${formattedInt},${decPart}` : formattedInt;
}

type Token =
  | { type: 'number'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '%' }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'sep' }
  | { type: 'ident'; value: string };

function parseNumberLiteral(raw: string): number {
  const cleaned = raw.trim();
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
    // Multiple dots: Vietnamese thousands separators (e.g. 1.250.000)
    normalized = cleaned.replace(/\./g, '');
  } else if (dotCount === 1) {
    // Single dot followed by exactly 3 digits (e.g. 785.000) -> thousands separator
    const parts = cleaned.split('.');
    if (parts[1] && parts[1].length === 3 && (parts[0]?.length ?? 0) >= 1) {
      normalized = cleaned.replace('.', '');
    }
  } else if (commaCount > 1) {
    normalized = cleaned.replace(/,/g, '');
  } else if (commaCount === 1) {
    normalized = cleaned.replace(',', '.');
  }

  return Number.parseFloat(normalized);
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

export function evaluatePriceFormula(rawInput?: string): PriceFormulaResult {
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
    return {
      value: Math.round(result * 100) / 100,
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
