import {
  CheckCircle2,
  Clock,
  Eye,
  FolderOpen,
  Loader2,
  ReceiptText,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  ArchivedHdn,
  ArchivedQuotation,
  HdnDraft,
  SellerProfile,
} from '../../types/business';
import { buildArchivedHdnId } from '../../services/googleSheets';
import {
  computeHdnDraftGrandTotal,
  getHdnIdentityKey,
  HDN_AMOUNT_MATCH_TOLERANCE_VND,
  isHdnAmountFullyMatched,
} from '../../utils/hdnStatus';
import { formatVnd } from '../../utils/vietnameseMoney';
import { ConfirmModal } from '../ConfirmModal';
import { formatViDateFromIso } from '../quotation/quotationHelpers';
import { HistoryHdnPreviewModal } from './HistoryHdnPreviewModal';

interface QuoteHdnsModalProps {
  open: boolean;
  quoteNumber: string;
  quoteDateLabel: string;
  customerName: string;
  customerTaxCode: string;
  sourceQuoteKey: string;
  archived: ArchivedQuotation | null;
  hdnRecords: ArchivedHdn[];
  quoteTotal?: number;
  isCompleted: boolean;
  onEnsureArchivedLoaded?: (archived: ArchivedQuotation) => Promise<ArchivedQuotation | null>;
  onOpenHdn: (
    archived: ArchivedQuotation | null,
    record: ArchivedHdn | null,
    sourceQuoteKey?: string
  ) => Promise<void> | void;
  onCreateAnotherHdn: () => Promise<void> | void;
  onDeleteHdn?: (id: string) => Promise<void> | void;
  onToggleCompleted?: (completed: boolean) => Promise<void> | void;
  seller?: SellerProfile;
  onClose: () => void;
}

