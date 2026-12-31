import type { BbgnDraft, HdnDraft, QuotationDraft, QuotationItem } from '../types/business';
import { hasFormulaSyntax } from './priceFormula';

function canonicalizeValue(value: unknown): unknown {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 0;
    return Object.is(value, -0) ? 0 : Math.round(value * 10000) / 10000;
  }
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      const normalized = canonicalizeValue(obj[key]);
      // Treat missing, undefined, null, and empty string equivalently
      if (normalized === '') continue;
      if (
        typeof normalized === 'object' &&
        normalized !== null &&
        !Array.isArray(normalized) &&
        Object.keys(normalized as Record<string, unknown>).length === 0
      ) {
        continue;
      }
      sorted[key] = normalized;
    }
    return sorted;
  }
  return String(value);
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(canonicalizeValue(value));
}

function isBlankItem(item: QuotationItem): boolean {
  return !(
    item.name.trim() ||
    (item.materialGrade ?? '').trim() ||
    (item.materialShape ?? '').trim() ||
    Number(item.unitPrice) > 0 ||
    (item.unitPriceInput ?? '').trim() ||
    (item.itemNote ?? '').trim()
  );
}

function normalizeInputOrNumber(rawInput: string | undefined, numVal: number): string | number {
  const trimmed = (rawInput ?? '').trim();
  if (trimmed && hasFormulaSyntax(trimmed)) {
    return trimmed;
  }
  return Number.isFinite(numVal) ? Math.round(numVal * 10000) / 10000 : 0;
}

function normalizeDimsMap(dims?: Record<string, string>): Record<string, string> {
  if (!dims) return {};
  const out: Record<string, string> = {};
  for (const key of Object.keys(dims).sort()) {
    const v = (dims[key] ?? '').trim();
    if (v) out[key] = v;
  }
  return out;
}

export function normalizeQuoteForCompare(
  draft: QuotationDraft,
  hasStructuredLink: boolean
): unknown {
  const activeItems = draft.items
    .filter((it) => !isBlankItem(it))
    .map((it) => {
      const base: Record<string, unknown> = {
        name: it.name.trim(),
        nameManual: Boolean(it.nameManual),
        unit: it.unit.trim(),
        quantity: normalizeInputOrNumber(it.quantityInput, Number(it.quantity) || 0),
        unitPrice: normalizeInputOrNumber(it.unitPriceInput, Number(it.unitPrice) || 0),
        vatRate: it.vatRate ?? draft.vatRate ?? 10,
        vatIncluded: Boolean(it.vatIncluded),
        itemNote: (it.itemNote ?? '').trim(),
        bbgnTitle: (it.bbgnTitle ?? '').trim(),
        bbgnTitleManual: Boolean(it.bbgnTitleManual),
        bbgnSize: (it.bbgnSize ?? '').trim(),
        bbgnSizeManual: Boolean(it.bbgnSizeManual),
      };
      if (hasStructuredLink) {
        base['materialGrade'] = (it.materialGrade ?? '').trim();
        base['materialShape'] = (it.materialShape ?? '').trim();
        base['materialDims'] = normalizeDimsMap(it.materialDims);
        base['materialDensity'] = (it.materialDensity ?? '').trim();
        base['supplierName'] = (it.supplierName ?? '').trim();
        base['supplierPriceInput'] = (it.supplierPriceInput ?? '').trim();
        base['supplierQty'] = (it.supplierQty ?? '').trim();
        base['supplierWeight'] = (it.supplierWeight ?? '').trim();
        base['supplierWeightManual'] = Boolean(it.supplierWeightManual);
        base['supplierVatRate'] = it.supplierVatRate ?? it.vatRate ?? draft.vatRate ?? 10;
        base['supplierVatIncluded'] = Boolean(it.supplierVatIncluded);
        base['supplierPriceMode'] = it.supplierPriceMode ?? 'kg';
      }
      return base;
    });

  return {
    documentTitle: (draft.documentTitle ?? '').trim(),
    quoteNumber: draft.quoteNumber.trim(),
    quoteDate: draft.quoteDate.trim(),
    validDays: Number(draft.validDays) || 0,
    vatRate: draft.vatRate ?? 10,
    highlightNotes: (draft.highlightNotes ?? '').trim(),
    notes: (draft.notes ?? '').trim(),
    customerName: draft.customerName.trim(),
    customerTaxCode: draft.customerTaxCode.trim(),
    customerAddress: draft.customerAddress.trim(),
    customerContact: draft.customerContact.trim(),
    customerPhone: draft.customerPhone.trim(),
    customerEmail: draft.customerEmail.trim(),
    deliveryTime: (draft.deliveryTime ?? '').trim(),
    deliveryLocation: (draft.deliveryLocation ?? '').trim(),
    origin: (draft.origin ?? '').trim(),
    paymentMethod: (draft.paymentMethod ?? '').trim(),
    paymentTerm: (draft.paymentTerm ?? '').trim(),
    showStamp: draft.showStamp ?? undefined,
    signerTitle: (draft.signerTitle ?? '').trim(),
    signerName: (draft.signerName ?? '').trim(),
    signerTopGap: draft.signerTopGap ?? undefined,
    items: activeItems,
  };
}

export function areQuotesEquivalent(
  a: QuotationDraft,
  b: QuotationDraft,
  hasStructuredLink: boolean
): boolean {
  return (
    stableStringify(normalizeQuoteForCompare(a, hasStructuredLink)) ===
    stableStringify(normalizeQuoteForCompare(b, hasStructuredLink))
  );
}

