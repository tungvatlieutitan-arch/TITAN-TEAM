import { FileDown, FolderOpen, Loader2, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { HdnDraft, SellerProfile } from '../../types/business';
import { exportElementToA4Pdf } from '../../utils/exportQuotationPdf';
import { ConfirmModal } from '../ConfirmModal';
import { computeDocumentTotals } from '../quotation/quotationHelpers';
import { HdnPreview } from './HdnPreview';

interface HistoryHdnPreviewModalProps {
  open: boolean;
  invoiceLabel: string;
  invoiceDateLabel: string;
  customerName: string;
  sourceQuoteNumber?: string;
  draft: HdnDraft;
  seller: SellerProfile;
  onClose: () => void;
  onReopen?: () => void;
  onDelete?: () => Promise<void> | void;
  reopenLabel?: string;
}

export function HistoryHdnPreviewModal({
  open,
  invoiceLabel,
  invoiceDateLabel,
  customerName,
  sourceQuoteNumber,
  draft,
  seller,
  onClose,
  onReopen,
  onDelete,
  reopenLabel = 'Mở lại',
}: HistoryHdnPreviewModalProps) {
  const previewSheetRef = useRef<HTMLElement | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setExportError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  const totals = useMemo(
    () => computeDocumentTotals(draft.items, draft.vatRate),
    [draft.items, draft.vatRate]
  );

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
      const docCode =
        draft.invoiceNumber?.trim() || draft.sourceQuoteNumber?.trim() || draft.serial || 'nhap';
      await exportElementToA4Pdf(targetEl, docCode, { filePrefix: 'HDN_' });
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
      aria-labelledby="history-hdn-preview-title"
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
                id="history-hdn-preview-title"
                className="font-mono text-sm font-bold text-[#CC0000] sm:text-base"
              >
                {invoiceLabel}
              </h3>
              {invoiceDateLabel && (
                <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 font-mono text-[11px] text-[#556877]">
                  {invoiceDateLabel}
                </span>
              )}
              {sourceQuoteNumber && (
                <span className="rounded bg-[#EBF7F5] px-1.5 py-0.5 text-[10px] font-semibold text-[#0C7568]">
                  BG: {sourceQuoteNumber}
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-[#556877]">
              {customerName || 'Chưa rõ tên khách hàng'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExportPdf()}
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
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#0F8C7D] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568] whitespace-nowrap"
              >
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{reopenLabel}</span>
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setConfirmDeleteOpen(true)}
                aria-label="Xóa hóa đơn nháp"
                title="Xóa hóa đơn nháp"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#F2C7C1] bg-white text-[#C93B2B] transition-colors hover:bg-[#FDF2F0] disabled:opacity-60"
              >
                {isDeleting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng xem trước hóa đơn nháp"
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
            <HdnPreview
              printSheetRef={previewSheetRef}
              draft={draft}
              seller={seller}
              totals={totals}
            />
          </div>
        </div>
      </div>

      {onDelete && (
        <ConfirmModal
          open={confirmDeleteOpen}
          variant="danger"
          busy={isDeleting}
          title="Xóa hóa đơn nháp"
          description={`Bạn có chắc muốn xóa hóa đơn nháp "${invoiceLabel}"?`}
          confirmLabel="Xóa HĐN"
          onCancel={() => {
            if (!isDeleting) setConfirmDeleteOpen(false);
          }}
          onConfirm={() => {
            setIsDeleting(true);
            void Promise.resolve(onDelete())
              .then(() => {
                setConfirmDeleteOpen(false);
                onClose();
              })
              .catch((err) => {
                setExportError(
                  err instanceof Error ? err.message : 'Không xóa được hóa đơn nháp.'
                );
                setConfirmDeleteOpen(false);
              })
              .finally(() => setIsDeleting(false));
          }}
        />
      )}
    </div>
  );
}
