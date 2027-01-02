import { AlertCircle, FolderOpen, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isAbsoluteOsPath, splitRelativeFolderSegments } from '../services/saveFolder';

interface CustomerFolderModalProps {
  open: boolean;
  title?: string;
  description?: string;
  companyName: string;
  taxCode?: string;
  rootFolderName?: string;
  initialValue?: string;
  busy?: boolean;
  errorText?: string | null;
  confirmLabel?: string;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  onConfirm: (folderName: string) => void | Promise<void>;
  onCancel: () => void;
}

/**
 * Prompts the user to specify or change the relative subfolder name
 * ("Thư mục Khách hàng") inside the granted root export directory.
 */
export function CustomerFolderModal({
  open,
  title = 'Cấp Thư mục Khách hàng',
  description = 'Nhập tên thư mục con nằm trong thư mục lưu trữ gốc trên máy tính. Hệ thống sẽ lưu lại vào thông tin khách hàng và tự động xuất file vào đó.',
  companyName,
  taxCode,
  rootFolderName,
  initialValue = '',
  busy = false,
  errorText = null,
  confirmLabel = 'Lưu & Xuất file',
  secondaryActionLabel,
  onSecondaryAction,
  onConfirm,
  onCancel,
}: CustomerFolderModalProps) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setValue(initialValue);
      setError('');
    }
  }, [open, initialValue]);

  if (!open) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const raw = value.trim();
    if (!raw) {
      setError('Vui lòng nhập tên Thư mục Khách hàng.');
      return;
    }
    if (isAbsoluteOsPath(raw)) {
      setError(
        'Vui lòng chỉ nhập tên thư mục con (ví dụ: CIMEC_071), không dán đường dẫn đầy đủ như C:\\... hay D:\\...'
      );
      return;
    }
    const segments = splitRelativeFolderSegments(raw);
    if (segments.length === 0) {
      setError('Tên thư mục không hợp lệ. Vui lòng nhập ký tự chữ hoặc số.');
      return;
    }
    setError('');
    void onConfirm(segments.join('\\'));
  }

  return (
    <div
      className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-[#16232E]/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-folder-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-[#DCE6EA] bg-white p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EBF7F5] text-[#0F8C7D]">
              <FolderOpen className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3
                id="customer-folder-modal-title"
                className="text-base font-bold text-[#16232E]"
              >
                {title}
              </h3>
              {rootFolderName && (
                <p className="text-xs text-[#556877]">
                  Thư mục gốc: <strong className="text-[#16232E]">{rootFolderName}</strong>
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Đóng"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#556877] hover:bg-[#EFF5F7] hover:text-[#16232E] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {(companyName || taxCode) && (
          <div className="mt-4 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 py-2.5 text-xs">
            <p className="font-semibold text-[#16232E]">{companyName || 'Khách hàng'}</p>
            {taxCode && <p className="mt-0.5 font-mono text-[#556877]">MST: {taxCode}</p>}
          </div>
        )}

        <p className="mt-3 text-xs leading-5 text-[#556877]">{description}</p>

        <div className="mt-3.5">
          <label
            htmlFor="customer-folder-input"
            className="block text-xs font-semibold text-[#16232E]"
          >
            Tên Thư mục Khách hàng <span className="text-[#C93B2B]">*</span>
          </label>
          <input
            id="customer-folder-input"
            type="text"
            autoFocus
            disabled={busy}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError('');
            }}
            placeholder="Ví dụ: CIMEC hoặc 2027\CIMEC"
            className={`mt-1.5 h-10 w-full rounded-lg border px-3 text-sm font-medium text-[#16232E] focus:outline-none ${
              error || errorText
                ? 'border-[#C93B2B] bg-[#FDF2F0]'
                : 'border-[#DCE6EA] bg-white focus:border-[#0F8C7D]'
            }`}
          />
          {rootFolderName && value.trim() && !isAbsoluteOsPath(value.trim()) && (
            <p className="mt-1 text-[11px] text-[#556877]">
              Đường dẫn lưu:{' '}
              <span className="font-mono font-semibold text-[#16232E]">
                {rootFolderName}\{splitRelativeFolderSegments(value).join('\\')}
              </span>
            </p>
          )}
          {(error || errorText) && (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-[#C93B2B]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{error || errorText}</span>
            </p>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="inline-flex h-9 items-center rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] disabled:opacity-50"
          >
            Hủy
          </button>
          {secondaryActionLabel && onSecondaryAction && (
            <button
              type="button"
              disabled={busy}
              onClick={onSecondaryAction}
              className="inline-flex h-9 items-center rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] disabled:opacity-50"
            >
              {secondaryActionLabel}
            </button>
          )}
          <button
            type="submit"
            disabled={busy}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F8C7D] px-4 text-xs font-semibold text-white hover:bg-[#0C7568] disabled:opacity-60"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
