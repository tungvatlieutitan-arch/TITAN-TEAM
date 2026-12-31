import {
  Building2,
  Eye,
  FilePlus2,
  FileText,
  Loader2,
  RotateCcw,
  Stamp,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeSearchText } from '../../services/taxLookup';
import type {
  ArchivedQuotation,
  DnttDraft,
  QuotationDraft,
  QuotationHistoryRecord,
  QuotationItem,
  SavedCustomer,
  SellerProfile,
} from '../../types/business';
import { getDefaultDensityForGrade, parseDecimalInput } from '../../utils/materialCatalog';
import {
  formatIsoToday,
  formatVnd,
  isSameTaxCode,
  readVietnameseMoney,
} from '../../utils/vietnameseMoney';
import { HistoryQuotePreviewModal } from '../quotation/HistoryQuotePreviewModal';
import {
  computeDocumentTotals,
  formatViDateFromIso,
  groupQuotationHistory,
  parseVatLabel,
  parseViDateToIso,
  type GroupedQuotationHistory,
} from '../quotation/quotationHelpers';
import { DnttPreview } from './DnttPreview';

const A4_PREVIEW_WIDTH_PX = 794;
export const DEFAULT_DNTT_ACTION_TEXT = 'cắt và giao hàng cho bên mua';

type DnttCompanyQuoteEntry =
  | {
      kind: 'archived';
      key: string;
      quoteNumber: string;
      dateSort: string;
      dateLabel: string;
      customerName: string;
      customerTaxCode: string;
      itemCount: number;
      totalAmount: number;
      archived: ArchivedQuotation;
    }
  | {
      kind: 'sheet';
      key: string;
      quoteNumber: string;
      dateSort: string;
      dateLabel: string;
      customerName: string;
      customerTaxCode: string;
      itemCount: number;
      totalAmount: number;
      group: GroupedQuotationHistory;
    };

function normalizeDateSort(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const vi = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (vi?.[1] && vi[2] && vi[3]) {
    return `${vi[3]}-${vi[2].padStart(2, '0')}-${vi[1].padStart(2, '0')}`;
  }
  return trimmed;
}

function buildQuoteDraftFromGroup(group: GroupedQuotationHistory): QuotationDraft {
  const mappedItems: QuotationItem[] = group.items.map((rec, idx) => {
    const { vatRate, vatIncluded } = parseVatLabel(rec.vatLabel);
    const rawQty = String(rec.quantity ?? '').trim();
    const parsedQty = rawQty ? parseDecimalInput(rawQty) : 1;
    const quantity = Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : 1;
    const defaultDensity = getDefaultDensityForGrade(rec.materialGrade);
    return {
      id: rec.id || `dntt-quote-preview-${idx}`,
      name: rec.itemName,
      unit: rec.unit,
      quantity,
      quantityInput: '',
      unitPrice: Number(rec.unitPrice) || 0,
      unitPriceInput: '',
      vatRate,
      vatIncluded,
      materialGrade: rec.materialGrade,
      materialShape: rec.materialShape,
      materialDims: rec.dimsMap ? { ...rec.dimsMap } : {},
      materialDensity: defaultDensity !== null ? String(defaultDensity) : '',
      itemNote: '',
    };
  });
  return {
    documentTitle: 'BẢNG BÁO GIÁ',
    quoteNumber: group.quoteNumber,
    quoteDate: parseViDateToIso(group.quoteDate) ?? formatIsoToday(),
    validDays: 0,
    vatRate: 10,
    highlightNotes: '',
    notes: '',
    customerId: null,
    customerName: group.customerName || '',
    customerTaxCode: group.customerTaxCode || '',
    customerAddress: '',
    customerContact: '',
    customerPhone: '',
    customerEmail: '',
    deliveryTime: '',
    deliveryLocation: '',
    origin: '',
    paymentMethod: '',
    paymentTerm: '',
    showStamp: false,
    signerTitle: '',
    signerName: '',
    items: mappedItems,
  };
}

function computeQuoteGrandTotal(entry: DnttCompanyQuoteEntry): number {
  if (entry.kind === 'archived' && entry.archived.draft) {
    return computeDocumentTotals(entry.archived.draft.items, entry.archived.draft.vatRate)
      .grandTotal;
  }
  if (entry.kind === 'sheet') {
    const draft = buildQuoteDraftFromGroup(entry.group);
    const computed = computeDocumentTotals(draft.items, draft.vatRate).grandTotal;
    return computed > 0 ? computed : entry.totalAmount;
  }
  return entry.totalAmount;
}

