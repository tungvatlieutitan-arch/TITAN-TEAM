import type { QuotationHistoryRecord, QuotationItem } from '../../types/business';
import {
  areDimensionsMatching,
  computePieceWeightKg,
  getDimensionFieldsForShape,
  normalizeGradeKey,
  normalizeShapeKey,
} from '../../utils/materialCatalog';
import { evaluatePriceFormula } from '../../utils/priceFormula';
import { round2 } from '../../utils/vietnameseMoney';

export const CUSTOM_OPTION_VALUE = '__OTHER__';

const PHONE_TOKEN_REGEX = /(?:\+\d{1,3}[.\s]?)?(?:\(\d{2,4}\)[.\s-]?)?\d(?:[.-]?\d|\s\d){5,14}/g;

const PHONE_LABEL_REGEX =
  /(?<![\p{L}\d])(?:sđt|sdt|đt|dt|tel|phone|hotline|lh|liên hệ|zalo)\s*:?(?![\p{L}\d])/giu;

export function parseCustomerContactAndPhone(raw?: string): { contact: string; phone: string } {
  const input = (raw ?? '').trim();
  if (!input) return { contact: '', phone: '' };

  const phones: string[] = [];
  const leftover = input.replace(PHONE_TOKEN_REGEX, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length < 7) return match;
    const cleaned = match.replace(/\s+/g, ' ').trim();
    if (cleaned) phones.push(cleaned);
    return ' ';
  });

  if (phones.length === 0) {
    const hasLetter = /\p{L}/u.test(input);
    return hasLetter ? { contact: input, phone: '' } : { contact: '', phone: input };
  }

  let contact = leftover
    .replace(/\r?\n+/g, ' / ')
    .replace(PHONE_LABEL_REGEX, ' ')
    .replace(/\(\s*[-–—:,;/|.\s]*\)/g, ' ')
    .replace(/\[\s*[-–—:,;/|.\s]*\]/g, ' ')
    .replace(/(?:\s*[-–—;,/|:]\s*){2,}/g, ' / ')
    .replace(/^\s*[-–—:,;/|.\s]+/, '')
    .replace(/[-–—:,;/|.\s]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (/^\([^()]*\)$/.test(contact)) {
    contact = contact.slice(1, -1).trim();
  }

  return {
    contact,
    phone: phones.join(' / '),
  };
}

export async function resizeImageToDataUrl(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không đọc được tệp ảnh.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Định dạng ảnh không hợp lệ.'));
    image.src = dataUrl;
  });

  const maxDim = 420;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/png', 0.9);
}

