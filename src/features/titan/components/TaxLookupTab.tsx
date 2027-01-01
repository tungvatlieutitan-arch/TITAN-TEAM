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
  searchBusinessesByName,
  type BusinessSearchMatch,
} from '../services/taxLookup';
import type { BusinessRecord, SavedCustomer } from '../types/business';
import {
  formatTodayVi,
  isSameTaxCode,
  isValidVietnameseTaxCode,
  normalizeTaxCodeInput,
} from '../utils/vietnameseMoney';
import { CompanyCodeModal } from './CompanyCodeModal';
import { ConfirmModal } from './ConfirmModal';
import { GoogleSignInButton } from './GoogleSignInButton';
import { BusinessResultForm } from './lookup/BusinessResultForm';
import { CustomersTableSection } from './lookup/CustomersTableSection';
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
  onCreateNewSheet: () => Promise<string | null>;
  onOpenSettings: () => void;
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
    companyCode?: string;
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

const PENDING_LOOKUP_SESSION_KEY = 'alu_pending_lookup_v1';

interface PendingLookupSnapshot {
  taxInput: string;
  record: BusinessRecord | null;
  nameMatches: BusinessSearchMatch[];
  lastSearchedName: string;
  existingMatch: SavedCustomer | null;
  dateAdded: string;
}

function loadPendingLookupSnapshot(): PendingLookupSnapshot | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_LOOKUP_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Partial<PendingLookupSnapshot>;
    return {
      taxInput: typeof obj.taxInput === 'string' ? obj.taxInput : '',
      record: obj.record ?? null,
      nameMatches: Array.isArray(obj.nameMatches) ? obj.nameMatches : [],
      lastSearchedName: typeof obj.lastSearchedName === 'string' ? obj.lastSearchedName : '',
      existingMatch: obj.existingMatch ?? null,
      dateAdded: typeof obj.dateAdded === 'string' && obj.dateAdded ? obj.dateAdded : formatTodayVi(),
    };
  } catch {
    return null;
  }
}

