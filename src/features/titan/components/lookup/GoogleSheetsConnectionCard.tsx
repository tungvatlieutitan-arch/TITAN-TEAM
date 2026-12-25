import {
  AlertCircle,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  Loader2,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { SYSTEM_CONFIG_SHEET_TITLE, type SheetMetadata } from '../../services/googleSheets';
import { GoogleSignInButton } from '../GoogleSignInButton';

interface GoogleSheetsConnectionCardProps {
  customerSheetInputRef: React.RefObject<HTMLInputElement | null>;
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
  onGoogleLogin: () => Promise<unknown>;
  onGoogleLogout: () => Promise<void>;
  onChangeSheetInput: (value: string) => void;
  onSubmitSheetUrl: (e: React.FormEvent) => void;
  onCreateNewSheet: () => void;
  onSelectSheetTab: (tabTitle: string) => void;
  onSaveSystemConfigSheetUrl: (url: string) => void;
  onCreateNewSystemConfigSheet: () => void;
  onSyncSystemConfigNow: () => void;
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
  onGoogleLogin,
  onGoogleLogout,
  onChangeSheetInput,
  onSubmitSheetUrl,
  onCreateNewSheet,
  onSelectSheetTab,
  onSaveSystemConfigSheetUrl,
  onCreateNewSystemConfigSheet,
  onSyncSystemConfigNow,
}: GoogleSheetsConnectionCardProps) {
  const isSheetConnected = !needsAuth && Boolean(sheetUrl);
  const isConnectedOk = isSheetConnected && Boolean(sheetMeta) && !sheetSyncError;
  const [isEditingLink, setIsEditingLink] = useState(false);

  const isConfigConnected = !needsAuth && Boolean(systemConfigSheetUrl);
  const isConfigConnectedOk = isConfigConnected && Boolean(systemConfigMeta) && !systemConfigError;
  const [configInput, setConfigInput] = useState(systemConfigSheetUrl);
  const [isEditingConfigLink, setIsEditingConfigLink] = useState(false);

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

  const showLinkInput = !isConnectedOk || isEditingLink;
  const showConfigLinkInput = !isConfigConnectedOk || isEditingConfigLink;
  const lastSyncLabel = formatSyncTimeVi(systemConfigLastSyncedAt);

  return (
    <div className="mb-5 rounded-xl border border-[#DCE6EA] bg-white p-4">
      <div
        className={`flex flex-wrap items-center justify-between gap-4 ${
          !needsAuth ? 'border-b border-[#EFF5F7] pb-3.5' : ''
        }`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#16232E]">
            <FileSpreadsheet className="h-4 w-4 text-[#0F8C7D] shrink-0" aria-hidden="true" />
            <span>Đồng bộ Google Sheet</span>
          </div>
          <p className="mt-0.5 text-xs text-[#556877]">
            {needsAuth
              ? 'Đăng nhập bằng Google để đồng bộ danh sách khách hàng, báo giá và cấu hình hệ thống.'
              : `Đang đăng nhập (${googleUserEmail || 'Google'}). Đường link Thông tin Khách hàng & Báo giá đã chuyển sang mục Báo giá.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {needsAuth ? (
            <GoogleSignInButton onClick={() => void onGoogleLogin()} disabled={isLoggingIn} />
          ) : (
            <button
              type="button"
              onClick={() => void onGoogleLogout()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#556877] transition-colors hover:bg-[#EFF5F7] hover:text-[#16232E] whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Đăng xuất</span>
            </button>
          )}
        </div>
      </div>

      {!needsAuth && (
        <div className="mt-4 space-y-3">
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
        </div>
      )}
    </div>
  );
}