export function formatViDateFromIso(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function parseViDateToIso(viDate: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(viDate.trim());
  if (!match) return null;
  const dd = (match[1] ?? '').padStart(2, '0');
  const mm = (match[2] ?? '').padStart(2, '0');
  const yyyy = match[3] ?? '';
  return `${yyyy}-${mm}-${dd}`;
}

export function parseVatLabel(label: string): { vatRate: 0 | 8 | 10; vatIncluded: boolean } {
  const lower = (label ?? '').toLocaleLowerCase('vi');
  const vatIncluded = lower.includes('gồm') || lower.includes('gom');
  if (lower.includes('0%')) return { vatRate: 0, vatIncluded };
  if (lower.includes('8%')) return { vatRate: 8, vatIncluded };
  return { vatRate: 10, vatIncluded };
}

export function computeLineAmounts(item: QuotationItem, fallbackVatRate: 0 | 8 | 10) {
  const qty = Number(item.quantity) || 0;
  const price = Number(item.unitPrice) || 0;
  const vatRate = item.vatRate ?? fallbackVatRate ?? 10;
  const vatIncluded = Boolean(item.vatIncluded);
  // VAT is calculated strictly per unit price (not on qty * unitPrice), rounded to 2 decimals
  const unitVatAmount = vatIncluded ? 0 : round2((price * vatRate) / 100);
  const lineTotal = round2(qty * (price + unitVatAmount));
  return {
    baseAmount: round2(qty * price),
    vatRate,
    vatIncluded,
    vatAmount: unitVatAmount,
    lineTotal,
  };
}

export function parseOptionalDecimal(raw?: string): number | null {
  const trimmed = (raw ?? '').trim().replace(/\s+/g, '');
  if (!trimmed) return null;
  const normalized = trimmed.replace(',', '.');
  const num = Number.parseFloat(normalized);
  return Number.isFinite(num) ? Math.max(0, num) : null;
}

export function formatAutoWeightInput(weightKg: number | null): string {
  if (weightKg === null || !Number.isFinite(weightKg) || weightKg <= 0) return '';
  return String(Math.round(weightKg * 1000) / 1000);
}

export function getEffectiveSupplierWeight(item: QuotationItem): {
  autoWeightKg: number | null;
  autoWeightStr: string;
  isManual: boolean;
  displayValue: string;
  numericWeight: number;
} {
  const dimensionFields = getDimensionFieldsForShape(item.materialShape);
  const autoWeightKg =
    dimensionFields.length > 0
      ? computePieceWeightKg(item.materialShape, item.materialDims, item.materialDensity).weightKg
      : null;
  const autoWeightStr = formatAutoWeightInput(autoWeightKg);
  const isManual = Boolean(item.supplierWeightManual);

  if (isManual) {
    const parsed = parseOptionalDecimal(item.supplierWeight);
    return {
      autoWeightKg,
      autoWeightStr,
      isManual: true,
      displayValue: item.supplierWeight ?? '',
      numericWeight: parsed !== null ? parsed : (autoWeightKg ?? 1),
    };
  }

  const parsedLegacy = parseOptionalDecimal(item.supplierWeight);
  if (parsedLegacy !== null) {
    return {
      autoWeightKg,
      autoWeightStr,
      isManual: false,
      displayValue: item.supplierWeight ?? '',
      numericWeight: parsedLegacy,
    };
  }

  return {
    autoWeightKg,
    autoWeightStr,
    isManual: false,
    displayValue: autoWeightStr,
    numericWeight: autoWeightKg !== null ? Math.round(autoWeightKg * 1000) / 1000 : 1,
  };
}

export function computeSupplierAmounts(item: QuotationItem, fallbackVatRate: 0 | 8 | 10) {
  const evaluated = evaluatePriceFormula(item.supplierPriceInput);
  const unitPrice = evaluated.value ?? 0;
  const hasPrice = evaluated.value !== null;

  const qtyEval = evaluatePriceFormula(item.supplierQty);
  const qty =
    qtyEval.value !== null ? Math.max(0, qtyEval.value) : Number(item.quantity) || 0;

  const weightState = getEffectiveSupplierWeight(item);
  const weight = weightState.numericWeight;

  const vatRate = item.supplierVatRate ?? fallbackVatRate ?? 10;
  const vatIncluded = Boolean(item.supplierVatIncluded);
  const mode: 'pcs' | 'kg' = item.supplierPriceMode === 'kg' ? 'kg' : 'pcs';

  // Tax is strictly per 1 unit price (NOT total order tax)
  const unitVatAmount = hasPrice && !vatIncluded ? round2((unitPrice * vatRate) / 100) : 0;
  const baseAmount =
    mode === 'kg' ? round2(qty * weight * unitPrice) : round2(qty * unitPrice);
  const lineTotal = hasPrice
    ? mode === 'kg'
      ? round2(qty * weight * (unitPrice + unitVatAmount))
      : round2(qty * (unitPrice + unitVatAmount))
    : 0;

  return {
    evaluated,
    qtyEval,
    hasPrice,
    unitPrice,
    qty,
    weight,
    weightState,
    vatRate,
    vatIncluded,
    mode,
    unitVatAmount,
    baseAmount,
    vatAmount: unitVatAmount,
    lineTotal,
  };
}

export interface IndexedHistoryEntry {
  record: QuotationHistoryRecord;
  idx: number;
  isoDate: string;
}

export type QuotationHistoryIndex = Map<string, IndexedHistoryEntry[]>;

export function buildQuotationHistoryIndex(
  history: QuotationHistoryRecord[]
): QuotationHistoryIndex {
  const index: QuotationHistoryIndex = new Map();
  for (let idx = 0; idx < history.length; idx++) {
    const record = history[idx]!;
    const gradeNorm = normalizeGradeKey(record.materialGrade);
    const shapeNorm = normalizeShapeKey(record.materialShape);
    if (!gradeNorm || !shapeNorm) continue;
    const key = `${shapeNorm}|${gradeNorm}`;
    const entry: IndexedHistoryEntry = {
      record,
      idx,
      isoDate: parseViDateToIso(record.quoteDate) ?? '',
    };
    const bucket = index.get(key);
    if (bucket) {
      bucket.push(entry);
    } else {
      index.set(key, [entry]);
    }
  }
  return index;
}

export function findMatchingHistory(
  item: QuotationItem,
  history: QuotationHistoryRecord[],
  index?: QuotationHistoryIndex
): Array<{ record: QuotationHistoryRecord; exactDims: boolean }> {
  const gradeNorm = normalizeGradeKey(item.materialGrade);
  const shapeNorm = normalizeShapeKey(item.materialShape);
  if (!gradeNorm || !shapeNorm) return [];

  const matches: Array<{ record: QuotationHistoryRecord; exactDims: boolean; idx: number; isoDate: string }> = [];

  if (index) {
    const bucket = index.get(`${shapeNorm}|${gradeNorm}`);
    if (!bucket || bucket.length === 0) return [];
    for (let i = 0; i < bucket.length; i++) {
      const entry = bucket[i]!;
      if (
        areDimensionsMatching(
          item.materialShape,
          item.materialDims,
          entry.record.dimsMap,
          entry.record.dimensions
        )
      ) {
        matches.push({
          record: entry.record,
          exactDims: true,
          idx: entry.idx,
          isoDate: entry.isoDate,
        });
      }
    }
  } else {
    for (let idx = 0; idx < history.length; idx++) {
      const record = history[idx]!;
      if (
        normalizeGradeKey(record.materialGrade) !== gradeNorm ||
        normalizeShapeKey(record.materialShape) !== shapeNorm
      ) {
        continue;
      }
      if (
        areDimensionsMatching(
          item.materialShape,
          item.materialDims,
          record.dimsMap,
          record.dimensions
        )
      ) {
        matches.push({
          record,
          exactDims: true,
          idx,
          isoDate: parseViDateToIso(record.quoteDate) ?? '',
        });
      }
    }
  }

  matches.sort((a, b) => {
    if (a.isoDate !== b.isoDate) return b.isoDate.localeCompare(a.isoDate);
    return a.idx - b.idx;
  });

  return matches.map(({ record, exactDims }) => ({ record, exactDims }));
}

export interface GroupedQuotationHistory {
  key: string;
  quoteNumber: string;
  quoteDate: string;
  customerTaxCode: string;
  customerName: string;
  totalAmount: number;
  items: QuotationHistoryRecord[];
}

export function groupQuotationHistory(
  records: QuotationHistoryRecord[]
): GroupedQuotationHistory[] {
  const map = new Map<string, GroupedQuotationHistory>();
  for (const rec of records) {
    const key = [
      rec.quoteNumber.trim() || 'NO-NUM',
      rec.quoteDate.trim(),
      rec.customerTaxCode.trim() || rec.customerName.trim(),
    ].join('|');
    const existing = map.get(key);
    if (existing) {
      existing.items.push(rec);
      existing.totalAmount += Number(rec.lineTotal) || 0;
    } else {
      map.set(key, {
        key,
        quoteNumber: rec.quoteNumber.trim(),
        quoteDate: rec.quoteDate.trim(),
        customerTaxCode: rec.customerTaxCode.trim(),
        customerName: rec.customerName.trim(),
        totalAmount: Number(rec.lineTotal) || 0,
        items: [rec],
      });
    }
  }
  return Array.from(map.values());
}
