import { AlertCircle, Building2, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';

interface CompanyCodeModalProps {
  open: boolean;
  companyName: string;
  taxCode?: string;
  initialValue?: string;
  busy?: boolean;
  errorText?: string | null;
  confirmLabel?: string;
  onConfirm: (companyCode: string) => void | Promise<void>;
  onCancel: () => void;
}

/**
 * Prompts the user to enter a mandatory, non-whitespace "Mã số Doanh nghiệp"
 * before saving a customer or using an existing customer lacking one in BG/BBGN/HĐN.
 */
export function CompanyCodeModal({
  open,
  companyName,
  taxCode,
  initialValue = '',
  busy = false,
  errorText = null,
  confirmLabel = 'Cập nhật & Tiếp tục',
  onConfirm,
  onCancel,
}: CompanyCodeModalProps) {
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
    const cleaned = value.trim();
    if (!cleaned) {
      setError('Mã số Doanh nghiệp không được để trống hoặc chỉ chứa khoảng trắng.');
      return;
    }
    setError('');
    void onConfirm(cleaned);
  }

  return (
    <div
      className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-[#16232E]/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="company-code-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-[#DCE6EA] bg-white p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EBF7F5] text-[#0F8C7D]">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3
                id="company-code-modal-title"
                className="text-base font-bold text-[#16232E]"
              >
                Điền Mã số Doanh nghiệp
              </h3>
              <p className="text-xs text-[#556877]">Cập nhật thông tin KH trước khi tiếp tục</p>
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

        <div className="mt-4 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 py-2.5 text-xs">
          <p className="font-semibold text-[#16232E]">{companyName || 'Khách hàng'}</p>
          {taxCode && (
            <p className="mt-0.5 font-mono text-[#556877]">MST: {taxCode}</p>
          )}
        </div>

        <p className="mt-3 text-xs leading-5 text-[#556877]">
          Mã số Doanh nghiệp bắt buộc để cập nhật thông tin KH và dùng tạo số chứng từ theo dạng{' '}
          <span className="font-mono font-semibold text-[#16232E]">
            MãDN_3 số cuối MST/SĐT-YYMMDD-STT
          </span>
          .
        </p>

        <div className="mt-3.5">
          <label
            htmlFor="required-company-code-input"
            className="block text-xs font-semibold text-[#16232E]"
          >
            Mã số Doanh nghiệp <span className="text-[#C93B2B]">*</span>
          </label>
          <input
            id="required-company-code-input"
            type="text"
            autoFocus
            disabled={busy}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError('');
            }}
            placeholder="Ví dụ: TITAN, HOAPHAT, ANPHAT..."
            className={`mt-1.5 h-10 w-full rounded-lg border px-3 text-sm font-medium text-[#16232E] focus:outline-none ${
              error
                ? 'border-[#C93B2B] bg-[#FDF2F0]'
                : 'border-[#DCE6EA] bg-white focus:border-[#0F8C7D]'
            }`}
          />
          {(error || errorText) && (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-[#C93B2B]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{error || errorText}</span>
            </p>
          )}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="inline-flex h-9 items-center rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] disabled:opacity-50"
          >
            Hủy
          </button>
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
