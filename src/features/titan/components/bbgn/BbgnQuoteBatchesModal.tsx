import {
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FilePlus2,
  FolderOpen,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  ArchivedBbgn,
  ArchivedQuotation,
  BbgnDraft,
  SellerProfile,
} from '../../types/business';
import { formatVnd } from '../../utils/vietnameseMoney';
import { ConfirmModal } from '../ConfirmModal';
import { computeLineAmounts, formatViDateFromIso } from '../quotation/quotationHelpers';
import { BBGN_AMOUNT_MATCH_TOLERANCE_VND } from './BbgnSaveConfirmModal';
import { HistoryBbgnPreviewModal } from './HistoryBbgnPreviewModal';

interface BbgnQuoteBatchesModalProps {
  open: boolean;
  quoteNumber: string;
  quoteDateLabel: string;
  customerName: string;
  customerTaxCode: string;
  sourceQuoteKey: string;
  archived: ArchivedQuotation | null;
  batches: ArchivedBbgn[];
  quoteTotal?: number;
  isSecondaryLink?: boolean;
  isCompleted: boolean;
  onEnsureArchivedLoaded: (archived: ArchivedQuotation) => Promise<ArchivedQuotation | null>;
  onOpenBatch: (record: ArchivedBbgn, mode: 'reopen' | 'duplicate') => Promise<void> | void;
  onDeleteBatch: (record: ArchivedBbgn) => Promise<void> | void;
  onCreateNewBatch: (existingBatches: BbgnDraft[]) => Promise<void> | void;
  onToggleCompleted: (completed: boolean) => Promise<void> | void;
  seller?: SellerProfile;
  onClose: () => void;
}