export function normalizeBbgnForCompare(draft: BbgnDraft): unknown {
  const activeItems = draft.items
    .filter((it) => !isBlankItem(it))
    .map((it) => ({
      name: it.name.trim(),
      unit: it.unit.trim(),
      quantity: normalizeInputOrNumber(it.quantityInput, Number(it.quantity) || 0),
      unitPrice: normalizeInputOrNumber(it.unitPriceInput, Number(it.unitPrice) || 0),
      vatRate: it.vatRate ?? draft.vatRate ?? 10,
      vatIncluded: Boolean(it.vatIncluded),
      itemNote: (it.itemNote ?? '').trim(),
      bbgnTitle: (it.bbgnTitle ?? '').trim(),
      bbgnSize: (it.bbgnSize ?? '').trim(),
    }));

  return {
    documentTitle: (draft.documentTitle ?? '').trim(),
    bbgnNumber: draft.bbgnNumber.trim(),
    bbgnDate: draft.bbgnDate.trim(),
    vatRate: draft.vatRate ?? 10,
    customerName: draft.customerName.trim(),
    customerTaxCode: draft.customerTaxCode.trim(),
    customerAddress: draft.customerAddress.trim(),
    customerContact: draft.customerContact.trim(),
    customerPhone: draft.customerPhone.trim(),
    customerEmail: draft.customerEmail.trim(),
    deliveryType: draft.deliveryType ?? '',
    deliveryLocation: (draft.deliveryLocation ?? '').trim(),
    deliveryContact: (draft.deliveryContact ?? '').trim(),
    hideUnitPrice: Boolean(draft.hideUnitPrice),
    hidePricePaymentStatus: draft.hidePricePaymentStatus ?? 'blank',
    hideSpecs: Boolean(draft.hideSpecs),
    isDeliveryComplete: Boolean(draft.isDeliveryComplete),
    sourceQuoteKey: (draft.sourceQuoteKey ?? '').trim(),
    sourceQuoteNumber: (draft.sourceQuoteNumber ?? '').trim(),
    items: activeItems,
  };
}

export function areBbgnsEquivalent(a: BbgnDraft, b: BbgnDraft): boolean {
  return (
    stableStringify(normalizeBbgnForCompare(a)) ===
    stableStringify(normalizeBbgnForCompare(b))
  );
}

export function normalizeHdnForCompare(draft: HdnDraft): unknown {
  const activeItems = draft.items
    .filter((it) => !isBlankItem(it) || it.hdnTargetAmount !== undefined)
    .map((it) => ({
      name: it.name.trim(),
      unit: it.unit.trim(),
      quantity: normalizeInputOrNumber(it.quantityInput, Number(it.quantity) || 0),
      unitPrice: normalizeInputOrNumber(it.unitPriceInput, Number(it.unitPrice) || 0),
      vatRate: it.vatRate ?? draft.vatRate ?? 10,
      vatIncluded: Boolean(it.vatIncluded),
      itemNote: (it.itemNote ?? '').trim(),
      hdnInputInvoice: (it.hdnInputInvoice ?? '').trim(),
      ...(it.hdnGroupNo !== undefined ? { hdnGroupNo: it.hdnGroupNo } : {}),
      ...(it.hdnTargetAmount !== undefined ? { hdnTargetAmount: it.hdnTargetAmount } : {}),
    }));

  const refGroups =
    draft.sourceQuotes && draft.sourceQuotes.length > 0
      ? draft.sourceQuotes.flatMap((sq) =>
          (sq.referenceItems ?? []).map((r) => r.hdnGroupNo ?? 0)
        )
      : (draft.referenceItems ?? []).map((r) => r.hdnGroupNo ?? 0);

  const linkedKeys =
    draft.sourceQuotes && draft.sourceQuotes.length > 0
      ? draft.sourceQuotes
          .map((sq) => `${sq.sourceQuoteKey || ''}|${sq.sourceQuoteNumber || ''}`)
          .sort()
      : draft.sourceQuoteKey || draft.sourceQuoteNumber
        ? [`${draft.sourceQuoteKey || ''}|${draft.sourceQuoteNumber || ''}`]
        : [];

  return {
    serial: (draft.serial || '1C26TYY').trim(),
    invoiceNumber: (draft.invoiceNumber || '').trim(),
    invoiceDate: (draft.invoiceDate || '').trim(),
    vatRate: draft.vatRate ?? 10,
    buyerName: (draft.buyerName || '').trim(),
    customerName: (draft.customerName || '').trim(),
    customerTaxCode: (draft.customerTaxCode || '').trim(),
    customerAddress: (draft.customerAddress || '').trim(),
    paymentMethod: (draft.paymentMethod || '').trim(),
    showSignatureBox: Boolean(draft.showSignatureBox),
    minRows: Number(draft.minRows ?? 8),
    pdfViewMode: draft.pdfViewMode ?? 'customer',
    paymentStatus: draft.paymentStatus ?? '',
    acbSmsRaw: (draft.acbSmsRaw ?? '').trim(),
    accountantNote: (draft.accountantNote ?? '').trim(),
    linkedKeys,
    refGroups,
    items: activeItems,
  };
}

export function areHdnsEquivalent(a: HdnDraft, b: HdnDraft): boolean {
  return (
    stableStringify(normalizeHdnForCompare(a)) ===
    stableStringify(normalizeHdnForCompare(b))
  );
}
