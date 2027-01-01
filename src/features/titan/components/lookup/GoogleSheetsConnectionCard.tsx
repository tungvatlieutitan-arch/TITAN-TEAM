import {
  AlertCircle,
  ChevronUp,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  compareUnifiedTabTitles,
  isDsDonHangTab,
  isDsHangMucTab,
  SYSTEM_CONFIG_SHEET_TITLE,
  type SheetMetadata,
} from '../../services/googleSheets';
import { getBrowserStorageUsage, type BrowserStorageUsage } from '../../services/taxLookup';
import { getIdbUsageSnapshot, IDB_KEYS, type IdbUsageSnapshot } from '../../services/titanIdb';
import { GoogleSignInButton } from '../GoogleSignInButton';

function formatStorageSize(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2).replace('.', ',')} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export type UnifiedTabKind = 'quotation' | 'history';

function suggestNextYearTabName(
  currentTabTitle: string,
  kind: UnifiedTabKind
): string {
  const suffix = kind === 'quotation' ? 'DSHạngMục' : 'DSĐơnHàng';
  const match = /(20\d{2}|19\d{2})/.exec(currentTabTitle || '');
  const nextYear = match?.[1] ? Number.parseInt(match[1], 10) + 1 : new Date().getFullYear() + 1;
  return `${nextYear}_${suffix}`;
}

interface GoogleSheetsConnectionCardProps {
  customerSheetInputRef: React.RefObject<HTMLInputElement | null>;
  unifiedDataSectionRef?: React.RefObject<HTMLDivElement | null>;
  autoExpandTrigger?: number;
  googleUserEmail: string | null;
  needsAuth: boolean;
  isLoggingIn: boolean;
  sheetUrl: string;
  sheetInput: string;
  sheetMeta: SheetMetadata | null;
  isSyncingSheet: boolean;
  sheetSyncError: string | null;
  systemConfigSheetUrl: string;
  systemConfigMeta: SheetMetadata | null;
  isSyncingSystemConfig: boolean;
  systemConfigError: string | null;
  systemConfigLastSyncedAt: string | null;
  unifiedDataSheetUrl: string;
  unifiedDataSheetMeta: SheetMetadata | null;
  isSyncingUnifiedData: boolean;
  unifiedDataError: string | null;
  quotationMainTab: string;
  quotationSecondaryTab: string;
  historyMainTab: string;
  historySecondaryTab: string;
  onGoogleLogin: () => Promise<unknown>;
  onGoogleLogout: () => Promise<void>;
  onChangeSheetInput: (value: string) => void;
  onSubmitSheetUrl: (e: React.FormEvent) => void;
  onCreateNewSheet: () => void;
  onSelectSheetTab: (tabTitle: string) => void;
  onSaveSystemConfigSheetUrl: (url: string) => void;
  onCreateNewSystemConfigSheet: () => void;
  onSyncSystemConfigNow: () => void;
  onSaveUnifiedDataSheetUrl: (url: string) => void;
  onSyncUnifiedDataNow: () => void;
  isSyncingQuotationData?: boolean;
  isSyncingHistoryData?: boolean;
  isBackfillingItems?: boolean;
  backfillItemsStatus?: { kind: 'success' | 'error' | 'info'; text: string } | null;
  onSyncQuotationDataNow?: () => void;
  onSyncHistoryDataNow?: () => void;
  onBackfillQuotesToItems?: () => Promise<void>;
  onSelectQuotationMainTab: (tabTitle: string) => void;
  onSelectQuotationSecondaryTab: (tabTitle: string) => void;
  onSelectHistoryMainTab: (tabTitle: string) => void;
  onSelectHistorySecondaryTab: (tabTitle: string) => void;
  onCreateUnifiedTab: (kind: UnifiedTabKind, tabTitle: string) => Promise<boolean>;
}

