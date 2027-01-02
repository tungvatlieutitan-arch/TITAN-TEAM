import type { ArchivedHdn, ArchivedQuotation, HdnDraft } from '../types/business';
import { computeHdnDocumentTotals } from './hdnGrouping';

/** Rounding tolerance (VND) when checking whether total invoiced VAT amount matches quote total. */
export const HDN_AMOUNT_MATCH_TOLERANCE_VND = 1000;

export function getHdnIdentityKey(input: {
  serial?: string | undefined;
  invoiceNumber?: string | undefined;
  invoiceDate?: string | undefined;
}): string {
  const s = (input.serial || '1C26TYY').trim().toUpperCase();
  const n = (input.invoiceNumber || '').trim().toUpperCase();
  const d = (input.invoiceDate || '').trim();
  return n ? `${s}|${n}|${d}` : '';
}

export function isHdnAmountFullyMatched(quoteTotal: number, hdnTotal: number): boolean {
  if (!(quoteTotal > 0)) return hdnTotal > 0;
  return hdnTotal >= quoteTotal - HDN_AMOUNT_MATCH_TOLERANCE_VND;
}

export function computeHdnDraftGrandTotal(draft: HdnDraft): number {
  return computeHdnDocumentTotals(draft.items, draft.vatRate).grandTotal;
}

export interface QuoteHdnSummaryState {
  status: 'none' | 'partial' | 'completed';
  count: number;
  hdnTotalAmount: number;
  quoteTotalAmount: number;
  completed: boolean;
  amountMatched: boolean;
  label: string;
  records: ArchivedHdn[];
  primaryRecord: ArchivedHdn | null;
}

export function computeQuoteHdnSummaryState(params: {
  archived: ArchivedQuotation | null;
  linkedRecords: ArchivedHdn[];
  quoteTotalAmount: number;
}): QuoteHdnSummaryState {
  const { archived, linkedRecords, quoteTotalAmount } = params;

  // Deduplicate linkedRecords by id / serial+number+date
  const deduped: ArchivedHdn[] = [];
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  for (const rec of linkedRecords) {
    const key = getHdnIdentityKey(rec);
    if (seenIds.has(rec.id) || (key && seenKeys.has(key))) continue;
    seenIds.add(rec.id);
    if (key) seenKeys.add(key);
    deduped.push(rec);
  }

  const archivedDraftsCount =
    archived?.hdnDrafts && archived.hdnDrafts.length > 0 ? archived.hdnDrafts.length : 0;
  const count = Math.max(
    deduped.length,
    archived?.hdnCount ?? 0,
    archivedDraftsCount,
    archived?.hasHdn ? 1 : 0
  );

  if (count === 0) {
    return {
      status: 'none',
      count: 0,
      hdnTotalAmount: 0,
      quoteTotalAmount,
      completed: false,
      amountMatched: false,
      label: 'Lập HĐN từ BG này',
      records: [],
      primaryRecord: null,
    };
  }

  const recordsTotal = deduped.reduce((sum, rec) => {
    const amt =
      rec.totalAmount > 0
        ? rec.totalAmount
        : rec.draft
          ? computeHdnDraftGrandTotal(rec.draft)
          : 0;
    return sum + amt;
  }, 0);
  const hdnTotalAmount =
    deduped.length >= (archived?.hdnCount ?? 0) && recordsTotal > 0
      ? recordsTotal
      : Math.max(recordsTotal, archived?.hdnTotalAmount ?? 0);

  const amountMatched =
    hdnTotalAmount > 0 && isHdnAmountFullyMatched(quoteTotalAmount, hdnTotalAmount);

  const completed =
    archived?.hdnCompleted !== undefined
      ? Boolean(archived.hdnCompleted)
      : amountMatched;

  const label = completed
    ? count > 1
      ? `Đã xuất VAT đủ (${count})`
      : 'Đã xuất VAT đủ'
    : `Đã xuất VAT (${count})`;

  return {
    status: completed ? 'completed' : 'partial',
    count,
    hdnTotalAmount,
    quoteTotalAmount,
    completed,
    amountMatched,
    label,
    records: deduped,
    primaryRecord: deduped[0] ?? null,
  };
}
