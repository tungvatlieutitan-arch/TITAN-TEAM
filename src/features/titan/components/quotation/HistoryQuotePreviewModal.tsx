import { Copy, FileDown, FilePlus2, FolderOpen, Loader2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { QuotationDraft, SellerProfile } from '../../types/business';
import { exportElementToA4Pdf } from '../../utils/exportQuotationPdf';
import { readVietnameseMoney } from '../../utils/vietnameseMoney';
import { computeDocumentTotals } from './quotationHelpers';
import { QuotationPreview } from './QuotationPreview';

interface HistoryQuotePreviewModalProps {
  open: boolean;
  sourceKind: 'archived' | 'sheet';
  quoteNumber: string;
  quoteDateLabel: string;
  customerName: string;
  draft: QuotationDraft;
  seller: SellerProfile;
  onClose: () => void;
  onReopen?: () => void;
  onDuplicate?: () => void;
  reopenLabel?: string;
  duplicateLabel?: string;
  duplicateIcon?: 'copy' | 'create' | 'reopen';
  duplicateVariant?: 'primary' | 'white';
}

export function HistoryQuotePreviewModal({
  open,
  sourceKind,
  quoteNumber,
  quoteDateLabel,
  customerName,
  draft,
  seller,
  onClose,
  onReopen,
  onDuplicate,
  reopenLabel = 'Mở lại',
  duplicateLabel = 'Nhân bản',
  duplicateIcon = 'copy',
  duplicateVariant = 'primary',
}: HistoryQuotePreviewModalProps) {
  const previewSheetRef = useRef<HTMLElement | null>(null);
  const headerRowRef = useRef<HTMLTableRowElement | null>(null);
  const itemRowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setExportError(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  const totals = useMemo(() => {
    const computed = computeDocumentTotals(draft.items, draft.vatRate);
    return {
      ...computed,
      amountInWords: readVietnameseMoney(computed.grandTotal),
    };
  }, [draft.items, draft.vatRate]);

  if (!open) return null;

  async function handleExportPdf() {
    const targetEl = previewSheetRef.current;
    if (!targetEl) {
      setExportError('Không tìm thấy nội dung xem trước để xuất PDF.');
      return;
    }
    setIsExporting(true);
    setExportError(null);
    try {
      await exportElementToA4Pdf(targetEl, draft.quoteNumber || quoteNumber || 'bao-gia');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Xuất PDF thất bại.');
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-pdf-preview-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-[#16232E]/60 p-3 backdrop-blur-[1px] sm:p-5"
    >
      <div className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#DCE6EA] bg-white shadow-2xl">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE6EA] bg-white px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3
                id="history-pdf-preview-title"
                className="font-mono text-sm font-bold text-[#0F8C7D] sm:text-base"
              >
                {quoteNumber || 'Chưa đặt số BG'}
              </h3>
              {quoteDateLabel && (
                <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 font-mono text-[11px] text-[#556877]">
                  {quoteDateLabel}
                </span>
              )}
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  sourceKind === 'archived'
                    ? 'bg-[#EBF7F5] text-[#0C7568]'
                    : 'bg-[#F7F2E3] text-[#7A5D24]'
                }`}
              >
                {sourceKind === 'archived' ? 'Bản đầy đủ' : 'Từ lịch sử Sheet'}
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-[#556877]">
              {customerName || 'Chưa rõ tên khách hàng'}
              {sourceKind === 'sheet' && ' · Bản lịch sử dòng hàng (không lưu ghi chú/điều khoản/mộc riêng)'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isExporting}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap"
            >
              {isExporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F8C7D]" aria-hidden="true" />
              ) : (
                <FileDown className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
              )}
              <span>Xuất PDF</span>
            </button>
            {onReopen && (
              <button
                type="button"
                onClick={onReopen}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[#556877]" aria-hidden="true" />
                <span>{reopenLabel}</span>
              </button>
            )}
            {onDuplicate && (
              <button
                type="button"
                onClick={onDuplicate}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  duplicateVariant === 'white'
                    ? 'border border-[#DCE6EA] bg-white text-[#16232E] hover:bg-[#EFF5F7]'
                    : 'bg-[#0F8C7D] text-white hover:bg-[#0C7568]'
                }`}
              >
                {duplicateIcon === 'create' ? (
                  <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : duplicateIcon === 'reopen' ? (
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{duplicateLabel}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng xem trước báo giá"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#556877] transition-colors hover:bg-[#EFF5F7] hover:text-[#16232E]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {exportError && (
          <div
            role="alert"
            className="border-b border-[#F2C7C1] bg-[#FDF2F0] px-5 py-2 text-xs text-[#C93B2B]"
          >
            {exportError}
          </div>
        )}

        {/* PDF-like A4 Canvas */}
        <div className="min-h-0 flex-1 overflow-auto bg-[#DCE4E8] p-4 sm:p-6">
          <div className="mx-auto w-full max-w-[794px]">
            <QuotationPreview
              printSheetRef={previewSheetRef}
              quoteHeaderRowRef={headerRowRef}
              quoteItemRowRefs={itemRowRefs}
              draft={draft}
              seller={seller}
              totals={totals}
              pageBreakPositions={[]}
              defaultPageHeightPx={0}
              sheetHeightPx={0}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
