import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileDown,
  Info,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
  Save,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { SheetMetadata } from '../services/googleSheets';
import type {
  ArchivedQuotation,
  QueuedQuotation,
  QuotationDefaults,
  QuotationDraft,
  QuotationHistoryRecord,
  QuotationItem,
  SavedCustomer,
  SellerProfile,
} from '../types/business';
import {
  DEFAULT_MATERIAL_SHAPES,
  addCustomMaterialGrade,
  addCustomMaterialShape,
  addCustomMaterialUnit,
  getDefaultDensityForGrade,
  loadMaterialGrades,
  loadMaterialShapes,
  loadMaterialUnits,
  normalizeShapeKey,
} from '../utils/materialCatalog';
import { formatVnd, readVietnameseMoney } from '../utils/vietnameseMoney';
import type { SaveCustomerResult } from './TaxLookupTab';
import {
  CustomCatalogModals,
  type CustomGradeModalState,
  type CustomShapeModalState,
  type CustomUnitModalState,
} from './quotation/CustomCatalogModals';
import { NccReferencePanel, type NccTableMetrics } from './quotation/NccReferencePanel';
import { QuotationCustomerSection } from './quotation/QuotationCustomerSection';
import { QuotationHistoryModal } from './quotation/QuotationHistoryModal';
import { QuotationItemsSection } from './quotation/QuotationItemsSection';
import { QuotationPreview } from './quotation/QuotationPreview';
import { QuotationQueueBar } from './quotation/QuotationQueueBar';
import { SellerSettingsSection } from './quotation/SellerSettingsSection';
import { computeLineAmounts, type GroupedQuotationHistory } from './quotation/quotationHelpers';

interface QuotationTabProps {
  customers: SavedCustomer[];
  seller: SellerProfile;
  googleUserEmail: string | null;
  needsAuth: boolean;
  isLoggingIn: boolean;
  onGoogleLogin: () => Promise<unknown>;
  catalogVersion: number;
  onCatalogUpdated: () => void;
  onSaveCustomer: (
    customer: Omit<SavedCustomer, 'id' | 'rowNumber'>
  ) => Promise<SaveCustomerResult>;
  onUpdateSeller: (next: SellerProfile) => void;
  quotationDefaults: QuotationDefaults;
  onSaveQuotationDefaults: (next: QuotationDefaults, applyToCurrent: boolean) => void;
  draft: QuotationDraft;
  onUpdateDraft: (updater: (prev: QuotationDraft) => QuotationDraft) => void;
  printSheetRef: React.RefObject<HTMLElement | null>;
  isExportingPdf: boolean;
  pdfStatus: { kind: 'success' | 'error' | 'info'; text: string } | null;
  onExportPdf: () => void;
  onPageBreaksChange?: (breaksPx: number[], sheetHeightPx: number) => void;
  onPrintPage: () => void;
  onNewQuoteNumber: () => void;
  getNextQuoteSeq: (isoDate: string, customerName: string, customerTaxCode?: string) => number;
  quotationSheetUrl: string;
  quotationSheetMeta: SheetMetadata | null;
  isSyncingQuotationSheet: boolean;
  quotationSheetError: string | null;
  onSaveQuotationSheetUrl: (url: string, tab?: string) => void;
  onSelectQuotationSheetTab: (tabTitle: string) => void;
  quotationLookupSheetUrl: string;
  quotationLookupMeta: SheetMetadata | null;
  isSyncingQuotationLookup: boolean;
  quotationLookupError: string | null;
  onSaveQuotationLookupSheetUrl: (url: string) => void;
  historyStoreSheetUrl: string;
  historyStoreMeta: SheetMetadata | null;
  isSyncingHistoryStore: boolean;
  historyStoreError: string | null;
  onSaveHistoryStoreSheetUrl: (url: string) => void;
  historyLookupSheetUrl: string;
  historyLookupMeta: SheetMetadata | null;
  isSyncingHistoryLookup: boolean;
  historyLookupError: string | null;
  onSaveHistoryLookupSheetUrl: (url: string) => void;
  onRefreshHistoryStore: () => void;
  onEnsureHistoryLookupSynced?: () => void;
  archivedQuotes: ArchivedQuotation[];
  quotationHistory: QuotationHistoryRecord[];
  isSavingQuotationHistory: boolean;
  quotationHistoryStatus: { kind: 'success' | 'error' | 'warning' | 'info'; text: string } | null;
  onSaveQuotationHistory: () => Promise<boolean> | void;
  onLoadHistoryQuote: (group: GroupedQuotationHistory, mode: 'duplicate' | 'reopen') => void;
  onLoadArchivedQuote: (archived: ArchivedQuotation, mode: 'duplicate' | 'reopen') => void;
  onEnsureArchivedLoaded: (archived: ArchivedQuotation) => Promise<ArchivedQuotation | null>;
  quotationQueue: QueuedQuotation[];
  onQueueCurrentQuote: () => void;
  onResumeQueuedQuote: (queueId: string) => void;
  onDeleteQueuedQuote: (queueId: string) => void;
}

