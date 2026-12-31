import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  UserPlus,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  DEFAULT_QUOTATION_DEFAULTS,
  DEFAULT_USER_EMAIL,
  lookupBusinessByTaxCode,
  normalizeSearchText,
  searchBusinessesByName,
  type BusinessSearchMatch,
} from '../../services/taxLookup';
import type {
  QuotationDefaults,
  QuotationDraft,
  SavedCustomer,
} from '../../types/business';

import {
  buildQuotationCode,
  formatTodayVi,
  isSameTaxCode,
  isValidVietnameseTaxCode,
  normalizeTaxCodeInput,
} from '../../utils/vietnameseMoney';
import { ConfirmModal } from '../ConfirmModal';
import type { SaveCustomerResult } from '../TaxLookupTab';

interface QuotationCustomerSectionProps {
  customers: SavedCustomer[];
  draft: QuotationDraft;
  quotationDefaults: QuotationDefaults;
  isManualQuoteCode: boolean;
  googleUserEmail: string | null;
  getNextQuoteSeq: (isoDate: string, customerName: string, customerTaxCode?: string) => number;
  onUpdateDraft: (updater: (prev: QuotationDraft) => QuotationDraft) => void;
  onSelectCustomerForQuote: (customer: {
    id?: string;
    taxCode: string;
    companyName: string;
    address: string;
    phone: string;
    email: string;
    companyCode?: string;
  }) => void;
  onResetManualQuoteCode: () => void;
  onSaveQuotationDefaults: (next: QuotationDefaults, applyToCurrent: boolean) => void;
  onSaveCustomer: (
    customer: Omit<SavedCustomer, 'id' | 'rowNumber'>,
    options?: { overwriteRowNumber?: number }
  ) => Promise<SaveCustomerResult>;
}

