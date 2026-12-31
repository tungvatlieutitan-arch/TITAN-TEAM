import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileImage,
  FileText,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExportedFilePreview } from '../utils/exportQuotationPdf';

interface ExportedFilePreviewModalProps {
  preview: ExportedFilePreview | null;
  onClose: () => void;
}

async function imageUrlToPngBlob(url: string): Promise<Blob> {
  const response = await fetch(url);
  const rawBlob = await response.blob();
  if (rawBlob.type === 'image/png') return rawBlob;

  const objectUrl = URL.createObjectURL(rawBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc ảnh để copy.'));
      el.src = objectUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ tạo ảnh PNG.');
    ctx.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Không thể chuyển ảnh sang PNG.'));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * In-app viewer opened immediately after exporting a PDF/PNG or clicking "Xem trước" on HĐN.
 * Supports one-click COPY + Ctrl+C shortcut so users can paste straight into Zalo/chat.
 */
export function ExportedFilePreviewModal({ preview, onClose }: ExportedFilePreviewModalProps) {
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'copied' | 'error'>('idle');
  const [copyTarget, setCopyTarget] = useState<'image' | 'pdf' | null>(null);
  const [copyMessage, setCopyMessage] = useState<string>('');
  const [fitToScreen, setFitToScreen] = useState<boolean>(Boolean(preview?.fitScreen));
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setFitToScreen(Boolean(preview?.fitScreen));
    setCopyState('idle');
    setCopyTarget(null);
    setCopyMessage('');
  }, [preview]);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const handleCopyImage = useCallback(async () => {
    if (!preview) return;
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard ||
      typeof navigator.clipboard.write !== 'function' ||
      typeof ClipboardItem === 'undefined'
    ) {
      setCopyState('error');
      setCopyMessage('Trình duyệt không hỗ trợ copy trực tiếp ảnh. Vui lòng bấm Tải lại.');
      return;
    }

    setCopyState('copying');
    setCopyMessage('');
    try {
      const sourceUrl = preview.previewImageUrl || preview.fileUrl;
      const pngBlob = await imageUrlToPngBlob(sourceUrl);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      setCopyState('copied');
      setCopyTarget('image');
      setCopyMessage('Đã copy ảnh! Dán nhanh (Ctrl+V) vào Zalo, Messenger hoặc email.');
      resetTimerRef.current = window.setTimeout(() => {
        setCopyState('idle');
        setCopyTarget(null);
        setCopyMessage('');
      }, 3000);
    } catch {
      setCopyState('error');
      setCopyTarget(null);
      setCopyMessage('Không thể copy ảnh tự động trên trình duyệt này. Vui lòng bấm Tải lại.');
    }
  }, [preview]);

  const handleCopyPdf = useCallback(async () => {
    if (!preview || preview.kind !== 'pdf') return;
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard ||
      typeof navigator.clipboard.write !== 'function' ||
      typeof ClipboardItem === 'undefined'
    ) {
      setCopyState('error');
      setCopyTarget(null);
      setCopyMessage('Trình duyệt không hỗ trợ copy trực tiếp file PDF. Vui lòng dùng nút Tải lại.');
      return;
    }

    setCopyState('copying');
    setCopyMessage('');
    try {
      const res = await fetch(preview.fileUrl);
      const rawBlob = await res.blob();
      const pdfBlob =
        rawBlob.type === 'application/pdf'
          ? rawBlob
          : new Blob([rawBlob], { type: 'application/pdf' });
      const supportsPdfMime =
        typeof ClipboardItem.supports !== 'function' ||
        ClipboardItem.supports('application/pdf');
      if (!supportsPdfMime) {
        throw new Error('UNSUPPORTED_PDF_MIME');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'application/pdf': pdfBlob })]);
      setCopyState('copied');
      setCopyTarget('pdf');
      setCopyMessage('Đã copy file PDF! Dán nhanh (Ctrl+V) vào Zalo hoặc ứng dụng hỗ trợ PDF.');
      resetTimerRef.current = window.setTimeout(() => {
        setCopyState('idle');
        setCopyTarget(null);
        setCopyMessage('');
      }, 3000);
    } catch {
      setCopyState('error');
      setCopyTarget(null);
      setCopyMessage(
        'Trình duyệt hiện tại chưa cho phép copy trực tiếp file PDF vào clipboard. Bạn hãy bấm "COPY ảnh" để dán nhanh hoặc bấm "Tải lại" rồi gửi file PDF.'
      );
    }
  }, [preview]);

  useEffect(() => {
    if (!preview) return;
    const activePreview = preview;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        const selectedText = window.getSelection()?.toString() ?? '';
        if (!selectedText) {
          e.preventDefault();
          if (activePreview.previewImageUrl || activePreview.kind !== 'pdf') {
            void handleCopyImage();
          } else {
            void handleCopyPdf();
          }
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [preview, onClose, handleCopyImage, handleCopyPdf]);

  if (!preview) return null;

  const isPdf = preview.kind === 'pdf';
  const isPreviewOnly = preview.kind === 'preview';
  const hasImage = Boolean(preview.previewImageUrl);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isPreviewOnly ? `Xem trước: ${preview.fileName}` : `Xem file vừa xuất: ${preview.fileName}`}
      onClick={onClose}
      className="no-print fixed inset-0 z-[90] flex flex-col bg-[#0F1B24]/85 p-2 backdrop-blur-xs sm:p-3"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-[#DCE6EA] bg-white shadow-2xl"
      >
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE6EA] bg-[#F6FAFB] px-3 py-2 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            {isPreviewOnly ? (
              <Eye className="h-4 w-4 shrink-0 text-[#0F8C7D]" aria-hidden="true" />
            ) : isPdf ? (
              <FileText className="h-4 w-4 shrink-0 text-[#CC0000]" aria-hidden="true" />
            ) : (
              <FileImage className="h-4 w-4 shrink-0 text-[#0F8C7D]" aria-hidden="true" />
            )}
            <span className="truncate text-sm font-bold text-[#16232E]">
              {isPreviewOnly ? `Xem trước — ${preview.fileName}` : preview.fileName}
            </span>
            {!isPreviewOnly && (
              <span className="hidden rounded bg-[#EBF7F5] px-2 py-0.5 text-[11px] font-semibold text-[#0C7568] sm:inline">
                Đã tải về máy
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {(hasImage || !isPdf) && (
              <button
                type="button"
                disabled={copyState === 'copying'}
                onClick={() => void handleCopyImage()}
                title="Copy ảnh (Ctrl+C)"
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap ${
                  copyState === 'copied' && copyTarget === 'image'
                    ? 'border-[#0F8C7D] bg-[#EBF7F5] text-[#0C7568]'
                    : 'border-[#0F8C7D]/50 bg-white text-[#0C7568] hover:bg-[#EBF7F5]'
                }`}
              >
                {copyState === 'copied' && copyTarget === 'image' ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>ĐÃ COPY ảnh</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>COPY ảnh</span>
                  </>
                )}
              </button>
            )}
            {isPdf && (
              <button
                type="button"
                disabled={copyState === 'copying'}
                onClick={() => void handleCopyPdf()}
                title="Copy file PDF"
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap ${
                  copyState === 'copied' && copyTarget === 'pdf'
                    ? 'border-[#CC0000] bg-[#FDF2F0] text-[#CC0000]'
                    : 'border-[#CC0000]/40 bg-white text-[#CC0000] hover:bg-[#FDF2F0]'
                }`}
              >
                {copyState === 'copied' && copyTarget === 'pdf' ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>ĐÃ COPY PDF</span>
                  </>
                ) : (
                  <>
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>COPY PDF</span>
                  </>
                )}
              </button>
            )}

            {hasImage && (
              <button
                type="button"
                onClick={() => setFitToScreen((v) => !v)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7]"
              >
                {fitToScreen ? (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Phóng to 100%</span>
                  </>
                ) : (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Vừa màn hình</span>
                  </>
                )}
              </button>
            )}

            {isPdf && (
              <a
                href={preview.fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-semibold text-[#16232E] transition-colors hover:bg-[#EFF5F7]"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Mở PDF tab mới</span>
              </a>
            )}
            <a
              href={preview.fileUrl}
              download={preview.fileName}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0F8C7D] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isPreviewOnly ? 'Tải ảnh' : 'Tải lại'}</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng xem trước file"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCE6EA] bg-white text-[#556877] transition-colors hover:bg-[#FDF2F0] hover:text-[#C93B2B]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Copy feedback banner */}
        {copyMessage && (
          <div
            role="status"
            className={`border-b px-4 py-1.5 text-center text-xs font-semibold ${
              copyState === 'error'
                ? 'border-[#F2C7C1] bg-[#FDF2F0] text-[#C93B2B]'
                : 'border-[#BFE5DC] bg-[#EBF7F5] text-[#0C7568]'
            }`}
          >
            {copyMessage}
          </div>
        )}

        {/* Viewer body */}
        <div
          className={`min-h-0 flex-1 bg-[#DCE4E8] p-2 sm:p-3 ${
            hasImage && fitToScreen
              ? 'flex items-center justify-center overflow-hidden'
              : 'overflow-auto'
          }`}
        >
          {hasImage ? (
            fitToScreen ? (
              <img
                src={preview.previewImageUrl}
                alt={preview.fileName}
                className="block max-h-full max-w-full w-auto h-auto rounded bg-white object-contain shadow-md"
              />
            ) : (
              <div className="mx-auto max-w-[860px] rounded bg-white shadow-md">
                <img
                  src={preview.previewImageUrl}
                  alt={preview.fileName}
                  className="block h-auto w-full rounded"
                />
              </div>
            )
          ) : (
            <iframe
              title={preview.fileName}
              src={preview.fileUrl}
              className="h-full min-h-[70vh] w-full rounded border border-[#DCE6EA] bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
}