const A4_PRINTABLE_HEIGHT_RATIO = 277 / 190; // 210x297mm minus 10mm margins

export function QuotationTab({
  customers,
  seller,
  googleUserEmail,
  needsAuth,
  isLoggingIn,
  onGoogleLogin,
  catalogVersion,
  onCatalogUpdated,
  onSaveCustomer,
  onUpdateSeller,
  quotationDefaults,
  onSaveQuotationDefaults,
  draft,
  onUpdateDraft,
  printSheetRef,
  isExportingPdf,
  pdfStatus,
  onExportPdf,
  onPageBreaksChange,
  onPrintPage,
  onNewQuoteNumber,
  getNextQuoteSeq,
  quotationSheetUrl,
  quotationSheetMeta,
  isSyncingQuotationSheet,
  quotationSheetError,
  onSaveQuotationSheetUrl,
  onSelectQuotationSheetTab,
  quotationLookupSheetUrl,
  quotationLookupMeta,
  isSyncingQuotationLookup,
  quotationLookupError,
  onSaveQuotationLookupSheetUrl,
  historyStoreSheetUrl,
  historyStoreMeta,
  isSyncingHistoryStore,
  historyStoreError,
  onSaveHistoryStoreSheetUrl,
  historyLookupSheetUrl,
  historyLookupMeta,
  isSyncingHistoryLookup,
  historyLookupError,
  onSaveHistoryLookupSheetUrl,
  onRefreshHistoryStore,
  onEnsureHistoryLookupSynced,
  archivedQuotes,
  quotationHistory,
  isSavingQuotationHistory,
  quotationHistoryStatus,
  onSaveQuotationHistory,
  onLoadHistoryQuote,
  onLoadArchivedQuote,
  onEnsureArchivedLoaded,
  quotationQueue,
  onQueueCurrentQuote,
  onResumeQueuedQuote,
  onDeleteQueuedQuote,
}: QuotationTabProps) {
  const previewRowWrapRef = useRef<HTMLDivElement>(null);
  const quoteHeaderRowRef = useRef<HTMLTableRowElement>(null);
  const quoteItemRowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  const [nccTableMetrics, setNccTableMetrics] = useState<NccTableMetrics>({
    header: null,
    rows: {},
    tableBottom: 0,
  });
  const [sheetMetrics, setSheetMetrics] = useState<{ width: number; height: number }>({
    width: 794,
    height: 0,
  });
  const [customBreakRatios, setCustomBreakRatios] = useState<number[] | null>(null);
  const [isManualQuoteCode, setIsManualQuoteCode] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);

  useEffect(() => {
    if (isHistoryModalOpen) {
      onEnsureHistoryLookupSynced?.();
    }
  }, [isHistoryModalOpen, onEnsureHistoryLookupSynced]);

  const [materialGrades, setMaterialGrades] = useState<string[]>(() => loadMaterialGrades());
  const [materialShapes, setMaterialShapes] = useState<string[]>(() => loadMaterialShapes());
  const [materialUnits, setMaterialUnits] = useState<string[]>(() => loadMaterialUnits());
  const [customGradeModal, setCustomGradeModal] = useState<CustomGradeModalState | null>(null);
  const [customShapeModal, setCustomShapeModal] = useState<CustomShapeModalState | null>(null);
  const [customUnitModal, setCustomUnitModal] = useState<CustomUnitModalState | null>(null);

  // Refresh grade/shape/unit dropdowns when Google Sheet config syncs in the background
  useEffect(() => {
    setMaterialGrades(loadMaterialGrades());
    setMaterialShapes(loadMaterialShapes());
    setMaterialUnits(loadMaterialUnits());
  }, [catalogVersion]);

  useEffect(() => {
    if (!customGradeModal && !customShapeModal && !customUnitModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCustomGradeModal(null);
        setCustomShapeModal(null);
        setCustomUnitModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [customGradeModal, customShapeModal, customUnitModal]);

  const totals = useMemo(() => {
    const grandTotal = draft.items.reduce(
      (sum, item) => sum + computeLineAmounts(item, draft.vatRate).lineTotal,
      0
    );
    return {
      grandTotal,
      amountInWords: readVietnameseMoney(grandTotal),
    };
  }, [draft.items, draft.vatRate]);

  useLayoutEffect(() => {
    const measure = () => {
      const wrapEl = previewRowWrapRef.current;
      const headerEl = quoteHeaderRowRef.current;
      if (wrapEl && headerEl) {
        const wrapTop = wrapEl.getBoundingClientRect().top;
        const headerRect = headerEl.getBoundingClientRect();
        const header = {
          top: Math.round(headerRect.top - wrapTop),
          height: Math.round(headerRect.height),
        };

        const rows: Record<string, { top: number; height: number }> = {};
        let bottom = header.top + header.height;
        for (const item of draft.items) {
          const rowEl = quoteItemRowRefs.current[item.id];
          if (!rowEl) continue;
          const r = rowEl.getBoundingClientRect();
          const top = Math.round(r.top - wrapTop);
          const height = Math.round(r.height);
          rows[item.id] = { top, height };
          if (top + height > bottom) bottom = top + height;
        }
        setNccTableMetrics({ header, rows, tableBottom: bottom });
      }

      const sheetEl = printSheetRef.current;
      if (sheetEl) {
        const width = sheetEl.clientWidth;
        const height = sheetEl.clientHeight || sheetEl.scrollHeight;
        if (width > 0) {
          setSheetMetrics((prev) =>
            prev.width === width && prev.height === height ? prev : { width, height }
          );
        }
      }
    };

    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measure()) : null;
    if (ro) {
      if (previewRowWrapRef.current) ro.observe(previewRowWrapRef.current);
      if (printSheetRef.current) ro.observe(printSheetRef.current);
      if (quoteHeaderRowRef.current) ro.observe(quoteHeaderRowRef.current);
      for (const item of draft.items) {
        const rowEl = quoteItemRowRefs.current[item.id];
        if (rowEl) ro.observe(rowEl);
      }
    }
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [
    draft,
    printSheetRef,
    seller.logoDataUrl,
    seller.logoScale,
    seller.logoOffsetX,
    seller.logoOffsetY,
    seller.companyName,
    seller.address,
    seller.phone,
    seller.email,
    seller.taxCode,
    seller.showStamp,
    seller.stampScale,
    seller.stampOffsetX,
    seller.stampOffsetY,
    seller.stampDataUrl,
    seller.signerTopGap,
  ]);

  function updateItem(id: string, patch: Partial<QuotationItem>) {
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  }

  function addItem() {
    onUpdateDraft((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: '',
          unit: 'Tấm',
          quantity: 1,
          quantityInput: '',
          unitPrice: 0,
          unitPriceInput: '',
          vatRate: 10,
          vatIncluded: false,
          materialGrade: '',
          materialShape: '',
          materialDims: {},
          materialDensity: '',
          supplierName: '',
          supplierPriceInput: '',
          supplierQty: '',
          supplierWeight: '',
          supplierWeightManual: false,
          supplierVatRate: 10,
          supplierVatIncluded: false,
          supplierCollapsed: false,
          supplierPriceMode: 'pcs',
          itemNote: '',
        },
      ],
    }));
  }

  function removeItem(id: string) {
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.length > 1 ? prev.items.filter((it) => it.id !== id) : prev.items,
    }));
  }

  function updateItemDimension(itemId: string, dimKey: string, value: string) {
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.map((it) =>
        it.id === itemId
          ? {
              ...it,
              materialDims: {
                ...(it.materialDims ?? {}),
                [dimKey]: value,
              },
            }
          : it
      ),
    }));
  }

  function handleSaveCustomGradeModal() {
    if (!customGradeModal) return;
    const raw = customGradeModal.name.trim();
    if (!raw) {
      setCustomGradeModal((prev) =>
        prev ? { ...prev, error: 'Vui lòng nhập tên Mác vật liệu.' } : prev
      );
      return;
    }
    const rawDensity = customGradeModal.density.trim();
    if (rawDensity) {
      const normalized = rawDensity.replace(/\s+/g, '').replace(',', '.');
      const num = Number.parseFloat(normalized);
      if (!Number.isFinite(num) || num <= 0) {
        setCustomGradeModal((prev) =>
          prev ? { ...prev, error: 'KLR phải là số lớn hơn 0 (hoặc để trống).' } : prev
        );
        return;
      }
    }
    const nextList = addCustomMaterialGrade(raw, rawDensity || undefined);
    setMaterialGrades(nextList);
    onCatalogUpdated();
    const savedValue =
      nextList.find((g) => g.toLocaleLowerCase('vi') === raw.toLocaleLowerCase('vi')) ?? raw;
    const resolvedDensity = getDefaultDensityForGrade(savedValue);
    updateItem(customGradeModal.itemId, {
      materialGrade: savedValue,
      ...(resolvedDensity !== null ? { materialDensity: String(resolvedDensity) } : {}),
    });
    setCustomGradeModal(null);
  }

  function handleSaveCustomShapeModal() {
    if (!customShapeModal) return;
    const raw = customShapeModal.name.trim();
    if (!raw) {
      setCustomShapeModal((prev) =>
        prev ? { ...prev, error: 'Vui lòng nhập tên Dạng vật liệu.' } : prev
      );
      return;
    }
    const hasMissingLabel = customShapeModal.fields.some(
      (f) => !f.label.trim() && f.title.trim().length > 0
    );
    if (hasMissingLabel) {
      setCustomShapeModal((prev) =>
        prev
          ? {
              ...prev,
              error: 'Vui lòng nhập tên cột cho ô kích thước hoặc xóa dòng trống.',
            }
          : prev
      );
      return;
    }
    const seen = new Set<string>();
    const cleanedFields: Array<{ key: string; label: string; title: string }> = [];
    for (const f of customShapeModal.fields) {
      const label = f.label.trim();
      if (!label) continue;
      const lower = label.toLocaleLowerCase('vi');
      if (seen.has(lower)) continue;
      seen.add(lower);
      cleanedFields.push({ key: label, label, title: f.title.trim() || label });
    }
    const normRaw = normalizeShapeKey(raw);
    const isBuiltIn = DEFAULT_MATERIAL_SHAPES.some((s) => normalizeShapeKey(s) === normRaw);
    if (isBuiltIn && cleanedFields.length > 0) {
      setCustomShapeModal((prev) =>
        prev
          ? { ...prev, error: 'Dạng vật liệu này đã có sẵn trong danh sách mặc định.' }
          : prev
      );
      return;
    }
    const nextList = addCustomMaterialShape(raw, isBuiltIn ? undefined : cleanedFields);
    setMaterialShapes(nextList);
    onCatalogUpdated();
    const savedValue =
      nextList.find((s) => s.toLocaleLowerCase('vi') === raw.toLocaleLowerCase('vi')) ?? raw;
    updateItem(customShapeModal.itemId, { materialShape: savedValue, materialDims: {} });
    setCustomShapeModal(null);
  }

  function handleSaveCustomUnitModal() {
    if (!customUnitModal) return;
    const raw = customUnitModal.name.trim();
    if (!raw) {
      setCustomUnitModal((prev) =>
        prev ? { ...prev, error: 'Vui lòng nhập tên ĐVT.' } : prev
      );
      return;
    }
    const nextList = addCustomMaterialUnit(raw);
    setMaterialUnits(nextList);
    onCatalogUpdated();
    const savedValue =
      nextList.find((u) => u.toLocaleLowerCase('vi') === raw.toLocaleLowerCase('vi')) ?? raw;
    updateItem(customUnitModal.itemId, { unit: savedValue });
    setCustomUnitModal(null);
  }

  const defaultPageHeightPx =
    sheetMetrics.width > 0 ? Math.round(sheetMetrics.width * A4_PRINTABLE_HEIGHT_RATIO) : 0;

  const pageBreakPositions = useMemo(() => {
    const { width, height } = sheetMetrics;
    if (width <= 0 || height <= 0) return [];
    const pageH = width * A4_PRINTABLE_HEIGHT_RATIO;

    if (!customBreakRatios || customBreakRatios.length === 0) {
      const breaks: number[] = [];
      let pos = pageH;
      while (pos < height - 8 && breaks.length < 20) {
        breaks.push(Math.round(pos));
        pos += pageH;
      }
      return breaks;
    }

    const breaks: number[] = [];
    for (let i = 0; i < customBreakRatios.length; i++) {
      const ratio = customBreakRatios[i]!;
      const minY = i === 0 ? 120 : (breaks[i - 1] ?? 0) + 80;
      const candidate = Math.round(ratio * width);
      const clamped = Math.max(minY, Math.min(height, candidate));
      if (clamped >= minY && clamped <= height) {
        breaks.push(clamped);
        if (clamped >= height - 8) break;
      }
    }

    const last = breaks[breaks.length - 1] ?? 0;
    let pos = last + pageH;
    while (pos < height - 8 && breaks.length < 20) {
      breaks.push(Math.round(pos));
      pos += pageH;
    }
    return breaks;
  }, [sheetMetrics, customBreakRatios]);

  useEffect(() => {
    onPageBreaksChange?.(pageBreakPositions, sheetMetrics.height);
  }, [onPageBreaksChange, pageBreakPositions, sheetMetrics.height]);

  const handleDragPageBreak = useCallback(
    (index: number, nextTopPx: number) => {
      const { width, height } = sheetMetrics;
      if (width <= 0 || height <= 0) return;

      const minY = index === 0 ? 120 : (pageBreakPositions[index - 1] ?? 0) + 80;
      const maxY =
        index < pageBreakPositions.length - 1
          ? (pageBreakPositions[index + 1] ?? height) - 80
          : height;
      const clamped = Math.max(minY, Math.min(maxY, nextTopPx));

      setCustomBreakRatios((prev) => {
        const nextBreaks: number[] = pageBreakPositions.slice(0, index);
        nextBreaks.push(clamped);
        // Preserve any further user-customized breaks if they still sit below the dragged bar
        if (prev && prev.length > index + 1) {
          for (let j = index + 1; j < prev.length; j++) {
            const existingPx = Math.round(prev[j]! * width);
            const prevPx = nextBreaks[nextBreaks.length - 1] ?? 0;
            if (existingPx >= prevPx + 80 && existingPx <= height) {
              nextBreaks.push(existingPx);
            }
          }
        }
        return nextBreaks.map((b) => b / width);
      });
    },
    [sheetMetrics, pageBreakPositions]
  );

  const handleAddManualBreak = useCallback(() => {
    const { width, height } = sheetMetrics;
    if (width <= 0 || height <= 180) return;
    const initial = Math.max(120, Math.min(height - 60, Math.round(height * 0.65)));
    setCustomBreakRatios([initial / width]);
  }, [sheetMetrics]);

  const lastBreakPx = pageBreakPositions[pageBreakPositions.length - 1] ?? 0;
  const hasTrailingPage =
    pageBreakPositions.length === 0 || lastBreakPx < Math.max(0, sheetMetrics.height - 8);
  const estimatedPages =
    pageBreakPositions.length === 0
      ? 1
      : hasTrailingPage
        ? pageBreakPositions.length + 1
        : pageBreakPositions.length;

  return (
    <div className="mx-auto max-w-screen-2xl px-4 pb-16 sm:px-7">
      <div className="no-print border-b border-[#DCE6EA] py-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-wide text-[#0F8C7D]">Lập báo giá nhanh</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#16232E] sm:text-3xl">
              Báo giá doanh nghiệp
            </h1>
            <p className="mt-1.5 text-sm text-[#556877]">
              Chọn khách hàng từ danh sách hoặc tra cứu trực tuyến, nhập hạng mục và xuất PDF A4 dọc. Bản nháp tự lưu khi tải lại trang.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsHistoryModalOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#0F8C7D]/35 bg-[#EBF7F5] px-3.5 text-sm font-medium text-[#0C7568] transition-colors hover:bg-[#DCF1ED] whitespace-nowrap shrink-0"
            >
              {isSavingQuotationHistory ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {isSavingQuotationHistory
                  ? 'Đang lưu…'
                  : 'Lưu & Tra cứu lịch sử Báo giá'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsManualQuoteCode(false);
                onQueueCurrentQuote();
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6DBBA] bg-[#F7F2E3] px-3.5 text-sm font-medium text-[#57431F] transition-colors hover:bg-[#EFE7CE] whitespace-nowrap shrink-0"
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>
                Đưa Báo giá vào hàng chờ
                {quotationQueue.length > 0 ? ` (${quotationQueue.length})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsManualQuoteCode(false);
                onNewQuoteNumber();
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-4 w-4 text-[#556877]" aria-hidden="true" />
              <span>Số báo giá mới</span>
            </button>
            <button
              type="button"
              onClick={onPrintPage}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
            >
              <Printer className="h-4 w-4 text-[#556877]" aria-hidden="true" />
              <span>In trang</span>
            </button>
            <button
              type="button"
              disabled={isExportingPdf}
              onClick={onExportPdf}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-65 whitespace-nowrap shrink-0"
            >
              {isExportingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <FileDown className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isExportingPdf ? 'Đang xuất PDF…' : 'Xuất PDF'}</span>
            </button>
          </div>
        </div>
      </div>

      <QuotationQueueBar
        quotationQueue={quotationQueue}
        onResume={(id) => {
          setIsManualQuoteCode(true);
          onResumeQueuedQuote(id);
        }}
        onDelete={onDeleteQueuedQuote}
      />

      {quotationHistoryStatus && (
        <div
          role={
            quotationHistoryStatus.kind === 'error' || quotationHistoryStatus.kind === 'warning'
              ? 'alert'
              : 'status'
          }
          className={`no-print flex items-start gap-2.5 border-b border-[#DCE6EA] py-3 text-sm ${
            quotationHistoryStatus.kind === 'success'
              ? 'text-[#0F8C7D]'
              : quotationHistoryStatus.kind === 'error'
                ? 'text-[#C93B2B]'
                : quotationHistoryStatus.kind === 'warning'
                  ? 'text-[#8A5A00]'
                  : 'text-[#16232E]'
          }`}
        >
          {quotationHistoryStatus.kind === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : quotationHistoryStatus.kind === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : quotationHistoryStatus.kind === 'warning' ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0F8C7D]" aria-hidden="true" />
          )}
          <span>{quotationHistoryStatus.text}</span>
        </div>
      )}

      {pdfStatus && (
        <div
          role={pdfStatus.kind === 'error' ? 'alert' : 'status'}
          className={`no-print flex items-start gap-2.5 border-b border-[#DCE6EA] py-3 text-sm ${
            pdfStatus.kind === 'success'
              ? 'text-[#0F8C7D]'
              : pdfStatus.kind === 'error'
                ? 'text-[#C93B2B]'
                : 'text-[#16232E]'
          }`}
        >
          {pdfStatus.kind === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : pdfStatus.kind === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0F8C7D]" aria-hidden="true" />
          )}
          <span>{pdfStatus.text}</span>
        </div>
      )}

      <div className="space-y-8 py-7">
        <div className="no-print space-y-7">
          <SellerSettingsSection seller={seller} onUpdateSeller={onUpdateSeller} />

          <QuotationCustomerSection
            customers={customers}
            draft={draft}
            quotationDefaults={quotationDefaults}
            isManualQuoteCode={isManualQuoteCode}
            googleUserEmail={googleUserEmail}
            getNextQuoteSeq={getNextQuoteSeq}
            onUpdateDraft={onUpdateDraft}
            onResetManualQuoteCode={() => setIsManualQuoteCode(false)}
            onSaveQuotationDefaults={onSaveQuotationDefaults}
            onSaveCustomer={onSaveCustomer}
          />

          <QuotationItemsSection
            draft={draft}
            isManualQuoteCode={isManualQuoteCode}
            materialGrades={materialGrades}
            materialShapes={materialShapes}
            materialUnits={materialUnits}
            quotationHistory={quotationHistory}
            showMaterialAndNcc={Boolean(quotationSheetUrl.trim())}
            getNextQuoteSeq={getNextQuoteSeq}
            onSetManualQuoteCode={setIsManualQuoteCode}
            onUpdateDraft={onUpdateDraft}
            onUpdateItem={updateItem}
            onUpdateItemDimension={updateItemDimension}
            onAddItem={addItem}
            onRemoveItem={removeItem}
            onOpenCustomGradeModal={(itemId) =>
              setCustomGradeModal({ itemId, name: '', density: '', error: '' })
            }
            onOpenCustomShapeModal={(itemId) =>
              setCustomShapeModal({ itemId, name: '', fields: [], error: '' })
            }
            onOpenCustomUnitModal={(itemId) =>
              setCustomUnitModal({ itemId, name: '', error: '' })
            }
          />
        </div>

        {/* Live A4 Portrait Preview + External NCC Panel */}
        <div className="mx-auto w-full max-w-[1400px]">
          <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#556877]">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-medium">Bản xem trước A4 dọc (210 × 297 mm)</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  estimatedPages > 1 ? 'text-[#C93B2B]' : 'text-[#0F8C7D]'
                }`}
              >
                Dự kiến: {estimatedPages} trang
              </span>
              {pageBreakPositions.length > 0 ? (
                <span className="text-[11px] text-[#556877]">
                  · Kéo thanh đứt nét để chỉnh vùng in từng trang
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleAddManualBreak}
                  className="inline-flex h-6 items-center gap-1 rounded border border-[#DCE6EA] bg-white px-2 text-[11px] font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7]"
                >
                  <Plus className="h-3 w-3 text-[#0F8C7D]" aria-hidden="true" />
                  <span>Thêm ngắt trang</span>
                </button>
              )}
              {customBreakRatios !== null && (
                <button
                  type="button"
                  onClick={() => setCustomBreakRatios(null)}
                  className="inline-flex h-6 items-center gap-1 rounded border border-[#DCE6EA] bg-white px-2 text-[11px] font-medium text-[#556877] transition-colors hover:bg-[#EFF5F7] hover:text-[#16232E]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Đặt lại ngắt trang</span>
                </button>
              )}
            </div>
            <span className="font-mono font-semibold text-[#16232E] tabular-nums">
              Tổng cộng: {formatVnd(totals.grandTotal)} đ
            </span>
          </div>

          <div
            ref={previewRowWrapRef}
            className="flex flex-col gap-4 xl:relative xl:flex-row xl:items-stretch"
          >
            <QuotationPreview
              printSheetRef={printSheetRef}
              quoteHeaderRowRef={quoteHeaderRowRef}
              quoteItemRowRefs={quoteItemRowRefs}
              draft={draft}
              seller={seller}
              totals={totals}
              pageBreakPositions={pageBreakPositions}
              defaultPageHeightPx={defaultPageHeightPx}
              sheetHeightPx={sheetMetrics.height}
              onDragPageBreak={handleDragPageBreak}
            />
            {Boolean(quotationSheetUrl.trim()) && (
              <NccReferencePanel
                draft={draft}
                grandTotal={totals.grandTotal}
                metrics={nccTableMetrics}
              />
            )}
          </div>
        </div>
      </div>

      <QuotationHistoryModal
        open={isHistoryModalOpen}
        initialTab="save"
        needsAuth={needsAuth}
        isLoggingIn={isLoggingIn}
        onGoogleLogin={onGoogleLogin}
        draft={draft}
        seller={seller}
        quotationDefaults={quotationDefaults}
        customers={customers}
        quotationSheetUrl={quotationSheetUrl}
        quotationSheetMeta={quotationSheetMeta}
        isSyncingQuotationSheet={isSyncingQuotationSheet}
        quotationSheetError={quotationSheetError}
        onSaveQuotationSheetUrl={onSaveQuotationSheetUrl}
        onSelectQuotationSheetTab={onSelectQuotationSheetTab}
        quotationLookupSheetUrl={quotationLookupSheetUrl}
        quotationLookupMeta={quotationLookupMeta}
        isSyncingQuotationLookup={isSyncingQuotationLookup}
        quotationLookupError={quotationLookupError}
        onSaveQuotationLookupSheetUrl={onSaveQuotationLookupSheetUrl}
        isSavingQuotationHistory={isSavingQuotationHistory}
        quotationHistoryStatus={quotationHistoryStatus}
        onSaveQuotationHistory={async () => {
          const ok = await onSaveQuotationHistory();
          if (ok) {
            setIsHistoryModalOpen(false);
          }
          return ok === true;
        }}
        historyStoreSheetUrl={historyStoreSheetUrl}
        historyStoreMeta={historyStoreMeta}
        isSyncingHistoryStore={isSyncingHistoryStore}
        historyStoreError={historyStoreError}
        onSaveHistoryStoreSheetUrl={onSaveHistoryStoreSheetUrl}
        historyLookupSheetUrl={historyLookupSheetUrl}
        historyLookupMeta={historyLookupMeta}
        isSyncingHistoryLookup={isSyncingHistoryLookup}
        historyLookupError={historyLookupError}
        onSaveHistoryLookupSheetUrl={onSaveHistoryLookupSheetUrl}
        onRefreshHistoryStore={onRefreshHistoryStore}
        archivedQuotes={archivedQuotes}
        history={quotationHistory}
        onClose={() => setIsHistoryModalOpen(false)}
        onDuplicateHistory={(group) => {
          setIsManualQuoteCode(false);
          onLoadHistoryQuote(group, 'duplicate');
          setIsHistoryModalOpen(false);
        }}
        onReopenHistory={(group) => {
          setIsManualQuoteCode(true);
          onLoadHistoryQuote(group, 'reopen');
          setIsHistoryModalOpen(false);
        }}
        onDuplicateArchived={(archived) => {
          setIsManualQuoteCode(false);
          onLoadArchivedQuote(archived, 'duplicate');
          setIsHistoryModalOpen(false);
        }}
        onReopenArchived={(archived) => {
          setIsManualQuoteCode(true);
          onLoadArchivedQuote(archived, 'reopen');
          setIsHistoryModalOpen(false);
        }}
        onEnsureArchivedLoaded={onEnsureArchivedLoaded}
      />

      <CustomCatalogModals
        customGradeModal={customGradeModal}
        customShapeModal={customShapeModal}
        customUnitModal={customUnitModal}
        onChangeGradeModal={setCustomGradeModal}
        onSaveGradeModal={handleSaveCustomGradeModal}
        onCloseGradeModal={() => setCustomGradeModal(null)}
        onChangeShapeModal={setCustomShapeModal}
        onAddShapeFieldRow={() => {
          const id = `dim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          setCustomShapeModal((prev) =>
            prev ? { ...prev, error: '', fields: [...prev.fields, { id, label: '', title: '' }] } : prev
          );
        }}
        onSaveShapeModal={handleSaveCustomShapeModal}
        onCloseShapeModal={() => setCustomShapeModal(null)}
        onChangeUnitModal={setCustomUnitModal}
        onSaveUnitModal={handleSaveCustomUnitModal}
        onCloseUnitModal={() => setCustomUnitModal(null)}
      />
    </div>
  );
}
