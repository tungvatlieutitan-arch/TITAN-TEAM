import { AlertCircle, CheckCircle2, FolderOpen, HardDrive, Settings, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SheetMetadata } from '../services/googleSheets';
import { isDirectoryPickerSupported } from '../services/saveFolder';
import {
  GoogleSheetsConnectionCard,
  type UnifiedTabKind,
} from './lookup/GoogleSheetsConnectionCard';

interface SettingsTabProps {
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
  unifiedDataSheetUrl: string;
  unifiedDataSheetMeta: SheetMetadata | null;
  isSyncingUnifiedData: boolean;
  unifiedDataError: string | null;
  quotationMainTab: string;
  quotationSecondaryTab: string;
  historyMainTab: string;
  historySecondaryTab: string;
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
  unifiedDataSectionRef?: React.RefObject<HTMLDivElement | null>;
  autoExpandUnifiedTrigger?: number;
  exportRootPathLabel: string;
  onChangeExportRootPathLabel: (value: string) => void;
  exportRootFolderName: string | null;
  onPickExportRootFolder: () => Promise<{ ok: boolean; name?: string; message?: string }>;
  onClearExportRootFolder: () => Promise<void>;
  returningToTabLabel?: string | null;
}

export function SettingsTab({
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
  unifiedDataSheetUrl,
  unifiedDataSheetMeta,
  isSyncingUnifiedData,
  unifiedDataError,
  quotationMainTab,
  quotationSecondaryTab,
  historyMainTab,
  historySecondaryTab,
  onSaveUnifiedDataSheetUrl,
  onSyncUnifiedDataNow,
  isSyncingQuotationData,
  isSyncingHistoryData,
  isBackfillingItems,
  backfillItemsStatus,
  onSyncQuotationDataNow,
  onSyncHistoryDataNow,
  onBackfillQuotesToItems,
  onSelectQuotationMainTab,
  onSelectQuotationSecondaryTab,
  onSelectHistoryMainTab,
  onSelectHistorySecondaryTab,
  onCreateUnifiedTab,
  unifiedDataSectionRef,
  autoExpandUnifiedTrigger,
  exportRootPathLabel,
  onChangeExportRootPathLabel,
  exportRootFolderName,
  onPickExportRootFolder,
  onClearExportRootFolder,
  returningToTabLabel,
}: SettingsTabProps) {
  const customerSheetInputRef = useRef<HTMLInputElement>(null);
  const [sheetInput, setSheetInput] = useState(sheetUrl);
  const [folderStatus, setFolderStatus] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [pickingFolder, setPickingFolder] = useState(false);

  useEffect(() => {
    setSheetInput(sheetUrl);
  }, [sheetUrl]);

  const pickerSupported = isDirectoryPickerSupported();

  function handleSaveSheetUrlSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSaveSheetUrl(sheetInput.trim());
  }

  async function handlePickFolder() {
    setPickingFolder(true);
    setFolderStatus(null);
    try {
      const res = await onPickExportRootFolder();
      if (res.ok && res.name) {
        setFolderStatus({
          kind: 'success',
          text: `Đã kết nối thư mục gốc "${res.name}". File xuất ra sẽ tự lưu vào thư mục con theo Tên thư mục Khách hàng.`,
        });
      } else if (res.message) {
        setFolderStatus({ kind: 'info', text: res.message });
      }
    } catch (err) {
      setFolderStatus({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Chưa chọn được thư mục lưu trữ.',
      });
    } finally {
      setPickingFolder(false);
    }
  }

  async function handleClearFolder() {
    await onClearExportRootFolder();
    setFolderStatus({
      kind: 'info',
      text: 'Đã gỡ thư mục lưu trữ. Khi xuất file, trình duyệt sẽ tải về thư mục Downloads mặc định.',
    });
  }

  return (
    <div className="mx-auto max-w-screen-2xl px-4 py-6 sm:px-7 sm:py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF7F5] text-[#0F8C7D]">
            <Settings className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#16232E] sm:text-2xl">Cài đặt hệ thống</h1>
            <p className="text-xs text-[#556877] sm:text-sm">
              Đăng nhập Google, đồng bộ Google Sheet và chọn thư mục lưu file xuất ra trên máy tính.
            </p>
          </div>
        </div>
      </div>

      {needsAuth && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#E8CFA0] bg-[#FEF7E6] px-4 py-3 text-xs text-[#6E4200] sm:text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B4690E]" aria-hidden="true" />
          <span>
            Bạn đang chưa đăng nhập Google. Vui lòng ấn <strong>Đăng nhập Google</strong> bên dưới
            {returningToTabLabel
              ? ` — sau khi đăng nhập xong hệ thống sẽ tự quay lại trang ${returningToTabLabel}.`
              : ' để đồng bộ dữ liệu Google Sheet.'}
          </span>
        </div>
      )}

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
        onCreateNewSheet={() => void onCreateNewSheet()}
        onSelectSheetTab={onSelectSheetTab}
        systemConfigSheetUrl={systemConfigSheetUrl}
        systemConfigMeta={systemConfigMeta}
        isSyncingSystemConfig={isSyncingSystemConfig}
        systemConfigError={systemConfigError}
        systemConfigLastSyncedAt={systemConfigLastSyncedAt}
        onSaveSystemConfigSheetUrl={onSaveSystemConfigSheetUrl}
        onCreateNewSystemConfigSheet={onCreateNewSystemConfigSheet}
        onSyncSystemConfigNow={onSyncSystemConfigNow}
        unifiedDataSheetUrl={unifiedDataSheetUrl}
        unifiedDataSheetMeta={unifiedDataSheetMeta}
        isSyncingUnifiedData={isSyncingUnifiedData}
        unifiedDataError={unifiedDataError}
        quotationMainTab={quotationMainTab}
        quotationSecondaryTab={quotationSecondaryTab}
        historyMainTab={historyMainTab}
        historySecondaryTab={historySecondaryTab}
        onSaveUnifiedDataSheetUrl={onSaveUnifiedDataSheetUrl}
        onSyncUnifiedDataNow={onSyncUnifiedDataNow}
        {...(isSyncingQuotationData !== undefined ? { isSyncingQuotationData } : {})}
        {...(isSyncingHistoryData !== undefined ? { isSyncingHistoryData } : {})}
        {...(isBackfillingItems !== undefined ? { isBackfillingItems } : {})}
        {...(backfillItemsStatus !== undefined ? { backfillItemsStatus } : {})}
        {...(onSyncQuotationDataNow ? { onSyncQuotationDataNow } : {})}
        {...(onSyncHistoryDataNow ? { onSyncHistoryDataNow } : {})}
        {...(onBackfillQuotesToItems ? { onBackfillQuotesToItems } : {})}
        onSelectQuotationMainTab={onSelectQuotationMainTab}
        onSelectQuotationSecondaryTab={onSelectQuotationSecondaryTab}
        onSelectHistoryMainTab={onSelectHistoryMainTab}
        onSelectHistorySecondaryTab={onSelectHistorySecondaryTab}
        onCreateUnifiedTab={onCreateUnifiedTab}
        {...(unifiedDataSectionRef ? { unifiedDataSectionRef } : {})}
        {...(autoExpandUnifiedTrigger !== undefined
          ? { autoExpandUnifiedTrigger }
          : {})}
      />

      {/* Local Computer Export Folder Settings */}
      <section className="rounded-xl border border-[#DCE6EA] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <HardDrive className="mt-0.5 h-5 w-5 shrink-0 text-[#0F8C7D]" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-[#16232E]">
                Đường dẫn lưu trữ trên máy tính
              </h2>
              <p className="mt-0.5 text-xs text-[#556877]">
                Khi xuất PDF hoặc ảnh HĐN, hệ thống tự nối thư mục gốc này với{' '}
                <strong>Tên thư mục Khách hàng</strong> để lưu đúng thư mục khách.
              </p>
            </div>
          </div>
          {exportRootFolderName && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F8C7D]/30 bg-[#EBF7F5] px-3 py-1 text-xs font-semibold text-[#0C7568]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Đã chọn: {exportRootFolderName}</span>
            </span>
          )}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <label
              htmlFor="export-root-path-input"
              className="block text-xs font-medium text-[#556877]"
            >
              Đường dẫn lưu trữ trên máy tính
            </label>
            <input
              id="export-root-path-input"
              type="text"
              placeholder="C:\Users\Titanteam\OneDrive\"
              value={exportRootPathLabel}
              onChange={(e) => onChangeExportRootPathLabel(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>
          <div className="flex items-end gap-2">
            <button
              type="button"
              disabled={!pickerSupported || pickingFolder}
              onClick={() => void handlePickFolder()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F8C7D] px-4 text-sm font-medium text-white transition-colors hover:bg-[#0C7568] disabled:cursor-not-allowed disabled:bg-[#9FB7B3] whitespace-nowrap"
            >
              <FolderOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{exportRootFolderName ? 'Đổi thư mục gốc' : 'Chọn thư mục gốc'}</span>
            </button>
            {exportRootFolderName && (
              <button
                type="button"
                onClick={() => void handleClearFolder()}
                title="Bỏ chọn thư mục gốc"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-sm font-medium text-[#556877] transition-colors hover:bg-[#FDF2F0] hover:text-[#C93B2B] whitespace-nowrap"
              >
                <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Bỏ chọn</span>
              </button>
            )}
          </div>
        </div>

        <p className="mt-3 text-xs leading-5 text-[#556877]">
          {pickerSupported ? (
            <>
              Vì lý do bảo mật trình duyệt, website không thể tự ghi vào đường dẫn gõ tay mà cần bạn
              bấm <strong>Chọn thư mục gốc</strong> (trình duyệt Chrome / Edge) để cấp quyền 1 lần.
              Sau đó mỗi khi xuất file, nếu chưa có thư mục con của khách hàng, hệ thống sẽ hỏi bạn
              có muốn tạo mới rồi lưu vào đó không.
            </>
          ) : (
            <>
              Trình duyệt hiện tại chưa hỗ trợ chọn thư mục lưu trực tiếp (khuyến nghị dùng Google
              Chrome hoặc Microsoft Edge trên máy tính). Khi xuất file, trình duyệt vẫn tải về thư
              mục Downloads bình thường.
            </>
          )}
        </p>

        {folderStatus && (
          <div
            role="status"
            className={`mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
              folderStatus.kind === 'success'
                ? 'border-[#0F8C7D]/30 bg-[#EBF7F5] text-[#0C7568]'
                : folderStatus.kind === 'error'
                  ? 'border-[#F2C7C1] bg-[#FDF2F0] text-[#C93B2B]'
                  : 'border-[#DCE6EA] bg-[#F6FAFB] text-[#16232E]'
            }`}
          >
            <span>{folderStatus.text}</span>
          </div>
        )}
      </section>
    </div>
  );
}
