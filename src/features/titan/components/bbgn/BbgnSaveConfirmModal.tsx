import { AlertTriangle, CheckCircle2, Loader2, Save, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { BbgnDraft } from '../../types/business';
import { formatVnd } from '../../utils/vietnameseMoney';
import { computeLineAmounts } from '../quotation/quotationHelpers';

export const BBGN_AMOUNT_MATCH_TOLERANCE_VND = 1000;

interface BbgnSaveConfirmModalProps {
  open: boolean;
  draft: BbgnDraft;
  quoteTotal: number;
  sourceQuoteNumber: string;
  otherBatchesTotal: number;
  otherBatchesCount: number;
  isStandalone: boolean;
  isSecondaryLink: boolean;
  isLoadingSource?: boolean;
  isSaving: boolean;
  onConfirm: (isCompleted: boolean) => Promise<void> | void;
  onCancel: () => void;
}

export function BbgnSaveConfirmModal({
  open,
  draft,
  quoteTotal,
  sourceQuoteNumber,
  otherBatchesTotal,
  otherBatchesCount,
  isStandalone,
  isSecondaryLink,
  isLoadingSource = false,
  isSaving,
  onConfirm,
  onCancel,
}: BbgnSaveConfirmModalProps) {
  const currentBatchTotal = useMemo(
    () =>
      draft.items.reduce(
        (sum, it) => sum + computeLineAmounts(it, draft.vatRate).lineTotal,
        0
      ),
    [draft.items, draft.vatRate]
  );

  const deliveredTotal = otherBatchesTotal + currentBatchTotal;
  const hasQuoteComparison = !isStandalone && quoteTotal > 0;
  const remaining = Math.round(quoteTotal - deliveredTotal);
  const isAmountMatched =
    hasQuoteComparison && remaining <= BBGN_AMOUNT_MATCH_TOLERANCE_VND;
  const hasShortfall = hasQuoteComparison && !isAmountMatched;

  const [markCompleted, setMarkCompleted] = useState(false);
  const [confirmShortfallOverride, setConfirmShortfallOverride] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (isStandalone) {
      setMarkCompleted(draft.isDeliveryComplete ?? true);
    } else if (hasQuoteComparison) {
      setMarkCompleted(isAmountMatched);
    } else {
      setMarkCompleted(Boolean(draft.isDeliveryComplete));
    }
    setConfirmShortfallOverride(false);
  }, [open, isStandalone, hasQuoteComparison, isAmountMatched, draft.isDeliveryComplete]);

  if (!open) return null;

  const needsShortfallConfirm = hasShortfall && markCompleted && !confirmShortfallOverride;
  const batchLabel = draft.deliveryBatchNumber ? `Đợt ${draft.deliveryBatchNumber}` : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bbgn-save-confirm-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onCancel();
      }}
      className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-[#16232E]/55 p-4 backdrop-blur-[1px]"
    >
      <div className="flex w-full max-w-lg flex-col overflow-hidden rounded-xl border border-[#DCE6EA] bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#DCE6EA] px-5 py-3.5">
          <div className="min-w-0">
            <h2
              id="bbgn-save-confirm-title"
              className="text-base font-semibold text-[#16232E]"
            >
              Xác nhận lưu BBGN{batchLabel ? ` (${batchLabel})` : ''}
            </h2>
            <p className="mt-0.5 truncate text-xs text-[#556877]">
              <span className="font-mono font-semibold text-[#16232E]">
                {draft.bbgnNumber || 'Chưa đặt số BBGN'}
              </span>
              {draft.customerName ? ` · ${draft.customerName}` : ''}
            </p>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onCancel}
            aria-label="Đóng hộp xác nhận lưu BBGN"
            className="rounded-md p-1 text-[#556877] hover:bg-[#F6FAFB] hover:text-[#16232E] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 px-5 py-4 text-xs">
          {isLoadingSource ? (
            <div className="flex items-center gap-2 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3.5 py-3 text-[#556877]">
              <Loader2 className="h-4 w-4 animate-spin text-[#0F8C7D]" aria-hidden="true" />
              <span>Đang tải thông tin các đợt giao trước để đối chiếu tổng tiền…</span>
            </div>
          ) : hasQuoteComparison ? (
            <div className="space-y-2.5 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] p-3.5">
              <div className="flex items-center justify-between text-[#556877]">
                <span>
                  Tổng báo giá gốc{' '}
                  {sourceQuoteNumber ? (
                    <span className="font-mono font-medium text-[#16232E]">
                      ({sourceQuoteNumber})
                    </span>
                  ) : null}
                </span>
                <span className="font-mono font-semibold text-[#16232E] tabular-nums">
                  {formatVnd(quoteTotal)} đ
                </span>
              </div>
              {otherBatchesCount > 0 && (
                <div className="flex items-center justify-between text-[#556877]">
                  <span>Các đợt trước đã giao ({otherBatchesCount} đợt)</span>
                  <span className="font-mono font-medium text-[#16232E] tabular-nums">
                    {formatVnd(otherBatchesTotal)} đ
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-[#556877]">
                <span>Đợt hiện tại {draft.hideUnitPrice ? '(đang ẩn giá trên PDF)' : ''}</span>
                <span className="font-mono font-medium text-[#16232E] tabular-nums">
                  {formatVnd(currentBatchTotal)} đ
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-[#DCE6EA] pt-2">
                <span className="font-semibold text-[#16232E]">Tổng sau khi lưu</span>
                <span className="font-mono text-sm font-bold text-[#0F8C7D] tabular-nums">
                  {formatVnd(deliveredTotal)} đ
                </span>
              </div>

              {isAmountMatched ? (
                <div className="flex items-start gap-2 rounded-md border border-[#CBE7E2] bg-[#EBF7F5] px-3 py-2 text-[#0C7568]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {remaining < -BBGN_AMOUNT_MATCH_TOLERANCE_VND
                      ? `Tổng tiền các đợt đã vượt báo giá ${formatVnd(Math.abs(remaining))} đ — hệ thống tự động tích Đã giao đủ.`
                      : 'Đã khớp số tiền với báo giá — hệ thống tự động tích Đã giao đủ.'}
                  </span>
                </div>
              ) : (
                <div className="flex items-start gap-2 rounded-md border border-[#E5C97B] bg-[#FFF8DC] px-3 py-2 text-[#7A5400]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Còn thiếu <strong className="font-mono">{formatVnd(remaining)} đ</strong> so với
                    báo giá nên chưa được tính là hoàn thành giao nhận đơn này.
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3.5 py-2.5 text-[#556877]">
              {isStandalone
                ? 'BBGN chưa gắn báo giá gốc — sẽ lưu thành 1 dòng riêng trên _TitanQuoteStore.'
                : 'Không có tổng tiền báo giá gốc để đối chiếu tự động.'}
              <div className="mt-1 flex items-center justify-between text-[#16232E]">
                <span>Tổng tiền đợt này</span>
                <span className="font-mono font-semibold text-[#0F8C7D] tabular-nums">
                  {formatVnd(currentBatchTotal)} đ
                </span>
              </div>
            </div>
          )}

          {isSecondaryLink && (
            <div className="rounded-md border border-[#DCE6EA] bg-[#EFF5F7] px-3 py-2 text-[11px] text-[#556877]">
              Phiếu BBGN này sẽ được lưu trực tiếp vào đúng dòng báo giá trên{' '}
              <strong className="text-[#16232E]">link phụ</strong> (không tạo thêm báo giá mới).
            </div>
          )}

          <label
            className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3.5 py-2.5 font-semibold transition-colors ${
              markCompleted
                ? 'border-[#0F8C7D] bg-[#EBF7F5] text-[#0C7568]'
                : 'border-[#DCE6EA] bg-white text-[#16232E] hover:bg-[#F6FAFB]'
            }`}
          >
            <input
              type="checkbox"
              checked={markCompleted}
              disabled={isSaving || isLoadingSource}
              onChange={(e) => {
                setMarkCompleted(e.target.checked);
                if (!e.target.checked) setConfirmShortfallOverride(false);
              }}
              className="h-4 w-4 accent-[#0F8C7D]"
            />
            <span>Đã giao đủ (chuyển báo giá sang trạng thái hoàn tất)</span>
          </label>

          {hasShortfall && markCompleted && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#E5C97B] bg-[#FFF8DC] px-3.5 py-2.5 text-[#7A5400]">
              <input
                type="checkbox"
                checked={confirmShortfallOverride}
                disabled={isSaving}
                onChange={(e) => setConfirmShortfallOverride(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#B7791F]"
              />
              <span>
                Tôi xác nhận vẫn chốt <strong>Đã giao đủ</strong> dù còn thiếu{' '}
                <strong className="font-mono">{formatVnd(remaining)} đ</strong> (ví dụ: sai số cân
                thực tế hoặc khách chốt giảm bớt số lượng).
              </span>
            </label>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#DCE6EA] bg-[#F6FAFB] px-5 py-3">
          <button
            type="button"
            disabled={isSaving}
            onClick={onCancel}
            className="inline-flex h-9 items-center rounded-lg border border-[#DCE6EA] bg-white px-4 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] disabled:opacity-60"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={isSaving || isLoadingSource || needsShortfallConfirm}
            onClick={() => void onConfirm(markCompleted)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F8C7D] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isSaving ? 'Đang lưu…' : 'Xác nhận lưu BBGN'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
