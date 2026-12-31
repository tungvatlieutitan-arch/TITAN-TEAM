import { RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { DEFAULT_BBGN_DEFAULTS } from '../../services/taxLookup';
import type { BbgnDefaults } from '../../types/business';

interface BbgnDefaultsModalProps {
  open: boolean;
  defaults: BbgnDefaults;
  onSave: (next: BbgnDefaults, applyToCurrent: boolean) => void;
  onClose: () => void;
}

export function BbgnDefaultsModal({ open, defaults, onSave, onClose }: BbgnDefaultsModalProps) {
  const [form, setForm] = useState<BbgnDefaults>(defaults);
  const [applyToCurrent, setApplyToCurrent] = useState(true);

  if (!open) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned: BbgnDefaults = {
      documentTitle: form.documentTitle.trim() || DEFAULT_BBGN_DEFAULTS.documentTitle,
      khoHcm: form.khoHcm.trim() || DEFAULT_BBGN_DEFAULTS.khoHcm,
      khoHn: form.khoHn.trim() || DEFAULT_BBGN_DEFAULTS.khoHn,
      cpn: form.cpn.trim() || DEFAULT_BBGN_DEFAULTS.cpn,
      chanhXe: form.chanhXe.trim() || DEFAULT_BBGN_DEFAULTS.chanhXe,
    };
    onSave(cleaned, applyToCurrent);
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bbgn-defaults-modal-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 p-4 backdrop-blur-[1px]"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#DCE6EA] bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#DCE6EA] px-5 py-4">
          <div>
            <h3 id="bbgn-defaults-modal-title" className="text-base font-semibold text-[#16232E]">
              Thiết lập file BBGN
            </h3>
            <p className="mt-0.5 text-xs text-[#556877]">
              Giá trị mặc định cho tiêu đề biên bản và các tùy chọn địa điểm giao hàng.
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng thiết lập file BBGN"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#556877] hover:bg-[#EFF5F7] hover:text-[#16232E]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
          <div>
            <label htmlFor="bbgn-default-title" className="block text-xs font-medium text-[#556877]">
              Tiêu đề văn bản
            </label>
            <input
              id="bbgn-default-title"
              type="text"
              value={form.documentTitle}
              onChange={(e) => setForm((prev) => ({ ...prev, documentTitle: e.target.value }))}
              className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm font-medium text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="bbgn-default-hcm" className="block text-xs font-medium text-[#556877]">
                Địa chỉ Kho HCM
              </label>
              <input
                id="bbgn-default-hcm"
                type="text"
                value={form.khoHcm}
                onChange={(e) => setForm((prev) => ({ ...prev, khoHcm: e.target.value }))}
                className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="bbgn-default-hn" className="block text-xs font-medium text-[#556877]">
                Địa chỉ Kho HN
              </label>
              <input
                id="bbgn-default-hn"
                type="text"
                value={form.khoHn}
                onChange={(e) => setForm((prev) => ({ ...prev, khoHn: e.target.value }))}
                className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="bbgn-default-cpn" className="block text-xs font-medium text-[#556877]">
                CPN (Chuyển phát nhanh)
              </label>
              <input
                id="bbgn-default-cpn"
                type="text"
                value={form.cpn}
                onChange={(e) => setForm((prev) => ({ ...prev, cpn: e.target.value }))}
                className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="bbgn-default-chanhxe"
                className="block text-xs font-medium text-[#556877]"
              >
                Chành xe
              </label>
              <input
                id="bbgn-default-chanhxe"
                type="text"
                value={form.chanhXe}
                onChange={(e) => setForm((prev) => ({ ...prev, chanhXe: e.target.value }))}
                className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>
          </div>

          <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#16232E]">
            <input
              type="checkbox"
              checked={applyToCurrent}
              onChange={(e) => setApplyToCurrent(e.target.checked)}
              className="h-4 w-4 accent-[#0F8C7D]"
            />
            <span>Áp dụng ngay tiêu đề và địa điểm tương ứng cho BBGN đang mở</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE6EA] bg-[#F6FAFB] px-5 py-3">
          <button
            type="button"
            title="Khôi phục về dữ liệu gốc mặc định"
            onClick={() => setForm({ ...DEFAULT_BBGN_DEFAULTS })}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#556877] transition-colors hover:bg-[#EFF5F7] hover:text-[#16232E]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Khôi phục mặc định</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7]"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="inline-flex h-9 items-center rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0C7568]"
            >
              Lưu thiết lập
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