export function QuoteHdnsModal({
  open,
  quoteNumber,
  quoteDateLabel,
  customerName,
  customerTaxCode,
  sourceQuoteKey,
  archived,
  hdnRecords,
  quoteTotal = 0,
  isCompleted,
  onEnsureArchivedLoaded,
  onOpenHdn,
  onCreateAnotherHdn,
  onDeleteHdn,
  onToggleCompleted,
  seller,
  onClose,
}: QuoteHdnsModalProps) {
  const [hydratedArchived, setHydratedArchived] = useState<ArchivedQuotation | null>(archived);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isToggling, setIsToggling] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [busyHdnId, setBusyHdnId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ArchivedHdn | null>(null);
  const [previewHdn, setPreviewHdn] = useState<{ record: ArchivedHdn; draft: HdnDraft } | null>(
    null
  );

  useEffect(() => {
    setHydratedArchived(archived);
    setLoadError(null);
  }, [archived, open]);

  useEffect(() => {
    if (!open || !archived || !onEnsureArchivedLoaded) return;
    const hasAllDrafts =
      Boolean(archived.hdnDrafts && archived.hdnDrafts.length > 0) ||
      Boolean(archived.hdnDraft && (archived.hdnCount ?? 1) <= 1);
    if (hasAllDrafts) return;

    let cancelled = false;
    setIsLoadingDetails(true);
    setLoadError(null);
    const primaryRowId = (
      archived.hdnPrimaryRowId ||
      archived.hdnPointer?.primaryRowId ||
      ''
    ).trim();
    const targetToLoad =
      primaryRowId && primaryRowId !== archived.id
        ? { ...archived, id: primaryRowId }
        : archived;
    void onEnsureArchivedLoaded(targetToLoad)
      .then((loaded) => {
        if (!cancelled && loaded) {
          setHydratedArchived(loaded);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Không tải được danh sách hóa đơn nháp từ Google Sheet.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDetails(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, archived, onEnsureArchivedLoaded]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !previewHdn && !deleteTarget) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose, previewHdn, deleteTarget]);

  if (!open) return null;

  const displayHdns: ArchivedHdn[] = (() => {
    const out: ArchivedHdn[] = [];
    const seenIds = new Set<string>();
    const seenKeys = new Set<string>();

    const rawDrafts = hydratedArchived?.hdnDrafts;
    if (hydratedArchived && rawDrafts && rawDrafts.length > 0) {
      for (const d of rawDrafts) {
        const id = buildArchivedHdnId(d);
        const key = getHdnIdentityKey(d);
        if (seenIds.has(id) || (key && seenKeys.has(key))) continue;
        seenIds.add(id);
        if (key) seenKeys.add(key);
        out.push({
          id,
          ...(hydratedArchived.rowNumber !== undefined
            ? { rowNumber: hydratedArchived.rowNumber }
            : {}),
          ...(hydratedArchived.sourceSheetUrl
            ? { sourceSheetUrl: hydratedArchived.sourceSheetUrl }
            : {}),
          updatedAt: hydratedArchived.hdnUpdatedAt || hydratedArchived.updatedAt,
          serial: (d.serial || '1C26TYY').trim(),
          invoiceNumber: (d.invoiceNumber || '').trim(),
          invoiceDate: (d.invoiceDate || hydratedArchived.quoteDate || '').trim(),
          customerName: d.customerName || hydratedArchived.customerName || '',
          customerTaxCode: d.customerTaxCode || hydratedArchived.customerTaxCode || '',
          itemCount: d.items.length,
          totalAmount: computeHdnDraftGrandTotal(d),
          isStandalone: false,
          primaryRowId: hydratedArchived.id.replace(/^lookup-/, ''),
          sourceArchivedId: hydratedArchived.id,
          sourceQuoteKey: d.sourceQuoteKey || sourceQuoteKey,
          sourceQuoteNumber: d.sourceQuoteNumber || quoteNumber,
          draft: d,
        });
      }
    }

    for (const rec of hdnRecords) {
      const key = getHdnIdentityKey(rec);
      if (seenIds.has(rec.id) || (key && seenKeys.has(key))) continue;
      seenIds.add(rec.id);
      if (key) seenKeys.add(key);
      out.push(rec);
    }

    return out.sort((a, b) => {
      const cmp = (b.invoiceDate || '').localeCompare(a.invoiceDate || '');
      if (cmp !== 0) return cmp;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
  })();

  const totalInvoiced = displayHdns.reduce(
    (sum, r) => sum + (r.totalAmount > 0 ? r.totalAmount : r.draft ? computeHdnDraftGrandTotal(r.draft) : 0),
    0
  );
  const amountMatched = quoteTotal > 0 && isHdnAmountFullyMatched(quoteTotal, totalInvoiced);
  const remainingAmount = Math.max(0, quoteTotal - totalInvoiced);
  const effectiveCompleted = hydratedArchived?.hdnCompleted ?? isCompleted;

  const hdnLabelFor = (rec: ArchivedHdn) =>
    rec.invoiceNumber.trim()
      ? `${rec.serial || '1C26TYY'} - Số ${rec.invoiceNumber.trim()}`
      : `${rec.serial || '1C26TYY'} - <Chưa cấp số>`;

  async function handleToggle(checked: boolean) {
    if (!onToggleCompleted || isToggling) return;
    setIsToggling(true);
    try {
      await onToggleCompleted(checked);
      setHydratedArchived((prev) => (prev ? { ...prev, hdnCompleted: checked } : prev));
    } finally {
      setIsToggling(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quote-hdns-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-[58] flex items-center justify-center bg-[#16232E]/55 p-4 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#DCE6EA] bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#DCE6EA] bg-white px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="quote-hdns-modal-title" className="text-base font-bold text-[#16232E]">
                Hóa đơn nháp (VAT) của báo giá{' '}
                <span className="font-mono text-[#CC0000]">{quoteNumber || 'Chưa đặt số'}</span>
              </h2>
              {effectiveCompleted ? (
                <span className="inline-flex items-center gap-1 rounded bg-[#EBF7F5] px-2 py-0.5 text-[11px] font-semibold text-[#0C7568]">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Đã xuất VAT đủ {displayHdns.length > 1 ? `(${displayHdns.length})` : ''}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded border border-[#E5C97B] bg-[#FFF8DC] px-2 py-0.5 text-[11px] font-semibold text-[#7A5400]">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  Đã xuất VAT ({displayHdns.length})
                </span>
              )}
            </div>
            <p className="mt-1 truncate text-xs text-[#556877]">
              {quoteDateLabel ? `${quoteDateLabel} · ` : ''}
              {customerName || 'Chưa có tên khách hàng'}
              {customerTaxCode ? ` · MST: ${customerTaxCode}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng danh sách HĐN"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#556877] transition-colors hover:bg-[#EFF5F7] hover:text-[#16232E]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Summary & manual VAT completion checkbox */}
        <div className="border-b border-[#DCE6EA] bg-[#F6FAFB] px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#556877]">
              <span>
                Đã xuất:{' '}
                <strong className="font-mono font-bold text-[#CC0000] tabular-nums">
                  {formatVnd(totalInvoiced)} đ
                </strong>
              </span>
              {quoteTotal > 0 && (
                <span>
                  Tổng BG:{' '}
                  <strong className="font-mono font-bold text-[#16232E] tabular-nums">
                    {formatVnd(quoteTotal)} đ
                  </strong>
                </span>
              )}
              {quoteTotal > 0 && !amountMatched && remainingAmount > HDN_AMOUNT_MATCH_TOLERANCE_VND && (
                <span>
                  Còn lại:{' '}
                  <strong className="font-mono font-bold text-[#B45309] tabular-nums">
                    {formatVnd(remainingAmount)} đ
                  </strong>
                </span>
              )}
              {quoteTotal > 0 && amountMatched && (
                <span className="font-semibold text-[#0C7568]">Khớp tổng tiền BG</span>
              )}
            </div>

            {onToggleCompleted && archived && (
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-[#DCE6EA] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#16232E] hover:bg-[#EFF5F7]">
                <input
                  type="checkbox"
                  checked={effectiveCompleted}
                  disabled={isToggling}
                  onChange={(e) => void handleToggle(e.target.checked)}
                  className="h-4 w-4 accent-[#0F8C7D]"
                />
                <span>Đã xuất VAT đủ</span>
                {isToggling && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F8C7D]" aria-hidden="true" />
                )}
              </label>
            )}
          </div>
        </div>

        {/* List */}
        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          {loadError && (
            <div className="rounded-lg border border-[#F2C7C1] bg-[#FDF2F0] px-3 py-2 text-xs text-[#C93B2B]">
              {loadError}
            </div>
          )}
          {isLoadingDetails ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-[#556877]">
              <Loader2 className="h-4 w-4 animate-spin text-[#0F8C7D]" aria-hidden="true" />
              <span>Đang tải danh sách hóa đơn nháp...</span>
            </div>
          ) : displayHdns.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#556877]">
              Chưa có hóa đơn nháp nào được lưu cho báo giá này.
            </div>
          ) : (
            displayHdns.map((rec, idx) => {
              const isBusy = busyHdnId === rec.id;
              return (
                <div
                  key={`${rec.id}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DCE6EA] bg-white px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#556877]">
                        Lần {idx + 1}
                      </span>
                      <span className="font-mono text-sm font-bold text-[#CC0000]">
                        {hdnLabelFor(rec)}
                      </span>
                      {rec.invoiceDate && (
                        <span className="font-mono text-[11px] text-[#556877]">
                          {formatViDateFromIso(rec.invoiceDate) || rec.invoiceDate}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#556877]">
                      {rec.itemCount} hạng mục ·{' '}
                      <span className="font-mono font-semibold text-[#16232E] tabular-nums">
                        {formatVnd(rec.totalAmount)} đ
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {rec.draft && seller && (
                      <button
                        type="button"
                        onClick={() => setPreviewHdn({ record: rec, draft: rec.draft! })}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7]"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                        <span>Xem trước</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setBusyHdnId(rec.id);
                        void Promise.resolve(onOpenHdn(hydratedArchived, rec, sourceQuoteKey)).finally(
                          () => {
                            setBusyHdnId(null);
                            onClose();
                          }
                        );
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-md bg-[#0F8C7D] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60"
                    >
                      <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Mở lại</span>
                    </button>
                    {onDeleteHdn && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(rec)}
                        aria-label={`Xóa ${hdnLabelFor(rec)}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E8B4AE] bg-white text-[#C93B2B] transition-colors hover:bg-[#FDF2F0] disabled:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE6EA] bg-[#F6FAFB] px-5 py-3">
          <button
            type="button"
            disabled={isCreating}
            onClick={() => {
              setIsCreating(true);
              void Promise.resolve(onCreateAnotherHdn()).finally(() => {
                setIsCreating(false);
                onClose();
              });
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#CC0000] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#A60000] disabled:opacity-60"
          >
            {isCreating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Lập thêm HĐN từ BG này</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg border border-[#DCE6EA] bg-white px-4 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7]"
          >
            Đóng
          </button>
        </div>
      </div>

      {previewHdn && seller && (
        <HistoryHdnPreviewModal
          open={Boolean(previewHdn)}
          invoiceLabel={hdnLabelFor(previewHdn.record)}
          invoiceDateLabel={
            formatViDateFromIso(previewHdn.record.invoiceDate) || previewHdn.record.invoiceDate
          }
          customerName={previewHdn.record.customerName}
          sourceQuoteNumber={quoteNumber}
          draft={previewHdn.draft}
          seller={seller}
          onClose={() => setPreviewHdn(null)}
          onReopen={() => {
            const target = previewHdn.record;
            setPreviewHdn(null);
            void Promise.resolve(onOpenHdn(hydratedArchived, target, sourceQuoteKey)).finally(() => {
              onClose();
            });
          }}
        />
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xóa hóa đơn nháp này?"
        description={
          deleteTarget
            ? `Bạn chắc chắn muốn xóa HĐN "${hdnLabelFor(deleteTarget)}" khỏi báo giá "${quoteNumber}"?`
            : ''
        }
        confirmLabel="Xóa HĐN"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (!target || !onDeleteHdn) return;
          setBusyHdnId(target.id);
          void Promise.resolve(onDeleteHdn(target.id))
            .then(() => {
              setHydratedArchived((prev) => {
                if (!prev?.hdnDrafts) return prev;
                const targetKey = getHdnIdentityKey(target);
                const nextDrafts = prev.hdnDrafts.filter((d) => {
                  const id = buildArchivedHdnId(d);
                  const key = getHdnIdentityKey(d);
                  return id !== target.id && (!targetKey || key !== targetKey);
                });
                const total = nextDrafts.reduce((s, d) => s + computeHdnDraftGrandTotal(d), 0);
                return {
                  ...prev,
                  hasHdn: nextDrafts.length > 0,
                  hdnDrafts: nextDrafts,
                  hdnCount: nextDrafts.length,
                  hdnTotalAmount: total,
                  ...(nextDrafts.length > 0
                    ? { hdnDraft: nextDrafts[nextDrafts.length - 1]! }
                    : {}),
                };
              });
            })
            .finally(() => setBusyHdnId(null));
        }}
      />
    </div>
  );
}
