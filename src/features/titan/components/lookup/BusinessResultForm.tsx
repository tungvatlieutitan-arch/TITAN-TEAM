import { AlertTriangle, Copy, FileText, Loader2, Plus } from 'lucide-react';
import type { BusinessRecord, SavedCustomer } from '../../types/business';

interface BusinessResultFormProps {
  record: BusinessRecord;
  dateAdded: string;
  addedBy: string;
  activeDuplicate: SavedCustomer | null;
  isSheetConnected: boolean;
  isCopyingRow: boolean;
  isSaving: boolean;
  isSyncingSheet: boolean;
  onChangeDateAdded: (value: string) => void;
  onChangeAddedBy: (value: string) => void;
  onUpdateField: <K extends keyof BusinessRecord>(field: K, value: BusinessRecord[K]) => void;
  onCopyRow: () => void;
  onSaveCurrent: () => void;
  onRequestOverwriteDuplicate: () => void;
  onUseCustomerForQuote: () => void;
}

export function BusinessResultForm({
  record,
  dateAdded,
  addedBy,
  activeDuplicate,
  isSheetConnected,
  isCopyingRow,
  isSaving,
  isSyncingSheet,
  onChangeDateAdded,
  onChangeAddedBy,
  onUpdateField,
  onCopyRow,
  onSaveCurrent,
  onRequestOverwriteDuplicate,
  onUseCustomerForQuote,
}: BusinessResultFormProps) {
  return (
    <section className="border-b border-[#DCE6EA] py-7" aria-labelledby="result-heading">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wide text-[#0F8C7D]">Kết quả tra cứu</p>
          <h2 id="result-heading" className="mt-1 text-xl font-semibold text-[#16232E]">
            Thông tin doanh nghiệp
          </h2>
        </div>
        <div className="flex items-center gap-3 text-xs text-[#556877]">
          <span>Nguồn: {record.source}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-sm font-semibold text-[#16232E] tabular-nums">
            {record.taxCode || 'Chưa có MST'}
          </span>
        </div>
      </div>

      {activeDuplicate && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E8CFA0] bg-[#FEF7E6] px-4 py-3 text-sm text-[#6E4200]"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B4690E]" aria-hidden="true" />
            <div>
              <span className="font-semibold">
                MST {activeDuplicate.taxCode} đã có trong{' '}
                {isSheetConnected ? 'Google Sheet' : 'danh sách'} tại dòng #
                {activeDuplicate.rowNumber}
              </span>
              <span className="block text-xs text-[#7A4D0B]">
                Người đang quản lý:{' '}
                <span className="font-semibold">
                  {activeDuplicate.addedBy || 'Chưa rõ người thêm'}
                </span>
                {activeDuplicate.dateAdded ? ` · Ngày thêm: ${activeDuplicate.dateAdded}` : ''}
                {' · '}Hệ thống khóa chức năng ghi mới để chống trùng lặp.
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-4 rounded-xl border border-[#DCE6EA] bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="res-date" className="block text-xs font-medium text-[#556877]">
            Ngày thêm
          </label>
          <input
            id="res-date"
            type="text"
            value={dateAdded}
            onChange={(e) => onChangeDateAdded(e.target.value)}
            className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-[#F6FAFB] px-3 font-mono text-sm text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="res-user" className="block text-xs font-medium text-[#556877]">
            Người thêm
          </label>
          <input
            id="res-user"
            type="text"
            value={addedBy}
            onChange={(e) => onChangeAddedBy(e.target.value)}
            className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="res-mst" className="block text-xs font-medium text-[#556877]">
            Mã số thuế
          </label>
          <input
            id="res-mst"
            type="text"
            value={record.taxCode}
            onChange={(e) => onUpdateField('taxCode', e.target.value)}
            className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm font-semibold text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="res-status" className="block text-xs font-medium text-[#556877]">
            Tình trạng hoạt động
          </label>
          <input
            id="res-status"
            type="text"
            value={record.status}
            onChange={(e) => onUpdateField('status', e.target.value)}
            className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2 lg:col-span-4">
          <label htmlFor="res-name" className="block text-xs font-medium text-[#556877]">
            Tên công ty
          </label>
          <input
            id="res-name"
            type="text"
            placeholder="Nhập tên doanh nghiệp theo giấy phép kinh doanh"
            value={record.companyName}
            onChange={(e) => onUpdateField('companyName', e.target.value)}
            className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm font-medium text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2 lg:col-span-4">
          <label htmlFor="res-address" className="block text-xs font-medium text-[#556877]">
            Địa chỉ công ty
          </label>
          <input
            id="res-address"
            type="text"
            placeholder="Nhập địa chỉ trụ sở chính"
            value={record.address}
            onChange={(e) => onUpdateField('address', e.target.value)}
            className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div className="sm:col-span-1 lg:col-span-1">
          <label htmlFor="res-company-code" className="block text-xs font-medium text-[#556877]">
            Mã số Doanh nghiệp <span className="text-[#C93B2B]">*</span>
          </label>
          <input
            id="res-company-code"
            type="text"
            placeholder="VD: TITAN, HOAPHAT..."
            value={record.companyCode ?? ''}
            onChange={(e) => onUpdateField('companyCode', e.target.value)}
            className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm font-semibold text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div className="sm:col-span-1 lg:col-span-1">
          <label htmlFor="res-customer-folder" className="block text-xs font-medium text-[#556877]">
            Thư mục Khách hàng (Cột K)
          </label>
          <input
            id="res-customer-folder"
            type="text"
            placeholder="VD: Cty Hoa Phat"
            value={record.customerFolder ?? ''}
            onChange={(e) => onUpdateField('customerFolder', e.target.value)}
            className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div className="sm:col-span-1 lg:col-span-1">
          <label htmlFor="res-phone" className="block text-xs font-medium text-[#556877]">
            Số điện thoại công ty
          </label>
          <input
            id="res-phone"
            type="tel"
            placeholder="Bổ sung SĐT liên hệ (nếu có)"
            value={record.phone}
            onChange={(e) => onUpdateField('phone', e.target.value)}
            className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div className="sm:col-span-1 lg:col-span-1">
          <label htmlFor="res-email" className="block text-xs font-medium text-[#556877]">
            Email công ty
          </label>
          <input
            id="res-email"
            type="email"
            placeholder="Bổ sung email nhận hóa đơn / báo giá"
            value={record.email}
            onChange={(e) => onUpdateField('email', e.target.value)}
            className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>
      </div>

      <p className="mt-3 text-xs leading-5 text-[#556877]">
        {record.source === 'VietQR'
          ? 'Nguồn: VietQR. VietQR không cung cấp số điện thoại/email; bạn có thể bổ sung trực tiếp vào các ô trước khi lưu.'
          : 'Chế độ nhập thủ công. Điền thông tin vào các ô rồi lưu vào danh sách dùng chung.'}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={isCopyingRow}
          onClick={onCopyRow}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
        >
          <Copy className="h-4 w-4 text-[#556877]" aria-hidden="true" />
          <span>Sao chép thông tin Công ty</span>
        </button>

        <button
          type="button"
          disabled={isSaving || isSyncingSheet || Boolean(activeDuplicate)}
          title={
            activeDuplicate
              ? `MST đã tồn tại tại dòng #${activeDuplicate.rowNumber} — không thể ghi trùng`
              : undefined
          }
          onClick={onSaveCurrent}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:cursor-not-allowed disabled:bg-[#9FB7B3] whitespace-nowrap shrink-0"
        >
          {isSaving || isSyncingSheet ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Plus className="h-4 w-4" aria-hidden="true" />
          )}
          <span>
            {activeDuplicate
              ? `Đã có tại dòng #${activeDuplicate.rowNumber}`
              : isSheetConnected
                ? 'Thêm vào Google Sheet'
                : 'Thêm vào danh sách'}
          </span>
        </button>

        {activeDuplicate && isSheetConnected && (
          <button
            type="button"
            disabled={isSaving || isSyncingSheet}
            onClick={onRequestOverwriteDuplicate}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#0F8C7D] bg-[#EBF7F5] px-4 text-sm font-medium text-[#0F8C7D] transition-colors hover:bg-[#D8F0EC] whitespace-nowrap shrink-0"
          >
            <span>Cập nhật dòng #{activeDuplicate.rowNumber}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onUseCustomerForQuote}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-[#F7F2E3] px-4 text-sm font-medium text-[#57431F] transition-colors hover:bg-[#EFE6CD] whitespace-nowrap shrink-0"
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
          <span>Lập báo giá ngay</span>
        </button>
      </div>
    </section>
  );
}
