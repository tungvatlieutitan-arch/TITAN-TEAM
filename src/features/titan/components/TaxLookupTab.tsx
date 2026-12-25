import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FilePlus2,
  Info,
  Link2,
  Loader2,
  Search,
  UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SheetMetadata } from '../services/googleSheets';
import {
  DEFAULT_USER_EMAIL,
  lookupBusinessByTaxCode,
  normalizeSearchText,
  SAMPLE_TAX_CODES,
  searchBusinessesByName,
  type BusinessSearchMatch,
} from '../services/taxLookup';
import type { BusinessRecord, SavedCustomer } from '../types/business';
import {
  buildSpreadsheetRow,
  formatTodayVi,
  isSameTaxCode,
  isValidVietnameseTaxCode,
  normalizeTaxCodeInput,
} from '../utils/vietnameseMoney';
import { ConfirmModal } from './ConfirmModal';
import { GoogleSignInButton } from './GoogleSignInButton';
import { BusinessResultForm } from './lookup/BusinessResultForm';
import { CustomersTableSection } from './lookup/CustomersTableSection';
import { GoogleSheetsConnectionCard } from './lookup/GoogleSheetsConnectionCard';
import { NameMatchesList } from './lookup/NameMatchesList';

export type SaveCustomerResult =
  | { status: 'appended_sheet'; rowNumber: number; sheetTitle: string }
  | { status: 'updated_sheet'; rowNumber: number; sheetTitle: string }
  | { status: 'duplicate_blocked'; existingCustomer: SavedCustomer }
  | { status: 'local_only'; customer: SavedCustomer; reason: 'needs_auth' | 'needs_sheet' }
  | { status: 'error'; message: string };

interface TaxLookupTabProps {
  customers: SavedCustomer[];
  googleUserEmail: string | null;
  needsAuth: boolean;
  isLoggingIn: boolean;
  sheetUrl: string;
  sheetMeta: SheetMetadata | null;
  isSyncingSheet: boolean;
  sheetSyncError: string | null;
  onGoogleLogin: () => Promise<unknown>;
  onGoogleLogout: () => Promise<void>;
  onSaveSheetUrl: (url: string, tab?: string) => void;
  onCreateNewSheet: () => Promise<string | null>;
  onSelectSheetTab: (tabTitle: string) => void;
  systemConfigSheetUrl: string;
  systemConfigMeta: SheetMetadata | null;
  isSyncingSystemConfig: boolean;
  systemConfigError: string | null;
  systemConfigLastSyncedAt: string | null;
  onSaveSystemConfigSheetUrl: (url: string) => void;
  onCreateNewSystemConfigSheet: () => void;
  onSyncSystemConfigNow: () => void;
  onCheckExistingTaxCode: (taxCode: string) => Promise<SavedCustomer | null>;
  onSaveCustomer: (
    customer: Omit<SavedCustomer, 'id' | 'rowNumber'>,
    options?: { overwriteRowNumber?: number }
  ) => Promise<SaveCustomerResult>;
  onDeleteCustomer: (customer: SavedCustomer) => Promise<boolean>;
  onRefreshCustomers: () => Promise<void>;
  onUseCustomerForQuote: (customer: {
    id?: string;
    taxCode: string;
    companyName: string;
    address: string;
    phone: string;
    email: string;
  }) => void;
  customersSectionRef: React.RefObject<HTMLElement | null>;
}

interface StatusBanner {
  kind: 'success' | 'error' | 'info' | 'warning';
  text: string;
  action?: 'needs_auth' | 'needs_sheet';
}