function formatSyncTimeVi(iso: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function GoogleSheetsConnectionCard({
  customerSheetInputRef,
  unifiedDataSectionRef,
  autoExpandTrigger = 0,
  googleUserEmail,
  needsAuth,
  isLoggingIn,
  sheetUrl,
  sheetInput,
  sheetMeta,
  isSyncingSheet,
  sheetSyncError,
  systemConfigSheetUrl,
  systemConfigMeta,
  isSyncingSystemConfig,
  systemConfigError,
  systemConfigLastSyncedAt,
  unifiedDataSheetUrl,
  unifiedDataSheetMeta,
  isSyncingUnifiedData,
  unifiedDataError,
  quotationMainTab,
  quotationSecondaryTab,
  historyMainTab,
  historySecondaryTab,
  onGoogleLogin,
  onGoogleLogout,
  onChangeSheetInput,
  onSubmitSheetUrl,
  onCreateNewSheet,
  onSelectSheetTab,
  onSaveSystemConfigSheetUrl,
  onCreateNewSystemConfigSheet,
  onSyncSystemConfigNow,
  onSaveUnifiedDataSheetUrl,
  onSyncUnifiedDataNow,
  isSyncingQuotationData = false,
  isSyncingHistoryData = false,
  isBackfillingItems = false,
  backfillItemsStatus = null,
  onSyncQuotationDataNow,
  onSyncHistoryDataNow,
  onBackfillQuotesToItems,
  onSelectQuotationMainTab,
  onSelectQuotationSecondaryTab,
  onSelectHistoryMainTab,
  onSelectHistorySecondaryTab,
  onCreateUnifiedTab,
}: GoogleSheetsConnectionCardProps) {
  const isSheetConnected = !needsAuth && Boolean(sheetUrl);
  const isConnectedOk = isSheetConnected && Boolean(sheetMeta) && !sheetSyncError;
  const [isEditingLink, setIsEditingLink] = useState(false);

  const isConfigConnected = !needsAuth && Boolean(systemConfigSheetUrl);
  const isConfigConnectedOk = isConfigConnected && Boolean(systemConfigMeta) && !systemConfigError;
  const [configInput, setConfigInput] = useState(systemConfigSheetUrl);
  const [isEditingConfigLink, setIsEditingConfigLink] = useState(false);

  const isUnifiedConnected = !needsAuth && Boolean(unifiedDataSheetUrl);
  const isUnifiedConnectedOk =
    isUnifiedConnected && Boolean(unifiedDataSheetMeta) && !unifiedDataError;
  const [unifiedInput, setUnifiedInput] = useState(unifiedDataSheetUrl);
  const [isEditingUnifiedLink, setIsEditingUnifiedLink] = useState(false);

  const [createModal, setCreateModal] = useState<{
    kind: UnifiedTabKind;
    name: string;
    oldMainTab: string;
    error: string | null;
    isSubmitting: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isConnectedOk) {
      setIsEditingLink(false);
    }
  }, [isConnectedOk]);

  useEffect(() => {
    setConfigInput(systemConfigSheetUrl);
  }, [systemConfigSheetUrl]);

  useEffect(() => {
    if (!isConfigConnectedOk) {
      setIsEditingConfigLink(false);
    }
  }, [isConfigConnectedOk]);

  useEffect(() => {
    setUnifiedInput(unifiedDataSheetUrl);
  }, [unifiedDataSheetUrl]);

  useEffect(() => {
    if (!isUnifiedConnectedOk) {
      setIsEditingUnifiedLink(false);
    }
  }, [isUnifiedConnectedOk]);

  const hasAllLinksReady =
    !needsAuth &&
    Boolean(sheetUrl.trim()) &&
    Boolean(systemConfigSheetUrl.trim()) &&
    Boolean(unifiedDataSheetUrl.trim()) &&
    !sheetSyncError &&
    !systemConfigError &&
    !unifiedDataError;
  const [isCollapsed, setIsCollapsed] = useState<boolean>(hasAllLinksReady);
  const [storageUsage, setStorageUsage] = useState<BrowserStorageUsage | null>(null);
  const [idbUsage, setIdbUsage] = useState<IdbUsageSnapshot | null>(null);

  useEffect(() => {
    setStorageUsage(getBrowserStorageUsage());
    let cancelled = false;
    void getIdbUsageSnapshot().then((snap) => {
      if (!cancelled) setIdbUsage(snap);
    });
    return () => {
      cancelled = true;
    };
  }, [isCollapsed, unifiedDataSheetMeta, sheetMeta, systemConfigMeta, backfillItemsStatus]);

  useEffect(() => {
    if (hasAllLinksReady) {
      setIsCollapsed(true);
    } else {
      setIsCollapsed(false);
    }
  }, [hasAllLinksReady]);

  useEffect(() => {
    if (autoExpandTrigger > 0) {
      setIsCollapsed(false);
      window.setTimeout(() => {
        unifiedDataSectionRef?.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
    }
  }, [autoExpandTrigger, unifiedDataSectionRef]);

  const showLinkInput = !isConnectedOk || isEditingLink;
  const showConfigLinkInput = !isConfigConnectedOk || isEditingConfigLink;
  const showUnifiedLinkInput = !isUnifiedConnectedOk || isEditingUnifiedLink;
  const lastSyncLabel = formatSyncTimeVi(systemConfigLastSyncedAt);
  const showExpandedBody = !needsAuth && !isCollapsed;
  const customerSheetLabel = sheetMeta?.spreadsheetTitle || 'Danh sách Khách hàng';
  const configSheetLabel = systemConfigMeta?.spreadsheetTitle || 'Cấu hình hệ thống';
  const unifiedSheetLabel =
    unifiedDataSheetMeta?.spreadsheetTitle || 'Dữ liệu Báo giá Hạng mục & Đơn hàng';
  const allTabs = useMemo(() => unifiedDataSheetMeta?.allTabs ?? [], [unifiedDataSheetMeta]);
  const quotationTabs = useMemo(
    () =>
      allTabs
        .filter((t) => isDsHangMucTab(t.title))
        .sort((a, b) => compareUnifiedTabTitles(a.title, b.title)),
    [allTabs]
  );
  const historyTabs = useMemo(
    () =>
      allTabs
        .filter((t) => isDsDonHangTab(t.title))
        .sort((a, b) => compareUnifiedTabTitles(a.title, b.title)),
    [allTabs]
  );

  const openCreateTabModal = (kind: UnifiedTabKind) => {
    const oldMainTab = kind === 'quotation' ? quotationMainTab : historyMainTab;
    setCreateModal({
      kind,
      name: suggestNextYearTabName(oldMainTab, kind),
      oldMainTab,
      error: null,
      isSubmitting: false,
    });
  };

  const handleConfirmCreateTab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createModal || createModal.isSubmitting) return;
    const trimmed = createModal.name.trim();
    if (!trimmed) {
      setCreateModal((prev) => (prev ? { ...prev, error: 'Vui lòng nhập tên sheet mới.' } : null));
      return;
    }
    const requiredSuffix = createModal.kind === 'quotation' ? '_DSHạngMục' : '_DSĐơnHàng';
    const matchesRule =
      createModal.kind === 'quotation' ? isDsHangMucTab(trimmed) : isDsDonHangTab(trimmed);
    if (!matchesRule) {
      setCreateModal((prev) =>
        prev
          ? {
              ...prev,
              error: `Tên sheet bắt buộc phải có "${requiredSuffix}" (ví dụ: ${suggestNextYearTabName(
                createModal.oldMainTab,
                createModal.kind
              )}).`,
            }
          : null
      );
      return;
    }
    const normNew = trimmed.normalize('NFC').toLocaleLowerCase('vi');
    if (allTabs.some((t) => t.title.trim().normalize('NFC').toLocaleLowerCase('vi') === normNew)) {
      setCreateModal((prev) =>
        prev
          ? {
              ...prev,
              error: `Tên sheet "${trimmed}" đã tồn tại trong file này. Vui lòng chọn tên khác.`,
            }
          : null
      );
      return;
    }
    setCreateModal((prev) => (prev ? { ...prev, isSubmitting: true, error: null } : null));
    const ok = await onCreateUnifiedTab(createModal.kind, trimmed);
    if (ok) {
      setCreateModal(null);
    } else {
      setCreateModal((prev) =>
        prev
          ? {
              ...prev,
              isSubmitting: false,
              error: 'Không tạo được sheet mới. Vui lòng kiểm tra kết nối Google Sheet và thử lại.',
            }
          : null
      );
    }
  };

  const renderTabOptions = (
    tabs: typeof allTabs,
    selectedValue: string,
    allowEmpty: boolean,
    kind: UnifiedTabKind
  ) => {
    const matchesKind =
      !selectedValue ||
      (kind === 'quotation' ? isDsHangMucTab(selectedValue) : isDsDonHangTab(selectedValue));
    const exists = matchesKind && tabs.some((t) => t.title === selectedValue);
    const suffixHint = kind === 'quotation' ? '_DSHạngMục' : '_DSĐơnHàng';
    return (
      <>
        {allowEmpty && <option value="">— Không dùng —</option>}
        {!allowEmpty && tabs.length === 0 && (
          <option value="">— Chưa có sheet chứa {suffixHint} —</option>
        )}
        {selectedValue && matchesKind && !exists && (
          <option value={selectedValue}>{selectedValue} (chưa có trong file)</option>
        )}
        {tabs.map((t) => (
          <option key={t.sheetId} value={t.title}>
            {t.title}
          </option>
        ))}
      </>
    );
  };

  return (
    <div className="mb-5 rounded-xl border border-[#DCE6EA] bg-white p-4">
      <div
        className={`flex flex-wrap items-center justify-between gap-4 ${
          showExpandedBody ? 'border-b border-[#EFF5F7] pb-3.5' : ''
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#16232E]">
            <FileSpreadsheet className="h-4 w-4 text-[#0F8C7D] shrink-0" aria-hidden="true" />
            <span>Đồng bộ Google Sheet</span>
          </div>
          <p className="mt-0.5 text-xs text-[#556877]">
            {needsAuth
              ? 'Đăng nhập bằng Google để đồng bộ danh sách khách hàng, báo giá, đơn hàng và cấu hình hệ thống.'
              : isCollapsed && hasAllLinksReady
                ? `Đang đăng nhập (${googleUserEmail || 'Google'}) · Đã kết nối: ${configSheetLabel}, ${customerSheetLabel} & ${unifiedSheetLabel}.`
                : `Đang đăng nhập (${googleUserEmail || 'Google'}). Cấu hình tập trung cả Cấu hình hệ thống, Danh sách khách hàng và file Dữ liệu Báo giá Hạng mục & Đơn hàng.`}
          </p>
          {storageUsage && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={
                    storageUsage.percentUsed >= 95
                      ? 'font-medium text-[#C93B2B]'
                      : storageUsage.percentUsed >= 80
                        ? 'font-medium text-[#8A5300]'
                        : 'text-[#556877]'
                  }
                >
                  Bộ nhớ trình duyệt: đã dùng{' '}
                  <span className="font-mono tabular-nums">
                    {formatStorageSize(storageUsage.usedBytes)}
                  </span>{' '}
                  / ~5 MB (còn ~
                  <span className="font-mono tabular-nums">
                    {formatStorageSize(storageUsage.remainingBytes)}
                  </span>
                  )
                </span>
                <div
                  className="h-1.5 w-24 overflow-hidden rounded-full bg-[#DCE6EA]"
                  aria-hidden="true"
                >
                  <div
                    className={`h-full rounded-full transition-all ${
                      storageUsage.percentUsed >= 95
                        ? 'bg-[#C93B2B]'
                        : storageUsage.percentUsed >= 80
                          ? 'bg-[#D97706]'
                          : 'bg-[#0F8C7D]'
                    }`}
                    style={{ width: `${storageUsage.percentUsed}%` }}
                  />
                </div>
              </div>
              <span className="text-[10px] text-[#8496A4] tabular-nums">
                Logo/mộc {formatStorageSize(storageUsage.breakdown.sellerBytes)}
                {' · '}Đơn lưu tạm {formatStorageSize(storageUsage.breakdown.archivedBytes)}
                {' · '}Khách hàng {formatStorageSize(storageUsage.breakdown.customersBytes)}
                {' · '}Hàng chờ {formatStorageSize(storageUsage.breakdown.queueBytes)}
                {' · '}Khác {formatStorageSize(storageUsage.breakdown.otherBytes)}
              </span>
            </div>
          )}
          {idbUsage && (() => {
            const IDB_DISPLAY_CAP_BYTES = 1024 * 1024 * 1024; // 1 GB
            const idbQuota =
              idbUsage.quotaBytes && idbUsage.quotaBytes > 0
                ? Math.min(idbUsage.quotaBytes, IDB_DISPLAY_CAP_BYTES)
                : IDB_DISPLAY_CAP_BYTES;
            const idbPercent = Math.min(100, Math.round((idbUsage.usedBytes / idbQuota) * 100));
            const idbRemaining = Math.max(0, idbQuota - idbUsage.usedBytes);
            const eb = idbUsage.entryBytes;
            const breakdownItems = [
              { label: 'Logo/mộc', bytes: eb[IDB_KEYS.sellerImages] ?? 0 },
              { label: 'Khách hàng', bytes: eb[IDB_KEYS.customersCache] ?? 0 },
              { label: 'BG lưu tạm', bytes: eb[IDB_KEYS.archivedQuotes] ?? 0 },
              { label: 'BBGN lưu tạm', bytes: eb[IDB_KEYS.bbgnHistory] ?? 0 },
              { label: 'HĐN lưu tạm', bytes: eb[IDB_KEYS.hdnHistory] ?? 0 },
              { label: 'Hàng chờ BG', bytes: eb[IDB_KEYS.quotationQueue] ?? 0 },
              { label: 'Hàng chờ BBGN', bytes: eb[IDB_KEYS.bbgnQueue] ?? 0 },
              { label: 'Hàng chờ HĐN', bytes: eb[IDB_KEYS.hdnQueue] ?? 0 },
            ].filter((item) => item.bytes > 0);
            return (
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={
                      idbPercent >= 95
                        ? 'font-medium text-[#C93B2B]'
                        : idbPercent >= 80
                          ? 'font-medium text-[#8A5300]'
                          : 'text-[#556877]'
                    }
                  >
                    IndexedDB: đã dùng{' '}
                    <span className="font-mono tabular-nums">
                      {formatStorageSize(idbUsage.usedBytes)}
                    </span>
                    {' '}/ ~
                    <span className="font-mono tabular-nums">
                      {formatStorageSize(idbQuota)}
                    </span>
                    {' '}(còn ~
                    <span className="font-mono tabular-nums">
                      {formatStorageSize(idbRemaining)}
                    </span>
                    )
                  </span>
                  <div
                    className="h-1.5 w-24 overflow-hidden rounded-full bg-[#DCE6EA]"
                    aria-hidden="true"
                  >
                    <div
                      className={`h-full rounded-full transition-all ${
                        idbPercent >= 95
                          ? 'bg-[#C93B2B]'
                          : idbPercent >= 80
                            ? 'bg-[#D97706]'
                            : 'bg-[#0F8C7D]'
                      }`}
                      style={{
                        width: `${idbUsage.usedBytes > 0 ? Math.max(1, idbPercent) : 0}%`,
                      }}
                    />
                  </div>
                </div>
                {breakdownItems.length > 0 && (
                  <span className="text-[10px] text-[#8496A4] tabular-nums">
                    {breakdownItems
                      .map((item) => `${item.label} ${formatStorageSize(item.bytes)}`)
                      .join(' · ')}
                  </span>
                )}
              </div>
            );
          })()}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {needsAuth ? (
            <GoogleSignInButton onClick={() => void onGoogleLogin()} disabled={isLoggingIn} />
          ) : (
            <>
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() => setIsCollapsed((prev) => !prev)}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
              >
                {isCollapsed ? (
                  <>
                    <Pencil className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                    <span>Chỉnh sửa</span>
                  </>
                ) : (
                  <>
                    <ChevronUp className="h-3.5 w-3.5 text-[#556877]" aria-hidden="true" />
                    <span>Thu gọn</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void onGoogleLogout()}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#556877] transition-colors hover:bg-[#EFF5F7] hover:text-[#16232E] whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Đăng xuất</span>
              </button>
            </>
          )}
        </div>
      </div>

      {showExpandedBody && (
        <div className="mt-4 space-y-3">
          {/* 1. Cấu hình hệ thống */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = configInput.trim();
              onSaveSystemConfigSheetUrl(trimmed);
              if (trimmed) {
                setIsEditingConfigLink(false);
              }
            }}
            className="flex flex-col gap-2 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <label
                  htmlFor="system-config-sheet-url"
                  className="text-xs font-semibold text-[#16232E]"
                >
                  Cấu hình hệ thống
                </label>
                {isConfigConnectedOk && systemConfigMeta && (
                  <span className="text-xs font-medium text-[#0F8C7D]">
                    ({systemConfigMeta.spreadsheetTitle})
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {isConfigConnectedOk && (
                  <button
                    type="button"
                    disabled={isSyncingSystemConfig}
                    onClick={onSyncSystemConfigNow}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`h-3 w-3 text-[#0F8C7D] ${
                        isSyncingSystemConfig ? 'animate-spin' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span>Đồng bộ</span>
                  </button>
                )}
                {isConfigConnectedOk && !isEditingConfigLink && (
                  <button
                    type="button"
                    onClick={() => setIsEditingConfigLink(true)}
                    className="inline-flex h-8 items-center rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap"
                  >
                    Đổi link
                  </button>
                )}
                {systemConfigSheetUrl && (
                  <a
                    href={systemConfigSheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0F8C7D] hover:underline"
                  >
                    <span>Mở Sheet</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>

            {showConfigLinkInput && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="system-config-sheet-url"
                  type="url"
                  placeholder="Dán link Google Sheet Cấu hình hệ thống (https://docs.google.com/spreadsheets/d/...)"
                  value={configInput}
                  onChange={(e) => setConfigInput(e.target.value)}
                  className="h-10 flex-1 rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="submit"
                    disabled={isSyncingSystemConfig}
                    className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0F8C7D] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {isSyncingSystemConfig ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      'Lưu link'
                    )}
                  </button>
                  {isConfigConnectedOk && isEditingConfigLink && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfigInput(systemConfigSheetUrl);
                        setIsEditingConfigLink(false);
                      }}
                      className="inline-flex h-10 items-center justify-center rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#556877] hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
                    >
                      Hủy
                    </button>
                  )}
                  {!systemConfigSheetUrl && !needsAuth && (
                    <button
                      type="button"
                      disabled={isSyncingSystemConfig}
                      onClick={onCreateNewSystemConfigSheet}
                      title="Tạo Google Sheet Cấu hình hệ thống mới tự động"
                      className="inline-flex h-10 items-center gap-1 rounded-lg border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <FilePlus2 className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                      <span>Tạo mới</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#556877]">
              <span>
                {isConfigConnected && systemConfigMeta
                  ? `Đã kết nối: ${systemConfigMeta.spreadsheetTitle} (tab ${SYSTEM_CONFIG_SHEET_TITLE})${
                      lastSyncLabel ? ` — cập nhật ${lastSyncLabel}` : ''
                    }`
                  : systemConfigSheetUrl
                    ? 'Đã ghi nhớ link — đăng nhập Google để khôi phục cấu hình.'
                    : `Lưu tự động thông tin bên báo giá, logo, dấu mộc, thanh trượt, danh mục vật liệu/ĐVT, bộ đếm số báo giá, tùy chọn PDF và các link Google Sheet vào tab ${SYSTEM_CONFIG_SHEET_TITLE}.`}
              </span>
            </div>

            {systemConfigError && (
              <div
                role="alert"
                className="mt-1 flex items-start gap-2 rounded-md border border-[#F2C7C1] bg-[#FDF2F0] px-3 py-2 text-xs text-[#C93B2B]"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="break-words">{systemConfigError}</span>
              </div>
            )}
          </form>

          {/* 2. Danh sách Khách hàng */}
          <form
            onSubmit={(e) => {
              onSubmitSheetUrl(e);
              if (sheetInput.trim()) {
                setIsEditingLink(false);
              }
            }}
            className="flex flex-col gap-2 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="google-sheet-url"
                className="text-xs font-semibold text-[#16232E]"
              >
                Danh sách Khách hàng
              </label>
              <div className="flex items-center gap-3">
                {isConnectedOk && !isEditingLink && (
                  <button
                    type="button"
                    onClick={() => setIsEditingLink(true)}
                    className="inline-flex h-8 items-center rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap"
                  >
                    Đổi link
                  </button>
                )}
                {sheetUrl && (
                  <a
                    href={sheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0F8C7D] hover:underline"
                  >
                    <span>Mở Sheet</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>

            {showLinkInput && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  ref={customerSheetInputRef}
                  id="google-sheet-url"
                  type="url"
                  placeholder="Dán link Google Sheet Danh sách khách hàng (https://docs.google.com/spreadsheets/d/...)"
                  value={sheetInput}
                  onChange={(e) => onChangeSheetInput(e.target.value)}
                  className="h-10 flex-1 rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="submit"
                    disabled={isSyncingSheet}
                    className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0F8C7D] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {isSyncingSheet ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      'Lưu link'
                    )}
                  </button>
                  {isConnectedOk && isEditingLink && (
                    <button
                      type="button"
                      onClick={() => {
                        onChangeSheetInput(sheetUrl);
                        setIsEditingLink(false);
                      }}
                      className="inline-flex h-10 items-center justify-center rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#556877] hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
                    >
                      Hủy
                    </button>
                  )}
                  {!sheetUrl && !needsAuth && (
                    <button
                      type="button"
                      disabled={isSyncingSheet}
                      onClick={onCreateNewSheet}
                      title="Tạo Google Sheet mới tự động"
                      className="inline-flex h-10 items-center gap-1 rounded-lg border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <FilePlus2 className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                      <span>Tạo mới</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#556877]">
              <span>
                {isSheetConnected && sheetMeta
                  ? `Đã kết nối: ${sheetMeta.spreadsheetTitle} (${sheetMeta.sheetTitle})`
                  : sheetUrl
                    ? 'Đã ghi nhớ link — đăng nhập Google để đồng bộ dữ liệu.'
                    : 'Chưa liên kết bảng tính khách hàng.'}
              </span>
              {sheetMeta && sheetMeta.allTabs.length > 1 && (
                <select
                  aria-label="Chọn tab Google Sheet Danh sách khách hàng"
                  value={sheetMeta.sheetTitle}
                  onChange={(e) => onSelectSheetTab(e.target.value)}
                  className="h-8 rounded-md border border-[#DCE6EA] bg-white px-2 text-xs font-medium text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                >
                  {sheetMeta.allTabs.map((t) => (
                    <option key={t.sheetId} value={t.title}>
                      Tab: {t.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {sheetSyncError && (
              <div
                role="alert"
                className="mt-1 flex items-start gap-2 rounded-md border border-[#F2C7C1] bg-[#FDF2F0] px-3 py-2 text-xs text-[#C93B2B]"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="break-words">{sheetSyncError}</span>
              </div>
            )}
          </form>

          {/* 3. Dữ liệu Báo giá Hạng mục & Đơn hàng */}
          <div
            ref={unifiedDataSectionRef}
            className="flex flex-col gap-3 rounded-lg border border-[#0F8C7D]/30 bg-[#F6FAFB] p-3.5"
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = unifiedInput.trim();
                onSaveUnifiedDataSheetUrl(trimmed);
                if (trimmed) {
                  setIsEditingUnifiedLink(false);
                }
              }}
              className="flex flex-col gap-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <label
                    htmlFor="unified-data-sheet-url"
                    className="text-xs font-semibold text-[#16232E]"
                  >
                    Dữ liệu Báo giá Hạng mục &amp; Đơn hàng
                  </label>
                  {isUnifiedConnectedOk && unifiedDataSheetMeta && (
                    <span className="text-xs font-medium text-[#0F8C7D]">
                      ({unifiedDataSheetMeta.spreadsheetTitle})
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {isUnifiedConnectedOk && !isEditingUnifiedLink && (
                    <button
                      type="button"
                      onClick={() => {
                        onSyncUnifiedDataNow();
                      }}
                      disabled={isSyncingUnifiedData}
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#556877] transition-colors hover:bg-[#EFF5F7] hover:text-[#16232E] disabled:opacity-60 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${isSyncingUnifiedData ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Tải DS sheet</span>
                    </button>
                  )}
                  {isUnifiedConnectedOk && !isEditingUnifiedLink && (
                    <button
                      type="button"
                      onClick={() => setIsEditingUnifiedLink(true)}
                      className="inline-flex h-8 items-center rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap"
                    >
                      Đổi link
                    </button>
                  )}
                  {unifiedDataSheetUrl && (
                    <a
                      href={unifiedDataSheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0F8C7D] hover:underline"
                    >
                      <span>Mở Sheet</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>

              {showUnifiedLinkInput && (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="unified-data-sheet-url"
                    type="url"
                    placeholder="Dán link 1 file Google Sheet chứa các tab _DSĐơnHàng và _DSHạngMục (https://docs.google.com/spreadsheets/d/...)"
                    value={unifiedInput}
                    onChange={(e) => setUnifiedInput(e.target.value)}
                    className="h-10 flex-1 rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="submit"
                      disabled={isSyncingUnifiedData}
                      className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0F8C7D] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      {isSyncingUnifiedData ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        'Lưu link'
                      )}
                    </button>
                    {isUnifiedConnectedOk && isEditingUnifiedLink && (
                      <button
                        type="button"
                        onClick={() => {
                          setUnifiedInput(unifiedDataSheetUrl);
                          setIsEditingUnifiedLink(false);
                        }}
                        className="inline-flex h-10 items-center justify-center rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#556877] hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
                      >
                        Hủy
                      </button>
                    )}
                  </div>
                </div>
              )}

              <p className="text-xs text-[#556877]">
                {isUnifiedConnected && unifiedDataSheetMeta
                  ? `Đã kết nối: ${unifiedDataSheetMeta.spreadsheetTitle}`
                  : unifiedDataSheetUrl
                    ? 'Đã ghi nhớ link — bấm Tải DS sheet hoặc đăng nhập Google để tải danh sách sheet.'
                    : 'Dùng chung 1 file Google Sheet: các tab chứa _DSHạngMục dành cho Cảnh báo trùng hạng mục, các tab chứa _DSĐơnHàng dành cho Tra cứu & Lưu Đơn hàng.'}
              </p>

              {unifiedDataError && (
                <div
                  role="alert"
                  className="mt-1 flex items-start gap-2 rounded-md border border-[#F2C7C1] bg-[#FDF2F0] px-3 py-2 text-xs text-[#C93B2B]"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="break-words">{unifiedDataError}</span>
                </div>
              )}
            </form>

            {isUnifiedConnectedOk && unifiedDataSheetMeta && (
              <div className="grid gap-3 pt-1 lg:grid-cols-2">
                {/* Cảnh báo trùng hạng mục */}
                <div className="space-y-2.5 rounded-lg border border-[#DCE6EA] bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[#16232E]">
                      Cảnh báo trùng hạng mục
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {onBackfillQuotesToItems && (
                        <button
                          type="button"
                          disabled={
                            isBackfillingItems ||
                            !quotationMainTab ||
                            !isDsHangMucTab(quotationMainTab)
                          }
                          onClick={() => void onBackfillQuotesToItems()}
                          title="Đọc tất cả báo giá đã lưu trong _DSĐơnHàng, mã hóa hạng mục và ghi vào sheet _DSHạngMục chính"
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-[#0F8C7D]/35 bg-[#EBF7F5] px-2 text-[11px] font-semibold text-[#0C7568] transition-colors hover:bg-[#D9EFEA] disabled:opacity-55 whitespace-nowrap"
                        >
                          {isBackfillingItems ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>
                            {isBackfillingItems
                              ? 'Đang mã hóa…'
                              : 'Đồng bộ Báo giá sang Hạng mục'}
                          </span>
                        </button>
                      )}
                      {onSyncQuotationDataNow && (
                        <button
                          type="button"
                          disabled={isSyncingQuotationData}
                          onClick={onSyncQuotationDataNow}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2 text-[11px] font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap"
                        >
                          <RefreshCw
                            className={`h-3 w-3 text-[#0F8C7D] ${
                              isSyncingQuotationData ? 'animate-spin' : ''
                            }`}
                            aria-hidden="true"
                          />
                          <span>Đồng bộ</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="unified-quotation-main-tab"
                      className="block text-[11px] font-medium text-[#556877]"
                    >
                      Sheet chính: Lưu và Tra cứu
                    </label>
                    <div className="flex items-center gap-1.5">
                      <select
                        id="unified-quotation-main-tab"
                        value={isDsHangMucTab(quotationMainTab) ? quotationMainTab : ''}
                        onChange={(e) => onSelectQuotationMainTab(e.target.value)}
                        className="h-9 min-w-0 flex-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                      >
                        {renderTabOptions(
                          quotationTabs,
                          quotationMainTab,
                          false,
                          'quotation'
                        )}
                      </select>
                      <button
                        type="button"
                        onClick={() => openCreateTabModal('quotation')}
                        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md border border-[#0F8C7D]/35 bg-[#EBF7F5] px-2.5 text-xs font-semibold text-[#0C7568] transition-colors hover:bg-[#D9EFEA] whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tạo sheet mới</span>
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="unified-quotation-secondary-tab"
                      className="block text-[11px] font-medium text-[#556877]"
                    >
                      Sheet phụ: Tra cứu
                    </label>
                    <select
                      id="unified-quotation-secondary-tab"
                      value={isDsHangMucTab(quotationSecondaryTab) ? quotationSecondaryTab : ''}
                      onChange={(e) => onSelectQuotationSecondaryTab(e.target.value)}
                      className="h-9 w-full rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                    >
                      {renderTabOptions(
                        quotationTabs,
                        quotationSecondaryTab,
                        true,
                        'quotation'
                      )}
                    </select>
                  </div>
                  {backfillItemsStatus && (
                    <div
                      role={backfillItemsStatus.kind === 'error' ? 'alert' : 'status'}
                      className={`rounded-md border px-2.5 py-1.5 text-[11px] ${
                        backfillItemsStatus.kind === 'success'
                          ? 'border-[#0F8C7D]/25 bg-[#EBF7F5] text-[#0C7568]'
                          : backfillItemsStatus.kind === 'error'
                            ? 'border-[#F2C7C1] bg-[#FDF2F0] text-[#C93B2B]'
                            : 'border-[#DCE6EA] bg-[#F6FAFB] text-[#16232E]'
                      }`}
                    >
                      {backfillItemsStatus.text}
                    </div>
                  )}
                </div>

                {/* Tra cứu & Lưu Đơn hàng */}
                <div className="space-y-2.5 rounded-lg border border-[#DCE6EA] bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[#16232E]">
                      Tra cứu &amp; Lưu Đơn hàng
                    </div>
                    {onSyncHistoryDataNow && (
                      <button
                        type="button"
                        disabled={isSyncingHistoryData}
                        onClick={onSyncHistoryDataNow}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2 text-[11px] font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`h-3 w-3 text-[#0F8C7D] ${
                            isSyncingHistoryData ? 'animate-spin' : ''
                          }`}
                          aria-hidden="true"
                        />
                        <span>Đồng bộ</span>
                      </button>
                    )}
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="unified-history-main-tab"
                      className="block text-[11px] font-medium text-[#556877]"
                    >
                      Sheet chính: Lưu và Tra cứu
                    </label>
                    <div className="flex items-center gap-1.5">
                      <select
                        id="unified-history-main-tab"
                        value={isDsDonHangTab(historyMainTab) ? historyMainTab : ''}
                        onChange={(e) => onSelectHistoryMainTab(e.target.value)}
                        className="h-9 min-w-0 flex-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                      >
                        {renderTabOptions(
                          historyTabs,
                          historyMainTab,
                          false,
                          'history'
                        )}
                      </select>
                      <button
                        type="button"
                        onClick={() => openCreateTabModal('history')}
                        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md border border-[#0F8C7D]/35 bg-[#EBF7F5] px-2.5 text-xs font-semibold text-[#0C7568] transition-colors hover:bg-[#D9EFEA] whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tạo sheet mới</span>
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="unified-history-secondary-tab"
                      className="block text-[11px] font-medium text-[#556877]"
                    >
                      Sheet phụ: Tra cứu
                    </label>
                    <select
                      id="unified-history-secondary-tab"
                      value={isDsDonHangTab(historySecondaryTab) ? historySecondaryTab : ''}
                      onChange={(e) => onSelectHistorySecondaryTab(e.target.value)}
                      className="h-9 w-full rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                    >
                      {renderTabOptions(
                        historyTabs,
                        historySecondaryTab,
                        true,
                        'history'
                      )}
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal tạo sheet mới cho Cảnh báo trùng hạng mục / Tra cứu & Lưu Đơn hàng */}
      {createModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-unified-tab-title"
        >
          <form
            onSubmit={(e) => void handleConfirmCreateTab(e)}
            className="w-full max-w-md rounded-xl border border-[#DCE6EA] bg-white p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="create-unified-tab-title"
                  className="text-sm font-semibold text-[#16232E]"
                >
                  {createModal.kind === 'quotation'
                    ? 'Tạo sheet Cảnh báo trùng hạng mục mới'
                    : 'Tạo sheet Tra cứu & Lưu Đơn hàng mới'}
                </h3>
                <p className="mt-1 text-xs text-[#556877]">
                  {createModal.oldMainTab
                    ? `Sau khi tạo, sheet chính hiện tại "${createModal.oldMainTab}" sẽ tự động chuyển xuống Sheet phụ và sheet mới sẽ trở thành Sheet chính.`
                    : 'Sheet mới sẽ được tạo kèm dòng tiêu đề chuẩn và tự động chọn làm Sheet chính.'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                disabled={createModal.isSubmitting}
                onClick={() => setCreateModal(null)}
                className="rounded-md p-1 text-[#556877] hover:bg-[#EFF5F7] hover:text-[#16232E]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-1.5">
              <label
                htmlFor="new-unified-tab-name"
                className="block text-xs font-medium text-[#16232E]"
              >
                Tên sheet mới
              </label>
              <input
                id="new-unified-tab-name"
                type="text"
                autoFocus
                value={createModal.name}
                onChange={(e) =>
                  setCreateModal((prev) =>
                    prev ? { ...prev, name: e.target.value, error: null } : null
                  )
                }
                placeholder={
                  createModal.kind === 'quotation' ? 'VD: 2027_DSHạngMục' : 'VD: 2027_DSĐơnHàng'
                }
                className="h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
              />
              {createModal.error && (
                <p className="text-xs text-[#C93B2B]">{createModal.error}</p>
              )}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={createModal.isSubmitting}
                onClick={() => setCreateModal(null)}
                className="inline-flex h-9 items-center rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-xs font-medium text-[#556877] hover:bg-[#EFF5F7]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={createModal.isSubmitting}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F8C7D] px-4 text-xs font-semibold text-white hover:bg-[#0C7568] disabled:opacity-60"
              >
                {createModal.isSubmitting && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>Tạo sheet</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}