function savePendingLookupSnapshot(snapshot: PendingLookupSnapshot): void {
  try {
    const hasContent =
      Boolean(snapshot.record) ||
      snapshot.nameMatches.length > 0 ||
      Boolean(snapshot.taxInput.trim());
    if (!hasContent) {
      window.sessionStorage.removeItem(PENDING_LOOKUP_SESSION_KEY);
      return;
    }
    window.sessionStorage.setItem(PENDING_LOOKUP_SESSION_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore sessionStorage errors
  }
}

function clearPendingLookupSnapshot(): void {
  try {
    window.sessionStorage.removeItem(PENDING_LOOKUP_SESSION_KEY);
  } catch {
    // Ignore sessionStorage errors
  }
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
  onCreateNewSheet,
  onOpenSettings,
  onCheckExistingTaxCode,
  onSaveCustomer,
  onDeleteCustomer,
  onRefreshCustomers,
  onUseCustomerForQuote,
  customersSectionRef,
}: TaxLookupTabProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const customerSheetInputRef = useRef<HTMLInputElement>(null);

  const initialPendingLookup = useMemo(() => loadPendingLookupSnapshot(), []);
  const [taxInput, setTaxInput] = useState(() => initialPendingLookup?.taxInput ?? '');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isCopyingRow, setIsCopyingRow] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [statusBanner, setStatusBanner] = useState<StatusBanner | null>(null);

  const [record, setRecord] = useState<BusinessRecord | null>(
    () => initialPendingLookup?.record ?? null
  );
  const [nameMatches, setNameMatches] = useState<BusinessSearchMatch[]>(
    () => initialPendingLookup?.nameMatches ?? []
  );
  const [lastSearchedName, setLastSearchedName] = useState(
    () => initialPendingLookup?.lastSearchedName ?? ''
  );
  const [existingMatch, setExistingMatch] = useState<SavedCustomer | null>(
    () => initialPendingLookup?.existingMatch ?? null
  );
  const [dateAdded, setDateAdded] = useState<string>(
    () => initialPendingLookup?.dateAdded || formatTodayVi()
  );
  const [addedBy, setAddedBy] = useState<string>(googleUserEmail || DEFAULT_USER_EMAIL);
  const [listFilter, setListFilter] = useState('');

  const [duplicateConfirm, setDuplicateConfirm] = useState<{
    existing: SavedCustomer;
    payload: Omit<SavedCustomer, 'id' | 'rowNumber'>;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavedCustomer | null>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [companyCodePrompt, setCompanyCodePrompt] = useState<{
    mode: 'save' | 'overwrite';
    payload: Omit<SavedCustomer, 'id' | 'rowNumber'>;
    existing?: SavedCustomer;
  } | null>(null);

  useEffect(() => {
    savePendingLookupSnapshot({
      taxInput,
      record,
      nameMatches,
      lastSearchedName,
      existingMatch,
      dateAdded,
    });
  }, [taxInput, record, nameMatches, lastSearchedName, existingMatch, dateAdded]);

  useEffect(() => {
    if (googleUserEmail) {
      setAddedBy(googleUserEmail);
    }
  }, [googleUserEmail]);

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
      const nextRecord: BusinessRecord = {
        ...res.record,
        phone: existingInData?.phone || res.record.phone,
        email: existingInData?.email || res.record.email,
        ...(existingInData?.companyCode ? { companyCode: existingInData.companyCode } : {}),
        ...(existingInData?.customerFolder
          ? { customerFolder: existingInData.customerFolder }
          : {}),
      };
      setRecord(nextRecord);
      const copied = await autoCopyCompanyInfo(nextRecord);
      const copyNote = copied
        ? ' Đã tự động sao chép thông tin công ty (dán trực tiếp vào Zalo/Viber).'
        : '';

      if (existingInData) {
        setStatusBanner({
          kind: 'warning',
          text: `MST ${existingInData.taxCode} đã có trong ${dataLocationLabel} tại dòng #${existingInData.rowNumber}, do ${existingInData.addedBy || 'chưa rõ'} đang quản lý. Không thể ghi thêm trùng lặp.${copyNote}`,
        });
      } else {
        setStatusBanner({
          kind: 'success',
          text: `Đã tải thông tin doanh nghiệp ${res.record.companyName}. MST chưa có trong ${dataLocationLabel}, có thể lưu mới.${copyNote}`,
        });
      }
    } else if (existingInData) {
      const nextRecord: BusinessRecord = {
        taxCode: existingInData.taxCode,
        companyName: existingInData.companyName,
        ...(existingInData.companyCode ? { companyCode: existingInData.companyCode } : {}),
        ...(existingInData.customerFolder
          ? { customerFolder: existingInData.customerFolder }
          : {}),
        address: existingInData.address,
        phone: existingInData.phone,
        email: existingInData.email,
        status: existingInData.status || 'NNT đang hoạt động',
        source: 'Mẫu sẵn',
      };
      setRecord(nextRecord);
      const copied = await autoCopyCompanyInfo(nextRecord);
      const copyNote = copied
        ? ' Đã tự động sao chép thông tin công ty (dán trực tiếp vào Zalo/Viber).'
        : '';
      setStatusBanner({
        kind: 'warning',
        text: `MST ${existingInData.taxCode} đã có trong ${dataLocationLabel} tại dòng #${existingInData.rowNumber}, do ${existingInData.addedBy || 'chưa rõ'} đang quản lý.${copyNote}`,
      });
    } else if (fallbackInfo?.companyName) {
      const nextRecord: BusinessRecord = {
        taxCode: normalized,
        companyName: fallbackInfo.companyName,
        address: fallbackInfo.address ?? '',
        phone: '',
        email: '',
        status: 'NNT đang hoạt động',
        source: 'Nhập tay',
      };
      setRecord(nextRecord);
      const copied = await autoCopyCompanyInfo(nextRecord);
      const copyNote = copied
        ? ' Đã tự động sao chép thông tin công ty (dán trực tiếp vào Zalo/Viber).'
        : '';
      setStatusBanner({
        kind: 'info',
        text: `Đã lấy MST ${normalized} & tên từ Cổng thông tin ĐKDN. VietQR chưa trả thêm địa chỉ — bạn có thể bổ sung trước khi lưu.${copyNote}`,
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

  function buildCompanyInfoText(row: {
    taxCode: string;
    companyName: string;
    address: string;
  }): string {
    return [
      row.companyName.trim(),
      row.taxCode.trim() ? `MST: ${row.taxCode.trim()}` : '',
      row.address.trim() ? `Đ/C: ${row.address.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  async function writeTextToClipboardSafe(text: string): Promise<boolean> {
    if (!text) return false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below when async lookup loses user-gesture clipboard permission
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', 'true');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }

  async function autoCopyCompanyInfo(row: {
    taxCode: string;
    companyName: string;
    address: string;
  }): Promise<boolean> {
    const companyInfo = buildCompanyInfoText(row);
    if (!companyInfo) return false;
    return writeTextToClipboardSafe(companyInfo);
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
    const companyInfo = buildCompanyInfoText(row);
    try {
      const ok = await writeTextToClipboardSafe(companyInfo);
      if (ok) {
        setStatusBanner({
          kind: 'success',
          text: `Đã sao chép thông tin công ty (tên, MST:, Đ/C:) — sẵn sàng dán (Ctrl+V).`,
        });
      } else {
        setStatusBanner({
          kind: 'error',
          text: 'Trình duyệt chưa cấp quyền clipboard. Vui lòng thử lại hoặc dùng nút Xuất CSV.',
        });
      }
    } finally {
      setIsCopyingRow(false);
    }
  }

  function buildCurrentPayload(): Omit<SavedCustomer, 'id' | 'rowNumber'> | null {
    if (!record) return null;
    const companyCode = (record.companyCode ?? '').trim();
    const customerFolder = (record.customerFolder ?? '').trim();
    return {
      dateAdded: dateAdded || formatTodayVi(),
      addedBy: addedBy.trim() || googleUserEmail || DEFAULT_USER_EMAIL,
      taxCode: record.taxCode.trim(),
      companyName: record.companyName.trim(),
      ...(companyCode ? { companyCode } : {}),
      ...(customerFolder ? { customerFolder } : {}),
      address: record.address.trim(),
      phone: record.phone.trim(),
      email: record.email.trim(),
      status: record.status.trim(),
    };
  }

  async function executeSavePayload(payload: Omit<SavedCustomer, 'id' | 'rowNumber'>) {
    setIsSaving(true);
    const result = await onSaveCustomer(payload);
    setIsSaving(false);

    if (result.status === 'appended_sheet') {
      clearPendingLookupSnapshot();
      setRecord(null);
      setNameMatches([]);
      setExistingMatch(null);
      setTaxInput('');
      setLastSearchedName('');
      setStatusBanner({
        kind: 'success',
        text: `Đã ghi "${payload.companyName}" vào dòng #${result.rowNumber} trên Google Sheet (${result.sheetTitle}).`,
      });
    } else if (result.status === 'updated_sheet') {
      clearPendingLookupSnapshot();
      setRecord(null);
      setNameMatches([]);
      setExistingMatch(null);
      setTaxInput('');
      setLastSearchedName('');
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
      clearPendingLookupSnapshot();
      setRecord(null);
      setNameMatches([]);
      setExistingMatch(null);
      setTaxInput('');
      setLastSearchedName('');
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
    if (!payload.companyCode?.trim()) {
      setCompanyCodePrompt({ mode: 'save', payload });
      return;
    }
    await executeSavePayload(payload);
  }

  async function handleConfirmCompanyCodePrompt(companyCode: string) {
    if (!companyCodePrompt) return;
    const cleaned = companyCode.trim();
    updateField('companyCode', cleaned);
    const nextPayload: Omit<SavedCustomer, 'id' | 'rowNumber'> = {
      ...companyCodePrompt.payload,
      companyCode: cleaned,
    };
    const promptState = companyCodePrompt;
    setCompanyCodePrompt(null);
    if (promptState.mode === 'overwrite' && promptState.existing) {
      setDuplicateConfirm({ existing: promptState.existing, payload: nextPayload });
      return;
    }
    await executeSavePayload(nextPayload);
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
      clearPendingLookupSnapshot();
      setRecord(null);
      setNameMatches([]);
      setExistingMatch(null);
      setTaxInput('');
      setLastSearchedName('');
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
          : 'Đã đồng bộ danh sách khách hàng.',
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
            <h1 className="text-3xl font-bold tracking-tight text-[#16232E] [text-wrap:balance] sm:text-4xl">
              TRA CỨU THÔNG TIN DOANH NGHIỆP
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
                onClick={onOpenSettings}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Dán link tại Cài đặt</span>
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
            if (!payload.companyCode?.trim()) {
              setCompanyCodePrompt({
                mode: 'overwrite',
                existing: activeDuplicate,
                payload,
              });
              return;
            }
            setDuplicateConfirm({ existing: activeDuplicate, payload });
          }}
          onUseCustomerForQuote={() =>
            onUseCustomerForQuote({
              taxCode: record.taxCode,
              companyName: record.companyName,
              ...(record.companyCode?.trim() ? { companyCode: record.companyCode.trim() } : {}),
              address: record.address,
              phone: record.phone,
              email: record.email,
            })
          }
        />
      )}

      <section ref={customersSectionRef} className="pt-8" aria-labelledby="recent-heading">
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
          onOpenSettings={onOpenSettings}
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

      <CompanyCodeModal
        open={Boolean(companyCodePrompt)}
        companyName={companyCodePrompt?.payload.companyName ?? ''}
        taxCode={companyCodePrompt?.payload.taxCode ?? ''}
        confirmLabel={
          companyCodePrompt?.mode === 'overwrite' ? 'Cập nhật KH & Tiếp tục' : 'Lưu KH'
        }
        busy={isSaving}
        onConfirm={handleConfirmCompanyCodePrompt}
        onCancel={() => setCompanyCodePrompt(null)}
      />
    </div>
  );
}