interface DnttTabProps {
  customers: SavedCustomer[];
  seller: SellerProfile;
  draft: DnttDraft;
  onUpdateDraft: (updater: (prev: DnttDraft) => DnttDraft) => void;
  onResetDraft: () => void;
  printSheetRef: React.RefObject<HTMLElement | null>;
  pdfStatus: { kind: 'success' | 'error' | 'info'; text: string } | null;
  archivedQuotes: ArchivedQuotation[];
  quotationHistory: QuotationHistoryRecord[];
  onPageBreaksChange?: (breaksPx: number[], sourceHeightPx: number) => void;
}

export function DnttTab({
  customers,
  seller,
  draft,
  onUpdateDraft,
  onResetDraft,
  printSheetRef,
  pdfStatus,
  archivedQuotes,
  quotationHistory,
  onPageBreaksChange,
}: DnttTabProps) {
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const customerPickerRef = useRef<HTMLDivElement>(null);

  const [selectedCompany, setSelectedCompany] = useState<SavedCustomer | null>(null);
  const [companyQuotesModalOpen, setCompanyQuotesModalOpen] = useState(false);
  const [quotePreviewState, setQuotePreviewState] = useState<{
    entry: DnttCompanyQuoteEntry;
    draft: QuotationDraft;
  } | null>(null);
  const [isOpeningPreview, setIsOpeningPreview] = useState<string | null>(null);

  const previewViewportRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(1);
  const [sheetHeight, setSheetHeight] = useState(1123);

  // Close customer dropdown on outside click
  useEffect(() => {
    if (!customerPickerOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (customerPickerRef.current && !customerPickerRef.current.contains(e.target as Node)) {
        setCustomerPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [customerPickerOpen]);

  // Measure preview viewport to scale A4 sheet smoothly
  useEffect(() => {
    const vp = previewViewportRef.current;
    if (!vp) return;
    const update = () => {
      const sheetEl = printSheetRef.current;
      const measuredHeight = sheetEl ? sheetEl.offsetHeight : 0;
      const availableWidth = vp.clientWidth - 16;
      const widthScale =
        availableWidth > 0 ? Math.min(1, availableWidth / A4_PREVIEW_WIDTH_PX) : 1;

      const isDesktopSticky = window.innerWidth >= 1280;
      let nextScale = widthScale;
      if (isDesktopSticky && measuredHeight > 0) {
        const availableHeight = Math.max(420, window.innerHeight - 112);
        const heightScale = availableHeight / measuredHeight;
        nextScale = Math.min(widthScale, Math.max(0.62, heightScale));
      }

      setPreviewScale(nextScale);
      if (sheetEl) {
        setSheetHeight(measuredHeight);
        onPageBreaksChange?.([], measuredHeight);
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(vp);
    if (printSheetRef.current) ro.observe(printSheetRef.current);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [printSheetRef, onPageBreaksChange, draft]);

  const filteredCustomers = useMemo(() => {
    const norm = normalizeSearchText(customerSearch);
    if (!norm) return customers.slice(0, 30);
    return customers
      .filter((c) =>
        normalizeSearchText(`${c.companyName} ${c.taxCode} ${c.address} ${c.phone}`).includes(norm)
      )
      .slice(0, 30);
  }, [customers, customerSearch]);

  // All non-index-only quotes matching the selected company
  const matchingQuotes = useMemo<DnttCompanyQuoteEntry[]>(() => {
    if (!selectedCompany) return [];
    const targetTax = selectedCompany.taxCode.trim();
    const targetNameNorm = normalizeSearchText(selectedCompany.companyName);
    const matchesCompany = (taxCode: string, companyName: string) => {
      if (targetTax && taxCode.trim()) {
        return isSameTaxCode(targetTax, taxCode);
      }
      if (targetNameNorm && companyName.trim()) {
        return normalizeSearchText(companyName) === targetNameNorm;
      }
      return false;
    };

    const out: DnttCompanyQuoteEntry[] = [];
    const seenKeys = new Set<string>();

    for (const arch of archivedQuotes) {
      if (arch.recordType === 'bbgn') continue;
      const code = (arch.quoteNumber || '').trim();
      const dateSort = normalizeDateSort(arch.quoteDate || '');
      const key = `${dateSort}||${code.toLocaleUpperCase('vi')}`;
      seenKeys.add(key);
      // Exclude index-only quotes (those without full draft data)
      if (!arch.draft) continue;
      if (!matchesCompany(arch.customerTaxCode || '', arch.customerName || '')) continue;
      const total = computeDocumentTotals(arch.draft.items, arch.draft.vatRate).grandTotal;
      out.push({
        kind: 'archived',
        key: `arch:${arch.id}`,
        quoteNumber: code,
        dateSort,
        dateLabel: formatViDateFromIso(dateSort) || arch.quoteDate || '',
        customerName: arch.customerName || selectedCompany.companyName,
        customerTaxCode: arch.customerTaxCode || selectedCompany.taxCode,
        itemCount: arch.draft.items.length || arch.itemCount || 0,
        totalAmount: total > 0 ? total : arch.totalAmount || 0,
        archived: arch,
      });
    }

    const groups = groupQuotationHistory(quotationHistory);
    for (const group of groups) {
      const code = (group.quoteNumber || '').trim();
      const dateSort = parseViDateToIso(group.quoteDate) || normalizeDateSort(group.quoteDate || '');
      const key = `${dateSort}||${code.toLocaleUpperCase('vi')}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      if (!matchesCompany(group.customerTaxCode || '', group.customerName || '')) continue;
      const draftFromGroup = buildQuoteDraftFromGroup(group);
      const total = computeDocumentTotals(draftFromGroup.items, draftFromGroup.vatRate).grandTotal;
      out.push({
        kind: 'sheet',
        key: `sheet:${group.key}`,
        quoteNumber: code,
        dateSort,
        dateLabel: group.quoteDate || formatViDateFromIso(dateSort),
        customerName: group.customerName || selectedCompany.companyName,
        customerTaxCode: group.customerTaxCode || selectedCompany.taxCode,
        itemCount: group.items.length,
        totalAmount: total > 0 ? total : group.totalAmount || 0,
        group,
      });
    }

    return out.sort((a, b) => b.dateSort.localeCompare(a.dateSort));
  }, [selectedCompany, archivedQuotes, quotationHistory]);

  function getQuotesForCustomer(customer: SavedCustomer): number {
    const targetTax = customer.taxCode.trim();
    const targetNameNorm = normalizeSearchText(customer.companyName);
    const matchesCompany = (taxCode: string, companyName: string) => {
      if (targetTax && taxCode.trim()) return isSameTaxCode(targetTax, taxCode);
      if (targetNameNorm && companyName.trim()) {
        return normalizeSearchText(companyName) === targetNameNorm;
      }
      return false;
    };
    const seenKeys = new Set<string>();
    let count = 0;
    for (const arch of archivedQuotes) {
      if (arch.recordType === 'bbgn') continue;
      const code = (arch.quoteNumber || '').trim();
      const dateSort = normalizeDateSort(arch.quoteDate || '');
      seenKeys.add(`${dateSort}||${code.toLocaleUpperCase('vi')}`);
      if (!arch.draft) continue;
      if (matchesCompany(arch.customerTaxCode || '', arch.customerName || '')) count++;
    }
    const groups = groupQuotationHistory(quotationHistory);
    for (const group of groups) {
      const code = (group.quoteNumber || '').trim();
      const dateSort = parseViDateToIso(group.quoteDate) || normalizeDateSort(group.quoteDate || '');
      const key = `${dateSort}||${code.toLocaleUpperCase('vi')}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      if (matchesCompany(group.customerTaxCode || '', group.customerName || '')) count++;
    }
    return count;
  }

  function handleSelectCustomer(customer: SavedCustomer) {
    setCustomerPickerOpen(false);
    setCustomerSearch('');
    const quoteCount = getQuotesForCustomer(customer);
    if (quoteCount === 0) {
      // No non-index quotes -> just fill company info directly
      setSelectedCompany(null);
      onUpdateDraft((prev) => ({
        ...prev,
        customerId: customer.id,
        customerName: customer.companyName,
        customerTaxCode: customer.taxCode,
      }));
      return;
    }
    setSelectedCompany(customer);
    setCompanyQuotesModalOpen(true);
  }

  function handleApplyCompanyOnly(customer: SavedCustomer) {
    onUpdateDraft((prev) => ({
      ...prev,
      customerId: customer.id,
      customerName: customer.companyName,
      customerTaxCode: customer.taxCode,
    }));
    setCompanyQuotesModalOpen(false);
  }

  function handleApplyQuoteEntry(entry: DnttCompanyQuoteEntry) {
    const grandTotal = computeQuoteGrandTotal(entry);
    onUpdateDraft((prev) => ({
      ...prev,
      customerId: selectedCompany?.id ?? prev.customerId,
      customerName: entry.customerName || selectedCompany?.companyName || prev.customerName,
      customerTaxCode:
        entry.customerTaxCode || selectedCompany?.taxCode || prev.customerTaxCode,
      quoteNumber: entry.quoteNumber,
      invoiceNumber: '',
      paymentAmount: Math.round(grandTotal),
    }));
    setCompanyQuotesModalOpen(false);
  }

  function handlePreviewEntry(entry: DnttCompanyQuoteEntry) {
    setIsOpeningPreview(entry.key);
    try {
      const qDraft =
        entry.kind === 'archived' && entry.archived.draft
          ? entry.archived.draft
          : entry.kind === 'sheet'
            ? buildQuoteDraftFromGroup(entry.group)
            : null;
      if (qDraft) {
        setQuotePreviewState({ entry, draft: qDraft });
      }
    } finally {
      setIsOpeningPreview(null);
    }
  }

  const amountDisplayValue = draft.paymentAmount > 0 ? formatVnd(draft.paymentAmount) : '';

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="no-print border-b border-[#DCE6EA] py-6">
        <div className="flex flex-col gap-3.5">
          <h1 className="text-2xl font-bold tracking-tight text-[#16232E] sm:text-3xl">
            GIẤY ĐNTT — Đề nghị thanh toán
          </h1>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setSelectedCompany(null);
                onResetDraft();
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#0F8C7D]/35 bg-[#EBF7F5] px-3.5 text-sm font-medium text-[#0C7568] transition-colors hover:bg-[#DCF1ED] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Tạo mới</span>
            </button>
          </div>
        </div>
      </div>

      {/* Status Alert */}
      {pdfStatus && (
        <div
          role={pdfStatus.kind === 'error' ? 'alert' : 'status'}
          className={`no-print rounded-lg border px-4 py-2.5 text-xs font-medium ${
            pdfStatus.kind === 'error'
              ? 'border-[#F2C7C1] bg-[#FDF2F0] text-[#C93B2B]'
              : pdfStatus.kind === 'success'
                ? 'border-[#BFE5DC] bg-[#EBF7F5] text-[#0C7568]'
                : 'border-[#DCE6EA] bg-[#F6FAFB] text-[#334857]'
          }`}
        >
          {pdfStatus.text}
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(400px,1fr)_820px] items-start">
        {/* Left: Form Editor */}
        <div className="no-print space-y-4">
          <section className="rounded-xl border border-[#DCE6EA] bg-white p-4 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#16232E]">Thông tin đề nghị thanh toán</h2>

              <div ref={customerPickerRef} className="relative">
                <button
                  type="button"
                  onClick={() => setCustomerPickerOpen((prev) => !prev)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#0F8C7D]/35 bg-[#EBF7F5] px-2.5 text-xs font-semibold text-[#0C7568] transition-colors hover:bg-[#DCF1ED]"
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Chọn từ danh sách khách hàng</span>
                </button>

                {customerPickerOpen && (
                  <div className="absolute right-0 top-full z-30 mt-1.5 w-[340px] max-w-[90vw] rounded-xl border border-[#DCE6EA] bg-white p-2.5 shadow-xl">
                    <input
                      type="text"
                      autoFocus
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Tìm theo tên công ty, MST..."
                      className="h-8 w-full rounded-md border border-[#DCE6EA] bg-[#F6FAFB] px-2.5 text-xs text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                    />
                    <div className="mt-2 max-h-64 overflow-y-auto divide-y divide-[#EFF5F7]">
                      {filteredCustomers.length === 0 ? (
                        <p className="py-4 text-center text-xs text-[#8496A4]">
                          Không tìm thấy khách hàng phù hợp.
                        </p>
                      ) : (
                        filteredCustomers.map((c) => {
                          const qCount = getQuotesForCustomer(c);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => handleSelectCustomer(c)}
                              className="flex w-full items-start justify-between gap-2 px-2 py-2 text-left text-xs transition-colors hover:bg-[#EBF7F5]/60 rounded"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-semibold text-[#16232E]">
                                  {c.companyName}
                                </div>
                                <div className="mt-0.5 font-mono text-[11px] text-[#556877]">
                                  MST: {c.taxCode || '—'}
                                </div>
                              </div>
                              {qCount > 0 && (
                                <span className="shrink-0 rounded bg-[#EBF7F5] px-1.5 py-0.5 text-[10px] font-semibold text-[#0C7568] tabular-nums">
                                  {qCount} BG
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#556877]">Tên đơn vị</label>
              <input
                type="text"
                value={draft.customerName}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({ ...prev, customerName: e.target.value }))
                }
                placeholder="Nhập tên công ty khách hàng"
                className="h-9 w-full rounded-lg border border-[#DCE6EA] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#556877]">
                  Số báo giá
                </label>
                <input
                  type="text"
                  value={draft.quoteNumber}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({ ...prev, quoteNumber: e.target.value }))
                  }
                  placeholder="Đề nghị thanh toán theo số Báo giá"
                  className="h-9 w-full rounded-lg border border-[#DCE6EA] px-3 font-mono text-xs text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#556877]">Số HĐ</label>
                <input
                  type="text"
                  value={draft.invoiceNumber}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({ ...prev, invoiceNumber: e.target.value }))
                  }
                  placeholder="Đề nghị thanh toán theo số Hóa đơn"
                  className="h-9 w-full rounded-lg border border-[#DCE6EA] px-3 font-mono text-xs text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#556877]">
                Số tiền thanh toán (VNĐ)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={amountDisplayValue}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/\D/g, '');
                  const nextAmount = digitsOnly ? Number(digitsOnly) : 0;
                  onUpdateDraft((prev) => ({
                    ...prev,
                    paymentAmount: Number.isFinite(nextAmount) ? nextAmount : 0,
                  }));
                }}
                placeholder="0"
                className="h-9 w-full rounded-lg border border-[#DCE6EA] px-3 text-right font-mono text-sm font-semibold text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:outline-none"
              />
              {draft.paymentAmount > 0 && (
                <p className="mt-1 text-xs italic text-[#556877]">
                  Bằng chữ: {readVietnameseMoney(draft.paymentAmount)}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#556877]">Tiến hành</label>
              <input
                type="text"
                value={draft.actionText}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({ ...prev, actionText: e.target.value }))
                }
                placeholder={DEFAULT_DNTT_ACTION_TEXT}
                className="h-9 w-full rounded-lg border border-[#DCE6EA] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>

            <div className="border-t border-[#EFF5F7] pt-3">
              <button
                type="button"
                onClick={() =>
                  onUpdateDraft((prev) => ({ ...prev, showStamp: !prev.showStamp }))
                }
                className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
                  draft.showStamp
                    ? 'border-[#CC0000] bg-[#FDF2F0] text-[#CC0000]'
                    : 'border-[#DCE6EA] bg-[#F6FAFB] text-[#334857] hover:bg-[#EFF5F7]'
                }`}
              >
                <Stamp className="h-4 w-4" aria-hidden="true" />
                <span>{draft.showStamp ? 'Đang đóng mộc công ty' : 'Đóng mộc công ty'}</span>
              </button>
            </div>
          </section>
        </div>

        {/* Right: Sticky Live A4 Preview */}
        <div
          ref={previewViewportRef}
          className="overflow-hidden rounded-xl border border-[#DCE6EA] bg-[#DCE4E8] p-2 sm:p-3 xl:sticky xl:top-[76px] xl:max-h-[calc(100vh-88px)] xl:overflow-y-auto"
        >
          <div
            style={{ height: `${Math.ceil(sheetHeight * previewScale)}px` }}
            className="relative mx-auto flex justify-center overflow-hidden"
          >
            <div
              style={{
                width: `${A4_PREVIEW_WIDTH_PX}px`,
                transform: `scale(${previewScale})`,
                transformOrigin: 'top center',
              }}
            >
              <DnttPreview printSheetRef={printSheetRef} draft={draft} seller={seller} />
            </div>
          </div>
        </div>
      </div>

      {/* Company Quotes Picker Modal (excludes index-only quotes) */}
      {companyQuotesModalOpen && selectedCompany && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Chọn báo giá của công ty"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCompanyQuotesModalOpen(false);
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/50 p-3 backdrop-blur-[1px] sm:p-5"
        >
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#DCE6EA] bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#DCE6EA] px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 text-base font-bold text-[#16232E]">
                  <Building2 className="h-4.5 w-4.5 shrink-0 text-[#0F8C7D]" aria-hidden="true" />
                  <span className="truncate">{selectedCompany.companyName}</span>
                </h2>
                <p className="mt-0.5 text-xs text-[#556877]">
                  Chọn 1 báo giá để tự động điền số báo giá &amp; tổng thanh toán (đã bỏ qua các báo giá ở trạng thái chỉ mục).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompanyQuotesModalOpen(false)}
                aria-label="Đóng cửa sổ"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#556877] hover:bg-[#EFF5F7] hover:text-[#16232E]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
              {matchingQuotes.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-center text-sm text-[#556877]">
                  <FileText className="mb-2 h-8 w-8 text-[#B5C6CE]" aria-hidden="true" />
                  <p>Không còn báo giá đầy đủ nào cho công ty này.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {matchingQuotes.map((entry) => {
                    const busy = isOpeningPreview === entry.key;
                    return (
                      <div
                        key={entry.key}
                        onClick={() => handleApplyQuoteEntry(entry)}
                        title="Nhấn để chọn báo giá này"
                        className="flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DCE6EA] bg-white p-3 transition-colors hover:border-[#0F8C7D]/60 hover:bg-[#F6FAFB]/70"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[#0F8C7D]">
                              {entry.quoteNumber || 'Chưa đặt số BG'}
                            </span>
                            {entry.dateLabel && (
                              <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 font-mono text-[11px] text-[#556877]">
                                {entry.dateLabel}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#556877] tabular-nums">
                            {entry.itemCount} hạng mục · Tổng thanh toán:{' '}
                            <span className="font-semibold text-[#16232E]">
                              {formatVnd(entry.totalAmount)} đ
                            </span>
                          </p>
                        </div>

                        <div
                          className="flex items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handlePreviewEntry(entry)}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] disabled:opacity-60"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Eye className="h-3.5 w-3.5 text-[#556877]" aria-hidden="true" />
                            )}
                            <span>Xem</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApplyQuoteEntry(entry)}
                            className="inline-flex h-8 items-center gap-1 rounded-md bg-[#0F8C7D] px-3 text-xs font-semibold text-white hover:bg-[#0C7568]"
                          >
                            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Chọn BG</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE6EA] bg-[#F6FAFB] px-5 py-3">
              <button
                type="button"
                onClick={() => handleApplyCompanyOnly(selectedCompany)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-xs font-semibold text-[#16232E] hover:bg-[#EFF5F7]"
              >
                <span>Chỉ lấy thông tin công ty</span>
              </button>
              <button
                type="button"
                onClick={() => setCompanyQuotesModalOpen(false)}
                className="inline-flex h-9 items-center rounded-lg px-3.5 text-xs font-medium text-[#556877] hover:bg-[#EFF5F7]"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quote Quick Preview Modal */}
      {quotePreviewState && (
        <HistoryQuotePreviewModal
          open={Boolean(quotePreviewState)}
          sourceKind={quotePreviewState.entry.kind}
          quoteNumber={quotePreviewState.entry.quoteNumber}
          quoteDateLabel={quotePreviewState.entry.dateLabel}
          customerName={quotePreviewState.entry.customerName}
          draft={quotePreviewState.draft}
          seller={seller}
          onClose={() => setQuotePreviewState(null)}
          onDuplicate={() => {
            const target = quotePreviewState.entry;
            setQuotePreviewState(null);
            handleApplyQuoteEntry(target);
          }}
          duplicateLabel="Chọn BG này"
          duplicateIcon="create"
        />
      )}
    </div>
  );
}
