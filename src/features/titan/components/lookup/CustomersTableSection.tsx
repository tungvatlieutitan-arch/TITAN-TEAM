import {
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Info,
  Link2,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { SheetMetadata } from '../../services/googleSheets';
import type { SavedCustomer } from '../../types/business';

interface CustomersTableSectionProps {
  customers: SavedCustomer[];
  filteredCustomers: SavedCustomer[];
  listFilter: string;
  isSheetConnected: boolean;
  isRefreshing: boolean;
  isSyncingSheet: boolean;
  sheetUrl: string;
  sheetMeta: SheetMetadata | null;
  customerSheetInputRef: React.RefObject<HTMLInputElement | null>;
  taxInputRef: React.RefObject<HTMLInputElement | null>;
  onChangeFilter: (value: string) => void;
  onRefresh: () => void;
  onCopyRow: (customer: SavedCustomer) => void;
  onUseCustomerForQuote: (customer: SavedCustomer) => void;
  onDeleteRequest: (customer: SavedCustomer) => void;
  onOpenSettings?: () => void;
}

export function CustomersTableSection({
  filteredCustomers,
  listFilter,
  isSheetConnected,
  isRefreshing,
  isSyncingSheet,
  sheetUrl,
  sheetMeta,
  customerSheetInputRef,
  taxInputRef,
  onChangeFilter,
  onRefresh,
  onCopyRow,
  onUseCustomerForQuote,
  onDeleteRequest,
  onOpenSettings,
}: CustomersTableSectionProps) {
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wide text-[#556877]">Danh sách dùng chung</p>
          <h2 id="recent-heading" className="mt-1 text-xl font-semibold text-[#16232E]">
            10 doanh nghiệp gần nhất
          </h2>
          <p className="mt-1 text-sm text-[#556877]">
            {isSheetConnected
              ? `Đang hiển thị dữ liệu trực tiếp từ tab "${sheetMeta?.sheetTitle || 'Khách hàng'}" trên Google Sheet.`
              : 'Đang hiển thị dữ liệu cục bộ — vào tab CÀI ĐẶT để kết nối Google Sheet.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8496A4]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Lọc danh sách doanh nghiệp"
              placeholder="Lọc theo MST hoặc tên…"
              value={listFilter}
              onChange={(e) => onChangeFilter(e.target.value)}
              className="h-10 w-60 rounded-lg border border-[#DCE6EA] bg-white pl-9 pr-3 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing || isSyncingSheet}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`h-4 w-4 text-[#556877] ${
                isRefreshing || isSyncingSheet ? 'animate-spin' : ''
              }`}
              aria-hidden="true"
            />
            <span>Làm mới</span>
          </button>

          {sheetUrl ? (
            <div className="inline-flex items-center gap-1.5">
              <a
                href={sheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F8C7D] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#0C7568] whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                <span>Mở Google Sheet</span>
                <ExternalLink className="h-3.5 w-3.5 opacity-85" aria-hidden="true" />
              </a>
              <button
                type="button"
                title="Mở Cài đặt Google Sheet"
                aria-label="Mở Cài đặt Google Sheet"
                onClick={() => {
                  if (onOpenSettings) {
                    onOpenSettings();
                  } else {
                    customerSheetInputRef.current?.focus();
                  }
                }}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DCE6EA] bg-white text-[#556877] transition-colors hover:bg-[#EFF5F7] hover:text-[#16232E]"
              >
                <Link2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (onOpenSettings) {
                  onOpenSettings();
                } else {
                  customerSheetInputRef.current?.focus();
                }
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#0F8C7D] bg-[#EBF7F5] px-3.5 text-sm font-medium text-[#0F8C7D] transition-colors hover:bg-[#D8F0EC] whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>Kết nối Sheet</span>
            </button>
          )}
        </div>
      </div>

      {filteredCustomers.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-[#DCE6EA] bg-white">
          <table className="w-full min-w-[1220px] border-collapse text-left text-sm">
            <thead className="border-b border-[#DCE6EA] bg-[#EFF5F7] text-xs font-semibold text-[#556877]">
              <tr>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  Dòng
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  Ngày thêm
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  Người thêm
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  Mã số thuế
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  Mã DN
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  Tên công ty
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  Địa chỉ công ty
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  SĐT
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  Email
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3">
                  Thư mục KH
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3 text-right">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredCustomers.map((c) => (
                <tr
                  key={c.id}
                  className="border-t border-[#DCE6EA] transition-colors hover:bg-[#F6FAFB]"
                >
                  <td className="px-4 py-3 font-mono text-xs text-[#556877] tabular-nums">
                    {c.rowNumber}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#556877] tabular-nums">
                    {c.dateAdded}
                  </td>
                  <td className="max-w-44 truncate px-4 py-3 text-xs text-[#556877]">
                    {c.addedBy || '—'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono font-medium text-[#16232E] tabular-nums">
                    {c.taxCode}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-[#0F8C7D]">
                    {c.companyCode || <span className="font-sans font-normal text-[#C93B2B]">Chưa đặt</span>}
                  </td>
                  <td className="max-w-64 px-4 py-3 font-medium text-[#16232E]">
                    <span className="line-clamp-2">{c.companyName}</span>
                  </td>
                  <td className="max-w-72 px-4 py-3 text-[#556877]">
                    <span className="line-clamp-2">{c.address || '—'}</span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#16232E] tabular-nums">
                    {c.phone || '—'}
                  </td>
                  <td className="max-w-52 truncate px-4 py-3 text-xs text-[#556877]">
                    {c.email || '—'}
                  </td>
                  <td className="max-w-44 truncate px-4 py-3 text-xs text-[#16232E]">
                    {c.customerFolder || <span className="text-[#8496A4]">—</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        title="Sao chép thông tin Công ty"
                        onClick={() => onCopyRow(c)}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
                      >
                        <Copy className="h-3.5 w-3.5 text-[#556877]" aria-hidden="true" />
                        <span>Chép</span>
                      </button>
                      <button
                        type="button"
                        title="Lập báo giá cho khách hàng này"
                        onClick={() => onUseCustomerForQuote(c)}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-[#EBF7F5] px-2.5 text-xs font-medium text-[#0F8C7D] transition-colors hover:bg-[#D8F0EC] whitespace-nowrap shrink-0"
                      >
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Báo giá</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Xóa ${c.companyName}`}
                        title="Xóa khỏi danh sách"
                        onClick={() => onDeleteRequest(c)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-transparent text-[#556877] transition-colors hover:border-[#F2C7C1] hover:bg-[#FDF2F0] hover:text-[#C93B2B]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl border border-[#DCE6EA] bg-white px-6 py-12 text-center">
          <p className="text-sm font-medium text-[#16232E]">
            {listFilter.trim()
              ? 'Không tìm thấy doanh nghiệp phù hợp với từ khóa lọc.'
              : isSyncingSheet
                ? 'Đang tải dữ liệu từ Google Sheet…'
                : 'Chưa có doanh nghiệp nào được lưu trong danh sách.'}
          </p>
          <p className="mt-1 text-xs text-[#556877]">
            Hãy nhập mã số thuế hoặc tên công ty ở phía trên để tra cứu và lưu mới.
          </p>
          {listFilter.trim() ? (
            <button
              type="button"
              onClick={() => onChangeFilter('')}
              className="mt-4 inline-flex h-10 items-center rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#16232E] hover:bg-[#EFF5F7]"
            >
              Xóa bộ lọc
            </button>
          ) : (
            <button
              type="button"
              onClick={() => taxInputRef.current?.focus()}
              className="mt-4 inline-flex h-10 items-center rounded-lg bg-[#0F8C7D] px-4 text-sm font-medium text-white hover:bg-[#0C7568]"
            >
              Tra cứu mã số thuế đầu tiên
            </button>
          )}
        </div>
      )}

      <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-[#556877]">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          Dữ liệu pháp nhân kết nối trực tiếp từ API công khai VietQR (Cục Thuế) và Cổng ĐKDN. Sau khi đăng nhập Google và liên kết bảng tính, nút Thêm vào danh sách sẽ ghi thẳng vào Google Sheet của bạn.
        </span>
      </p>
    </>
  );
}