export function BbgnQuoteBatchesModal({
  open,
  quoteNumber,
  quoteDateLabel,
  customerName,
  customerTaxCode,
  sourceQuoteKey,
  archived,
  batches,
  quoteTotal = 0,
  isSecondaryLink = false,
  isCompleted,
  onEnsureArchivedLoaded,
  onOpenBatch,
  onDeleteBatch,
  onCreateNewBatch,
  onToggleCompleted,
  seller,
  onClose,
}: BbgnQuoteBatchesModalProps) {
  const [hydratedArchived, setHydratedArchived] = useState<ArchivedQuotation | null>(archived);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isToggling, setIsToggling] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [busyBatchId, setBusyBatchId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ArchivedBbgn | null>(null);
  const [confirmCompleteShortfall, setConfirmCompleteShortfall] = useState(false);
  const [previewBatch, setPreviewBatch] = useState<ArchivedBbgn | null>(null);

  useEffect(() => {
    setHydratedArchived(archived);
    setLoadError(null);
  }, [archived, open]);

  useEffect(() => {
    if (!open || !archived) return;
    const hasAllDrafts =
      Boolean(archived.bbgnDrafts && archived.bbgnDrafts.length > 0) ||
      Boolean(archived.bbgnDraft && (archived.bbgnCount ?? 1) <= 1);
    if (hasAllDrafts) return;

    let cancelled = false;
    setIsLoadingDetails(true);
    setLoadError(null);
    void onEnsureArchivedLoaded(archived)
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
              : 'Không tải được danh sách các đợt giao hàng từ Google Sheet.'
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

  if (!open) return null;

  // Prefer hydrated bbgnDrafts from Sheet row when available, otherwise fallback to passed batches
  const displayBatches: ArchivedBbgn[] = (() => {
    const rawDrafts = hydratedArchived?.bbgnDrafts;
    if (hydratedArchived && rawDrafts && rawDrafts.length > 0) {
      return rawDrafts.map((d, idx) => {
        const batchId = d.bbgnBatchId || `legacy-${hydratedArchived.id}-${idx + 1}`;
        const batchNumber = d.deliveryBatchNumber ?? idx + 1;
        const totalAmount = d.items.reduce(
          (sum, it) => sum + computeLineAmounts(it, d.vatRate).lineTotal,
          0
        );
        return {
          id: `${hydratedArchived.id}::${batchId}`,
          ...(hydratedArchived.rowNumber !== undefined
            ? { rowNumber: hydratedArchived.rowNumber }
            : {}),
          ...(hydratedArchived.sourceSheetUrl
            ? { sourceSheetUrl: hydratedArchived.sourceSheetUrl }
            : {}),
          updatedAt: hydratedArchived.bbgnUpdatedAt || hydratedArchived.updatedAt,
          bbgnNumber: d.bbgnNumber,
          bbgnDate: d.bbgnDate,
          customerName: d.customerName || customerName,
          customerTaxCode: d.customerTaxCode || customerTaxCode,
          itemCount: d.items.length,
          totalAmount,
          hideUnitPrice: d.hideUnitPrice,
          batchId,
          batchNumber,
          isDeliveryComplete: Boolean(d.isDeliveryComplete),
          sourceArchivedId: hydratedArchived.id,
          ...(hydratedArchived.rowNumber !== undefined
            ? { sourceRowNumber: hydratedArchived.rowNumber }
            : {}),
          sourceQuoteKey,
          sourceQuoteNumber: quoteNumber,
          draft: d,
        };
      });
    }
    return batches;
  })();

  const existingDrafts = displayBatches
    .map((b) => b.draft)
    .filter((d): d is BbgnDraft => Boolean(d));

  const deliveredSum = displayBatches.reduce((sum, b) => sum + (Number(b.totalAmount) || 0), 0);
  const effectiveQuoteTotal = quoteTotal || hydratedArchived?.totalAmount || 0;
  const remainingAmount = Math.round(effectiveQuoteTotal - deliveredSum);
  const hasShortfall =
    effectiveQuoteTotal > 0 && remainingAmount > BBGN_AMOUNT_MATCH_TOLERANCE_VND;

  async function executeToggle(nextCompleted: boolean) {
    setIsToggling(true);
    try {
      await onToggleCompleted(nextCompleted);
    } finally {
      setIsToggling(false);
    }
  }

  function handleToggle() {
    const nextCompleted = !isCompleted;
    if (nextCompleted && hasShortfall) {
      setConfirmCompleteShortfall(true);
      return;
    }
    void executeToggle(nextCompleted);
  }

  async function handleCreate() {
    setIsCreating(true);
    try {
      await onCreateNewBatch(existingDrafts);
      onClose();
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bbgn-batches-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-[#16232E]/50 p-4 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#DCE6EA] bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#DCE6EA] px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="bbgn-batches-modal-title"
                className="truncate text-base font-semibold text-[#16232E]"
              >
                Các đợt giao BBGN — {quoteNumber || 'Báo giá'}
              </h2>
              <span
                className={
                  isCompleted
                    ? 'rounded bg-[#EBF7F5] px-2 py-0.5 text-[11px] font-semibold text-[#0C7568]'
                    : 'rounded border border-[#E5C97B] bg-[#FFF8DC] px-2 py-0.5 text-[11px] font-semibold text-[#7A5400]'
                }
              >
                {isCompleted ? 'Đã giao xong' : 'Đang giao một phần'}
              </span>
              {isSecondaryLink && (
                <span className="rounded bg-[#EFF5F7] px-2 py-0.5 text-[11px] font-medium text-[#556877]">
                  Link phụ
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-[#556877]">
              {customerName || 'Chưa rõ khách hàng'}
              {customerTaxCode ? <span className="ml-2 font-mono">MST: {customerTaxCode}</span> : null}
              {quoteDateLabel ? <span className="ml-2 tabular-nums">· {quoteDateLabel}</span> : null}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng danh sách đợt giao"
            className="rounded-md p-1 text-[#556877] hover:bg-[#F6FAFB] hover:text-[#16232E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFF5F7] bg-[#F6FAFB] px-5 py-2.5">
          <button
            type="button"
            disabled={isToggling || isLoadingDetails}
            onClick={() => void handleToggle()}
            className={
              isCompleted
                ? 'inline-flex h-8 items-center gap-1.5 rounded-md border border-[#E5C97B] bg-[#FFF8DC] px-3 text-xs font-semibold text-[#7A5400] transition-colors hover:bg-[#FEF0B8] disabled:opacity-60 whitespace-nowrap'
                : 'inline-flex h-8 items-center gap-1.5 rounded-md bg-[#0F8C7D] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap'
            }
          >
            {isToggling ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : isCompleted ? (
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isCompleted ? 'Chuyển về đang giao' : 'Đánh dấu đã giao đủ'}</span>
          </button>

          <button
            type="button"
            disabled={isCreating || isLoadingDetails}
            onClick={() => void handleCreate()}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#DCE6EA] bg-white px-3 text-xs font-semibold text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap"
          >
            {isCreating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F8C7D]" aria-hidden="true" />
            ) : (
              <FilePlus2 className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
            )}
            <span>Lập thêm BBGN đợt mới</span>
          </button>
        </div>

        {effectiveQuoteTotal > 0 && !isLoadingDetails && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE6EA] bg-white px-5 py-2 text-[11px]">
            <span className="text-[#556877]">
              Đã giao:{' '}
              <strong className="font-mono text-[#16232E] tabular-nums">
                {formatVnd(deliveredSum)} đ
              </strong>{' '}
              / Báo giá:{' '}
              <strong className="font-mono text-[#16232E] tabular-nums">
                {formatVnd(effectiveQuoteTotal)} đ
              </strong>
            </span>
            {hasShortfall ? (
              <span className="font-semibold text-[#7A5400]">
                Còn thiếu <span className="font-mono">{formatVnd(remainingAmount)} đ</span>
              </span>
            ) : (
              <span className="font-semibold text-[#0C7568]">
                {remainingAmount < -BBGN_AMOUNT_MATCH_TOLERANCE_VND
                  ? `Vượt ${formatVnd(Math.abs(remainingAmount))} đ`
                  : 'Đã khớp số tiền'}
              </span>
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {isLoadingDetails ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#556877]">
              <Loader2 className="h-4 w-4 animate-spin text-[#0F8C7D]" aria-hidden="true" />
              <span>Đang tải danh sách các đợt giao BBGN…</span>
            </div>
          ) : loadError ? (
            <div className="rounded-lg border border-[#E8B4AE] bg-[#FDF2F0] px-3.5 py-2.5 text-xs text-[#C93B2B]">
              {loadError}
            </div>
          ) : displayBatches.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#556877]">
              Chưa có chi tiết BBGN nào cho báo giá này.
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayBatches.map((rec, idx) => {
                const batchNo = rec.batchNumber ?? idx + 1;
                const isBusy = busyBatchId === rec.id;
                return (
                  <div
                    key={rec.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DCE6EA] bg-white px-3.5 py-2.5 hover:bg-[#F6FAFB]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 text-[10px] font-semibold text-[#0C7568]">
                          Đợt {batchNo}
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#16232E]">
                          {rec.bbgnNumber || 'Chưa đặt số BBGN'}
                        </span>
                        <span className="text-[11px] text-[#8496A4] tabular-nums">
                          {formatViDateFromIso(rec.bbgnDate)}
                        </span>
                        <span className="text-[11px] text-[#556877]">
                          {rec.itemCount} hạng mục
                        </span>
                        {rec.hideUnitPrice && (
                          <span className="rounded bg-[#FBF8EE] px-1.5 py-0.5 text-[10px] font-medium text-[#6E4F16]">
                            Ẩn giá
                          </span>
                        )}
                        {rec.isDeliveryComplete && (
                          <span className="rounded bg-[#EBF7F5] px-1.5 py-0.5 text-[10px] font-semibold text-[#0C7568]">
                            Chốt hoàn tất
                          </span>
                        )}
                      </div>
                      {!rec.hideUnitPrice && rec.totalAmount > 0 && (
                        <div className="mt-0.5 font-mono text-[11px] font-semibold text-[#0F8C7D] tabular-nums">
                          {formatVnd(rec.totalAmount)} đ
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {seller && rec.draft && (
                        <button
                          type="button"
                          disabled={busyBatchId !== null}
                          onClick={() => setPreviewBatch(rec)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] disabled:opacity-60"
                        >
                          <Eye className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                          <span>Xem</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyBatchId !== null}
                        onClick={() => {
                          setBusyBatchId(rec.id);
                          void Promise.resolve(onOpenBatch(rec, 'reopen')).finally(() => {
                            setBusyBatchId(null);
                            onClose();
                          });
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] disabled:opacity-60"
                      >
                        {isBusy ? (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin text-[#0F8C7D]"
                            aria-hidden="true"
                          />
                        ) : (
                          <FolderOpen className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                        )}
                        <span>Mở lại</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyBatchId !== null}
                        onClick={() => {
                          setBusyBatchId(rec.id);
                          void Promise.resolve(onOpenBatch(rec, 'duplicate')).finally(() => {
                            setBusyBatchId(null);
                            onClose();
                          });
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] disabled:opacity-60"
                      >
                        <Copy className="h-3.5 w-3.5 text-[#556877]" aria-hidden="true" />
                        <span>Nhân bản</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyBatchId !== null}
                        aria-label={`Xóa đợt giao ${batchNo}`}
                        onClick={() => setDeleteTarget(rec)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DCE6EA] text-[#556877] hover:bg-[#FDF2F0] hover:text-[#C93B2B]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        variant="danger"
        title="Xóa đợt giao BBGN"
        description={
          deleteTarget
            ? `Bạn có chắc muốn xóa Đợt ${deleteTarget.batchNumber ?? ''} (${
                deleteTarget.bbgnNumber || 'Chưa đặt số'
              })?`
            : ''
        }
        confirmLabel="Xóa"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          void Promise.resolve(onDeleteBatch(target)).then(() => {
            if (hydratedArchived?.bbgnDrafts && target.batchId) {
              const remaining = hydratedArchived.bbgnDrafts.filter(
                (b) => b.bbgnBatchId !== target.batchId
              );
              setHydratedArchived({
                ...hydratedArchived,
                bbgnDrafts: remaining,
                bbgnCount: remaining.length,
                hasBbgn: remaining.length > 0,
              });
            }
          });
        }}
      />
      <ConfirmModal
        open={confirmCompleteShortfall}
        title="Xác nhận chốt Đã giao đủ"
        description={`Tổng tiền các đợt đã giao (${formatVnd(deliveredSum)} đ) đang còn thiếu ${formatVnd(remainingAmount)} đ so với báo giá (${formatVnd(effectiveQuoteTotal)} đ). Bạn có chắc vẫn muốn đánh dấu Đã giao đủ cho báo giá này (ví dụ do sai số cân thực tế hoặc khách giảm bớt số lượng)?`}
        confirmLabel="Vẫn chốt Đã giao đủ"
        onCancel={() => setConfirmCompleteShortfall(false)}
        onConfirm={() => {
          setConfirmCompleteShortfall(false);
          void executeToggle(true);
        }}
      />
      {seller && previewBatch && previewBatch.draft && (
        <HistoryBbgnPreviewModal
          open
          bbgnNumber={previewBatch.bbgnNumber}
          bbgnDateLabel={formatViDateFromIso(previewBatch.bbgnDate)}
          customerName={previewBatch.customerName}
          isUnlinked={!previewBatch.sourceQuoteNumber && !sourceQuoteKey}
          draft={previewBatch.draft}
          seller={seller}
          onClose={() => setPreviewBatch(null)}
          onReopen={() => {
            const target = previewBatch;
            setPreviewBatch(null);
            setBusyBatchId(target.id);
            void Promise.resolve(onOpenBatch(target, 'reopen')).finally(() => {
              setBusyBatchId(null);
              onClose();
            });
          }}
        />
      )}
    </div>
  );
}
