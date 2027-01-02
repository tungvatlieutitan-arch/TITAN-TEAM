import { Clock, Eye, FilePlus2, FileText, Loader2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  ArchivedBbgn,
  ArchivedQuotation,
  BbgnDraft,
  QuotationDefaults,
  QuotationDraft,
  QuotationItem,
  SavedCustomer,
  SellerProfile,
} from '../../types/business';
import { getDefaultDensityForGrade, parseDecimalInput } from '../../utils/materialCatalog';
import { formatIsoToday, formatVnd, isSameTaxCode } from '../../utils/vietnameseMoney';
import { HistoryQuotePreviewModal } from '../quotation/HistoryQuotePreviewModal';
import { BbgnQuoteBatchesModal } from './BbgnQuoteBatchesModal';
import {
  parseVatLabel,
  parseViDateToIso,
  type GroupedQuotationHistory,
} from '../quotation/quotationHelpers';

export type PendingCompanyQuoteEntry =
  | {
      kind: 'archived';
      key: string;
      sourceQuoteKey: string;
      quoteNumber: string;
      dateSort: string;
      dateLabel: string;
      customerName: string;
      customerTaxCode: string;
      itemCount: number;
      totalAmount: number;
      bbgnStatus?: 'none' | 'partial';
      bbgnCount?: number;
      batches?: ArchivedBbgn[];
      archived: ArchivedQuotation;
    }
  | {
      kind: 'sheet';
      key: string;
      sourceQuoteKey: string;
      quoteNumber: string;
      dateSort: string;
      dateLabel: string;
      customerName: string;
      customerTaxCode: string;
      itemCount: number;
      totalAmount: number;
      bbgnStatus?: 'none' | 'partial';
      bbgnCount?: number;
      batches?: ArchivedBbgn[];
      group: GroupedQuotationHistory;
    };

interface BbgnCustomerQuotesModalProps {
  open: boolean;
  customer: SavedCustomer | null;
  pendingQuotes: PendingCompanyQuoteEntry[];
  seller: SellerProfile;
  customers: SavedCustomer[];
  quotationDefaults: QuotationDefaults;
  onSelectQuote: (
    entry: PendingCompanyQuoteEntry,
    existingBatches?: BbgnDraft[]
  ) => Promise<void> | void;
  onOpenBatch: (record: ArchivedBbgn, mode: 'reopen' | 'duplicate') => Promise<void> | void;
  onDeleteBbgnBatch: (record: ArchivedBbgn) => Promise<void> | void;
  onToggleQuoteBbgnCompleted: (
    archived: ArchivedQuotation,
    completed: boolean
  ) => Promise<void> | void;
  onStartEmptyBbgn: (customer: SavedCustomer) => void;
  onEnsureArchivedLoaded: (archived: ArchivedQuotation) => Promise<ArchivedQuotation | null>;
  onClose: () => void;
}