export function QuotationCustomerSection({
  customers,
  draft,
  quotationDefaults,
  isManualQuoteCode,
  googleUserEmail,
  getNextQuoteSeq,
  onUpdateDraft,
  onSelectCustomerForQuote,
  onResetManualQuoteCode,
  onSaveQuotationDefaults,
  onSaveCustomer,
}: QuotationCustomerSectionProps) {
  const [customerQuery, setCustomerQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [onlineMatches, setOnlineMatches] = useState<BusinessSearchMatch[]>([]);
  const [lookupFeedback, setLookupFeedback] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [isSavingNewCustomer, setIsSavingNewCustomer] = useState(false);
  const [isUpdatingCustomer, setIsUpdatingCustomer] = useState(false);
  const [showUpdateCustomerConfirm, setShowUpdateCustomerConfirm] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsForm, setSettingsForm] = useState<QuotationDefaults>(quotationDefaults);
  const [applyDefaultsToCurrent, setApplyDefaultsToCurrent] = useState(true);

  function openDefaultsModal() {
    setSettingsForm({ ...quotationDefaults });
    setApplyDefaultsToCurrent(true);
    setIsSettingsOpen(true);
  }

  function handleSaveDefaultsSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned: QuotationDefaults = {
      documentTitle:
        settingsForm.documentTitle.trim() || DEFAULT_QUOTATION_DEFAULTS.documentTitle,
      deliveryTime: settingsForm.deliveryTime.trim(),
      deliveryLocation: settingsForm.deliveryLocation.trim(),
      origin: settingsForm.origin.trim(),
      paymentMethod: settingsForm.paymentMethod.trim(),
      paymentTerm: settingsForm.paymentTerm.trim(),
      highlightNotes: settingsForm.highlightNotes ?? '',
      notes: settingsForm.notes,
    };
    onSaveQuotationDefaults(cleaned, applyDefaultsToCurrent);
    setIsSettingsOpen(false);
  }

  const matchingCustomers = useMemo(() => {
    const q = normalizeSearchText(customerQuery);
    if (!q) return customers.slice(0, 8);
    return customers.filter(
      (c) =>
        normalizeSearchText(c.taxCode).includes(q) ||
        normalizeSearchText(c.companyName).includes(q) ||
        normalizeSearchText(c.address).includes(q)
    );
  }, [customers, customerQuery]);

  const existingCustomer = useMemo(() => {
    const mst = draft.customerTaxCode.trim();
    if (mst) {
      const byTax = customers.find((c) => isSameTaxCode(c.taxCode, mst));
      if (byTax) return byTax;
    }
    if (draft.customerId) {
      return customers.find((c) => c.id === draft.customerId) ?? null;
    }
    return null;
  }, [customers, draft.customerTaxCode, draft.customerId]);

  const isExistingCustomer = Boolean(existingCustomer);

  const combinedDraftPhone = [draft.customerContact.trim(), draft.customerPhone.trim()]
    .filter(Boolean)
    .join(' - ');

  const changedCustomerFields = useMemo(() => {
    if (!existingCustomer) return [] as string[];
    const changed: string[] = [];
    if (draft.customerName.trim() !== (existingCustomer.companyName ?? '').trim()) {
      changed.push('Tên công ty');
    }
    if (!isSameTaxCode(draft.customerTaxCode.trim(), existingCustomer.taxCode ?? '')) {
      changed.push('MST');
    }
    if (draft.customerAddress.trim() !== (existingCustomer.address ?? '').trim()) {
      changed.push('Địa chỉ');
    }
    if (combinedDraftPhone !== (existingCustomer.phone ?? '').trim()) {
      changed.push('Liên hệ / SĐT');
    }
    if (draft.customerEmail.trim() !== (existingCustomer.email ?? '').trim()) {
      changed.push('Email');
    }
    return changed;
  }, [
    existingCustomer,
    draft.customerName,
    draft.customerTaxCode,
    draft.customerAddress,
    draft.customerEmail,
    combinedDraftPhone,
  ]);

  const canSaveNewCustomer = Boolean(
    draft.customerTaxCode.trim() && draft.customerName.trim() && !isExistingCustomer
  );

  const canUpdateExistingCustomer = Boolean(
    existingCustomer &&
      draft.customerTaxCode.trim() &&
      draft.customerName.trim() &&
      changedCustomerFields.length > 0
  );

  function selectSavedCustomer(c: SavedCustomer) {
    onResetManualQuoteCode();
    onSelectCustomerForQuote({
      id: c.id,
      taxCode: c.taxCode,
      companyName: c.companyName,
      address: c.address,
      phone: c.phone,
      email: c.email,
      ...(c.companyCode ? { companyCode: c.companyCode } : {}),
    });
    setCustomerQuery('');
    setOnlineMatches([]);
    setLookupFeedback(null);
    setDropdownOpen(false);
  }

  async function applyOnlineMatch(match: BusinessSearchMatch) {
    setIsSearchingOnline(true);
    setLookupFeedback(null);
    const res = await lookupBusinessByTaxCode(match.taxCode);
    setIsSearchingOnline(false);

    const companyName = res.ok && res.record ? res.record.companyName : match.companyName;
    const address =
      res.ok && res.record && res.record.address ? res.record.address : (match.address ?? '');

    const matched = customers.find((c) => isSameTaxCode(c.taxCode, match.taxCode));

    onResetManualQuoteCode();
    onSelectCustomerForQuote({
      ...(matched ? { id: matched.id } : {}),
      taxCode: match.taxCode,
      companyName,
      address,
      phone: matched?.phone ?? '',
      email: matched?.email ?? '',
      ...(matched?.companyCode ? { companyCode: matched.companyCode } : {}),
    });
    setOnlineMatches([]);
    setCustomerQuery('');
    setDropdownOpen(false);
    setLookupFeedback({
      kind: 'success',
      text: `Đã điền thông tin "${companyName}" (MST ${match.taxCode}). Bấm "Lưu KH mới" nếu muốn lưu vào danh sách.`,
    });
  }

  async function handleOnlineSearch() {
    const trimmed = customerQuery.trim();
    if (!trimmed) return;
    setIsSearchingOnline(true);
    setLookupFeedback(null);
    setOnlineMatches([]);

    const looksNumeric = /^[\d\s-]+$/.test(trimmed);
    if (looksNumeric) {
      const normalized = normalizeTaxCodeInput(trimmed);
      if (!isValidVietnameseTaxCode(normalized)) {
        setIsSearchingOnline(false);
        setLookupFeedback({
          kind: 'error',
          text: 'MST chưa đúng định dạng (10 số hoặc 10 số-3 số).',
        });
        return;
      }
      const res = await lookupBusinessByTaxCode(normalized);
      setIsSearchingOnline(false);
      if (res.ok && res.record) {
        const matched = customers.find((c) => isSameTaxCode(c.taxCode, res.record!.taxCode));
        onResetManualQuoteCode();
        onSelectCustomerForQuote({
          ...(matched ? { id: matched.id } : {}),
          taxCode: res.record.taxCode,
          companyName: res.record.companyName,
          address: res.record.address,
          phone: matched?.phone ?? '',
          email: matched?.email ?? '',
          ...(matched?.companyCode ? { companyCode: matched.companyCode } : {}),
        });
        setCustomerQuery('');
        setDropdownOpen(false);
        setLookupFeedback({
          kind: 'success',
          text: `Đã tìm thấy "${res.record.companyName}" từ VietQR.`,
        });
      } else {
        setLookupFeedback({
          kind: 'error',
          text: res.error || 'Không tìm thấy doanh nghiệp với MST này.',
        });
      }
      return;
    }

    const apiRes = await searchBusinessesByName(trimmed);
    setIsSearchingOnline(false);
    if (!apiRes.ok || apiRes.items.length === 0) {
      setLookupFeedback({
        kind: 'error',
        text: apiRes.error || `Không tìm thấy doanh nghiệp phù hợp với "${trimmed}".`,
      });
      return;
    }

    if (apiRes.items.length === 1 && apiRes.items[0]) {
      await applyOnlineMatch(apiRes.items[0]);
      return;
    }

    setOnlineMatches(apiRes.items.slice(0, 10));
    setDropdownOpen(false);
    setLookupFeedback({
      kind: 'info',
      text: `Tìm thấy ${apiRes.items.length} doanh nghiệp từ Cổng ĐKDN / TracuuMST. Chọn một dòng bên dưới.`,
    });
  }

  async function handleSaveNewCustomerClick() {
    if (!canSaveNewCustomer) return;
    setIsSavingNewCustomer(true);
    setLookupFeedback(null);
    const combinedPhone = [draft.customerContact.trim(), draft.customerPhone.trim()]
      .filter(Boolean)
      .join(' - ');
    const result = await onSaveCustomer({
      dateAdded: formatTodayVi(),
      addedBy: googleUserEmail || DEFAULT_USER_EMAIL,
      taxCode: draft.customerTaxCode.trim(),
      companyName: draft.customerName.trim(),
      address: draft.customerAddress.trim(),
      phone: combinedPhone,
      email: draft.customerEmail.trim(),
      status: 'NNT đang hoạt động',
    });
    setIsSavingNewCustomer(false);

    if (result.status === 'appended_sheet') {
      setLookupFeedback({
        kind: 'success',
        text: `Đã lưu khách hàng mới "${draft.customerName}" vào dòng #${result.rowNumber} trên Google Sheet.`,
      });
    } else if (result.status === 'local_only') {
      setLookupFeedback({
        kind: 'info',
        text: `Đã lưu tạm "${draft.customerName}" trên trình duyệt (đăng nhập Google & liên kết Sheet Khách hàng để đồng bộ).`,
      });
    } else if (result.status === 'duplicate_blocked') {
      setLookupFeedback({
        kind: 'info',
        text: `MST ${result.existingCustomer.taxCode} đã có sẵn trong danh sách tại dòng #${result.existingCustomer.rowNumber}.`,
      });
    } else if (result.status === 'error') {
      setLookupFeedback({ kind: 'error', text: result.message });
    }
  }

  async function handleConfirmUpdateExistingCustomer() {
    if (!existingCustomer) return;
    setIsUpdatingCustomer(true);
    setLookupFeedback(null);
    const result = await onSaveCustomer(
      {
        dateAdded: existingCustomer.dateAdded || formatTodayVi(),
        addedBy: existingCustomer.addedBy || googleUserEmail || DEFAULT_USER_EMAIL,
        taxCode: draft.customerTaxCode.trim(),
        companyName: draft.customerName.trim(),
        address: draft.customerAddress.trim(),
        phone: combinedDraftPhone,
        email: draft.customerEmail.trim(),
        status: existingCustomer.status || 'NNT đang hoạt động',
        ...(existingCustomer.companyCode ? { companyCode: existingCustomer.companyCode } : {}),
      },
      { overwriteRowNumber: existingCustomer.rowNumber }
    );
    setIsUpdatingCustomer(false);
    setShowUpdateCustomerConfirm(false);

    if (result.status === 'updated_sheet') {
      setLookupFeedback({
        kind: 'success',
        text: `Đã cập nhật thông tin "${draft.customerName.trim()}" tại dòng #${result.rowNumber} trên Google Sheet (${result.sheetTitle}).`,
      });
    } else if (result.status === 'local_only') {
      setLookupFeedback({
        kind: 'info',
        text: `Đã cập nhật tạm "${draft.customerName.trim()}" trên trình duyệt (đăng nhập Google & liên kết Sheet Khách hàng để đồng bộ).`,
      });
    } else if (result.status === 'error') {
      setLookupFeedback({ kind: 'error', text: result.message });
    }
  }

  return (
    <section className="border-b border-[#DCE6EA] pb-6" aria-labelledby="quotation-customer-heading">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold tracking-wide text-[#556877]">01. Khách hàng</p>
          <h2 id="quotation-customer-heading" className="mt-1 text-lg font-semibold text-[#16232E]">
            Chọn từ danh sách hoặc tra cứu trực tuyến
          </h2>
          {isCollapsed && (
            <p className="mt-1 truncate text-xs text-[#556877]">
              {draft.customerName ? (
                <>
                  <span className="font-semibold text-[#16232E]">{draft.customerName}</span>
                  {draft.customerTaxCode ? (
                    <span className="ml-2 font-mono text-[#0F8C7D]">
                      MST: {draft.customerTaxCode}
                    </span>
                  ) : null}
                </>
              ) : (
                'Chưa chọn thông tin khách hàng'
              )}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openDefaultsModal}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
          >
            <Settings className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
            <span>Thiết lập file Báo giá</span>
          </button>
          {!isCollapsed && canSaveNewCustomer && (
            <button
              type="button"
              disabled={isSavingNewCustomer}
              onClick={() => void handleSaveNewCustomerClick()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#0F8C7D] bg-[#EBF7F5] px-3 text-xs font-semibold text-[#0C7568] transition-colors hover:bg-[#DCF1ED] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {isSavingNewCustomer ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Lưu KH mới</span>
            </button>
          )}
          {!isCollapsed && existingCustomer && (
            <button
              type="button"
              disabled={!canUpdateExistingCustomer || isUpdatingCustomer}
              title={
                canUpdateExistingCustomer
                  ? `Cập nhật thay đổi (${changedCustomerFields.join(', ')}) vào dòng #${existingCustomer.rowNumber}`
                  : 'Chưa có thay đổi nào so với thông tin khách hàng đã lưu'
              }
              onClick={() => setShowUpdateCustomerConfirm(true)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:cursor-not-allowed ${
                canUpdateExistingCustomer
                  ? 'border-[#0F8C7D] bg-[#EBF7F5] text-[#0C7568] hover:bg-[#DCF1ED]'
                  : 'border-[#DCE6EA] bg-[#F6FAFB] text-[#8496A4]'
              }`}
            >
              {isUpdatingCustomer ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Cập nhật thông tin KH</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsCollapsed((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
          >
            <span>{isCollapsed ? 'Chỉnh sửa' : 'Thu gọn'}</span>
            {isCollapsed ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <input
            id="quotation-customer-search"
            type="text"
            role="combobox"
            aria-label="Tìm khách hàng theo MST hoặc tên doanh nghiệp"
            aria-expanded={dropdownOpen}
            aria-controls="quotation-customer-options"
            autoComplete="off"
            placeholder="Gõ MST hoặc tên công ty (tìm nhanh trong danh sách hoặc bấm Tra cứu online)…"
            value={customerQuery}
            onFocus={() => setDropdownOpen(true)}
            onBlur={() => window.setTimeout(() => setDropdownOpen(false), 150)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && customerQuery.trim().length >= 2) {
                e.preventDefault();
                void handleOnlineSearch();
              }
            }}
            onChange={(e) => {
              setCustomerQuery(e.target.value);
              setDropdownOpen(true);
            }}
            className="h-11 w-full rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
          />

          {dropdownOpen && (
            <ul
              id="quotation-customer-options"
              role="listbox"
              className="absolute z-20 mt-1.5 max-h-64 w-full overflow-y-auto rounded-lg border border-[#DCE6EA] bg-white py-1 shadow-lg"
            >
              {matchingCustomers.length > 0 ? (
                matchingCustomers.map((c) => (
                  <li key={c.id} role="option" aria-selected={draft.customerId === c.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        selectSavedCustomer(c);
                      }}
                      className="w-full px-3.5 py-2.5 text-left transition-colors hover:bg-[#EFF5F7]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-[#16232E] line-clamp-1">
                          {c.companyName}
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#0F8C7D] tabular-nums shrink-0">
                          {c.taxCode}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-[#556877] line-clamp-1">
                        {c.address || 'Chưa có địa chỉ'}
                      </div>
                    </button>
                  </li>
                ))
              ) : (
                <li className="px-3.5 py-3 text-xs text-[#556877]">
                  Chưa có trong danh sách đã lưu — bấm &ldquo;Tra cứu online&rdquo; để tìm trên Cổng ĐKDN / VietQR.
                </li>
              )}
            </ul>
          )}
        </div>

        <button
          type="button"
          disabled={isSearchingOnline || customerQuery.trim().length < 2}
          onClick={() => void handleOnlineSearch()}
          className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-4 text-xs font-semibold text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {isSearchingOnline ? (
            <Loader2 className="h-4 w-4 animate-spin text-[#0F8C7D]" aria-hidden="true" />
          ) : (
            <Search className="h-4 w-4 text-[#0F8C7D]" aria-hidden="true" />
          )}
          <span>Tra cứu online</span>
        </button>
      </div>

      {lookupFeedback && (
        <div
          className={`mt-2.5 flex items-start gap-2 rounded-md px-3 py-2 text-xs ${
            lookupFeedback.kind === 'success'
              ? 'bg-[#EBF7F5] text-[#0C7568]'
              : lookupFeedback.kind === 'error'
                ? 'bg-[#FDF2F0] text-[#C93B2B]'
                : 'bg-[#EFF5F7] text-[#16232E]'
          }`}
        >
          {lookupFeedback.kind === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{lookupFeedback.text}</span>
        </div>
      )}

      {onlineMatches.length > 0 && (
        <div className="mt-3 divide-y divide-[#EFF5F7] overflow-hidden rounded-lg border border-[#DCE6EA] bg-white">
          {onlineMatches.map((m) => (
            <div
              key={`${m.taxCode}-${m.id}`}
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-[#F6FAFB]"
            >
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-[#16232E]">{m.companyName}</div>
                <div className="mt-0.5 text-[#556877]">
                  <span className="font-mono font-semibold text-[#0F8C7D]">MST: {m.taxCode}</span>
                  {m.address ? ` · ${m.address}` : ''}
                </div>
              </div>
              <button
                type="button"
                disabled={isSearchingOnline}
                onClick={() => void applyOnlineMatch(m)}
                className="inline-flex h-8 items-center rounded-md bg-[#0F8C7D] px-3 text-xs font-semibold text-white hover:bg-[#0C7568] shrink-0"
              >
                Chọn
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="buyer-name" className="block text-xs font-medium text-[#556877]">
            Tên đơn vị nhận báo giá
          </label>
          <input
            id="buyer-name"
            type="text"
            placeholder="Tên công ty / khách hàng"
            value={draft.customerName}
            onChange={(e) => {
              const nextName = e.target.value;
              onUpdateDraft((prev) => {
                if (isManualQuoteCode) {
                  return { ...prev, customerName: nextName };
                }
                const seq = getNextQuoteSeq(prev.quoteDate, nextName, prev.customerTaxCode);
                return {
                  ...prev,
                  customerName: nextName,
                  quoteNumber: buildQuotationCode(
                    nextName,
                    prev.quoteDate,
                    seq,
                    prev.customerTaxCode,
                    prev.customerPhone,
                    existingCustomer?.companyCode ?? ''
                  ),
                };
              });
            }}
            className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm font-medium text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="buyer-mst" className="block text-xs font-medium text-[#556877]">
            Mã số thuế
          </label>
          <input
            id="buyer-mst"
            type="text"
            placeholder="Mã số thuế"
            value={draft.customerTaxCode}
            onChange={(e) => {
              const nextTaxCode = e.target.value;
              onUpdateDraft((prev) => {
                const missingTailInCode = !/_\d+-\d{6}-\d+$/.test(prev.quoteNumber.trim());
                if (isManualQuoteCode && !missingTailInCode) {
                  return { ...prev, customerTaxCode: nextTaxCode };
                }
                const seq = getNextQuoteSeq(prev.quoteDate, prev.customerName, nextTaxCode);
                return {
                  ...prev,
                  customerTaxCode: nextTaxCode,
                  quoteNumber: buildQuotationCode(
                    prev.customerName,
                    prev.quoteDate,
                    seq,
                    nextTaxCode,
                    prev.customerPhone,
                    existingCustomer?.companyCode ?? ''
                  ),
                };
              });
            }}
            className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="quote-delivery-time"
            className="block text-xs font-medium text-[#556877]"
          >
            Thời gian giao hàng
          </label>
          <input
            id="quote-delivery-time"
            type="text"
            placeholder="VD: 1-3 ngày làm việc sau khi xác nhận đơn"
            value={draft.deliveryTime ?? ''}
            onChange={(e) =>
              onUpdateDraft((prev) => ({ ...prev, deliveryTime: e.target.value }))
            }
            className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="buyer-address" className="block text-xs font-medium text-[#556877]">
            Địa chỉ
          </label>
          <input
            id="buyer-address"
            type="text"
            placeholder="Địa chỉ xuất hóa đơn / giao hàng"
            value={draft.customerAddress}
            onChange={(e) =>
              onUpdateDraft((prev) => ({ ...prev, customerAddress: e.target.value }))
            }
            className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="quote-delivery-location"
            className="block text-xs font-medium text-[#556877]"
          >
            Địa điểm giao hàng
          </label>
          <input
            id="quote-delivery-location"
            type="text"
            placeholder="Địa điểm giao nhận hàng hóa"
            value={draft.deliveryLocation}
            onChange={(e) =>
              onUpdateDraft((prev) => ({ ...prev, deliveryLocation: e.target.value }))
            }
            className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="buyer-contact" className="block text-xs font-medium text-[#556877]">
            Liên hệ
          </label>
          <input
            id="buyer-contact"
            type="text"
            placeholder="Tên người liên hệ (VD: Mr. Minh)"
            value={draft.customerContact}
            onChange={(e) =>
              onUpdateDraft((prev) => ({ ...prev, customerContact: e.target.value }))
            }
            className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="quote-origin" className="block text-xs font-medium text-[#556877]">
            Xuất xứ
          </label>
          <input
            id="quote-origin"
            type="text"
            placeholder="VD: Hàn Quốc, Trung Quốc, Việt Nam…"
            value={draft.origin}
            onChange={(e) =>
              onUpdateDraft((prev) => ({ ...prev, origin: e.target.value }))
            }
            className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="buyer-phone" className="block text-xs font-medium text-[#556877]">
            SĐT
          </label>
          <input
            id="buyer-phone"
            type="text"
            placeholder="Số điện thoại liên hệ"
            value={draft.customerPhone}
            onChange={(e) => {
              const nextPhone = e.target.value;
              onUpdateDraft((prev) => {
                const missingTailInCode = !/_\d+-\d{6}-\d+$/.test(prev.quoteNumber.trim());
                if (isManualQuoteCode && !missingTailInCode) {
                  return { ...prev, customerPhone: nextPhone };
                }
                const seq = getNextQuoteSeq(prev.quoteDate, prev.customerName, prev.customerTaxCode);
                return {
                  ...prev,
                  customerPhone: nextPhone,
                  quoteNumber: buildQuotationCode(
                    prev.customerName,
                    prev.quoteDate,
                    seq,
                    prev.customerTaxCode,
                    nextPhone,
                    existingCustomer?.companyCode ?? ''
                  ),
                };
              });
            }}
            className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="quote-payment-method"
            className="block text-xs font-medium text-[#556877]"
          >
            Phương thức thanh toán
          </label>
          <input
            id="quote-payment-method"
            type="text"
            placeholder="VD: Chuyển khoản / Tiền mặt"
            value={draft.paymentMethod}
            onChange={(e) =>
              onUpdateDraft((prev) => ({ ...prev, paymentMethod: e.target.value }))
            }
            className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="buyer-email" className="block text-xs font-medium text-[#556877]">
            Email
          </label>
          <input
            id="buyer-email"
            type="email"
            placeholder="Email liên hệ"
            value={draft.customerEmail}
            onChange={(e) =>
              onUpdateDraft((prev) => ({ ...prev, customerEmail: e.target.value }))
            }
            className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="quote-payment-term"
            className="block text-xs font-medium text-[#556877]"
          >
            Thời hạn thanh toán
          </label>
          <input
            id="quote-payment-term"
            type="text"
            placeholder="VD: Thanh toán 100% trước khi giao hàng"
            value={draft.paymentTerm}
            onChange={(e) =>
              onUpdateDraft((prev) => ({ ...prev, paymentTerm: e.target.value }))
            }
            className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>
          </div>
        </>
      )}

      {isSettingsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quotation-defaults-modal-title"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 p-4 backdrop-blur-[1px]"
          onClick={() => setIsSettingsOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setIsSettingsOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveDefaultsSubmit}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#DCE6EA] bg-white shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#DCE6EA] px-5 py-4">
              <div>
                <h3
                  id="quotation-defaults-modal-title"
                  className="text-base font-semibold text-[#16232E]"
                >
                  Thiết lập file Báo giá
                </h3>
                <p className="mt-0.5 text-xs text-[#556877]">
                  Các nội dung này được lưu vào Cấu hình hệ thống (_SYSTEM_CONFIG) và tự động điền mỗi khi mở báo giá mới.
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng thiết lập file Báo giá"
                onClick={() => setIsSettingsOpen(false)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#556877] hover:bg-[#EFF5F7] hover:text-[#16232E]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="default-doc-title"
                    className="block text-xs font-medium text-[#556877]"
                  >
                    Tiêu đề văn bản
                  </label>
                  <input
                    id="default-doc-title"
                    type="text"
                    value={settingsForm.documentTitle}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, documentTitle: e.target.value }))
                    }
                    className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm font-medium text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="default-delivery-time"
                    className="block text-xs font-medium text-[#556877]"
                  >
                    Thời gian giao hàng
                  </label>
                  <input
                    id="default-delivery-time"
                    type="text"
                    value={settingsForm.deliveryTime}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, deliveryTime: e.target.value }))
                    }
                    className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="default-delivery-location"
                    className="block text-xs font-medium text-[#556877]"
                  >
                    Địa điểm giao hàng
                  </label>
                  <input
                    id="default-delivery-location"
                    type="text"
                    value={settingsForm.deliveryLocation}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, deliveryLocation: e.target.value }))
                    }
                    className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="default-origin"
                    className="block text-xs font-medium text-[#556877]"
                  >
                    Xuất xứ
                  </label>
                  <input
                    id="default-origin"
                    type="text"
                    value={settingsForm.origin}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, origin: e.target.value }))
                    }
                    className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="default-payment-method"
                    className="block text-xs font-medium text-[#556877]"
                  >
                    Phương thức thanh toán
                  </label>
                  <input
                    id="default-payment-method"
                    type="text"
                    value={settingsForm.paymentMethod}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, paymentMethod: e.target.value }))
                    }
                    className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="default-payment-term"
                    className="block text-xs font-medium text-[#556877]"
                  >
                    Thời hạn thanh toán
                  </label>
                  <input
                    id="default-payment-term"
                    type="text"
                    value={settingsForm.paymentTerm}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, paymentTerm: e.target.value }))
                    }
                    className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2 space-y-2">
                  <label
                    htmlFor="default-notes"
                    className="block text-xs font-medium text-[#556877]"
                  >
                    Ghi chú &amp; điều khoản thanh toán
                  </label>
                  <textarea
                    id="default-highlight-notes"
                    aria-label="Ghi chú mặc định tô đỏ trong bản PDF"
                    rows={2}
                    placeholder="Phần ghi chú trong bảng này sẽ được tô đỏ trong bản PDF"
                    value={settingsForm.highlightNotes ?? ''}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, highlightNotes: e.target.value }))
                    }
                    className="w-full rounded-md border border-[#E8B4AE] bg-white px-3 py-2 text-sm text-[#DC2626] placeholder:text-[#C93B2B]/70 focus:border-[#C93B2B] focus:outline-none"
                  />
                  <textarea
                    id="default-notes"
                    rows={4}
                    value={settingsForm.notes}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, notes: e.target.value }))
                    }
                    className="w-full rounded-md border border-[#DCE6EA] bg-white px-3 py-2 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>
              </div>

              <label className="mt-4 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#16232E]">
                <input
                  type="checkbox"
                  checked={applyDefaultsToCurrent}
                  onChange={(e) => setApplyDefaultsToCurrent(e.target.checked)}
                  className="h-4 w-4 accent-[#0F8C7D]"
                />
                <span>Áp dụng ngay các thay đổi này cho báo giá đang mở</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE6EA] bg-[#F6FAFB] px-5 py-3">
              <button
                type="button"
                title="Khôi phục về dữ liệu gốc mặc định"
                onClick={() => setSettingsForm({ ...DEFAULT_QUOTATION_DEFAULTS })}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#556877] transition-colors hover:bg-[#EFF5F7] hover:text-[#16232E]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Khôi phục mặc định</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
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
      )}
      <ConfirmModal
        open={Boolean(showUpdateCustomerConfirm && existingCustomer)}
        title="Cập nhật thông tin khách hàng"
        description={
          existingCustomer
            ? `Xác nhận cập nhật dòng #${existingCustomer.rowNumber} (${existingCustomer.companyName})? Các mục thay đổi: ${changedCustomerFields.join(', ') || 'Không có'}.`
            : ''
        }
        confirmLabel={
          existingCustomer ? `Cập nhật dòng #${existingCustomer.rowNumber}` : 'Cập nhật'
        }
        busy={isUpdatingCustomer}
        onConfirm={() => void handleConfirmUpdateExistingCustomer()}
        onCancel={() => setShowUpdateCustomerConfirm(false)}
      />
    </section>
  );
}
