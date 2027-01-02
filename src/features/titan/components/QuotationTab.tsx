import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Stamp,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { SheetMetadata } from '../services/googleSheets';
import type {
  ArchivedBbgn,
  ArchivedHdn,
  ArchivedQuotation,
  BbgnDraft,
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
  applyDimensionChangeWithPipeCalc,
  buildAutoProductName,
  buildShapeDimDisplayKey,
  deleteMaterialGrade,
  deleteMaterialShape,
  getDefaultDensityForGrade,
  getDefaultUnitForShape,
  loadEditableCustomShapes,
  loadMaterialGradesByRecent,
  loadMaterialShapesByRecent,
  loadMaterialUnitsByRecent,
  normalizeShapeKey,
  overrideGradeDensity,
  recordRecentMaterialGrade,
  recordRecentMaterialShape,
  recordRecentMaterialUnit,
  saveDimDisplayName,
  updateCustomMaterialShape,
  validateCustomShapeWeightFormula,
  type CustomShapeEditorData,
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
import { ProductNameConfigModal } from './quotation/ProductNameConfigModal';
import { QuotationCustomerSection } from './quotation/QuotationCustomerSection';
import { QuotationHistoryModal } from './quotation/QuotationHistoryModal';
import { QuotationItemsSection } from './quotation/QuotationItemsSection';
import { QuotationPreview } from './quotation/QuotationPreview';
import {
  QuotationQueueBar,
  type QueuedQuoteSaveStatus,
  type SaveQueuedQuoteResult,
} from './quotation/QuotationQueueBar';
import { computeDocumentTotals, type GroupedQuotationHistory } from './quotation/quotationHelpers';

interface QuotationTabProps {
  customers: SavedCustomer[];
  seller: SellerProfile;
  googleUserEmail: string | null;
  needsAuth: boolean;
  isLoggingIn: boolean;
  onGoogleLogin: () => Promise<unknown>;
  catalogVersion: number;
  onCatalogUpdated: () => void;
  missingLinksWarning?: string | null;
  onSaveCustomer: (
    customer: Omit<SavedCustomer, 'id' | 'rowNumber'>,
    options?: { overwriteRowNumber?: number }
  ) => Promise<SaveCustomerResult>;
  onUpdateSeller: (next: SellerProfile) => void;
  quotationDefaults: QuotationDefaults;
  onSaveQuotationDefaults: (next: QuotationDefaults, applyToCurrent: boolean) => void;
  draft: QuotationDraft;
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
  printSheetRef: React.RefObject<HTMLElement | null>;
  pdfStatus: { kind: 'success' | 'error' | 'info'; text: string } | null;
  onPageBreaksChange?: (breaksPx: number[], sheetHeightPx: number) => void;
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
  quotationMainTab?: string;
  quotationSecondaryTab?: string;
  historyMainTab?: string;
  historySecondaryTab?: string;
  onOpenSyncSettings?: () => void;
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
  onCloseCurrentQuote?: () => void;
  onResumeQueuedQuote: (queueId: string) => void;
  onDeleteQueuedQuote: (queueId: string) => void;
  onCheckQueuedQuoteSaveStatus: (entry: QueuedQuotation) => Promise<QueuedQuoteSaveStatus>;
  onSaveQueuedQuote: (entry: QueuedQuotation) => Promise<SaveQueuedQuoteResult>;
  savedBbgns?: ArchivedBbgn[];
  onCreateBbgnFromArchived?: (
    archived: ArchivedQuotation,
    sourceQuoteKey: string,
    existingBatches?: BbgnDraft[]
  ) => void;
  onCreateBbgnFromHistoryGroup?: (
    group: GroupedQuotationHistory,
    sourceQuoteKey: string,
    existingBatches?: BbgnDraft[]
  ) => void;
  onOpenSavedBbgn?: (record: ArchivedBbgn, mode: 'reopen' | 'duplicate') => Promise<void> | void;
  onDeleteBbgnBatch?: (record: ArchivedBbgn) => Promise<void> | void;
  onToggleQuoteBbgnCompleted?: (
    archived: ArchivedQuotation,
    completed: boolean
  ) => Promise<void> | void;
  onCreateHdnFromArchived?: (archived: ArchivedQuotation, sourceQuoteKey: string) => void;
  onCreateHdnFromHistoryGroup?: (group: GroupedQuotationHistory, sourceQuoteKey: string) => void;
  savedHdns?: ArchivedHdn[];
  onOpenLinkedHdn?: (
    archived: ArchivedQuotation | null,
    linkedHdn: ArchivedHdn | null,
    sourceQuoteKey: string
  ) => Promise<void> | void;
  onDeleteSavedHdn?: (id: string) => Promise<void> | void;
  onToggleQuoteHdnCompleted?: (
    archived: ArchivedQuotation,
    completed: boolean
  ) => Promise<void> | void;
  onDeleteArchivedQuote?: (archived: ArchivedQuotation) => Promise<void> | void;
}

const A4_PREVIEW_WIDTH_PX = 794;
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
  onSelectCustomerForQuote,
  printSheetRef,
  pdfStatus,
  onPageBreaksChange,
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
  quotationMainTab,
  quotationSecondaryTab,
  historyMainTab,
  historySecondaryTab,
  onOpenSyncSettings,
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
  onCloseCurrentQuote,
  onResumeQueuedQuote,
  onDeleteQueuedQuote,
  onCheckQueuedQuoteSaveStatus,
  onSaveQueuedQuote,
  missingLinksWarning = null,
  savedBbgns,
  onCreateBbgnFromArchived,
  onCreateBbgnFromHistoryGroup,
  onOpenSavedBbgn,
  onDeleteBbgnBatch,
  onToggleQuoteBbgnCompleted,
  onCreateHdnFromArchived,
  onCreateHdnFromHistoryGroup,
  savedHdns,
  onOpenLinkedHdn,
  onDeleteSavedHdn,
  onToggleQuoteHdnCompleted,
  onDeleteArchivedQuote,
}: QuotationTabProps) {
  const previewViewportRef = useRef<HTMLDivElement>(null);
  const previewRowWrapRef = useRef<HTMLDivElement>(null);
  const quoteHeaderRowRef = useRef<HTMLTableRowElement>(null);
  const quoteItemRowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  const [nccTableMetrics, setNccTableMetrics] = useState<NccTableMetrics>({
    header: null,
    rows: {},
    tableBottom: 0,
  });
  const [sheetMetrics, setSheetMetrics] = useState<{ width: number; height: number }>({
    width: A4_PREVIEW_WIDTH_PX,
    height: 0,
  });
  const [viewportWidth, setViewportWidth] = useState<number>(0);
  const [customBreakRatios, setCustomBreakRatios] = useState<number[] | null>(null);
  const [isManualQuoteCode, setIsManualQuoteCode] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [showNccPanel, setShowNccPanel] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1200 : true
  );
  const hasNccSheet = Boolean(quotationSheetUrl.trim());
  const isNccVisible = hasNccSheet && showNccPanel;
  const fitScale =
    !isNccVisible && viewportWidth > 0 && viewportWidth < A4_PREVIEW_WIDTH_PX
      ? Math.max(0.25, viewportWidth / A4_PREVIEW_WIDTH_PX)
      : 1;
  const isScaledDown = fitScale < 0.999;

  useEffect(() => {
    if (isHistoryModalOpen) {
      onEnsureHistoryLookupSynced?.();
    }
  }, [isHistoryModalOpen, onEnsureHistoryLookupSynced]);

  const [materialGrades, setMaterialGrades] = useState<string[]>(() =>
    loadMaterialGradesByRecent()
  );
  const [materialShapes, setMaterialShapes] = useState<string[]>(() =>
    loadMaterialShapesByRecent()
  );
  const [materialUnits, setMaterialUnits] = useState<string[]>(() =>
    loadMaterialUnitsByRecent()
  );
  const [customGradeModal, setCustomGradeModal] = useState<CustomGradeModalState | null>(null);
  const [customShapeModal, setCustomShapeModal] = useState<CustomShapeModalState | null>(null);
  const [customUnitModal, setCustomUnitModal] = useState<CustomUnitModalState | null>(null);
  const [isProductNameConfigOpen, setIsProductNameConfigOpen] = useState(false);

  // Refresh grade/shape/unit dropdowns when Google Sheet config syncs in the background
  useEffect(() => {
    setMaterialGrades(loadMaterialGradesByRecent());
    setMaterialShapes(loadMaterialShapesByRecent());
    setMaterialUnits(loadMaterialUnitsByRecent());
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
    const computed = computeDocumentTotals(draft.items, draft.vatRate);
    return {
      ...computed,
      amountInWords: readVietnameseMoney(computed.grandTotal),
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

      const viewportEl = previewViewportRef.current;
      if (viewportEl) {
        const nextViewportW = Math.floor(viewportEl.clientWidth);
        if (nextViewportW > 0) {
          setViewportWidth((prev) => (prev === nextViewportW ? prev : nextViewportW));
        }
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
      if (previewViewportRef.current) ro.observe(previewViewportRef.current);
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
    seller.warehouseAddress,
    seller.warehouseAddressColor,
    seller.salespersonName,
    seller.phone,
    seller.phoneColor,
    seller.bankNameColor,
    seller.bankAccountColor,
    seller.email,
    seller.taxCode,
    seller.showStamp,
    seller.stampScale,
    seller.stampOffsetX,
    seller.stampOffsetY,
    seller.stampDataUrl,
    seller.signerTopGap,
    isNccVisible,
  ]);

  function updateItem(id: string, patch: Partial<QuotationItem>) {
    if (typeof patch.materialGrade === 'string' && patch.materialGrade.trim()) {
      recordRecentMaterialGrade(patch.materialGrade);
      setMaterialGrades(loadMaterialGradesByRecent());
    }
    if (typeof patch.materialShape === 'string' && patch.materialShape.trim()) {
      recordRecentMaterialShape(patch.materialShape);
      setMaterialShapes(loadMaterialShapesByRecent());
    }
    if (typeof patch.unit === 'string' && patch.unit.trim()) {
      recordRecentMaterialUnit(patch.unit);
      setMaterialUnits(loadMaterialUnitsByRecent());
    }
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
          supplierCollapsed: true,
          supplierPriceMode: 'kg',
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
      items: prev.items.map((it) => {
        if (it.id !== itemId) return it;
        const nextDims = applyDimensionChangeWithPipeCalc(
          it.materialShape,
          it.materialDims,
          dimKey,
          value
        );
        const nextName = !it.nameManual
          ? buildAutoProductName({
              shape: it.materialShape,
              grade: it.materialGrade,
              dims: nextDims,
            })
          : it.name;
        return {
          ...it,
          materialDims: nextDims,
          ...(!it.nameManual ? { name: nextName } : {}),
        };
      }),
    }));
  }

  function handleUpdateGradeDensity(grade: string, densityValue: string) {
    if (!grade.trim() || !densityValue.trim()) return;
    const changed = overrideGradeDensity(grade, densityValue);
    if (changed) {
      onCatalogUpdated();
    }
  }

  function handleProductNameConfigSaved() {
    setMaterialGrades(loadMaterialGradesByRecent());
    setMaterialShapes(loadMaterialShapesByRecent());
    setMaterialUnits(loadMaterialUnitsByRecent());
    onCatalogUpdated();
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.map((it) => {
        if (it.nameManual || (!it.materialShape && !it.materialGrade)) return it;
        const autoName = buildAutoProductName({
          shape: it.materialShape,
          grade: it.materialGrade,
          dims: it.materialDims,
        });
        const defaultUnit = getDefaultUnitForShape(it.materialShape);
        return {
          ...it,
          name: autoName,
          ...(defaultUnit && !it.unit ? { unit: defaultUnit } : {}),
        };
      }),
    }));
  }

  function handleDeleteMaterialGrade(grade: string) {
    deleteMaterialGrade(grade);
    setMaterialGrades(loadMaterialGradesByRecent());
    onCatalogUpdated();
    const targetLower = grade.trim().toLocaleLowerCase('vi');
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.map((it) => {
        if ((it.materialGrade ?? '').trim().toLocaleLowerCase('vi') !== targetLower) return it;
        const nextAutoName = !it.nameManual
          ? buildAutoProductName({
              shape: it.materialShape,
              grade: '',
              dims: it.materialDims,
            })
          : it.name;
        return {
          ...it,
          materialGrade: '',
          materialDensity: '',
          ...(!it.nameManual ? { name: nextAutoName } : {}),
        };
      }),
    }));
  }

  function handleDeleteMaterialShape(shape: string) {
    deleteMaterialShape(shape);
    setMaterialShapes(loadMaterialShapesByRecent());
    onCatalogUpdated();
    const targetKey = normalizeShapeKey(shape);
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.map((it) => {
        if (normalizeShapeKey(it.materialShape) !== targetKey) return it;
        const nextAutoName = !it.nameManual
          ? buildAutoProductName({
              shape: '',
              grade: it.materialGrade,
              dims: {},
            })
          : it.name;
        return {
          ...it,
          materialShape: '',
          materialDims: {},
          ...(!it.nameManual ? { name: nextAutoName } : {}),
        };
      }),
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
    const nextList = addCustomMaterialGrade(
      raw,
      rawDensity || undefined,
      customGradeModal.displayName
    );
    const savedValue =
      nextList.find((g) => g.toLocaleLowerCase('vi') === raw.toLocaleLowerCase('vi')) ?? raw;
    recordRecentMaterialGrade(savedValue);
    setMaterialGrades(loadMaterialGradesByRecent());
    onCatalogUpdated();
    const resolvedDensity = getDefaultDensityForGrade(savedValue);
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.map((it) => {
        if (it.id !== customGradeModal.itemId) return it;
        const autoName = !it.nameManual
          ? buildAutoProductName({
              shape: it.materialShape,
              grade: savedValue,
              dims: it.materialDims,
            })
          : it.name;
        return {
          ...it,
          materialGrade: savedValue,
          ...(resolvedDensity !== null ? { materialDensity: String(resolvedDensity) } : {}),
          ...(!it.nameManual ? { name: autoName } : {}),
        };
      }),
    }));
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
    const cleanedFields: Array<{ key: string; label: string; title: string; displayName: string }> =
      [];
    for (const f of customShapeModal.fields) {
      const label = f.label.trim();
      if (!label) continue;
      const lower = label.toLocaleLowerCase('vi');
      if (seen.has(lower)) continue;
      seen.add(lower);
      cleanedFields.push({
        key: label,
        label,
        title: f.title.trim() || label,
        displayName: f.displayName,
      });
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
    const trimmedFormula = customShapeModal.weightFormula.trim();
    if (trimmedFormula) {
      const formulaErr = validateCustomShapeWeightFormula(
        trimmedFormula,
        cleanedFields.map((f) => f.label)
      );
      if (formulaErr) {
        setCustomShapeModal((prev) => (prev ? { ...prev, error: formulaErr } : prev));
        return;
      }
    }
    const nextList = addCustomMaterialShape(
      raw,
      isBuiltIn
        ? undefined
        : cleanedFields.map(({ key, label, title }) => ({ key, label, title })),
      customShapeModal.displayName,
      customShapeModal.defaultUnit,
      trimmedFormula
    );
    const savedValue =
      nextList.find((s) => s.toLocaleLowerCase('vi') === raw.toLocaleLowerCase('vi')) ?? raw;
    if (!isBuiltIn) {
      for (const f of cleanedFields) {
        if (f.displayName.length > 0) {
          saveDimDisplayName(buildShapeDimDisplayKey(savedValue, f.label), f.displayName);
        }
      }
    }
    recordRecentMaterialShape(savedValue);
    setMaterialShapes(loadMaterialShapesByRecent());
    onCatalogUpdated();
    const defaultUnit = getDefaultUnitForShape(savedValue);
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.map((it) => {
        if (it.id !== customShapeModal.itemId) return it;
        const nextDims = {};
        const autoName = !it.nameManual
          ? buildAutoProductName({
              shape: savedValue,
              grade: it.materialGrade,
              dims: nextDims,
            })
          : it.name;
        return {
          ...it,
          materialShape: savedValue,
          materialDims: nextDims,
          ...(defaultUnit ? { unit: defaultUnit } : {}),
          ...(!it.nameManual ? { name: autoName } : {}),
        };
      }),
    }));
    setCustomShapeModal(null);
  }

  function handleSaveEditedShape(data: CustomShapeEditorData): string | null {
    const cleanedFields: Array<{ key: string; label: string; title: string; displayName: string }> =
      [];
    if (!data.isBuiltIn) {
      const hasMissingLabel = data.fields.some(
        (f) => !f.label.trim() && (f.title.trim().length > 0 || f.displayName.trim().length > 0)
      );
      if (hasMissingLabel) {
        return 'Vui lòng nhập ký hiệu cho ô kích thước hoặc xóa dòng trống.';
      }
      const seen = new Set<string>();
      for (const f of data.fields) {
        const label = f.label.trim();
        if (!label) continue;
        const lower = label.toLocaleLowerCase('vi');
        if (seen.has(lower)) {
          return `Ký hiệu "${label}" bị trùng. Vui lòng đặt tên ký hiệu khác nhau.`;
        }
        seen.add(lower);
        cleanedFields.push({
          key: label,
          label,
          title: f.title.trim() || label,
          displayName: f.displayName,
        });
      }
    }
    const fieldNamesForValidation = data.isBuiltIn
      ? data.fields.map((f) => f.label)
      : cleanedFields.map((f) => f.label);
    const trimmedFormula = data.weightFormula.trim();
    if (trimmedFormula) {
      const formulaErr = validateCustomShapeWeightFormula(trimmedFormula, fieldNamesForValidation);
      if (formulaErr) return formulaErr;
    }
    updateCustomMaterialShape({
      shape: data.name,
      ...(data.isBuiltIn ? {} : { fields: cleanedFields }),
      displayName: data.displayName,
      defaultUnit: data.defaultUnit,
      weightFormula: trimmedFormula,
    });
    setMaterialShapes(loadMaterialShapesByRecent());
    onCatalogUpdated();
    return null;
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
        <div className="flex flex-col gap-3.5">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#16232E] sm:text-3xl">
              BG — Báo giá
            </h1>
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
            {onCloseCurrentQuote && (
              <button
                type="button"
                onClick={() => {
                  setIsManualQuoteCode(false);
                  onCloseCurrentQuote();
                }}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E8B4AE] bg-[#FDF2F0] px-3.5 text-sm font-medium text-[#C93B2B] transition-colors hover:bg-[#F9E3DF] whitespace-nowrap shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                <span>Đóng BG</span>
              </button>
            )}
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
        onCheckSaveStatus={onCheckQueuedQuoteSaveStatus}
        onSaveQueuedQuote={onSaveQueuedQuote}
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
          <QuotationCustomerSection
            customers={customers}
            draft={draft}
            quotationDefaults={quotationDefaults}
            isManualQuoteCode={isManualQuoteCode}
            googleUserEmail={googleUserEmail}
            getNextQuoteSeq={getNextQuoteSeq}
            onUpdateDraft={onUpdateDraft}
            onSelectCustomerForQuote={onSelectCustomerForQuote}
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
            onUpdateGradeDensity={handleUpdateGradeDensity}
            onOpenProductNameConfig={() => setIsProductNameConfigOpen(true)}
            onNewQuoteNumber={onNewQuoteNumber}
            onAddItem={addItem}
            onRemoveItem={removeItem}
            onOpenCustomGradeModal={(itemId) =>
              setCustomGradeModal({ itemId, name: '', displayName: '', density: '', error: '' })
            }
            onOpenCustomShapeModal={(itemId) =>
              setCustomShapeModal({
                itemId,
                name: '',
                displayName: '',
                defaultUnit: '',
                weightFormula: '',
                fields: [],
                error: '',
              })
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
              <button
                type="button"
                onClick={() => onUpdateSeller({ ...seller, showStamp: !seller.showStamp })}
                className={`inline-flex h-6 items-center gap-1 rounded border px-2 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  seller.showStamp
                    ? 'border-[#CC0000] bg-[#FDF2F0] text-[#CC0000]'
                    : 'border-[#DCE6EA] bg-white text-[#334857] hover:bg-[#EFF5F7]'
                }`}
              >
                <Stamp className="h-3 w-3" aria-hidden="true" />
                <span>{seller.showStamp ? 'Đang đóng mộc công ty' : 'Đóng mộc công ty'}</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {hasNccSheet && (
                <button
                  type="button"
                  onClick={() => setShowNccPanel((prev) => !prev)}
                  className="inline-flex h-7 items-center gap-1.5 rounded border border-[#DCE6EA] bg-white px-2.5 text-[11px] font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7]"
                >
                  {showNccPanel ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5 text-[#556877]" aria-hidden="true" />
                      <span>Ẩn Tham khảo NCC</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                      <span>Hiện Tham khảo NCC</span>
                    </>
                  )}
                </button>
              )}
              <span className="font-mono font-semibold text-[#16232E] tabular-nums">
                Tổng cộng: {formatVnd(totals.grandTotal)} đ
              </span>
            </div>
          </div>

          <div
            ref={previewViewportRef}
            className={
              isNccVisible
                ? 'overflow-x-auto pb-2'
                : isScaledDown
                  ? 'preview-scale-viewport w-full overflow-hidden'
                  : 'overflow-x-auto pb-2'
            }
            style={
              isScaledDown && sheetMetrics.height > 0
                ? { height: `${Math.ceil(sheetMetrics.height * fitScale) + 12}px` }
                : undefined
            }
          >
            <div
              ref={previewRowWrapRef}
              style={
                isScaledDown
                  ? {
                      width: `${A4_PREVIEW_WIDTH_PX}px`,
                      transform: `scale(${fitScale})`,
                      transformOrigin: 'top left',
                    }
                  : undefined
              }
              className={
                isNccVisible
                  ? 'relative mx-auto flex w-fit min-w-full flex-row items-stretch justify-center gap-3'
                  : isScaledDown
                    ? 'preview-scale-canvas relative'
                    : 'relative mx-auto flex w-full flex-row items-stretch justify-center'
              }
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
                compactPaired={isNccVisible}
                previewScale={fitScale}
                onDragPageBreak={handleDragPageBreak}
              />
              {isNccVisible && (
                <NccReferencePanel
                  draft={draft}
                  grandTotal={totals.grandTotal}
                  metrics={nccTableMetrics}
                />
              )}
            </div>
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
        {...(quotationMainTab ? { quotationMainTab } : {})}
        {...(quotationSecondaryTab ? { quotationSecondaryTab } : {})}
        {...(historyMainTab ? { historyMainTab } : {})}
        {...(historySecondaryTab ? { historySecondaryTab } : {})}
        {...(onOpenSyncSettings ? { onOpenSyncSettings } : {})}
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
        {...(savedBbgns ? { savedBbgns } : {})}
        {...(onCreateBbgnFromArchived ? { onCreateBbgnFromArchived } : {})}
        {...(onCreateBbgnFromHistoryGroup ? { onCreateBbgnFromHistoryGroup } : {})}
        {...(onOpenSavedBbgn ? { onOpenSavedBbgn } : {})}
        {...(onDeleteBbgnBatch ? { onDeleteBbgnBatch } : {})}
        {...(onToggleQuoteBbgnCompleted ? { onToggleQuoteBbgnCompleted } : {})}
        {...(onCreateHdnFromArchived ? { onCreateHdnFromArchived } : {})}
        {...(onCreateHdnFromHistoryGroup ? { onCreateHdnFromHistoryGroup } : {})}
        {...(savedHdns ? { savedHdns } : {})}
        {...(onOpenLinkedHdn ? { onOpenLinkedHdn } : {})}
        {...(onDeleteSavedHdn ? { onDeleteSavedHdn } : {})}
        {...(onToggleQuoteHdnCompleted ? { onToggleQuoteHdnCompleted } : {})}
        {...(onDeleteArchivedQuote ? { onDeleteArchivedQuote } : {})}
      />

      <CustomCatalogModals
        customGradeModal={customGradeModal}
        customShapeModal={customShapeModal}
        customUnitModal={customUnitModal}
        materialGrades={materialGrades}
        materialShapes={materialShapes}
        editableCustomShapes={loadEditableCustomShapes()}
        materialUnits={materialUnits}
        missingLinksWarning={missingLinksWarning}
        onChangeGradeModal={setCustomGradeModal}
        onSaveGradeModal={handleSaveCustomGradeModal}
        onDeleteGrade={handleDeleteMaterialGrade}
        onCloseGradeModal={() => setCustomGradeModal(null)}
        onChangeShapeModal={setCustomShapeModal}
        onAddShapeFieldRow={() => {
          const id = `dim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          setCustomShapeModal((prev) =>
            prev
              ? {
                  ...prev,
                  error: '',
                  fields: [...prev.fields, { id, label: '', title: '', displayName: '' }],
                }
              : prev
          );
        }}
        onSaveShapeModal={handleSaveCustomShapeModal}
        onSaveEditedShape={handleSaveEditedShape}
        onDeleteShape={handleDeleteMaterialShape}
        onCloseShapeModal={() => setCustomShapeModal(null)}
        onChangeUnitModal={setCustomUnitModal}
        onSaveUnitModal={handleSaveCustomUnitModal}
        onCloseUnitModal={() => setCustomUnitModal(null)}
      />

      <ProductNameConfigModal
        open={isProductNameConfigOpen}
        onClose={() => setIsProductNameConfigOpen(false)}
        onSaved={handleProductNameConfigSaved}
      />
    </div>
  );
}
