import type { HdnDraft, HdnSourceQuoteLink, QuotationItem } from '../types/business';
import {
  computeLineAmounts,
  type DocumentTotals,
  type VatRateSummary,
} from '../components/quotation/quotationHelpers';
import { round2 } from './vietnameseMoney';

export function round4(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10000) / 10000;
}

export function formatVnDecimal(value: number, maxDecimals = 2): string {
  if (!Number.isFinite(value)) return '0';
  const factor = Math.pow(10, maxDecimals);
  const rounded = Math.round(value * factor) / factor;
  return new Intl.NumberFormat('vi-VN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(rounded);
}

/**
 * Returns true only when both Quantity and Unit Price are strictly filled (> 0).
 */
export function isHdnItemComplete(item: QuotationItem): boolean {
  const qtyVal = Number(item.quantity);
  const priceVal = Number(item.unitPrice);
  return Number.isFinite(qtyVal) && qtyVal > 0 && Number.isFinite(priceVal) && priceVal > 0;
}

function combineUniqueSuppliers(items: QuotationItem[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const it of items) {
    const raw = (it.supplierName ?? it.hdnInputInvoice ?? '').trim();
    if (!raw) continue;
    const key = raw.toLocaleLowerCase('vi');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(raw);
  }
  return out.join(' / ');
}

/**
 * Computes HĐN line amounts where a linked/grouped invoice line preserves its
 * locked `hdnTargetAmount` (Thành tiền chưa VAT from linked Báo giá rows), even
 * when quantity and unit price are temporarily left blank.
 */
export function computeHdnLineAmounts(item: QuotationItem, fallbackVatRate: 0 | 8 | 10) {
  if (item.hdnTargetAmount !== undefined && Number.isFinite(item.hdnTargetAmount)) {
    const baseAmount = round2(Math.max(0, item.hdnTargetAmount));
    const vatRate = item.vatRate ?? fallbackVatRate ?? 10;
    const vatIncluded = Boolean(item.vatIncluded);
    const vatAmount = vatIncluded ? 0 : round2((baseAmount * vatRate) / 100);
    const lineTotal = round2(baseAmount + vatAmount);
    return {
      baseAmount,
      vatRate,
      vatIncluded,
      vatAmount,
      lineTotal,
    };
  }
  return computeLineAmounts(item, fallbackVatRate);
}

/**
 * Computes HĐN document totals using `computeHdnLineAmounts` so merged lines
 * with blank quantity/unit price still contribute their exact target amount.
 */
export function computeHdnDocumentTotals(
  items: QuotationItem[],
  fallbackVatRate: 0 | 8 | 10
): DocumentTotals {
  const buckets = new Map<0 | 8 | 10, VatRateSummary>([
    [0, { rate: 0, hasItems: false, hasExcluded: false, hasIncluded: false, vatAmount: 0 }],
    [8, { rate: 8, hasItems: false, hasExcluded: false, hasIncluded: false, vatAmount: 0 }],
    [10, { rate: 10, hasItems: false, hasExcluded: false, hasIncluded: false, vatAmount: 0 }],
  ]);

  let subtotal = 0;
  let grandTotal = 0;

  for (const item of items) {
    const { baseAmount, vatRate, vatIncluded, lineTotal } = computeHdnLineAmounts(
      item,
      fallbackVatRate
    );
    subtotal = round2(subtotal + baseAmount);
    grandTotal = round2(grandTotal + lineTotal);

    const bucket = buckets.get(vatRate);
    if (bucket) {
      bucket.hasItems = true;
      if (vatIncluded) {
        bucket.hasIncluded = true;
      } else {
        bucket.hasExcluded = true;
        bucket.vatAmount = round2(bucket.vatAmount + round2(lineTotal - baseAmount));
      }
    }
  }

  const vatRows = ([0, 8, 10] as const)
    .map((rate) => buckets.get(rate)!)
    .filter((row) => row.hasItems);

  return { subtotal, grandTotal, vatRows };
}

/**
 * Removes duplicated `referenceItems` before serializing an HĐN draft to localStorage
 * or Google Sheets:
 * - Single-BG HĐN: keep top-level `draft.referenceItems` and omit `sourceQuotes[0].referenceItems`.
 * - Multi-BG HĐN: keep each `sourceQuotes[i].referenceItems` and omit top-level `draft.referenceItems`.
 */
export function dedupeHdnDraftForStorage(draft: HdnDraft): HdnDraft {
  const sourceQuotes = draft.sourceQuotes;
  if (!sourceQuotes || sourceQuotes.length === 0) {
    return draft;
  }
  if (sourceQuotes.length === 1) {
    const first = sourceQuotes[0]!;
    const mergedRefs =
      draft.referenceItems && draft.referenceItems.length > 0
        ? draft.referenceItems
        : first.referenceItems;
    const { referenceItems: _omitFirstRefs, ...firstWithoutRefs } = first;
    return {
      ...draft,
      ...(mergedRefs && mergedRefs.length > 0 ? { referenceItems: mergedRefs } : {}),
      sourceQuotes: [firstWithoutRefs],
    };
  }
  const hasPerSourceRefs = sourceQuotes.some(
    (sq) => Array.isArray(sq.referenceItems) && sq.referenceItems.length > 0
  );
  if (!hasPerSourceRefs) {
    return draft;
  }
  const { referenceItems: _omitTopRefs, ...rest } = draft;
  return rest;
}

/**
 * Restores both top-level `draft.referenceItems` and per-source `sourceQuotes[i].referenceItems`
 * when reading an HĐN draft from localStorage or Google Sheets (backwards-compatible with
 * older saved drafts that duplicated both fields).
 */
export function hydrateHdnDraftFromStorage(draft: HdnDraft): HdnDraft {
  const sourceQuotes = draft.sourceQuotes;
  if (!sourceQuotes || sourceQuotes.length === 0) {
    return draft;
  }
  if (sourceQuotes.length === 1) {
    const first = sourceQuotes[0]!;
    const hasTop = Array.isArray(draft.referenceItems) && draft.referenceItems.length > 0;
    const hasFirst = Array.isArray(first.referenceItems) && first.referenceItems.length > 0;
    if (hasTop && hasFirst) return draft;
    if (hasTop && !hasFirst) {
      return {
        ...draft,
        sourceQuotes: [{ ...first, referenceItems: draft.referenceItems! }],
      };
    }
    if (!hasTop && hasFirst) {
      return {
        ...draft,
        referenceItems: first.referenceItems!,
      };
    }
    return draft;
  }
  const hasTop = Array.isArray(draft.referenceItems) && draft.referenceItems.length > 0;
  if (hasTop) return draft;
  const flattened = sourceQuotes.flatMap((sq) => sq.referenceItems ?? []);
  if (flattened.length === 0) return draft;
  return {
    ...draft,
    referenceItems: flattened,
  };
}

interface FlatRefEntry {
  sqIdx: number;
  itemIdx: number;
  globalIdx: number;
  item: QuotationItem;
  rawGroup: number;
}

function getEffectiveSourceQuotes(draft: HdnDraft): HdnSourceQuoteLink[] {
  if (draft.sourceQuotes && draft.sourceQuotes.length > 0) return draft.sourceQuotes;
  if (draft.referenceItems && draft.referenceItems.length > 0) {
    return [
      {
        ...(draft.sourceArchivedId ? { sourceArchivedId: draft.sourceArchivedId } : {}),
        sourceQuoteKey: draft.sourceQuoteKey || '',
        sourceQuoteNumber: draft.sourceQuoteNumber || '',
        ...(draft.sourceRowNumber !== undefined ? { sourceRowNumber: draft.sourceRowNumber } : {}),
        ...(draft.sourceSheetUrl ? { sourceSheetUrl: draft.sourceSheetUrl } : {}),
        isPrimary: true,
        customerName: draft.customerName,
        customerTaxCode: draft.customerTaxCode,
        referenceItems: draft.referenceItems,
      },
    ];
  }
  return [];
}

function flattenEntries(sourceQuotes: HdnSourceQuoteLink[]): FlatRefEntry[] {
  const entries: FlatRefEntry[] = [];
  let globalIdx = 0;
  sourceQuotes.forEach((sq, sqIdx) => {
    (sq.referenceItems ?? []).forEach((item, itemIdx) => {
      const assigned =
        typeof item.hdnGroupNo === 'number' &&
        Number.isFinite(item.hdnGroupNo) &&
        item.hdnGroupNo >= 1
          ? Math.floor(item.hdnGroupNo)
          : globalIdx + 1;
      entries.push({
        sqIdx,
        itemIdx,
        globalIdx,
        item,
        rawGroup: assigned,
      });
      globalIdx += 1;
    });
  });
  return entries;
}

function compactGroupNumbers(rawGroups: number[]): number[] {
  const uniqueSorted = Array.from(new Set(rawGroups)).sort((a, b) => a - b);
  const remap = new Map<number, number>();
  uniqueSorted.forEach((g, idx) => remap.set(g, idx + 1));
  return rawGroups.map((g) => remap.get(g) ?? 1);
}

/**
 * Returns the normalized contiguous group number (`1..K`) for each flattened
 * reference item index across all linked Báo giá.
 */
export function computeNormalizedRefGroupNumbers(
  sourceQuotes: HdnSourceQuoteLink[],
  fallbackRefItems?: QuotationItem[]
): { groupNumbers: number[]; maxGroupNo: number; groupCounts: Map<number, number> } {
  const effective =
    sourceQuotes.length > 0
      ? sourceQuotes
      : fallbackRefItems && fallbackRefItems.length > 0
        ? [{ sourceQuoteKey: '', sourceQuoteNumber: '', referenceItems: fallbackRefItems }]
        : [];
  const entries = flattenEntries(effective);
  const groupNumbers = compactGroupNumbers(entries.map((e) => e.rawGroup));
  const groupCounts = new Map<number, number>();
  let maxGroupNo = 0;
  for (const g of groupNumbers) {
    if (g > maxGroupNo) maxGroupNo = g;
    groupCounts.set(g, (groupCounts.get(g) ?? 0) + 1);
  }
  return { groupNumbers, maxGroupNo, groupCounts };
}

/**
 * Computes the next unused contiguous group number across existing sourceQuotes
 * or reference items (used when appending a BG via "Gom thêm BG").
 */
export function getNextHdnGroupStart(draft: HdnDraft): number {
  const effective = getEffectiveSourceQuotes(draft);
  const { maxGroupNo } = computeNormalizedRefGroupNumbers(effective, draft.referenceItems);
  return maxGroupNo + 1;
}

/**
 * Attaches sequential `hdnGroupNo` and locked `hdnTargetAmount` to newly created
 * invoice items and their corresponding reference items.
 */
export function initializeHdnItemLinks(
  mappedItems: QuotationItem[],
  referenceItems: QuotationItem[],
  startGroupNo: number,
  vatRate: 0 | 8 | 10
): { linkedItems: QuotationItem[]; linkedRefs: QuotationItem[] } {
  const linkedRefs = referenceItems.map((ref, idx) => ({
    ...ref,
    hdnGroupNo: startGroupNo + idx,
  }));
  const linkedItems = mappedItems.map((it, idx) => {
    const ref = referenceItems[idx] ?? it;
    const baseAmount = computeLineAmounts(ref, vatRate).baseAmount;
    const inputInvoice = (ref.supplierName ?? it.supplierName ?? it.hdnInputInvoice ?? '').trim();
    return {
      ...it,
      itemNote: '',
      hdnInputInvoice: inputInvoice,
      hdnGroupNo: startGroupNo + idx,
      hdnTargetAmount: baseAmount,
    };
  });
  return { linkedItems, linkedRefs };
}

function memberSignature(entries: FlatRefEntry[]): string {
  return entries.map((e) => e.item.id || `idx-${e.globalIdx}`).join('|');
}

function cloneRefAsInvoiceItem(
  ref: QuotationItem,
  groupNo: number,
  vatRate: 0 | 8 | 10
): QuotationItem {
  const baseAmount = computeLineAmounts(ref, vatRate).baseAmount;
  return {
    ...ref,
    id: `hdn-item-${Date.now()}-${groupNo}-${Math.random().toString(36).slice(2, 6)}`,
    itemNote: '',
    hdnInputInvoice: (ref.supplierName ?? ref.hdnInputInvoice ?? '').trim(),
    hdnGroupNo: groupNo,
    hdnTargetAmount: baseAmount,
  };
}

/**
 * Assigns a new group number to the flattened reference item at
 * `targetGlobalIdx`, compacts all group numbers to contiguous `1..K`
 * (automatically shifting vacated subsequent numbers down by 1), and syncs
 * `draft.items` with merged/split `hdnTargetAmount` values.
 *
 * When a group becomes merged (or its membership changes with >= 2 items),
 * its `quantity` and `unitPrice` are cleared so the user can enter either one
 * and let the other auto-calculate to preserve the exact locked Thành tiền.
 */
export function regroupHdnDraft(
  draft: HdnDraft,
  targetGlobalIdx: number,
  nextGroupNo: number
): HdnDraft {
  const effectiveQuotes = getEffectiveSourceQuotes(draft);
  const entries = flattenEntries(effectiveQuotes);
  if (targetGlobalIdx < 0 || targetGlobalIdx >= entries.length) return draft;

  const oldCompactGroups = compactGroupNumbers(entries.map((e) => e.rawGroup));
  const currentGroup = oldCompactGroups[targetGlobalIdx]!;
  const sanitizedNext = Math.max(1, Math.floor(nextGroupNo));
  if (sanitizedNext === currentGroup) return draft;

  // Map old group -> its members (in order) and existing invoice item
  const oldMembersByGroup = new Map<number, FlatRefEntry[]>();
  entries.forEach((entry, idx) => {
    const g = oldCompactGroups[idx]!;
    const list = oldMembersByGroup.get(g) ?? [];
    list.push(entry);
    oldMembersByGroup.set(g, list);
  });

  const hasExplicitItemGroups = draft.items.some(
    (it) => typeof it.hdnGroupNo === 'number' && Number.isFinite(it.hdnGroupNo) && it.hdnGroupNo >= 1
  );
  const oldItemByGroup = new Map<number, QuotationItem>();
  const freeItems: QuotationItem[] = [];
  draft.items.forEach((it, idx) => {
    if (
      typeof it.hdnGroupNo === 'number' &&
      Number.isFinite(it.hdnGroupNo) &&
      it.hdnGroupNo >= 1
    ) {
      const g = Math.floor(it.hdnGroupNo);
      if (!oldItemByGroup.has(g)) oldItemByGroup.set(g, it);
    } else if (!hasExplicitItemGroups && idx < entries.length) {
      const g = idx + 1;
      if (!oldItemByGroup.has(g)) oldItemByGroup.set(g, it);
    } else {
      freeItems.push(it);
    }
  });

  // Lookup old invoice item by exact member signature so shifting group numbers
  // (e.g. 3 -> 2) preserves every edited field intact.
  const oldItemBySignature = new Map<string, QuotationItem>();
  oldMembersByGroup.forEach((mList, g) => {
    const item = oldItemByGroup.get(g);
    if (item) oldItemBySignature.set(memberSignature(mList), item);
  });

  // Apply requested group change and compact to contiguous 1..K
  const updatedRawGroups = [...oldCompactGroups];
  updatedRawGroups[targetGlobalIdx] = sanitizedNext;
  const newCompactGroups = compactGroupNumbers(updatedRawGroups);

  // Build updated sourceQuotes & referenceItems
  const nextRefBySq = effectiveQuotes.map((sq) => [...(sq.referenceItems ?? [])]);
  entries.forEach((entry, idx) => {
    const g = newCompactGroups[idx]!;
    nextRefBySq[entry.sqIdx]![entry.itemIdx] = {
      ...entry.item,
      hdnGroupNo: g,
    };
  });
  const nextSourceQuotes: HdnSourceQuoteLink[] = effectiveQuotes.map((sq, sqIdx) => ({
    ...sq,
    referenceItems: nextRefBySq[sqIdx] ?? [],
  }));
  const nextFlatRefItems = nextSourceQuotes.flatMap((sq) => sq.referenceItems ?? []);

  // Build new groups map (ordered 1..K)
  const newMembersByGroup = new Map<number, FlatRefEntry[]>();
  entries.forEach((entry, idx) => {
    const g = newCompactGroups[idx]!;
    const list = newMembersByGroup.get(g) ?? [];
    list.push(entry);
    newMembersByGroup.set(g, list);
  });
  const sortedNewGroups = Array.from(newMembersByGroup.keys()).sort((a, b) => a - b);

  const nextLinkedItems: QuotationItem[] = sortedNewGroups.map((g) => {
    const members = newMembersByGroup.get(g)!;
    const targetAmount = round2(
      members.reduce((sum, m) => sum + computeLineAmounts(m.item, draft.vatRate).baseAmount, 0)
    );
    const sig = memberSignature(members);
    const exactPrev = oldItemBySignature.get(sig);

    // 1) Identical membership (either untouched or shifted number like 3 -> 2): keep all edits!
    if (exactPrev) {
      return {
        ...exactPrev,
        hdnGroupNo: g,
        hdnTargetAmount: targetAmount,
      };
    }

    // 2) Single item whose group membership changed (e.g. split out from a merged group):
    //    restore crisp values from that reference item.
    if (members.length === 1) {
      return cloneRefAsInvoiceItem(members[0]!.item, g, draft.vatRate);
    }

    // 3) Newly merged group (or merged group whose member set changed):
    //    keep anchor item's wording/unit/VAT, update target Thành tiền, combine NCC, and clear qty & unit price.
    const firstMemberIdx = members[0]!.globalIdx;
    const anchorOldGroup = oldCompactGroups[firstMemberIdx]!;
    const anchor = oldItemByGroup.get(anchorOldGroup) ?? members[0]!.item;
    const combinedSuppliers = combineUniqueSuppliers(members.map((m) => m.item));
    return {
      ...anchor,
      id:
        oldItemByGroup.get(anchorOldGroup)?.id ||
        `hdn-item-${Date.now()}-${g}-${Math.random().toString(36).slice(2, 6)}`,
      hdnInputInvoice: combinedSuppliers || (anchor.hdnInputInvoice ?? '').trim(),
      quantity: 0,
      quantityInput: '',
      unitPrice: 0,
      unitPriceInput: '',
      hdnGroupNo: g,
      hdnTargetAmount: targetAmount,
    };
  });

  const nextItems = [...nextLinkedItems, ...freeItems];

  if (draft.sourceQuotes && draft.sourceQuotes.length > 0) {
    return {
      ...draft,
      sourceQuotes: nextSourceQuotes,
      referenceItems: nextFlatRefItems,
      items: nextItems,
    };
  }
  return {
    ...draft,
    referenceItems: nextFlatRefItems,
    items: nextItems,
  };
}

/**
 * Reconciles HĐN grouping and invoice lines after removing a linked Báo giá.
 * Drops lines that belonged exclusively to the removed BG, updates locked totals
 * on merged lines that lost items from the removed BG, and compacts group numbers.
 */
export function reconcileHdnAfterSourceRemoval(
  prev: HdnDraft,
  remainingLinks: HdnSourceQuoteLink[]
): HdnDraft {
  const prevEffective = getEffectiveSourceQuotes(prev);
  const prevEntries = flattenEntries(prevEffective);
  const prevCompactGroups = compactGroupNumbers(prevEntries.map((e) => e.rawGroup));

  const remainingKeys = new Set(remainingLinks.map((sq) => sq.sourceQuoteKey));
  const keptOldGroupByRefId = new Map<string, number>();
  prevEntries.forEach((e, idx) => {
    const sqKey = prevEffective[e.sqIdx]?.sourceQuoteKey ?? '';
    if (remainingKeys.has(sqKey) && e.item.id) {
      keptOldGroupByRefId.set(e.item.id, prevCompactGroups[idx]!);
    }
  });

  // Collect old invoice items by group number
  const oldItemByGroup = new Map<number, QuotationItem>();
  const freeItems: QuotationItem[] = [];
  prev.items.forEach((it) => {
    if (
      typeof it.hdnGroupNo === 'number' &&
      Number.isFinite(it.hdnGroupNo) &&
      it.hdnGroupNo >= 1
    ) {
      const g = Math.floor(it.hdnGroupNo);
      if (!oldItemByGroup.has(g)) oldItemByGroup.set(g, it);
    } else {
      freeItems.push(it);
    }
  });

  const remEntries = flattenEntries(remainingLinks);
  const rawRemGroups = remEntries.map((e) =>
    e.item.id && keptOldGroupByRefId.has(e.item.id) ? keptOldGroupByRefId.get(e.item.id)! : e.rawGroup
  );
  const compactedRemGroups = compactGroupNumbers(rawRemGroups);

  // Rewrite reference items with compacted hdnGroupNo
  const nextRefBySq = remainingLinks.map((sq) => [...(sq.referenceItems ?? [])]);
  remEntries.forEach((entry, idx) => {
    nextRefBySq[entry.sqIdx]![entry.itemIdx] = {
      ...entry.item,
      hdnGroupNo: compactedRemGroups[idx]!,
    };
  });
  const nextLinks = remainingLinks.map((sq, sqIdx) => ({
    ...sq,
    referenceItems: nextRefBySq[sqIdx] ?? [],
  }));

  // Count how many previous items belonged to each old group
  const prevCountByOldGroup = new Map<number, number>();
  prevCompactGroups.forEach((g) => prevCountByOldGroup.set(g, (prevCountByOldGroup.get(g) ?? 0) + 1));

  // Build new groups
  const newMembersByGroup = new Map<number, { entry: FlatRefEntry; oldGroup: number }[]>();
  remEntries.forEach((entry, idx) => {
    const newG = compactedRemGroups[idx]!;
    const oldG = rawRemGroups[idx]!;
    const list = newMembersByGroup.get(newG) ?? [];
    list.push({ entry, oldGroup: oldG });
    newMembersByGroup.set(newG, list);
  });

  const sortedNewGroups = Array.from(newMembersByGroup.keys()).sort((a, b) => a - b);
  const nextLinkedItems: QuotationItem[] = sortedNewGroups.map((newG) => {
    const members = newMembersByGroup.get(newG)!;
    const oldG = members[0]!.oldGroup;
    const targetAmount = round2(
      members.reduce((sum, m) => sum + computeLineAmounts(m.entry.item, prev.vatRate).baseAmount, 0)
    );
    const oldItem = oldItemByGroup.get(oldG);
    const lostSomeMember = (prevCountByOldGroup.get(oldG) ?? members.length) !== members.length;

    if (oldItem && !lostSomeMember) {
      return { ...oldItem, hdnGroupNo: newG, hdnTargetAmount: targetAmount };
    }
    if (members.length === 1) {
      return cloneRefAsInvoiceItem(members[0]!.entry.item, newG, prev.vatRate);
    }
    if (oldItem) {
      return {
        ...oldItem,
        quantity: 0,
        quantityInput: '',
        unitPrice: 0,
        unitPriceInput: '',
        hdnGroupNo: newG,
        hdnTargetAmount: targetAmount,
      };
    }
    return {
      ...members[0]!.entry.item,
      id: `hdn-item-${Date.now()}-${newG}-${Math.random().toString(36).slice(2, 6)}`,
      quantity: 0,
      quantityInput: '',
      unitPrice: 0,
      unitPriceInput: '',
      hdnGroupNo: newG,
      hdnTargetAmount: targetAmount,
    };
  });

  const primary = nextLinks[0]!;
  return {
    ...prev,
    sourceQuotes: nextLinks,
    sourceQuoteKey: primary.sourceQuoteKey,
    sourceQuoteNumber: nextLinks.map((sq) => sq.sourceQuoteNumber).filter(Boolean).join(', '),
    ...(primary.sourceArchivedId ? { sourceArchivedId: primary.sourceArchivedId } : {}),
    ...(primary.sourceRowNumber !== undefined ? { sourceRowNumber: primary.sourceRowNumber } : {}),
    ...(primary.sourceSheetUrl ? { sourceSheetUrl: primary.sourceSheetUrl } : {}),
    referenceItems: nextLinks.flatMap((sq) => sq.referenceItems ?? []),
    items: [...nextLinkedItems, ...freeItems],
  };
}

/**
 * Updates quantity on an HĐN item; if `hdnTargetAmount` is locked, automatically
 * recalculates `unitPrice` so Thành tiền stays strictly equal to `hdnTargetAmount`.
 */
export function applyHdnQuantityChange(
  prev: QuotationItem,
  nextRaw: string,
  evalValue: number | null
): QuotationItem {
  const isEmpty = nextRaw.trim() === '';
  const nextQty = isEmpty ? 0 : evalValue !== null ? Math.max(0, evalValue) : prev.quantity;

  if (prev.hdnTargetAmount !== undefined && Number.isFinite(prev.hdnTargetAmount)) {
    const target = round2(Math.max(0, prev.hdnTargetAmount));
    if (isEmpty || nextQty <= 0) {
      return {
        ...prev,
        quantityInput: nextRaw,
        quantity: 0,
        unitPrice: 0,
        unitPriceInput: '',
      };
    }
    const autoPrice = round4(target / nextQty);
    return {
      ...prev,
      quantityInput: nextRaw,
      quantity: nextQty,
      unitPrice: autoPrice,
      unitPriceInput: formatVnDecimal(autoPrice, 4),
    };
  }

  return {
    ...prev,
    quantityInput: nextRaw,
    quantity: nextQty,
  };
}

/**
 * Updates unit price on an HĐN item; if `hdnTargetAmount` is locked, automatically
 * recalculates `quantity` so Thành tiền stays strictly equal to `hdnTargetAmount`.
 */
export function applyHdnUnitPriceChange(
  prev: QuotationItem,
  nextRaw: string,
  evalValue: number | null
): QuotationItem {
  const isEmpty = nextRaw.trim() === '';
  const nextPrice = isEmpty ? 0 : evalValue !== null ? Math.max(0, evalValue) : prev.unitPrice;

  if (prev.hdnTargetAmount !== undefined && Number.isFinite(prev.hdnTargetAmount)) {
    const target = round2(Math.max(0, prev.hdnTargetAmount));
    if (isEmpty || nextPrice <= 0) {
      return {
        ...prev,
        unitPriceInput: nextRaw,
        unitPrice: 0,
        quantity: 0,
        quantityInput: '',
      };
    }
    const autoQty = round4(target / nextPrice);
    return {
      ...prev,
      unitPriceInput: nextRaw,
      unitPrice: nextPrice,
      quantity: autoQty,
      quantityInput: formatVnDecimal(autoQty, 4),
    };
  }

  return {
    ...prev,
    unitPriceInput: nextRaw,
    unitPrice: nextPrice,
  };
}
