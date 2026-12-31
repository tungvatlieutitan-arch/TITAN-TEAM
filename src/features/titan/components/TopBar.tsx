import {
  ChevronDown,
  ClipboardCheck,
  Download,
  Eye,
  FileDown,
  FileText,
  ImageDown,
  Loader2,
  Menu,
  Printer,
  ReceiptText,
  Search,
  Settings,
  Users,
  Wallet,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export type ActiveTab = 'lookup' | 'quotation' | 'bbgn' | 'hdn' | 'dntt' | 'settings';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onJumpToCustomers: () => void;
  onPrimaryAction: () => void;
  onPrintPage?: () => void;
  onExportImage?: () => void;
  onPreviewHdn?: () => void;
  customerCount: number;
  isExportingPdf?: boolean;
  isExportingImage?: boolean;
  isPreviewingHdn?: boolean;
}

export function TopBar({
  activeTab,
  onSelectTab,
  onJumpToCustomers,
  onPrimaryAction,
  onPrintPage,
  onExportImage,
  onPreviewHdn,
  customerCount,
  isExportingPdf = false,
  isExportingImage = false,
  isPreviewingHdn = false,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const activeLabel =
    activeTab === 'lookup'
      ? 'TRA CỨU MST'
      : activeTab === 'quotation'
        ? 'BÁO GIÁ'
        : activeTab === 'bbgn'
          ? 'BBGN'
          : activeTab === 'hdn'
            ? 'HĐN'
            : activeTab === 'dntt'
              ? 'GIẤY ĐNTT'
              : 'CÀI ĐẶT';
  const isPdfTab =
    activeTab === 'quotation' ||
    activeTab === 'bbgn' ||
    activeTab === 'hdn' ||
    activeTab === 'dntt';

  return (
    <header className="no-print sticky top-0 z-30 border-b border-[#DCE6EA] bg-[#FFFFFF]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-screen-2xl items-center justify-between gap-3 px-4 py-3 sm:gap-6 sm:px-7 sm:py-3.5">
        {/* Left: Dropdown Menu + Brand Wordmark */}
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3.5">
          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Mở menu điều hướng"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-2.5 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F8C7D] sm:px-3"
            >
              <Menu className="h-4 w-4 text-[#0F8C7D] shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{activeLabel}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-[#556877] transition-transform shrink-0 ${
                  menuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {menuOpen && (
              <nav
                role="menu"
                aria-label="Điều hướng chính"
                className="absolute left-0 top-full z-40 mt-2 w-60 overflow-hidden rounded-xl border border-[#DCE6EA] bg-white py-1.5 shadow-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSelectTab('lookup');
                  }}
                  className={`flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm transition-colors ${
                    activeTab === 'lookup'
                      ? 'bg-[#EBF7F5] font-semibold text-[#0C7568]'
                      : 'text-[#16232E] hover:bg-[#EFF5F7]'
                  }`}
                >
                  <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>TRA CỨU MST</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onJumpToCustomers();
                  }}
                  className="flex w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left text-sm text-[#16232E] transition-colors hover:bg-[#EFF5F7]"
                >
                  <span className="flex items-center gap-2.5">
                    <Users className="h-4 w-4 shrink-0 text-[#556877]" aria-hidden="true" />
                    <span>DSKH ĐÃ LƯU</span>
                  </span>
                  <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 text-xs font-semibold text-[#0C7568] tabular-nums">
                    {customerCount}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSelectTab('quotation');
                  }}
                  className={`flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm transition-colors ${
                    activeTab === 'quotation'
                      ? 'bg-[#EBF7F5] font-semibold text-[#0C7568]'
                      : 'text-[#16232E] hover:bg-[#EFF5F7]'
                  }`}
                >
                  <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>BÁO GIÁ</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSelectTab('bbgn');
                  }}
                  className={`flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm transition-colors ${
                    activeTab === 'bbgn'
                      ? 'bg-[#EBF7F5] font-semibold text-[#0C7568]'
                      : 'text-[#16232E] hover:bg-[#EFF5F7]'
                  }`}
                >
                  <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>BBGN</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSelectTab('hdn');
                  }}
                  className={`flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm transition-colors ${
                    activeTab === 'hdn'
                      ? 'bg-[#EBF7F5] font-semibold text-[#0C7568]'
                      : 'text-[#16232E] hover:bg-[#EFF5F7]'
                  }`}
                >
                  <ReceiptText className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>HĐN</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSelectTab('dntt');
                  }}
                  className={`flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm transition-colors ${
                    activeTab === 'dntt'
                      ? 'bg-[#EBF7F5] font-semibold text-[#0C7568]'
                      : 'text-[#16232E] hover:bg-[#EFF5F7]'
                  }`}
                >
                  <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>GIẤY ĐNTT</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSelectTab('settings');
                  }}
                  className={`flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm transition-colors ${
                    activeTab === 'settings'
                      ? 'bg-[#EBF7F5] font-semibold text-[#0C7568]'
                      : 'text-[#16232E] hover:bg-[#EFF5F7]'
                  }`}
                >
                  <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>CÀI ĐẶT</span>
                </button>
              </nav>
            )}
          </div>

          <button
            type="button"
            onClick={() => onSelectTab('lookup')}
            className="truncate text-left text-base font-bold tracking-tight text-[#16232E] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F8C7D] max-[420px]:hidden sm:text-lg"
          >
            Titan Team
          </button>
        </div>

        {/* Center: Quick-access tabs (desktop / tablet) */}
        <nav aria-label="Chuyển tab nhanh" className="hidden items-center gap-6 md:flex">
          <button
            type="button"
            onClick={() => onSelectTab('lookup')}
            className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F8C7D] ${
              activeTab === 'lookup'
                ? 'font-semibold text-[#0F8C7D]'
                : 'text-[#556877] hover:text-[#16232E]'
            }`}
          >
            TRA CỨU MST
            {activeTab === 'lookup' && (
              <span
                className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-[#0F8C7D]"
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('quotation')}
            className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F8C7D] ${
              activeTab === 'quotation'
                ? 'font-semibold text-[#0F8C7D]'
                : 'text-[#556877] hover:text-[#16232E]'
            }`}
          >
            BÁO GIÁ
            {activeTab === 'quotation' && (
              <span
                className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-[#0F8C7D]"
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('bbgn')}
            className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F8C7D] ${
              activeTab === 'bbgn'
                ? 'font-semibold text-[#0F8C7D]'
                : 'text-[#556877] hover:text-[#16232E]'
            }`}
          >
            BBGN
            {activeTab === 'bbgn' && (
              <span
                className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-[#0F8C7D]"
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('hdn')}
            className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F8C7D] ${
              activeTab === 'hdn'
                ? 'font-semibold text-[#0F8C7D]'
                : 'text-[#556877] hover:text-[#16232E]'
            }`}
          >
            HĐN
            {activeTab === 'hdn' && (
              <span
                className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-[#0F8C7D]"
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('dntt')}
            className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F8C7D] ${
              activeTab === 'dntt'
                ? 'font-semibold text-[#0F8C7D]'
                : 'text-[#556877] hover:text-[#16232E]'
            }`}
          >
            GIẤY ĐNTT
            {activeTab === 'dntt' && (
              <span
                className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-[#0F8C7D]"
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F8C7D] ${
              activeTab === 'settings'
                ? 'font-semibold text-[#0F8C7D]'
                : 'text-[#556877] hover:text-[#16232E]'
            }`}
          >
            CÀI ĐẶT
            {activeTab === 'settings' && (
              <span
                className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-[#0F8C7D]"
                aria-hidden="true"
              />
            )}
          </button>
        </nav>

        {/* Right: Primary Action(s) */}
        <div className="flex items-center gap-2 shrink-0">
          {activeTab === 'hdn' && onPreviewHdn && (
            <button
              type="button"
              disabled={isPreviewingHdn || isExportingImage || isExportingPdf}
              onClick={onPreviewHdn}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-65 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F8C7D] sm:px-3.5"
            >
              {isPreviewingHdn ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Đang tạo…</span>
                </>
              ) : (
                <>
                  <Eye className="h-4 w-4 shrink-0 text-[#556877]" aria-hidden="true" />
                  <span>Xem trước</span>
                </>
              )}
            </button>
          )}
          {activeTab === 'hdn' && onExportImage && (
            <button
              type="button"
              disabled={isExportingImage || isExportingPdf || isPreviewingHdn}
              onClick={onExportImage}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#0F8C7D]/45 bg-[#EBF7F5] px-3 text-sm font-medium text-[#0C7568] transition-colors hover:bg-[#DCF1ED] disabled:opacity-65 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F8C7D] sm:px-3.5"
            >
              {isExportingImage ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Đang xuất ảnh…</span>
                </>
              ) : (
                <>
                  <ImageDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Xuất ảnh</span>
                </>
              )}
            </button>
          )}
          {activeTab !== 'settings' && (
            <button
              type="button"
              disabled={isPdfTab && (isExportingPdf || isExportingImage || isPreviewingHdn)}
              onClick={onPrimaryAction}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F8C7D] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#0C7568] disabled:opacity-65 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F8C7D] sm:px-4"
            >
              {activeTab === 'lookup' ? (
                <>
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Xuất CSV</span>
                </>
              ) : isExportingPdf ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                  <span className="sm:hidden">Đang xuất…</span>
                  <span className="hidden sm:inline">Đang xuất PDF…</span>
                </>
              ) : (
                <>
                  <FileDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Xuất PDF</span>
                </>
              )}
            </button>
          )}
          {isPdfTab && onPrintPage && (
            <button
              type="button"
              onClick={onPrintPage}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F8C7D] sm:px-3.5"
            >
              <Printer className="h-4 w-4 shrink-0 text-[#556877]" aria-hidden="true" />
              <span>In trang</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile quick-access tabs */}
      <nav
        aria-label="Chuyển tab nhanh trên điện thoại"
        className="flex border-t border-[#EFF5F7] px-2 md:hidden"
      >
        <button
          type="button"
          onClick={() => onSelectTab('lookup')}
          className={`flex-1 border-b-2 py-2 text-center text-xs font-medium transition-colors whitespace-nowrap sm:text-sm ${
            activeTab === 'lookup'
              ? 'border-[#0F8C7D] font-semibold text-[#0F8C7D]'
              : 'border-transparent text-[#556877]'
          }`}
        >
          TRA CỨU MST
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('quotation')}
          className={`flex-1 border-b-2 py-2 text-center text-xs font-medium transition-colors whitespace-nowrap sm:text-sm ${
            activeTab === 'quotation'
              ? 'border-[#0F8C7D] font-semibold text-[#0F8C7D]'
              : 'border-transparent text-[#556877]'
          }`}
        >
          BÁO GIÁ
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('bbgn')}
          className={`flex-1 border-b-2 py-2 text-center text-xs font-medium transition-colors whitespace-nowrap sm:text-sm ${
            activeTab === 'bbgn'
              ? 'border-[#0F8C7D] font-semibold text-[#0F8C7D]'
              : 'border-transparent text-[#556877]'
          }`}
        >
          BBGN
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('hdn')}
          className={`flex-1 border-b-2 py-2 text-center text-xs font-medium transition-colors whitespace-nowrap sm:text-sm ${
            activeTab === 'hdn'
              ? 'border-[#0F8C7D] font-semibold text-[#0F8C7D]'
              : 'border-transparent text-[#556877]'
          }`}
        >
          HĐN
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('dntt')}
          className={`flex-1 border-b-2 py-2 text-center text-xs font-medium transition-colors whitespace-nowrap sm:text-sm ${
            activeTab === 'dntt'
              ? 'border-[#0F8C7D] font-semibold text-[#0F8C7D]'
              : 'border-transparent text-[#556877]'
          }`}
        >
          ĐNTT
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('settings')}
          className={`flex-1 border-b-2 py-2 text-center text-xs font-medium transition-colors whitespace-nowrap sm:text-sm ${
            activeTab === 'settings'
              ? 'border-[#0F8C7D] font-semibold text-[#0F8C7D]'
              : 'border-transparent text-[#556877]'
          }`}
        >
          CÀI ĐẶT
        </button>
      </nav>
    </header>
  );
}