export function BbgnCustomerQuotesModal({
  open,
  customer,
  pendingQuotes,
  seller,
  customers,
  quotationDefaults: _quotationDefaults,
  onSelectQuote,
  onOpenBatch,
  onDeleteBbgnBatch,
  onToggleQuoteBbgnCompleted,
  onStartEmptyBbgn,
  onEnsureArchivedLoaded,
  onClose,
}: BbgnCustomerQuotesModalProps) {
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [previewLoadingKey, setPreviewLoadingKey] = useState<string | null>(null);
  const [previewEntry, setPreviewEntry] = useState<PendingCompanyQuoteEntry | null>(null);
  const [batchesEntry, setBatchesEntry] = useState<PendingCompanyQuoteEntry | null>(null);

  const previewDraft = useMemo<QuotationDraft | null>(() => {
    if (!previewEntry) return null;
    if (previewEntry.kind === 'archived') {
      return previewEntry.archived.draft ?? null;
    }
    const group = previewEntry.group;
    const matchedCustomer = group.customerTaxCode
      ? customers.find((c) => isSameTaxCode(c.taxCode, group.customerTaxCode))
      : undefined;
    const mappedItems: QuotationItem[] = group.items.map((rec, idx) => {
      const { vatRate, vatIncluded } = parseVatLabel(rec.vatLabel);
      const rawQty = String(rec.quantity ?? '').trim();
      const parsedQty = rawQty ? parseDecimalInput(rawQty) : 1;
      const quantity = Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : 1;
      const defaultDensity = getDefaultDensityForGrade(rec.materialGrade);
      return {
        id: rec.id || `cust-preview-item-${idx}`,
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
      customerId: matchedCustomer?.id ?? null,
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
  }, [previewEntry, customers]);

  if (!open || !customer) return null;

  async function handlePreview(entry: PendingCompanyQuoteEntry) {
    if (entry.kind === 'sheet' || entry.archived.draft) {
      setPreviewEntry(entry);
      return;
    }
    setPreviewLoadingKey(entry.key);
    try {
      const loaded = await onEnsureArchivedLoaded(entry.archived);
      if (loaded?.draft) {
        setPreviewEntry({ ...entry, archived: loaded });
      }
    } finally {
      setPreviewLoadingKey(null);
    }
  }

  async function handleChooseQuote(entry: PendingCompanyQuoteEntry) {
    setPreviewEntry(null);
    setLoadingKey(entry.key);
    try {
      await onSelectQuote(entry);
      onClose();
    } finally {
      setLoadingKey(null);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bbgn-customer-suggest-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 p-4 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#DCE6EA] bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#DCE6EA] px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 shrink-0 text-[#0F8C7D]" aria-hidden="true" />
              <h2
                id="bbgn-customer-suggest-title"
                className="truncate text-base font-semibold text-[#16232E]"
              >
                Báo giá chưa lập BBGN
              </h2>
            </div>
            <p className="mt-0.5 truncate text-xs text-[#556877]">
              <span className="font-semibold text-[#16232E]">{customer.companyName}</span>
              {customer.taxCode ? (
                <span className="ml-2 font-mono text-[#0F8C7D]">MST: {customer.taxCode}</span>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng gợi ý báo giá"
            className="rounded-md p-1 text-[#556877] hover:bg-[#F6FAFB] hover:text-[#16232E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFF5F7] bg-[#F6FAFB] px-5 py-2.5 text-xs text-[#556877]">
          <span>
            Tìm thấy{' '}
            <strong className="font-mono text-[#16232E]">{pendingQuotes.length}</strong> báo giá
            chưa lập BBGN hoặc đang giao dở của công ty này.
          </span>
          <button
            type="button"
            onClick={() => {
              onStartEmptyBbgn(customer);
              onClose();
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#E5C97B] bg-[#FFF8DC] px-3 text-xs font-semibold text-[#7A5400] transition-colors hover:bg-[#FEF0B8] whitespace-nowrap"
          >
            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Lập BBGN chưa có BG</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="space-y-2.5">
            {pendingQuotes.map((entry) => {
              const isBusy = loadingKey === entry.key;
              const isPreviewBusy = previewLoadingKey === entry.key;
              return (
                <div
                  key={entry.key}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DCE6EA] bg-white px-3.5 py-2.5 hover:bg-[#F6FAFB]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#16232E]">
                        {entry.quoteNumber || 'Chưa đặt số BG'}
                      </span>
                      <span className="text-[11px] text-[#8496A4] tabular-nums">
                        {entry.dateLabel}
                      </span>
                      <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 text-[10px] font-medium text-[#0C7568]">
                        {entry.itemCount} hạng mục
                      </span>
                      {entry.bbgnStatus === 'partial' && (
                        <span className="rounded border border-[#E5C97B] bg-[#FFF8DC] px-1.5 py-0.5 text-[10px] font-semibold text-[#7A5400]">
                          Đang giao ({entry.bbgnCount ?? 1})
                        </span>
                      )}
                    </div>
                    {entry.totalAmount > 0 && (
                      <div className="mt-0.5 font-mono text-[11px] font-semibold text-[#0F8C7D] tabular-nums">
                        {formatVnd(entry.totalAmount)} đ
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={loadingKey !== null || previewLoadingKey !== null}
                      onClick={() => void handlePreview(entry)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap"
                    >
                      {isPreviewBusy ? (
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin text-[#0F8C7D]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Eye className="h-3.5 w-3.5 text-[#556877]" aria-hidden="true" />
                      )}
                      <span>Xem</span>
                    </button>

                    <button
                      type="button"
                      disabled={loadingKey !== null || previewLoadingKey !== null}
                      onClick={() => {
                        if (entry.bbgnStatus === 'partial') {
                          setBatchesEntry(entry);
                        } else {
                          void handleChooseQuote(entry);
                        }
                      }}
                      className={
                        entry.bbgnStatus === 'partial'
                          ? 'inline-flex h-8 items-center gap-1.5 rounded-md border border-[#E5C97B] bg-[#FFF8DC] px-3 text-xs font-semibold text-[#7A5400] transition-colors hover:bg-[#FEF0B8] disabled:opacity-60 whitespace-nowrap'
                          : 'inline-flex h-8 items-center gap-1.5 rounded-md border border-[#DCE6EA] bg-white px-3 text-xs font-semibold text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap'
                      }
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F8C7D]" aria-hidden="true" />
                      ) : entry.bbgnStatus === 'partial' ? (
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <FilePlus2 className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                      )}
                      <span>
                        {entry.bbgnStatus === 'partial'
                          ? `Đang giao (${entry.bbgnCount ?? 1})`
                          : 'Lập BBGN từ BG này'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {previewEntry && previewDraft && (
        <HistoryQuotePreviewModal
          open
          sourceKind={previewEntry.kind}
          quoteNumber={previewEntry.quoteNumber}
          quoteDateLabel={previewEntry.dateLabel}
          customerName={previewEntry.customerName}
          draft={previewDraft}
          seller={seller}
          onClose={() => setPreviewEntry(null)}
          onDuplicate={() => {
            if (previewEntry.bbgnStatus === 'partial') {
              setPreviewEntry(null);
              setBatchesEntry(previewEntry);
            } else {
              void handleChooseQuote(previewEntry);
            }
          }}
          duplicateLabel={
            previewEntry.bbgnStatus === 'partial'
              ? `Đang giao (${previewEntry.bbgnCount ?? 1})`
              : 'Lập BBGN từ BG này'
          }
          duplicateIcon={previewEntry.bbgnStatus === 'partial' ? 'reopen' : 'create'}
          duplicateVariant="white"
        />
      )}

      {batchesEntry && (
        <BbgnQuoteBatchesModal
          open
          quoteNumber={batchesEntry.quoteNumber}
          quoteDateLabel={batchesEntry.dateLabel}
          customerName={batchesEntry.customerName}
          customerTaxCode={batchesEntry.customerTaxCode}
          sourceQuoteKey={batchesEntry.sourceQuoteKey}
          archived={batchesEntry.kind === 'archived' ? batchesEntry.archived : null}
          batches={batchesEntry.batches ?? []}
          quoteTotal={batchesEntry.totalAmount}
          isSecondaryLink={Boolean(
            batchesEntry.kind === 'archived' && batchesEntry.archived.id.startsWith('lookup-')
          )}
          isCompleted={false}
          onEnsureArchivedLoaded={onEnsureArchivedLoaded}
          onOpenBatch={async (rec, mode) => {
            await onOpenBatch(rec, mode);
            setBatchesEntry(null);
            onClose();
          }}
          onDeleteBatch={onDeleteBbgnBatch}
          onCreateNewBatch={async (existingBatches) => {
            await onSelectQuote(batchesEntry, existingBatches);
            setBatchesEntry(null);
            onClose();
          }}
          onToggleCompleted={async (completed) => {
            if (batchesEntry.kind === 'archived') {
              await onToggleQuoteBbgnCompleted(batchesEntry.archived, completed);
            }
            if (completed) {
              setBatchesEntry(null);
              onClose();
            }
          }}
          seller={seller}
          onClose={() => setBatchesEntry(null)}
        />
      )}
    </div>
  );
}