export function TaxLookupTab({
  customers,
  googleUserEmail,
  needsAuth,
  isLoggingIn,
  sheetUrl,
  sheetMeta,
  isSyncingSheet,
  sheetSyncError,
  onGoogleLogin,
  onGoogleLogout,
  onSaveSheetUrl,
  onCreateNewSheet,
  onSelectSheetTab,
  systemConfigSheetUrl,
  systemConfigMeta,
  isSyncingSystemConfig,
  systemConfigError,
  systemConfigLastSyncedAt,
  onSaveSystemConfigSheetUrl,
  onCreateNewSystemConfigSheet,
  onSyncSystemConfigNow,
  onCheckExistingTaxCode,
  onSaveCustomer,
  onDeleteCustomer,
  onRefreshCustomers,
  onUseCustomerForQuote,
  customersSectionRef,
}: TaxLookupTabProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const customerSheetInputRef = useRef<HTMLInputElement>(null);

  const [taxInput, setTaxInput] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isCopyingRow, setIsCopyingRow] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [statusBanner, setStatusBanner] = useState<StatusBanner | null>(null);

  const [record, setRecord] = useState<BusinessRecord | null>(null);
  const [nameMatches, setNameMatches] = useState<BusinessSearchMatch[]>([]);
  const [lastSearchedName, setLastSearchedName] = useState('');
  const [existingMatch, setExistingMatch] = useState<SavedCustomer | null>(null);
  const [dateAdded, setDateAdded] = useState<string>(formatTodayVi());
  const [addedBy, setAddedBy] = useState<string>(googleUserEmail || DEFAULT_USER_EMAIL);
  const [listFilter, setListFilter] = useState('');

  const [sheetInput, setSheetInput] = useState<string>(sheetUrl);

  const [duplicateConfirm, setDuplicateConfirm] = useState<{
    existing: SavedCustomer;
    payload: Omit<SavedCustomer, 'id' | 'rowNumber'>;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavedCustomer | null>(null);
  const [modalBusy, setModalBusy] = useState(false);

  useEffect(() => {
    if (googleUserEmail) {
      setAddedBy(googleUserEmail);
    }
  }, [googleUserEmail]);

  useEffect(() => {
    setSheetInput(sheetUrl);
  }, [sheetUrl]);

  const filteredCustomers = useMemo(() => {
    const q = normalizeSearchText(listFilter);
    if (!q) return customers.slice(0, 10);
    return customers.filter(
      (c) =>
        normalizeSearchText(c.taxCode).includes(q) ||
        normalizeSearchText(c.companyName).includes(q) ||
        normalizeSearchText(c.address).includes(q) ||
        normalizeSearchText(c.addedBy).includes(q)
    );
  }, [customers, listFilter]);

  const isSheetConnected = !needsAuth && Boolean(sheetUrl);

  const activeDuplicate = useMemo(() => {
    if (!record || !record.taxCode.trim()) return null;
    if (existingMatch && isSameTaxCode(existingMatch.taxCode, record.taxCode)) {
      return existingMatch;
    }
    return customers.find((c) => isSameTaxCode(c.taxCode, record.taxCode)) ?? null;
  }, [customers, existingMatch, record]);

  async function runLookup(
    rawInput: string,
    fallbackInfo?: { companyName?: string; address?: string }
  ) {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      setStatusBanner({
        kind: 'error',
        text: 'Vui lòng nhập mã số thuế hoặc tên doanh nghiệp cần tra cứu.',
      });
      inputRef.current?.focus();
      return;
    }

    const looksNumeric = /^[\d\s-]+$/.test(trimmed);

    if (!looksNumeric) {
      if (trimmed.length < 2) {
        setStatusBanner({
          kind: 'error',
          text: 'Vui lòng nhập ít nhất 2 ký tự để tìm theo tên doanh nghiệp.',
        });
        inputRef.current?.focus();
        return;
      }

      setTaxInput(trimmed);
      setIsLookingUp(true);
      setStatusBanner(null);
      setExistingMatch(null);
      setRecord(null);
      setNameMatches([]);
      setLastSearchedName(trimmed);

      const normQuery = normalizeSearchText(trimmed);
      const localMatches: BusinessSearchMatch[] = customers
        .filter((c) => normalizeSearchText(c.companyName).includes(normQuery))
        .slice(0, 10)
        .map((c) => ({
          id: c.id,
          taxCode: c.taxCode,
          companyName: c.companyName,
          ...(c.address ? { address: c.address } : {}),
          fromSaved: true,
          rowNumber: c.rowNumber,
        }));

      const apiRes = await searchBusinessesByName(trimmed);
      const merged: BusinessSearchMatch[] = [...localMatches];
      for (const item of apiRes.items) {
        if (!merged.some((m) => isSameTaxCode(m.taxCode, item.taxCode))) {
          merged.push(item);
        }
      }

      if (merged.length === 0) {
        setIsLookingUp(false);
        setStatusBanner({
          kind: 'error',
          text:
            apiRes.error ||
            `Chưa tìm thấy doanh nghiệp phù hợp với "${trimmed}". Hãy bấm Tra cứu lại, thử gõ từ khóa ngắn hơn hoặc nhập MST trực tiếp.`,
        });
        return;
      }

      if (merged.length === 1 && merged[0]) {
        const only = merged[0];
        await runLookup(only.taxCode, {
          companyName: only.companyName,
          ...(only.address ? { address: only.address } : {}),
        });
        return;
      }

      setNameMatches(merged.slice(0, 20));
      setIsLookingUp(false);
      setStatusBanner({
        kind: apiRes.ok ? 'info' : 'warning',
        text: apiRes.ok
          ? `Tìm thấy ${merged.length} doanh nghiệp phù hợp với "${trimmed}". Bấm chọn một doanh nghiệp bên dưới để lấy đầy đủ thông tin.`
          : `Đang hiển thị ${merged.length} kết quả từ danh sách đã lưu (chưa kết nối được Cổng ĐKDN).`,
      });
      return;
    }

    const normalized = normalizeTaxCodeInput(trimmed);
    setTaxInput(normalized);
    setNameMatches([]);

    if (!isValidVietnameseTaxCode(normalized)) {
      setStatusBanner({
        kind: 'error',
        text: 'Mã số thuế cần đúng định dạng 10 số (ví dụ 0100109106) hoặc 10 số-3 số (ví dụ 0100109106-001), hoặc nhập tên công ty để tìm.',
      });
      inputRef.current?.focus();
      return;
    }

    setIsLookingUp(true);
    setStatusBanner(null);
    setExistingMatch(null);

    const [res, existingInData] = await Promise.all([
      lookupBusinessByTaxCode(normalized),
      onCheckExistingTaxCode(normalized),
    ]);
    setDateAdded(formatTodayVi());
    setExistingMatch(existingInData);

    const dataLocationLabel = isSheetConnected ? 'Google Sheet' : 'danh sách';

    if (res.ok && res.record) {
      setRecord({
        ...res.record,
        phone: existingInData?.phone || res.record.phone,
        email: existingInData?.email || res.record.email,
      });

      if (existingInData) {
        setStatusBanner({
          kind: 'warning',
          text: `MST ${existingInData.taxCode} đã có trong ${dataLocationLabel} tại dòng #${existingInData.rowNumber}, do ${existingInData.addedBy || 'chưa rõ'} đang quản lý. Không thể ghi thêm trùng lặp.`,
        });
      } else {
        setStatusBanner({
          kind: 'success',
          text: `Đã tải thông tin doanh nghiệp ${res.record.companyName}. MST chưa có trong ${dataLocationLabel}, có thể lưu mới.`,
        });
      }
    } else if (existingInData) {
      setRecord({
        taxCode: existingInData.taxCode,
        companyName: existingInData.companyName,
        address: existingInData.address,
        phone: existingInData.phone,
        email: existingInData.email,
        status: existingInData.status || 'NNT đang hoạt động',
        source: 'Mẫu sẵn',
      });
      setStatusBanner({
        kind: 'warning',
        text: `MST ${existingInData.taxCode} đã có trong ${dataLocationLabel} tại dòng #${existingInData.rowNumber}, do ${existingInData.addedBy || 'chưa rõ'} đang quản lý.`,
      });
    } else if (fallbackInfo?.companyName) {
      setRecord({
        taxCode: normalized,
        companyName: fallbackInfo.companyName,
        address: fallbackInfo.address ?? '',
        phone: '',
        email: '',
        status: 'NNT đang hoạt động',
        source: 'Nhập tay',
      });
      setStatusBanner({
        kind: 'info',
        text: `Đã lấy MST ${normalized} & tên từ Cổng thông tin ĐKDN. VietQR chưa trả thêm địa chỉ — bạn có thể bổ sung trước khi lưu.`,
      });
    } else {
      setRecord({
        taxCode: normalized,
        companyName: '',
        address: '',
        phone: '',
        email: '',
        status: 'Nhập thủ công',
        source: 'Nhập tay',
      });
      setStatusBanner({
        kind: 'error',
        text: res.error || 'Không lấy được dữ liệu tự động. Bạn có thể nhập vào các ô bên dưới.',
      });
    }

    setIsLookingUp(false);
  }

  function handleManualEntry() {
    const raw = taxInput.trim();
    const isCode = /^[\d\s-]+$/.test(raw);
    const normalized = isCode ? normalizeTaxCodeInput(raw) : '';
    setDateAdded(formatTodayVi());
    setExistingMatch(null);
    setNameMatches([]);
    setRecord({
      taxCode: normalized,
      companyName: isCode ? '' : raw,
      address: '',
      phone: '',
      email: '',
      status: 'NNT đang hoạt động',
      source: 'Nhập tay',
    });
    setStatusBanner({
      kind: 'info',
      text: 'Đang ở chế độ nhập thủ công. Điền thông tin doanh nghiệp bên dưới rồi lưu vào danh sách.',
    });
  }

  function updateField<K extends keyof BusinessRecord>(field: K, value: BusinessRecord[K]) {
    setRecord((prev) => (prev ? { ...prev, [field]: value } : prev));
  }

  async function copyRowToClipboard(row: {
    dateAdded: string;
    addedBy: string;
    taxCode: string;
    companyName: string;
    address: string;
    phone: string;
    email: string;
  }) {
    setIsCopyingRow(true);
    const tsv = buildSpreadsheetRow(row);
    try {
      await navigator.clipboard.writeText(tsv);
      setStatusBanner({
        kind: 'success',
        text: `Đã sao chép dòng của MST ${row.taxCode || '(trống)'} — sẵn sàng dán (Ctrl+V) vào Google Sheet hoặc Excel.`,
      });
    } catch {
      setStatusBanner({
        kind: 'error',
        text: 'Trình duyệt chưa cấp quyền clipboard. Vui lòng thử lại hoặc dùng nút Xuất CSV.',
      });
    } finally {
      setIsCopyingRow(false);
    }
  }

  function buildCurrentPayload(): Omit<SavedCustomer, 'id' | 'rowNumber'> | null {
    if (!record) return null;
    return {
      dateAdded: dateAdded || formatTodayVi(),
      addedBy: addedBy.trim() || googleUserEmail || DEFAULT_USER_EMAIL,
      taxCode: record.taxCode.trim(),
      companyName: record.companyName.trim(),
      address: record.address.trim(),
      phone: record.phone.trim(),
      email: record.email.trim(),
      status: record.status.trim(),
    };
  }

  async function handleSaveCurrent() {
    const payload = buildCurrentPayload();
    if (!payload) return;
    if (!payload.taxCode || !payload.companyName) {
      setStatusBanner({
        kind: 'error',
        text: 'Vui lòng nhập đầy đủ Mã số thuế và Tên công ty trước khi thêm vào danh sách.',
      });
      return;
    }

    setIsSaving(true);
    const result = await onSaveCustomer(payload);
    setIsSaving(false);

    if (result.status === 'appended_sheet') {
      setStatusBanner({
        kind: 'success',
        text: `Đã ghi "${payload.companyName}" vào dòng #${result.rowNumber} trên Google Sheet (${result.sheetTitle}).`,
      });
    } else if (result.status === 'updated_sheet') {
      setStatusBanner({
        kind: 'success',
        text: `Đã cập nhật "${payload.companyName}" tại dòng #${result.rowNumber} trên Google Sheet (${result.sheetTitle}).`,
      });
    } else if (result.status === 'duplicate_blocked') {
      setExistingMatch(result.existingCustomer);
      setStatusBanner({
        kind: 'warning',
        text: `Không thể thêm mới: MST ${result.existingCustomer.taxCode} đã có trong dữ liệu tại dòng #${result.existingCustomer.rowNumber}, do ${result.existingCustomer.addedBy || 'chưa rõ'} đang quản lý.`,
      });
    } else if (result.status === 'local_only') {
      setStatusBanner({
        kind: 'info',
        text:
          result.reason === 'needs_auth'
            ? `Đã lưu "${result.customer.companyName}" vào bộ nhớ trình duyệt. Đăng nhập bằng Google để ghi thẳng vào Google Sheet.`
            : `Đã lưu "${result.customer.companyName}" vào bộ nhớ trình duyệt. Dán link hoặc tạo Google Sheet mới để lưu thẳng lên bảng tính.`,
        action: result.reason,
      });
    } else {
      setStatusBanner({ kind: 'error', text: result.message });
    }
  }

  async function handleConfirmOverwriteDuplicate() {
    if (!duplicateConfirm) return;
    setModalBusy(true);
    const result = await onSaveCustomer(duplicateConfirm.payload, {
      overwriteRowNumber: duplicateConfirm.existing.rowNumber,
    });
    setModalBusy(false);
    setDuplicateConfirm(null);

    if (result.status === 'updated_sheet') {
      setStatusBanner({
        kind: 'success',
        text: `Đã cập nhật đè dòng #${result.rowNumber} trên Google Sheet (${result.sheetTitle}).`,
      });
    } else if (result.status === 'error') {
      setStatusBanner({ kind: 'error', text: result.message });
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setModalBusy(true);
    const ok = await onDeleteCustomer(deleteTarget);
    setModalBusy(false);
    if (ok) {
      setStatusBanner({
        kind: 'info',
        text: deleteTarget.id.startsWith('gs-')
          ? `Đã xóa dòng #${deleteTarget.rowNumber} (${deleteTarget.companyName}) khỏi Google Sheet.`
          : `Đã xóa "${deleteTarget.companyName}" khỏi danh sách trình duyệt.`,
      });
    }
    setDeleteTarget(null);
  }

  async function handleRefresh() {
    setIsRefreshing(true);
    await onRefreshCustomers();
    setIsRefreshing(false);
    setStatusBanner({
      kind: 'info',
      text:
        !needsAuth && sheetUrl
          ? 'Đã đồng bộ lại dữ liệu mới nhất từ Google Sheet.'
          : 'Đã làm mới danh sách khách hàng.',
    });
  }

  function handleSaveSheetUrlSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = sheetInput.trim();
    if (!trimmed) {
      onSaveSheetUrl('');
      setStatusBanner({
        kind: 'info',
        text: 'Đã gỡ liên kết Google Sheet Danh sách khách hàng.',
      });
      return;
    }
    if (!/^https:\/\/.+/.test(trimmed)) {
      setStatusBanner({
        kind: 'error',
        text: 'Link Google Sheet Danh sách khách hàng cần bắt đầu bằng https:// (ví dụ: https://docs.google.com/spreadsheets/d/...).',
      });
      return;
    }
    onSaveSheetUrl(trimmed);
    setStatusBanner({
      kind: 'success',
      text: 'Đã lưu và ghi nhớ link Google Sheet Danh sách khách hàng.',
    });
  }

  async function handleCreateSheetClick() {
    const createdUrl = await onCreateNewSheet();
    if (createdUrl) {
      setStatusBanner({
        kind: 'success',
        text: 'Đã tạo bảng tính mới trên Google Drive và kết nối thành công!',
      });
    }
  }

  return (
    <div className="mx-auto max-w-screen-2xl px-4 pb-16 sm:px-7">
      {/* Hero Lookup Section */}
      <section className="border-b border-[#DCE6EA] py-8 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[#0F8C7D]">
              Tra cứu doanh nghiệp
            </p>
            <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-[#16232E] [text-wrap:balance] sm:text-4xl">
              Mã số thuế
            </h1>
            <p className="mt-2.5 text-sm leading-6 text-[#556877]">
              Nhập mã số thuế hoặc tên doanh nghiệp để tra cứu thông tin pháp nhân, bổ sung liên hệ nếu cần và lưu thẳng một dòng vào Google Sheet dùng chung.
            </p>
          </div>
          <button
            type="button"
            onClick={handleManualEntry}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-4 w-4 text-[#0F8C7D]" aria-hidden="true" />
            <span>Nhập thủ công</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runLookup(taxInput);
          }}
          className="mt-7 max-w-4xl"
        >
          <label htmlFor="tax-code" className="block text-sm font-medium text-[#16232E]">
            Mã số thuế hoặc tên doanh nghiệp
          </label>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <input
              ref={inputRef}
              id="tax-code"
              name="taxCode"
              type="text"
              autoComplete="off"
              inputMode="text"
              placeholder="0312983281 hoặc CÔNG TY TNHH MỘT THÀNH VIÊN VẬT LIỆU TITAN"
              value={taxInput}
              onChange={(e) => setTaxInput(e.target.value)}
              aria-describedby="tax-code-hint"
              className="h-12 flex-1 rounded-lg border border-[#DCE6EA] bg-white px-4 text-base text-[#16232E] placeholder:text-sm placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none focus:ring-2 focus:ring-[#0F8C7D]/20"
            />
            <button
              type="submit"
              disabled={isLookingUp}
              className="inline-flex h-12 min-w-36 items-center justify-center gap-2 rounded-lg bg-[#0F8C7D] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-65 whitespace-nowrap shrink-0"
            >
              {isLookingUp ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isLookingUp ? 'Đang tra cứu…' : 'Tra cứu'}</span>
            </button>
          </div>

          <div
            id="tax-code-hint"
            className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#556877]"
          >
            <span>Nhập MST hoặc chỉ cần gõ từ khóa tên công ty (không cần ghi đầy đủ).</span>
            <span aria-hidden="true">·</span>
            <span>Thử nhanh:</span>
            {SAMPLE_TAX_CODES.map((item, idx) => (
              <span key={item.code} className="inline-flex items-center gap-2">
                {idx > 0 && <span aria-hidden="true">·</span>}
                <button
                  type="button"
                  onClick={() => void runLookup(item.code)}
                  className="font-mono font-medium text-[#0F8C7D] underline-offset-4 hover:underline"
                >
                  {item.code} ({item.label})
                </button>
              </span>
            ))}
          </div>
        </form>
      </section>

      {/* Status Feedback Banner */}
      {statusBanner && (
        <div
          role={statusBanner.kind === 'error' || statusBanner.kind === 'warning' ? 'alert' : 'status'}
          className={`flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE6EA] py-3.5 text-sm ${
            statusBanner.kind === 'success'
              ? 'text-[#0F8C7D]'
              : statusBanner.kind === 'error'
                ? 'text-[#C93B2B]'
                : statusBanner.kind === 'warning'
                  ? 'bg-[#FEF7E6] px-4 text-[#8C5300]'
                  : 'text-[#16232E]'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {statusBanner.kind === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : statusBanner.kind === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : statusBanner.kind === 'warning' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B4690E]" aria-hidden="true" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0F8C7D]" aria-hidden="true" />
            )}
            <span className={statusBanner.kind === 'warning' ? 'font-medium' : ''}>
              {statusBanner.text}
            </span>
          </div>

          {statusBanner.action === 'needs_auth' && (
            <GoogleSignInButton
              onClick={() => void onGoogleLogin()}
              disabled={isLoggingIn}
              label="Đăng nhập Google ngay"
            />
          )}

          {statusBanner.action === 'needs_sheet' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCreateSheetClick()}
                disabled={isSyncingSheet}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F8C7D] px-3 text-xs font-semibold text-white hover:bg-[#0C7568] whitespace-nowrap shrink-0"
              >
                <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tạo Google Sheet mới</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  customersSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
                  customerSheetInputRef.current?.focus();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Dán link Sheet có sẵn</span>
              </button>
            </div>
          )}
        </div>
      )}

      <NameMatchesList
        matches={nameMatches}
        lastSearchedName={lastSearchedName}
        customers={customers}
        isLookingUp={isLookingUp}
        onSelect={(item) =>
          void runLookup(item.taxCode, {
            companyName: item.companyName,
            ...(item.address ? { address: item.address } : {}),
          })
        }
        onClose={() => setNameMatches([])}
      />

      {record && (
        <BusinessResultForm
          record={record}
          dateAdded={dateAdded}
          addedBy={addedBy}
          activeDuplicate={activeDuplicate}
          isSheetConnected={isSheetConnected}
          isCopyingRow={isCopyingRow}
          isSaving={isSaving}
          isSyncingSheet={isSyncingSheet}
          onChangeDateAdded={setDateAdded}
          onChangeAddedBy={setAddedBy}
          onUpdateField={updateField}
          onCopyRow={() =>
            void copyRowToClipboard({
              dateAdded,
              addedBy,
              taxCode: record.taxCode,
              companyName: record.companyName,
              address: record.address,
              phone: record.phone,
              email: record.email,
            })
          }
          onSaveCurrent={() => void handleSaveCurrent()}
          onRequestOverwriteDuplicate={() => {
            if (!activeDuplicate) return;
            const payload = buildCurrentPayload();
            if (!payload) return;
            setDuplicateConfirm({ existing: activeDuplicate, payload });
          }}
          onUseCustomerForQuote={() =>
            onUseCustomerForQuote({
              taxCode: record.taxCode,
              companyName: record.companyName,
              address: record.address,
              phone: record.phone,
              email: record.email,
            })
          }
        />
      )}

      <section ref={customersSectionRef} className="pt-8" aria-labelledby="recent-heading">
        <GoogleSheetsConnectionCard
          customerSheetInputRef={customerSheetInputRef}
          googleUserEmail={googleUserEmail}
          needsAuth={needsAuth}
          isLoggingIn={isLoggingIn}
          sheetUrl={sheetUrl}
          sheetInput={sheetInput}
          sheetMeta={sheetMeta}
          isSyncingSheet={isSyncingSheet}
          sheetSyncError={sheetSyncError}
          onGoogleLogin={onGoogleLogin}
          onGoogleLogout={onGoogleLogout}
          onChangeSheetInput={setSheetInput}
          onSubmitSheetUrl={handleSaveSheetUrlSubmit}
          onCreateNewSheet={() => void handleCreateSheetClick()}
          onSelectSheetTab={onSelectSheetTab}
          systemConfigSheetUrl={systemConfigSheetUrl}
          systemConfigMeta={systemConfigMeta}
          isSyncingSystemConfig={isSyncingSystemConfig}
          systemConfigError={systemConfigError}
          systemConfigLastSyncedAt={systemConfigLastSyncedAt}
          onSaveSystemConfigSheetUrl={onSaveSystemConfigSheetUrl}
          onCreateNewSystemConfigSheet={onCreateNewSystemConfigSheet}
          onSyncSystemConfigNow={onSyncSystemConfigNow}
        />

        <CustomersTableSection
          customers={customers}
          filteredCustomers={filteredCustomers}
          listFilter={listFilter}
          isSheetConnected={isSheetConnected}
          isRefreshing={isRefreshing}
          isSyncingSheet={isSyncingSheet}
          sheetUrl={sheetUrl}
          sheetMeta={sheetMeta}
          customerSheetInputRef={customerSheetInputRef}
          taxInputRef={inputRef}
          onChangeFilter={setListFilter}
          onRefresh={() => void handleRefresh()}
          onCopyRow={(c) => void copyRowToClipboard(c)}
          onUseCustomerForQuote={onUseCustomerForQuote}
          onDeleteRequest={setDeleteTarget}
        />
      </section>

      <ConfirmModal
        open={Boolean(duplicateConfirm)}
        title="Cập nhật thông tin dòng hiện có"
        description={
          duplicateConfirm
            ? `MST ${duplicateConfirm.existing.taxCode} đang nằm ở dòng #${duplicateConfirm.existing.rowNumber} (người quản lý: ${duplicateConfirm.existing.addedBy || 'chưa rõ'}). Xác nhận cập nhật SĐT, email hoặc thông tin mới vào dòng này?`
            : ''
        }
        confirmLabel={
          duplicateConfirm
            ? `Cập nhật dòng #${duplicateConfirm.existing.rowNumber}`
            : 'Cập nhật'
        }
        busy={modalBusy}
        onConfirm={() => void handleConfirmOverwriteDuplicate()}
        onCancel={() => setDuplicateConfirm(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        variant="danger"
        title={
          deleteTarget?.id.startsWith('gs-')
            ? 'Xác nhận xóa dòng trên Google Sheet'
            : 'Xác nhận xóa doanh nghiệp'
        }
        description={
          deleteTarget
            ? deleteTarget.id.startsWith('gs-')
              ? `Bạn có chắc muốn xóa dòng #${deleteTarget.rowNumber} ("${deleteTarget.companyName}" — MST ${deleteTarget.taxCode}) khỏi Google Sheet không? Thao tác này sẽ xóa trực tiếp hàng dữ liệu trên trang tính.`
              : `Xóa "${deleteTarget.companyName}" khỏi danh sách trình duyệt?`
            : ''
        }
        confirmLabel={deleteTarget?.id.startsWith('gs-') ? 'Xóa khỏi Google Sheet' : 'Xóa'}
        busy={modalBusy}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
