import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  EyeOff,
  History,
  Info,
  Link2Off,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Settings2,
  Stamp,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_BBGN_LOCATION,
  DEFAULT_USER_EMAIL,
  decodeBbgnDeliveryInfo,
  encodeBbgnDeliveryInfo,
  normalizeSearchText,
} from '../services/taxLookup';
import type {
  ArchivedBbgn,
  ArchivedHdn,
  ArchivedQuotation,
  BbgnDefaults,
  BbgnDeliveryType,
  BbgnDraft,
  QueuedBbgn,
  QuotationDefaults,
  QuotationHistoryRecord,
  QuotationItem,
  SavedCustomer,
  SellerProfile,
} from '../types/business';
import type { QueuedQuoteSaveStatus, SaveQueuedQuoteResult } from './quotation/QuotationQueueBar';
import {
  DEFAULT_MATERIAL_SHAPES,
  addCustomMaterialGrade,
  addCustomMaterialShape,
  addCustomMaterialUnit,
  applyDimensionChangeWithPipeCalc,
  buildAutoProductName,
  buildAutoProductNameParts,
  buildShapeDimDisplayKey,
  computePieceWeightKg,
  deleteMaterialGrade,
  deleteMaterialShape,
  formatDotsInteger,
  getDefaultDensityForGrade,
  getDefaultUnitForShape,
  getDimensionFieldsForShape,
  loadEditableCustomShapes,
  loadMaterialGradesByRecent,
  loadMaterialShapesByRecent,
  loadMaterialUnitsByRecent,
  normalizeShapeKey,
  overrideGradeDensity,
  parseDecimalInput,
  recordRecentMaterialGrade,
  recordRecentMaterialShape,
  recordRecentMaterialUnit,
  saveDimDisplayName,
  updateCustomMaterialShape,
  validateCustomShapeWeightFormula,
  type CustomShapeEditorData,
} from '../utils/materialCatalog';
import { evaluatePriceFormula, hasFormulaSyntax } from '../utils/priceFormula';
import { FormulaInput } from './FormulaInput';
import {
  buildQuotationCode,
  formatTodayVi,
  formatVnd,
  isSameTaxCode,
} from '../utils/vietnameseMoney';
import { ConfirmModal } from './ConfirmModal';
import type { SaveCustomerResult } from './TaxLookupTab';
import {
  BbgnCustomerQuotesModal,
  type PendingCompanyQuoteEntry,
} from './bbgn/BbgnCustomerQuotesModal';
import { BbgnDefaultsModal } from './bbgn/BbgnDefaultsModal';
import { BbgnHistoryModal } from './bbgn/BbgnHistoryModal';
import { BbgnPreview } from './bbgn/BbgnPreview';
import { BbgnQueueBar } from './bbgn/BbgnQueueBar';
import {
  CustomCatalogModals,
  type CustomGradeModalState,
  type CustomShapeModalState,
  type CustomUnitModalState,
} from './quotation/CustomCatalogModals';
import { ProductNameConfigModal } from './quotation/ProductNameConfigModal';
import {
  CUSTOM_OPTION_VALUE,
  computeDocumentTotals,
  computeLineAmounts,
  formatViDateFromIso,
  groupQuotationHistory,
  parseCustomerContactAndPhone,
  type GroupedQuotationHistory,
} from './quotation/quotationHelpers';

interface BbgnTabProps {
  customers: SavedCustomer[];
  seller: SellerProfile;
  googleUserEmail: string | null;
  quotationDefaults: QuotationDefaults;
  onUpdateSeller: (next: SellerProfile) => void;
  onSaveCustomer: (
    customer: Omit<SavedCustomer, 'id' | 'rowNumber'>,
    options?: { overwriteRowNumber?: number }
  ) => Promise<SaveCustomerResult>;
  catalogVersion: number;
  onCatalogUpdated: () => void;
  missingLinksWarning?: string | null;
  bbgnDefaults: BbgnDefaults;
  onSaveBbgnDefaults: (next: BbgnDefaults, applyToCurrent: boolean) => void;
  draft: BbgnDraft;
  onUpdateDraft: (updater: (prev: BbgnDraft) => BbgnDraft) => void;
  printSheetRef: React.RefObject<HTMLElement | null>;
  pdfStatus: { kind: 'success' | 'error' | 'info'; text: string } | null;
  bbgnStatus: { kind: 'success' | 'error' | 'info'; text: string } | null;
  onPageBreaksChange?: (breaksPx: number[], sheetHeightPx: number) => void;
  onNewBbgnNumber: () => void;
  getNextBbgnSeq: (isoDate: string, customerName: string, customerTaxCode?: string) => number;
  bbgnQueue: QueuedBbgn[];
  onQueueCurrentBbgn: () => void;
  onCloseCurrentBbgn?: () => void;
  onEnsureCompanyCode?: (
    customer: SavedCustomer,
    onReady: (updated: SavedCustomer) => void
  ) => void;
  onResumeQueuedBbgn: (queueId: string) => void;
  onDeleteQueuedBbgn: (queueId: string) => void;
  onCheckQueuedBbgnSaveStatus: (entry: QueuedBbgn) => Promise<QueuedQuoteSaveStatus>;
  onSaveQueuedBbgn: (entry: QueuedBbgn) => Promise<SaveQueuedQuoteResult>;
  savedBbgns: ArchivedBbgn[];
  onSaveCurrentBbgn: (
    completedOverride?: boolean
  ) => Promise<boolean> | boolean | Promise<void> | void;
  onOpenSavedBbgn: (record: ArchivedBbgn, mode: 'reopen' | 'duplicate') => Promise<void> | void;
  onDeleteSavedBbgn: (id: string) => Promise<void> | void;
  onDeleteBbgnBatch: (record: ArchivedBbgn) => Promise<void> | void;
  onStartEmptyBbgnForCustomer: (customer: SavedCustomer) => void;
  isSavingBbgn?: boolean;
  storeSummaryText?: string;
  archivedQuotes: ArchivedQuotation[];
  quotationHistory: QuotationHistoryRecord[];
  hasLinkedQuoteSheet: boolean;
  isSyncingQuotes: boolean;
  onRefreshQuotes: () => void;
  onOpenSyncSettings?: () => void;
  onEnsureHistoryLookupSynced?: () => void;
  onCreateFromArchivedQuote: (
    archived: ArchivedQuotation,
    sourceQuoteKey: string,
    existingBatches?: BbgnDraft[]
  ) => void;
  onCreateFromHistoryGroup: (
    group: GroupedQuotationHistory,
    sourceQuoteKey: string,
    existingBatches?: BbgnDraft[]
  ) => void;
  onToggleQuoteBbgnCompleted: (
    archived: ArchivedQuotation,
    completed: boolean
  ) => Promise<void> | void;
  onEnsureArchivedLoaded: (archived: ArchivedQuotation) => Promise<ArchivedQuotation | null>;
  onHydrateSavedBbgn?: (record: ArchivedBbgn) => Promise<BbgnDraft | null>;
  onCreateQuoteFromBbgn?: (record: ArchivedBbgn) => Promise<void> | void;
  onUnlinkResetBbgn?: () => void;
  savedHdns?: ArchivedHdn[];
  onOpenLinkedHdn?: (
    archived: ArchivedQuotation | null,
    linkedHdn: ArchivedHdn | null,
    sourceQuoteKey: string
  ) => Promise<void> | void;
  onCreateHdnFromArchived?: (archived: ArchivedQuotation, sourceQuoteKey: string) => void;
  onCreateHdnFromHistoryGroup?: (group: GroupedQuotationHistory, sourceQuoteKey: string) => void;
  onCreateHdnFromBbgn?: (record: ArchivedBbgn) => Promise<void> | void;
  onDeleteSavedHdn?: (id: string) => Promise<void> | void;
  onToggleQuoteHdnCompleted?: (
    archived: ArchivedQuotation,
    completed: boolean
  ) => Promise<void> | void;
}

const A4_PREVIEW_WIDTH_PX = 794;
const A4_PRINTABLE_HEIGHT_RATIO = 277 / 190;

const DELIVERY_OPTIONS: Array<{ type: Exclude<BbgnDeliveryType, null>; label: string }> = [
  { type: 'kho_hcm', label: 'Kho HCM' },
  { type: 'kho_hn', label: 'Kho HN' },
  { type: 'kho_mua', label: 'Kho bên MUA' },
  { type: 'cpn', label: 'CPN (Chuyển phát nhanh)' },
  { type: 'chanh_xe', label: 'Chành xe' },
];

function buildBuyerWarehouseText(name: string, address: string): string {
  return [name.trim(), address.trim()].filter(Boolean).join('\n');
}

export function BbgnTab({
  customers,
  seller,
  googleUserEmail,
  quotationDefaults,
  onUpdateSeller,
  onSaveCustomer,
  catalogVersion,
  onCatalogUpdated,
  missingLinksWarning = null,
  bbgnDefaults,
  onSaveBbgnDefaults,
  draft,
  onUpdateDraft,
  printSheetRef,
  pdfStatus,
  bbgnStatus,
  onPageBreaksChange,
  onNewBbgnNumber,
  getNextBbgnSeq,
  bbgnQueue,
  onQueueCurrentBbgn,
  onCloseCurrentBbgn,
  onEnsureCompanyCode,
  onResumeQueuedBbgn,
  onDeleteQueuedBbgn,
  onCheckQueuedBbgnSaveStatus,
  onSaveQueuedBbgn,
  savedBbgns,
  onSaveCurrentBbgn,
  onOpenSavedBbgn,
  onDeleteSavedBbgn,
  onDeleteBbgnBatch,
  onStartEmptyBbgnForCustomer,
  isSavingBbgn = false,
  storeSummaryText,
  archivedQuotes,
  quotationHistory,
  hasLinkedQuoteSheet,
  isSyncingQuotes,
  onRefreshQuotes,
  onOpenSyncSettings,
  onEnsureHistoryLookupSynced,
  onCreateFromArchivedQuote,
  onCreateFromHistoryGroup,
  onToggleQuoteBbgnCompleted,
  onEnsureArchivedLoaded,
  onHydrateSavedBbgn,
  onCreateQuoteFromBbgn,
  onUnlinkResetBbgn,
  savedHdns = [],
  onOpenLinkedHdn,
  onCreateHdnFromArchived,
  onCreateHdnFromHistoryGroup,
  onCreateHdnFromBbgn,
  onDeleteSavedHdn,
  onToggleQuoteHdnCompleted,
}: BbgnTabProps) {
  const previewViewportRef = useRef<HTMLDivElement>(null);
  const [sheetMetrics, setSheetMetrics] = useState<{ width: number; height: number }>({
    width: A4_PREVIEW_WIDTH_PX,
    height: 0,
  });
  const [viewportWidth, setViewportWidth] = useState<number>(0);
  const [customBreakRatios, setCustomBreakRatios] = useState<number[] | null>(null);
  const [isManualCode, setIsManualCode] = useState(false);

  const [customerQuery, setCustomerQuery] = useState('');
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [isCustomerCollapsed, setIsCustomerCollapsed] = useState(false);
  const [isSavingNewCustomer, setIsSavingNewCustomer] = useState(false);
  const [isUpdatingCustomer, setIsUpdatingCustomer] = useState(false);
  const [showUpdateCustomerConfirm, setShowUpdateCustomerConfirm] = useState(false);
  const [pendingSuggestCustomer, setPendingSuggestCustomer] = useState<SavedCustomer | null>(null);
  const [pendingSuggestQuotes, setPendingSuggestQuotes] = useState<PendingCompanyQuoteEntry[]>([]);
  const [customerFeedback, setCustomerFeedback] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [collapsedItems, setCollapsedItems] = useState<Record<string, boolean>>({});

  const [isDefaultsModalOpen, setIsDefaultsModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isProductNameConfigOpen, setIsProductNameConfigOpen] = useState(false);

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

  useEffect(() => {
    setMaterialGrades(loadMaterialGradesByRecent());
    setMaterialShapes(loadMaterialShapesByRecent());
    setMaterialUnits(loadMaterialUnitsByRecent());
  }, [catalogVersion]);

  useEffect(() => {
    if (isHistoryModalOpen) {
      onEnsureHistoryLookupSynced?.();
    }
  }, [isHistoryModalOpen, onEnsureHistoryLookupSynced]);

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

  const fitScale =
    viewportWidth > 0 && viewportWidth < A4_PREVIEW_WIDTH_PX
      ? Math.max(0.25, viewportWidth / A4_PREVIEW_WIDTH_PX)
      : 1;
  const isScaledDown = fitScale < 0.999;

  const totals = useMemo(
    () => computeDocumentTotals(draft.items, draft.vatRate),
    [draft.items, draft.vatRate]
  );

  useLayoutEffect(() => {
    const measure = () => {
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
      if (printSheetRef.current) ro.observe(printSheetRef.current);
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
    seller.email,
    seller.website,
    seller.taxCode,
    seller.bbgnShowStamp,
    seller.stampScale,
    seller.stampOffsetX,
    seller.stampOffsetY,
    seller.stampDataUrl,
    seller.signerTopGap,
  ]);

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
    if (draft.deliveryType === 'kho_mua') {
      const prevDecoded = decodeBbgnDeliveryInfo(existingCustomer.bbgnDeliveryInfo);
      if (
        draft.deliveryLocation.trim() !== (prevDecoded?.location ?? '').trim() ||
        draft.deliveryContact.trim() !== (prevDecoded?.contact ?? '').trim()
      ) {
        changed.push('Địa điểm & LH BBGN');
      }
    }
    return changed;
  }, [
    existingCustomer,
    draft.customerName,
    draft.customerTaxCode,
    draft.customerAddress,
    draft.customerEmail,
    draft.deliveryType,
    draft.deliveryLocation,
    draft.deliveryContact,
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

  async function handleSaveNewCustomerClick() {
    if (!canSaveNewCustomer) return;
    setIsSavingNewCustomer(true);
    setCustomerFeedback(null);
    const bbgnDeliveryInfo =
      draft.deliveryType === 'kho_mua'
        ? encodeBbgnDeliveryInfo(draft.deliveryLocation, draft.deliveryContact)
        : undefined;
    const result = await onSaveCustomer({
      dateAdded: formatTodayVi(),
      addedBy: googleUserEmail || DEFAULT_USER_EMAIL,
      taxCode: draft.customerTaxCode.trim(),
      companyName: draft.customerName.trim(),
      address: draft.customerAddress.trim(),
      phone: combinedDraftPhone,
      email: draft.customerEmail.trim(),
      status: 'NNT đang hoạt động',
      ...(bbgnDeliveryInfo !== undefined ? { bbgnDeliveryInfo } : {}),
    });
    setIsSavingNewCustomer(false);

    if (result.status === 'appended_sheet') {
      setCustomerFeedback({
        kind: 'success',
        text: `Đã lưu khách hàng mới "${draft.customerName}" vào dòng #${result.rowNumber} trên Google Sheet.`,
      });
    } else if (result.status === 'local_only') {
      setCustomerFeedback({
        kind: 'info',
        text: `Đã lưu tạm "${draft.customerName}" trên trình duyệt (đăng nhập Google & liên kết Sheet Khách hàng để đồng bộ).`,
      });
    } else if (result.status === 'duplicate_blocked') {
      setCustomerFeedback({
        kind: 'info',
        text: `MST ${result.existingCustomer.taxCode} đã có sẵn trong danh sách tại dòng #${result.existingCustomer.rowNumber}.`,
      });
    } else if (result.status === 'error') {
      setCustomerFeedback({ kind: 'error', text: result.message });
    }
  }

  async function handleConfirmUpdateExistingCustomer() {
    if (!existingCustomer) return;
    setIsUpdatingCustomer(true);
    setCustomerFeedback(null);
    const bbgnDeliveryInfo =
      draft.deliveryType === 'kho_mua'
        ? encodeBbgnDeliveryInfo(draft.deliveryLocation, draft.deliveryContact)
        : undefined;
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
        ...(bbgnDeliveryInfo !== undefined ? { bbgnDeliveryInfo } : {}),
      },
      { overwriteRowNumber: existingCustomer.rowNumber }
    );
    setIsUpdatingCustomer(false);
    setShowUpdateCustomerConfirm(false);

    if (result.status === 'updated_sheet') {
      setCustomerFeedback({
        kind: 'success',
        text: `Đã cập nhật thông tin "${draft.customerName.trim()}" tại dòng #${result.rowNumber} trên Google Sheet (${result.sheetTitle}).`,
      });
    } else if (result.status === 'local_only') {
      setCustomerFeedback({
        kind: 'info',
        text: `Đã cập nhật tạm "${draft.customerName.trim()}" trên trình duyệt (đăng nhập Google & liên kết Sheet Khách hàng để đồng bộ).`,
      });
    } else if (result.status === 'error') {
      setCustomerFeedback({ kind: 'error', text: result.message });
    }
  }

  function applyCustomerToCurrentDraft(c: SavedCustomer) {
    const { contact, phone } = parseCustomerContactAndPhone(c.phone);
    setIsManualCode(false);
    setCustomerFeedback(null);
    const savedBuyerInfo = decodeBbgnDeliveryInfo(c.bbgnDeliveryInfo);
    onUpdateDraft((prev) => {
      const seq = getNextBbgnSeq(prev.bbgnDate, c.companyName, c.taxCode);
      const nextCode = buildQuotationCode(
        c.companyName,
        prev.bbgnDate,
        seq,
        c.taxCode,
        phone,
        c.companyCode ?? ''
      );
      const shouldFillBuyer = prev.deliveryType === 'kho_mua';
      const nextLocation = shouldFillBuyer
        ? savedBuyerInfo?.location || buildBuyerWarehouseText(c.companyName, c.address)
        : prev.deliveryLocation;
      const nextDeliveryContact =
        shouldFillBuyer && savedBuyerInfo?.contact ? savedBuyerInfo.contact : prev.deliveryContact;
      return {
        ...prev,
        customerId: c.id,
        customerName: c.companyName,
        customerTaxCode: c.taxCode,
        customerAddress: c.address,
        customerContact: contact,
        customerPhone: phone,
        customerEmail: c.email,
        bbgnNumber: nextCode,
        deliveryLocation: nextLocation,
        deliveryContact: nextDeliveryContact,
      };
    });
  }

  function buildPendingQuotesForCustomer(c: SavedCustomer): PendingCompanyQuoteEntry[] {
    const normDate = (raw: string): string => {
      const trimmed = raw.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
      const vi = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
      if (vi?.[1] && vi[2] && vi[3]) {
        return `${vi[3]}-${vi[2].padStart(2, '0')}-${vi[1].padStart(2, '0')}`;
      }
      return trimmed;
    };
    const matchesCustomer = (name: string, taxCode: string) => {
      if (c.taxCode.trim() && taxCode.trim()) {
        return isSameTaxCode(c.taxCode, taxCode);
      }
      const nc = normalizeSearchText(c.companyName);
      const nq = normalizeSearchText(name);
      return Boolean(nc && nq && nc === nq);
    };

    const byArchivedId = new Map<string, ArchivedBbgn[]>();
    const byKey = new Map<string, ArchivedBbgn[]>();
    const byNumber = new Map<string, ArchivedBbgn[]>();
    const push = (map: Map<string, ArchivedBbgn[]>, k: string, rec: ArchivedBbgn) => {
      if (!k) return;
      const list = map.get(k) ?? [];
      if (!list.some((x) => x.id === rec.id)) list.push(rec);
      map.set(k, list);
    };
    for (const rec of savedBbgns) {
      const archId = (rec.sourceArchivedId ?? rec.draft?.sourceArchivedId ?? '').trim();
      push(byArchivedId, archId, rec);
      const srcKey = (rec.sourceQuoteKey ?? rec.draft?.sourceQuoteKey ?? '').trim();
      push(byKey, srcKey, rec);
      const srcNum = (rec.sourceQuoteNumber ?? rec.draft?.sourceQuoteNumber ?? '')
        .trim()
        .toLocaleUpperCase('vi');
      push(byNumber, srcNum, rec);
    }

    const collectBatches = (arch: ArchivedQuotation | null, key: string, code: string) => {
      const map = new Map<string, ArchivedBbgn>();
      if (arch) {
        const rawId = arch.id.startsWith('lookup-') ? arch.id.slice('lookup-'.length) : arch.id;
        for (const r of byArchivedId.get(arch.id) ?? []) map.set(r.id, r);
        for (const r of byArchivedId.get(rawId) ?? []) map.set(r.id, r);
      }
      for (const r of byKey.get(key) ?? []) map.set(r.id, r);
      const normCode = code.trim().toLocaleUpperCase('vi');
      if (normCode) {
        for (const r of byNumber.get(normCode) ?? []) map.set(r.id, r);
      }
      return [...map.values()].sort((a, b) => (a.batchNumber ?? 0) - (b.batchNumber ?? 0));
    };

    const out: PendingCompanyQuoteEntry[] = [];
    const seenKeys = new Set<string>();

    for (const arch of archivedQuotes) {
      if (arch.recordType === 'bbgn') continue;
      if (!matchesCustomer(arch.customerName, arch.customerTaxCode)) continue;
      const code = (arch.quoteNumber || '').trim();
      const dateSort = normDate(arch.quoteDate || '');
      const key = `${dateSort}||${code.toLocaleUpperCase('vi')}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const batches = collectBatches(arch, key, code);
      const hasArchiveMeta = Boolean(arch.hasBbgn);
      const count = hasArchiveMeta
        ? Math.max(arch.bbgnCount ?? 1, batches.length)
        : batches.length;
      const isCompleted =
        count > 0 &&
        (hasArchiveMeta
          ? arch.bbgnCompleted !== false
          : batches.some((b) => Boolean(b.isDeliveryComplete)));
      const isPartial = count > 0 && !isCompleted;

      if (isCompleted) continue;
      // Hide expired index-only quotes ("Chỉ mục") unless they have an unfinished multi-delivery BBGN
      if (!arch.draft && !isPartial) continue;

      out.push({
        kind: 'archived',
        key: `cust-arch-${arch.id}`,
        sourceQuoteKey: key,
        quoteNumber: code,
        dateSort,
        dateLabel: formatViDateFromIso(arch.quoteDate || ''),
        customerName: arch.customerName || c.companyName,
        customerTaxCode: arch.customerTaxCode || c.taxCode,
        itemCount: arch.itemCount,
        totalAmount: arch.totalAmount,
        bbgnStatus: isPartial ? 'partial' : 'none',
        bbgnCount: count,
        batches,
        archived: arch,
      });
    }

    const grouped = groupQuotationHistory(quotationHistory);
    for (const group of grouped) {
      if (!matchesCustomer(group.customerName, group.customerTaxCode)) continue;
      const code = (group.quoteNumber || '').trim();
      const dateSort = normDate(group.quoteDate || '');
      const key = `${dateSort}||${code.toLocaleUpperCase('vi')}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const batches = collectBatches(null, key, code);
      const count = batches.length;
      const isCompleted = count > 0 && batches.some((b) => Boolean(b.isDeliveryComplete));
      const isPartial = count > 0 && !isCompleted;
      if (isCompleted) continue;

      const totalAmount = group.items.reduce((s, it) => s + (Number(it.lineTotal) || 0), 0);
      out.push({
        kind: 'sheet',
        key: `cust-sheet-${group.key}`,
        sourceQuoteKey: key,
        quoteNumber: code,
        dateSort,
        dateLabel: group.quoteDate,
        customerName: group.customerName || c.companyName,
        customerTaxCode: group.customerTaxCode || c.taxCode,
        itemCount: group.items.length,
        totalAmount,
        bbgnStatus: isPartial ? 'partial' : 'none',
        bbgnCount: count,
        batches,
        group,
      });
    }

    return out.sort((a, b) => b.dateSort.localeCompare(a.dateSort)).slice(0, 30);
  }

  function selectCustomer(c: SavedCustomer) {
    setCustomerQuery('');
    setCustomerDropdownOpen(false);
    const proceed = (resolved: SavedCustomer) => {
      const pending = buildPendingQuotesForCustomer(resolved);
      if (pending.length > 0) {
        setPendingSuggestCustomer(resolved);
        setPendingSuggestQuotes(pending);
        return;
      }
      applyCustomerToCurrentDraft(resolved);
    };
    if (onEnsureCompanyCode && !(c.companyCode ?? '').trim()) {
      onEnsureCompanyCode(c, proceed);
      return;
    }
    proceed(c);
  }

  function resolveDeliveryText(
    type: BbgnDeliveryType,
    name: string,
    address: string,
    savedBuyerLocation?: string
  ): string {
    if (type === 'kho_hcm') return bbgnDefaults.khoHcm;
    if (type === 'kho_hn') return bbgnDefaults.khoHn;
    if (type === 'kho_mua') return savedBuyerLocation || buildBuyerWarehouseText(name, address);
    if (type === 'cpn') return bbgnDefaults.cpn;
    if (type === 'chanh_xe') return bbgnDefaults.chanhXe;
    return DEFAULT_BBGN_LOCATION;
  }

  function handleToggleDeliveryType(type: Exclude<BbgnDeliveryType, null>) {
    const savedBuyerInfo =
      type === 'kho_mua' && existingCustomer
        ? decodeBbgnDeliveryInfo(existingCustomer.bbgnDeliveryInfo)
        : null;
    onUpdateDraft((prev) => {
      const nextType: BbgnDeliveryType = prev.deliveryType === type ? null : type;
      return {
        ...prev,
        deliveryType: nextType,
        deliveryLocation: resolveDeliveryText(
          nextType,
          prev.customerName,
          prev.customerAddress,
          nextType === 'kho_mua' ? savedBuyerInfo?.location : undefined
        ),
        ...(nextType === 'kho_mua' && savedBuyerInfo?.contact
          ? { deliveryContact: savedBuyerInfo.contact }
          : {}),
      };
    });
  }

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

  function computeAutoBbgnFields(
    shape?: string,
    grade?: string,
    dims?: Record<string, string>
  ): { name: string; title: string; size: string } {
    const parts = buildAutoProductNameParts({ shape, grade, dims });
    return {
      name: buildAutoProductName({ shape, grade, dims }),
      title: parts.headerText || (grade ?? '').trim(),
      size: parts.sizeText,
    };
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
        const auto = computeAutoBbgnFields(it.materialShape, it.materialGrade, nextDims);
        return {
          ...it,
          materialDims: nextDims,
          ...(!it.nameManual ? { name: auto.name } : {}),
          ...(!it.bbgnTitleManual ? { bbgnTitle: auto.title } : {}),
          ...(!it.bbgnSizeManual ? { bbgnSize: auto.size } : {}),
        };
      }),
    }));
  }

  function addItem() {
    onUpdateDraft((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: `bbgn-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: '',
          bbgnTitle: '',
          bbgnSize: '',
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

  function handleUpdateGradeDensity(grade: string, densityValue: string) {
    if (!grade.trim() || !densityValue.trim()) return;
    if (overrideGradeDensity(grade, densityValue)) {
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
        if (!it.materialShape && !it.materialGrade) return it;
        const auto = computeAutoBbgnFields(it.materialShape, it.materialGrade, it.materialDims);
        const defaultUnit = getDefaultUnitForShape(it.materialShape);
        return {
          ...it,
          ...(!it.nameManual ? { name: auto.name } : {}),
          ...(!it.bbgnTitleManual ? { bbgnTitle: auto.title } : {}),
          ...(!it.bbgnSizeManual ? { bbgnSize: auto.size } : {}),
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
        const auto = computeAutoBbgnFields(it.materialShape, '', it.materialDims);
        return {
          ...it,
          materialGrade: '',
          materialDensity: '',
          ...(!it.nameManual ? { name: auto.name } : {}),
          ...(!it.bbgnTitleManual ? { bbgnTitle: auto.title } : {}),
          ...(!it.bbgnSizeManual ? { bbgnSize: auto.size } : {}),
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
        const auto = computeAutoBbgnFields('', it.materialGrade, {});
        return {
          ...it,
          materialShape: '',
          materialDims: {},
          ...(!it.nameManual ? { name: auto.name } : {}),
          ...(!it.bbgnTitleManual ? { bbgnTitle: auto.title } : {}),
          ...(!it.bbgnSizeManual ? { bbgnSize: auto.size } : {}),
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
        const auto = computeAutoBbgnFields(it.materialShape, savedValue, it.materialDims);
        return {
          ...it,
          materialGrade: savedValue,
          ...(resolvedDensity !== null ? { materialDensity: String(resolvedDensity) } : {}),
          ...(!it.nameManual ? { name: auto.name } : {}),
          ...(!it.bbgnTitleManual ? { bbgnTitle: auto.title } : {}),
          ...(!it.bbgnSizeManual ? { bbgnSize: auto.size } : {}),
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
        const auto = computeAutoBbgnFields(savedValue, it.materialGrade, nextDims);
        return {
          ...it,
          materialShape: savedValue,
          materialDims: nextDims,
          ...(defaultUnit ? { unit: defaultUnit } : {}),
          ...(!it.nameManual ? { name: auto.name } : {}),
          ...(!it.bbgnTitleManual ? { bbgnTitle: auto.title } : {}),
          ...(!it.bbgnSizeManual ? { bbgnSize: auto.size } : {}),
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
      setCustomUnitModal((prev) => (prev ? { ...prev, error: 'Vui lòng nhập tên ĐVT.' } : prev));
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
      {/* Header */}
      <div className="no-print border-b border-[#DCE6EA] py-6">
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-[#16232E] sm:text-3xl">
              BBGN — Biên bản giao nhận
            </h1>
            {draft.sourceQuoteNumber && (
              <span className="inline-flex items-center gap-1 rounded bg-[#EBF7F5] px-2 py-1 text-xs font-semibold text-[#0C7568]">
                <span>Liên kết BG: {draft.sourceQuoteNumber}</span>
                <button
                  type="button"
                  title="Gỡ liên kết Báo giá và mở bản mới"
                  onClick={() => {
                    setIsManualCode(false);
                    if (onUnlinkResetBbgn) {
                      onUnlinkResetBbgn();
                    } else {
                      onUpdateDraft((prev) => {
                        const {
                          sourceQuoteKey: _k,
                          sourceQuoteNumber: _n,
                          sourceArchivedId: _a,
                          sourceRowNumber: _r,
                          sourceSheetUrl: _u,
                          ...rest
                        } = prev;
                        return rest;
                      });
                    }
                  }}
                  className="ml-0.5 rounded p-0.5 hover:bg-[#D4EEEA]"
                >
                  <Link2Off className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsHistoryModalOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#0F8C7D]/35 bg-[#EBF7F5] px-3.5 text-sm font-medium text-[#0C7568] transition-colors hover:bg-[#DCF1ED] whitespace-nowrap shrink-0"
            >
              <History className="h-4 w-4" aria-hidden="true" />
              <span>Tra cứu lịch sử Báo giá &amp; Lưu BBGN</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsManualCode(false);
                onQueueCurrentBbgn();
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6DBBA] bg-[#F7F2E3] px-3.5 text-sm font-medium text-[#57431F] transition-colors hover:bg-[#EFE7CE] whitespace-nowrap shrink-0"
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>
                Đưa BBGN vào hàng chờ{bbgnQueue.length > 0 ? ` (${bbgnQueue.length})` : ''}
              </span>
            </button>
            {onCloseCurrentBbgn && (
              <button
                type="button"
                onClick={() => {
                  setIsManualCode(false);
                  onCloseCurrentBbgn();
                }}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E8B4AE] bg-[#FDF2F0] px-3.5 text-sm font-medium text-[#C93B2B] transition-colors hover:bg-[#F9E3DF] whitespace-nowrap shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                <span>Đóng BBGN</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <BbgnQueueBar
        bbgnQueue={bbgnQueue}
        onResume={(id) => {
          setIsManualCode(true);
          onResumeQueuedBbgn(id);
        }}
        onDelete={onDeleteQueuedBbgn}
        onCheckSaveStatus={onCheckQueuedBbgnSaveStatus}
        onSaveQueuedBbgn={onSaveQueuedBbgn}
      />

      {bbgnStatus && (
        <div
          role={bbgnStatus.kind === 'error' ? 'alert' : 'status'}
          className={`no-print flex items-start gap-2.5 border-b border-[#DCE6EA] py-3 text-sm ${
            bbgnStatus.kind === 'success'
              ? 'text-[#0F8C7D]'
              : bbgnStatus.kind === 'error'
                ? 'text-[#C93B2B]'
                : 'text-[#16232E]'
          }`}
        >
          {bbgnStatus.kind === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : bbgnStatus.kind === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0F8C7D]" aria-hidden="true" />
          )}
          <span>{bbgnStatus.text}</span>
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
          {/* Section 01: Customer (Bên B) + shared Bên A hint + Stamp checkbox + Settings */}
          <section className="border-b border-[#DCE6EA] pb-6" aria-labelledby="bbgn-customer-heading">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold tracking-wide text-[#556877]">01. Khách hàng</p>
                <h2 id="bbgn-customer-heading" className="mt-1 text-lg font-semibold text-[#16232E]">
                  Chọn từ danh sách khách hàng
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsDefaultsModalOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
                >
                  <Settings className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                  <span>Thiết lập file BBGN</span>
                </button>

                {!isCustomerCollapsed && canSaveNewCustomer && (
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

                {!isCustomerCollapsed && existingCustomer && (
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
                  onClick={() => setIsCustomerCollapsed((v) => !v)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
                >
                  <span>{isCustomerCollapsed ? 'Chỉnh sửa' : 'Thu gọn'}</span>
                  {isCustomerCollapsed ? (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {customerFeedback && (
              <div
                role={customerFeedback.kind === 'error' ? 'alert' : 'status'}
                className={`mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                  customerFeedback.kind === 'success'
                    ? 'border-[#CBE7E2] bg-[#EFFAF8] text-[#0C7568]'
                    : customerFeedback.kind === 'error'
                      ? 'border-[#F2C7C1] bg-[#FDF2F0] text-[#C93B2B]'
                      : 'border-[#DCE6EA] bg-[#F6FAFB] text-[#16232E]'
                }`}
              >
                {customerFeedback.kind === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : customerFeedback.kind === 'error' ? (
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F8C7D]" aria-hidden="true" />
                )}
                <span>{customerFeedback.text}</span>
              </div>
            )}

            {!isCustomerCollapsed && (
              <>
                <div className="relative mt-3">
                  <input
                    id="bbgn-customer-search"
                    type="text"
                    role="combobox"
                    aria-label="Chọn từ danh sách khách hàng"
                    aria-expanded={customerDropdownOpen}
                    aria-controls="bbgn-customer-options"
                    autoComplete="off"
                    placeholder="Gõ MST hoặc tên công ty để chọn nhanh từ danh sách khách hàng…"
                    value={customerQuery}
                    onFocus={() => {
                      setCustomerDropdownOpen(true);
                      onEnsureHistoryLookupSynced?.();
                    }}
                    onBlur={() => window.setTimeout(() => setCustomerDropdownOpen(false), 150)}
                    onChange={(e) => {
                      setCustomerQuery(e.target.value);
                      setCustomerDropdownOpen(true);
                    }}
                    className="h-11 w-full rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                  />

                  {customerDropdownOpen && (
                    <ul
                      id="bbgn-customer-options"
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
                                selectCustomer(c);
                              }}
                              className="w-full px-3.5 py-2.5 text-left transition-colors hover:bg-[#EFF5F7]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="line-clamp-1 text-sm font-medium text-[#16232E]">
                                  {c.companyName}
                                </span>
                                <span className="shrink-0 font-mono text-xs font-semibold text-[#0F8C7D] tabular-nums">
                                  {c.taxCode}
                                </span>
                              </div>
                              <div className="mt-0.5 line-clamp-1 text-xs text-[#556877]">
                                {c.address || 'Chưa có địa chỉ'}
                              </div>
                            </button>
                          </li>
                        ))
                      ) : (
                        <li className="px-3.5 py-3 text-xs text-[#556877]">
                          Chưa có khách hàng phù hợp trong danh sách. Bạn có thể nhập thủ công bên dưới.
                        </li>
                      )}
                    </ul>
                  )}
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="bbgn-buyer-name" className="block text-xs font-medium text-[#556877]">
                      BÊN B (Bên nhận hàng)
                    </label>
                    <input
                      id="bbgn-buyer-name"
                      type="text"
                      placeholder="Tên công ty / khách hàng"
                      value={draft.customerName}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        onUpdateDraft((prev) => {
                          const nextLocation =
                            prev.deliveryType === 'kho_mua'
                              ? buildBuyerWarehouseText(nextName, prev.customerAddress)
                              : prev.deliveryLocation;
                          if (isManualCode) {
                            return { ...prev, customerName: nextName, deliveryLocation: nextLocation };
                          }
                          const seq = getNextBbgnSeq(prev.bbgnDate, nextName, prev.customerTaxCode);
                          return {
                            ...prev,
                            customerName: nextName,
                            deliveryLocation: nextLocation,
                            bbgnNumber: buildQuotationCode(
                              nextName,
                              prev.bbgnDate,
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
                    <label htmlFor="bbgn-buyer-mst" className="block text-xs font-medium text-[#556877]">
                      Mã số thuế
                    </label>
                    <input
                      id="bbgn-buyer-mst"
                      type="text"
                      placeholder="Mã số thuế"
                      value={draft.customerTaxCode}
                      onChange={(e) => {
                        const nextTaxCode = e.target.value;
                        onUpdateDraft((prev) => {
                          if (isManualCode) return { ...prev, customerTaxCode: nextTaxCode };
                          const seq = getNextBbgnSeq(prev.bbgnDate, prev.customerName, nextTaxCode);
                          return {
                            ...prev,
                            customerTaxCode: nextTaxCode,
                            bbgnNumber: buildQuotationCode(
                              prev.customerName,
                              prev.bbgnDate,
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
                    <label htmlFor="bbgn-buyer-contact" className="block text-xs font-medium text-[#556877]">
                      Đại diện (Liên hệ)
                    </label>
                    <input
                      id="bbgn-buyer-contact"
                      type="text"
                      placeholder="Tên người nhận hàng"
                      value={draft.customerContact}
                      onChange={(e) =>
                        onUpdateDraft((prev) => ({ ...prev, customerContact: e.target.value }))
                      }
                      className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="bbgn-buyer-address" className="block text-xs font-medium text-[#556877]">
                      Địa chỉ
                    </label>
                    <input
                      id="bbgn-buyer-address"
                      type="text"
                      placeholder="Địa chỉ công ty Bên nhận hàng"
                      value={draft.customerAddress}
                      onChange={(e) => {
                        const nextAddress = e.target.value;
                        onUpdateDraft((prev) => ({
                          ...prev,
                          customerAddress: nextAddress,
                          deliveryLocation:
                            prev.deliveryType === 'kho_mua'
                              ? buildBuyerWarehouseText(prev.customerName, nextAddress)
                              : prev.deliveryLocation,
                        }));
                      }}
                      className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="bbgn-buyer-phone" className="block text-xs font-medium text-[#556877]">
                      SĐT
                    </label>
                    <input
                      id="bbgn-buyer-phone"
                      type="text"
                      placeholder="Số điện thoại Bên nhận hàng"
                      value={draft.customerPhone}
                      onChange={(e) => {
                        const nextPhone = e.target.value;
                        onUpdateDraft((prev) => {
                          if (isManualCode) return { ...prev, customerPhone: nextPhone };
                          const seq = getNextBbgnSeq(
                            prev.bbgnDate,
                            prev.customerName,
                            prev.customerTaxCode
                          );
                          return {
                            ...prev,
                            customerPhone: nextPhone,
                            bbgnNumber: buildQuotationCode(
                              prev.customerName,
                              prev.bbgnDate,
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
                    <label htmlFor="bbgn-buyer-email" className="block text-xs font-medium text-[#556877]">
                      Email
                    </label>
                    <input
                      id="bbgn-buyer-email"
                      type="email"
                      placeholder="Email khách hàng (nếu có)"
                      value={draft.customerEmail}
                      onChange={(e) =>
                        onUpdateDraft((prev) => ({ ...prev, customerEmail: e.target.value }))
                      }
                      className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                    />
                  </div>
                </div>
              </>
            )}
          </section>

          {/* Section 02: Items & Delivery Location */}
          <section className="space-y-5" aria-labelledby="bbgn-items-heading">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-xs font-semibold tracking-wide text-[#556877]">
                  02. Sản phẩm &amp; điều khoản
                </p>
                <h2 id="bbgn-items-heading" className="mt-1 text-lg font-semibold text-[#16232E]">
                  Chi tiết hạng mục giao nhận
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0">
                  <input
                    type="checkbox"
                    checked={draft.hideUnitPrice}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      onUpdateDraft((prev) => ({
                        ...prev,
                        hideUnitPrice: checked,
                        hidePricePaymentStatus: prev.hidePricePaymentStatus ?? 'blank',
                      }));
                    }}
                    className="h-3.5 w-3.5 accent-[#0F8C7D]"
                  />
                  {draft.hideUnitPrice && (
                    <EyeOff className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                  )}
                  <span>Ẩn đơn giá</span>
                </label>

                {draft.hideUnitPrice && (
                  <select
                    aria-label="Hiển thị tại mục Tổng thanh toán khi ẩn đơn giá"
                    value={draft.hidePricePaymentStatus ?? 'blank'}
                    onChange={(e) =>
                      onUpdateDraft((prev) => ({
                        ...prev,
                        hidePricePaymentStatus: e.target.value as 'blank' | 'paid' | 'debt',
                      }))
                    }
                    className="h-9 rounded-lg border border-[#0F8C7D]/40 bg-white px-2.5 text-xs font-medium text-[#16232E] focus:border-[#0F8C7D] focus:outline-none shrink-0"
                  >
                    <option value="blank">Bỏ trống</option>
                    <option value="paid">Đã thanh toán</option>
                    <option value="debt">Công nợ</option>
                  </select>
                )}

                <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.hideSpecs)}
                    onChange={(e) =>
                      onUpdateDraft((prev) => ({ ...prev, hideSpecs: e.target.checked }))
                    }
                    className="h-3.5 w-3.5 accent-[#0F8C7D]"
                  />
                  {draft.hideSpecs && (
                    <EyeOff className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                  )}
                  <span>Ẩn Quy cách</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setIsManualCode(false);
                    onNewBbgnNumber();
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[#556877]" aria-hidden="true" />
                  <span>Số BBGN mới</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsProductNameConfigOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
                >
                  <Settings2 className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                  <span>Thiết lập tên sản phẩm</span>
                </button>
              </div>
            </div>

            {/* Số BBGN & Ngày (NO Hiệu lực!) */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="bbgn-number" className="block text-xs font-medium text-[#556877]">
                  Số BBGN (Tên khách_3 số cuối MST/SĐT - YYMMDD - STT)
                </label>
                <input
                  id="bbgn-number"
                  type="text"
                  value={draft.bbgnNumber}
                  onChange={(e) => {
                    setIsManualCode(true);
                    onUpdateDraft((prev) => ({ ...prev, bbgnNumber: e.target.value }));
                  }}
                  className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="bbgn-date" className="block text-xs font-medium text-[#556877]">
                  Ngày giao hàng
                </label>
                <input
                  id="bbgn-date"
                  type="date"
                  value={draft.bbgnDate}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    onUpdateDraft((prev) => {
                      if (isManualCode) return { ...prev, bbgnDate: nextDate };
                      const seq = getNextBbgnSeq(nextDate, prev.customerName, prev.customerTaxCode);
                      return {
                        ...prev,
                        bbgnDate: nextDate,
                        bbgnNumber: buildQuotationCode(
                          prev.customerName,
                          nextDate,
                          seq,
                          prev.customerTaxCode,
                          prev.customerPhone,
                          existingCustomer?.companyCode ?? ''
                        ),
                      };
                    });
                  }}
                  className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>
            </div>

            {/* Line items (shared material catalogs, NO NCC section) */}
            <div className="space-y-4">
              {draft.items.map((item, idx) => {
                const { vatRate, vatIncluded, lineTotal } = computeLineAmounts(item, draft.vatRate);
                const dimensionFields = getDimensionFieldsForShape(item.materialShape);
                const isItemCollapsed = Boolean(collapsedItems[item.id]);
                const autoFields = computeAutoBbgnFields(
                  item.materialShape,
                  item.materialGrade,
                  item.materialDims
                );
                const displayBbgnTitle =
                  item.bbgnTitle !== undefined ? item.bbgnTitle : autoFields.title;
                const displayBbgnSize =
                  item.bbgnSize !== undefined ? item.bbgnSize : autoFields.size;

                const rawUnitPriceInput = item.unitPriceInput ?? '';
                const isUnitPriceFormulaCheck = hasFormulaSyntax(rawUnitPriceInput);
                const unitPriceEval =
                  rawUnitPriceInput.trim() && isUnitPriceFormulaCheck
                    ? evaluatePriceFormula(rawUnitPriceInput)
                    : null;
                const isUnitPriceFormula = Boolean(unitPriceEval?.isFormula);
                const unitPriceDisplayValue = rawUnitPriceInput
                  ? rawUnitPriceInput
                  : formatDotsInteger(item.unitPrice);

                const rawQtyInput = item.quantityInput ?? '';
                const isQtyFormulaCheck = hasFormulaSyntax(rawQtyInput);
                const qtyEval =
                  rawQtyInput.trim() && isQtyFormulaCheck
                    ? evaluatePriceFormula(rawQtyInput)
                    : null;
                const isQtyFormula = Boolean(qtyEval?.isFormula);
                const qtyDisplayValue = rawQtyInput
                  ? rawQtyInput
                  : formatDotsInteger(item.quantity);

                const weightInfo =
                  dimensionFields.length > 0
                    ? computePieceWeightKg(item.materialShape, item.materialDims, item.materialDensity)
                    : { weightKg: null, unit: null };

                const hasUnitInList =
                  !item.unit ||
                  materialUnits.some(
                    (u) => u.toLocaleLowerCase('vi') === item.unit.toLocaleLowerCase('vi')
                  );
                const unitOptions = hasUnitInList ? materialUnits : [item.unit, ...materialUnits];
                const selectedUnitValue =
                  unitOptions.find(
                    (u) => u.toLocaleLowerCase('vi') === (item.unit ?? '').toLocaleLowerCase('vi')
                  ) ?? item.unit;

                const gradeOptions =
                  item.materialGrade &&
                  !materialGrades.some(
                    (g) => g.toLocaleLowerCase('vi') === item.materialGrade!.toLocaleLowerCase('vi')
                  )
                    ? [item.materialGrade, ...materialGrades]
                    : materialGrades;
                const shapeOptions =
                  item.materialShape &&
                  !materialShapes.some(
                    (s) => s.toLocaleLowerCase('vi') === item.materialShape!.toLocaleLowerCase('vi')
                  )
                    ? [item.materialShape, ...materialShapes]
                    : materialShapes;

                return (
                  <div
                    key={item.id}
                    className="overflow-hidden rounded-lg border border-[#C6D5DC] bg-white shadow-2xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE6EA] bg-[#EFF5F7] px-3.5 py-2.5">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
                        <span className="inline-flex items-center rounded-md bg-[#0F8C7D] px-2.5 py-1 text-xs font-bold tracking-wide text-white whitespace-nowrap">
                          Hạng mục #{idx + 1}
                        </span>
                        {isItemCollapsed && (
                          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#556877]">
                            <span className="font-semibold text-[#16232E]">
                              {displayBbgnTitle || '—'}
                            </span>
                            {displayBbgnSize && (
                              <span className="truncate">{displayBbgnSize}</span>
                            )}
                            <span className="font-mono tabular-nums">
                              · {formatVnd(item.quantity)} {item.unit || ''}
                            </span>
                            {!draft.hideUnitPrice && (
                              <span className="font-mono font-semibold text-[#0C7568] tabular-nums">
                                · {formatVnd(lineTotal)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedItems((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-[#CBD8DE] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#F6FAFB] whitespace-nowrap"
                        >
                          <span>{isItemCollapsed ? 'Chỉnh sửa' : 'Thu gọn'}</span>
                          {isItemCollapsed ? (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={draft.items.length <= 1}
                          onClick={() => removeItem(item.id)}
                          aria-label={`Xóa dòng ${idx + 1}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-transparent text-[#556877] transition-colors hover:bg-[#FDF2F0] hover:text-[#C93B2B] disabled:opacity-35"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {!isItemCollapsed && (
                      <div className="space-y-3 p-3.5">
                        {/* Material Shape / Grade / Dimensions / KLR */}
                        <div className="flex flex-wrap items-end gap-2.5 border-b border-[#EFF5F7] pb-3">
                          <div className="w-full sm:w-44">
                            <label className="block text-[11px] font-medium text-[#556877]">
                              Dạng vật liệu
                            </label>
                            <select
                              value={item.materialShape ?? ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === CUSTOM_OPTION_VALUE) {
                                  setCustomShapeModal({
                                    itemId: item.id,
                                    name: '',
                                    displayName: '',
                                    defaultUnit: '',
                                    weightFormula: '',
                                    fields: [],
                                    error: '',
                                  });
                                } else {
                                  const nextDims =
                                    val === item.materialShape ? (item.materialDims ?? {}) : {};
                                  const defaultUnit = getDefaultUnitForShape(val);
                                  const auto = computeAutoBbgnFields(
                                    val,
                                    item.materialGrade,
                                    nextDims
                                  );
                                  updateItem(item.id, {
                                    materialShape: val,
                                    materialDims: nextDims,
                                    ...(defaultUnit ? { unit: defaultUnit } : {}),
                                    ...(!item.nameManual ? { name: auto.name } : {}),
                                    ...(!item.bbgnTitleManual ? { bbgnTitle: auto.title } : {}),
                                    ...(!item.bbgnSizeManual ? { bbgnSize: auto.size } : {}),
                                  });
                                }
                              }}
                              className="mt-1 h-9 w-full rounded border border-[#DCE6EA] bg-white px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                            >
                              <option value="">-- Chọn Dạng vật liệu --</option>
                              {shapeOptions.map((shape) => (
                                <option key={shape} value={shape}>
                                  {shape}
                                </option>
                              ))}
                              <option value={CUSTOM_OPTION_VALUE}>Khác</option>
                            </select>
                          </div>

                          <div className="w-full sm:w-44">
                            <label className="block text-[11px] font-medium text-[#556877]">
                              Mác vật liệu
                            </label>
                            <select
                              value={item.materialGrade ?? ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === CUSTOM_OPTION_VALUE) {
                                  setCustomGradeModal({
                                    itemId: item.id,
                                    name: '',
                                    displayName: '',
                                    density: '',
                                    error: '',
                                  });
                                } else {
                                  const defaultDensity = getDefaultDensityForGrade(val);
                                  const auto = computeAutoBbgnFields(
                                    item.materialShape,
                                    val,
                                    item.materialDims
                                  );
                                  updateItem(item.id, {
                                    materialGrade: val,
                                    ...(defaultDensity !== null
                                      ? { materialDensity: String(defaultDensity) }
                                      : val === ''
                                        ? { materialDensity: '' }
                                        : {}),
                                    ...(!item.nameManual ? { name: auto.name } : {}),
                                    ...(!item.bbgnTitleManual ? { bbgnTitle: auto.title } : {}),
                                    ...(!item.bbgnSizeManual ? { bbgnSize: auto.size } : {}),
                                  });
                                }
                              }}
                              className="mt-1 h-9 w-full rounded border border-[#DCE6EA] bg-white px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                            >
                              <option value="">-- Chọn Mác vật liệu --</option>
                              {gradeOptions.map((grade) => (
                                <option key={grade} value={grade}>
                                  {grade}
                                </option>
                              ))}
                              <option value={CUSTOM_OPTION_VALUE}>Khác</option>
                            </select>
                          </div>

                          {dimensionFields.map((field) => (
                            <div key={field.key} className="min-w-28 flex-1 sm:max-w-44">
                              <label
                                title={field.title}
                                className="block truncate text-[11px] font-medium text-[#556877]"
                              >
                                <span className="font-semibold text-[#16232E]">{field.label}</span>
                                {field.title && field.title !== field.label && (
                                  <span> · {field.title}</span>
                                )}
                              </label>
                              <input
                                type="text"
                                placeholder={field.title}
                                value={item.materialDims?.[field.key] ?? ''}
                                onChange={(e) =>
                                  updateItemDimension(item.id, field.key, e.target.value)
                                }
                                className="mt-1 h-9 w-full rounded border border-[#DCE6EA] bg-[#F6FAFB] px-2.5 font-mono text-sm text-[#16232E] placeholder:font-sans placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                              />
                            </div>
                          ))}

                          {dimensionFields.length > 0 && (
                            <>
                              <div className="w-28 shrink-0">
                                <label className="block truncate text-[11px] font-medium text-[#556877]">
                                  KLR (g/cm³)
                                </label>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="VD: 7.93"
                                  value={item.materialDensity ?? ''}
                                  onChange={(e) =>
                                    updateItem(item.id, { materialDensity: e.target.value })
                                  }
                                  onBlur={(e) => {
                                    const grade = (item.materialGrade ?? '').trim();
                                    const val = e.target.value.trim();
                                    if (grade && val) handleUpdateGradeDensity(grade, val);
                                  }}
                                  className="mt-1 h-9 w-full rounded border border-[#DCE6EA] bg-[#F6FAFB] px-2.5 font-mono text-sm text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                                />
                              </div>

                              {weightInfo.weightKg !== null &&
                                (() => {
                                  const unitLabel = (item.unit ?? '').trim();
                                  const isUnitKg = unitLabel.toLocaleLowerCase('vi') === 'kg';
                                  const hasQty =
                                    Number.isFinite(item.quantity) && item.quantity > 0;
                                  const totalWeightKg =
                                    !isUnitKg && hasQty
                                      ? weightInfo.weightKg * item.quantity
                                      : null;
                                  const formatKg = (val: number) =>
                                    val.toLocaleString('vi-VN', { maximumFractionDigits: 3 });

                                  return (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <div className="flex h-9 shrink-0 items-center rounded border border-[#CBE7E2] bg-[#EFFAF8] px-2.5 font-mono text-xs font-semibold text-[#0F8C7D] tabular-nums whitespace-nowrap">
                                        {weightInfo.unit === 'kg/m' ? 'KL / 1m: ' : 'KL / 1 PCS: '}
                                        {formatKg(weightInfo.weightKg)} kg
                                      </div>
                                      {totalWeightKg !== null && (
                                        <div
                                          title="Tổng khối lượng tương ứng theo số lượng hạng mục"
                                          className="flex h-9 shrink-0 items-center rounded border border-[#CBE7E2] bg-white px-2.5 font-mono text-xs font-semibold text-[#0C7568] tabular-nums whitespace-nowrap"
                                        >
                                          {formatKg(totalWeightKg)} kg / {formatKg(item.quantity)}
                                          {unitLabel ? ` ${unitLabel}` : ''}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}
                            </>
                          )}
                        </div>

                        {/* Row 2: Split Tên hàng hóa & Quy cách kích thước */}
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <div>
                            <label className="block text-[11px] font-medium text-[#556877]">
                              Tên hàng hóa (Dạng vật liệu + Mác vật liệu)
                            </label>
                            <input
                              type="text"
                              placeholder={autoFields.title || 'Tự lấy từ Thiết lập tên sản phẩm'}
                              value={displayBbgnTitle}
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                if (!nextVal) {
                                  updateItem(item.id, { bbgnTitle: '', bbgnTitleManual: false });
                                } else {
                                  updateItem(item.id, {
                                    bbgnTitle: nextVal,
                                    bbgnTitleManual: true,
                                  });
                                }
                              }}
                              onBlur={() => {
                                if (!displayBbgnTitle.trim() && autoFields.title) {
                                  updateItem(item.id, {
                                    bbgnTitle: autoFields.title,
                                    bbgnTitleManual: false,
                                  });
                                }
                              }}
                              className="mt-1 h-9 w-full rounded border border-[#DCE6EA] px-2.5 text-sm font-medium text-[#16232E] placeholder:font-normal placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-[#556877]">
                              Quy cách kích thước (kết thúc bằng mm)
                            </label>
                            <input
                              type="text"
                              placeholder={autoFields.size || 'Tự lấy từ Size theo dạng'}
                              value={displayBbgnSize}
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                if (!nextVal) {
                                  updateItem(item.id, { bbgnSize: '', bbgnSizeManual: false });
                                } else {
                                  updateItem(item.id, {
                                    bbgnSize: nextVal,
                                    bbgnSizeManual: true,
                                  });
                                }
                              }}
                              onBlur={() => {
                                if (!displayBbgnSize.trim() && autoFields.size) {
                                  updateItem(item.id, {
                                    bbgnSize: autoFields.size,
                                    bbgnSizeManual: false,
                                  });
                                }
                              }}
                              className="mt-1 h-9 w-full rounded border border-[#DCE6EA] px-2.5 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                            />
                          </div>
                        </div>

                        {/* Row 3: SL + ĐVT + Đơn giá + VAT + Ghi chú */}
                        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[124px_84px_156px_200px_minmax(140px,1fr)]">

                          <div>
                            <label className="block text-[11px] font-medium text-[#556877]">
                              SL (số hoặc hàm)
                            </label>
                            <FormulaInput
                              placeholder="0 hoặc =10*2"
                              value={qtyDisplayValue}
                              onClear={() =>
                                updateItem(item.id, { quantityInput: '', quantity: 0 })
                              }
                              onChangeValue={(next, isFormula) => {
                                if (isFormula) {
                                  const evalRes = evaluatePriceFormula(next);
                                  updateItem(item.id, {
                                    quantityInput: next,
                                    quantity:
                                      evalRes.value !== null
                                        ? Math.max(0, Math.round(evalRes.value * 100) / 100)
                                        : item.quantity,
                                  });
                                } else {
                                  const parsed = parseDecimalInput(next);
                                  updateItem(item.id, {
                                    quantityInput: next,
                                    quantity: Math.max(0, parsed),
                                  });
                                }
                              }}
                              className={`mt-1 h-9 w-full rounded border px-2 text-right font-mono text-sm text-[#16232E] tabular-nums focus:outline-none ${
                                qtyEval?.error
                                  ? 'border-[#C93B2B] bg-[#FDF2F0]'
                                  : 'border-[#DCE6EA] focus:border-[#0F8C7D]'
                              }`}
                            />
                            {qtyEval?.error ? (
                              <p className="mt-1 text-[11px] text-[#C93B2B]">{qtyEval.error}</p>
                            ) : qtyEval && isQtyFormula && qtyEval.value !== null ? (
                              <p className="mt-1 text-right font-mono text-[11px] text-[#0F8C7D] tabular-nums">
                                = {formatVnd(qtyEval.value)}
                              </p>
                            ) : null}
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-[#556877]">
                              ĐVT
                            </label>
                            <select
                              value={selectedUnitValue}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === CUSTOM_OPTION_VALUE) {
                                  setCustomUnitModal({ itemId: item.id, name: '', error: '' });
                                } else {
                                  updateItem(item.id, { unit: val });
                                }
                              }}
                              className="mt-1 h-9 w-full rounded border border-[#DCE6EA] bg-white px-2 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                            >
                              <option value="">-- ĐVT --</option>
                              {unitOptions.map((unit) => (
                                <option key={unit} value={unit}>
                                  {unit}
                                </option>
                              ))}
                              <option value={CUSTOM_OPTION_VALUE}>Khác</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-[#556877]">
                              Đơn giá (số hoặc hàm)
                            </label>
                            <FormulaInput
                              placeholder="0 hoặc =100*5"
                              value={unitPriceDisplayValue}
                              onClear={() =>
                                updateItem(item.id, { unitPriceInput: '', unitPrice: 0 })
                              }
                              onChangeValue={(next, isFormula) => {
                                if (isFormula) {
                                  const evalRes = evaluatePriceFormula(next);
                                  updateItem(item.id, {
                                    unitPriceInput: next,
                                    unitPrice:
                                      evalRes.value !== null
                                        ? Math.round(evalRes.value * 100) / 100
                                        : item.unitPrice,
                                  });
                                } else {
                                  const parsed = parseDecimalInput(next);
                                  updateItem(item.id, {
                                    unitPriceInput: next,
                                    unitPrice: Math.max(0, parsed),
                                  });
                                }
                              }}
                              className={`mt-1 h-9 w-full rounded border px-2 text-right font-mono text-sm text-[#16232E] tabular-nums focus:outline-none ${
                                unitPriceEval?.error
                                  ? 'border-[#C93B2B] bg-[#FDF2F0]'
                                  : 'border-[#DCE6EA] focus:border-[#0F8C7D]'
                              }`}
                            />
                            {unitPriceEval?.error ? (
                              <p className="mt-1 text-[11px] text-[#C93B2B]">
                                {unitPriceEval.error}
                              </p>
                            ) : unitPriceEval && isUnitPriceFormula && unitPriceEval.value !== null ? (
                              <p className="mt-1 text-right font-mono text-[11px] text-[#0F8C7D] tabular-nums">
                                = {formatVnd(unitPriceEval.value)}
                              </p>
                            ) : null}
                          </div>

                          <div>
                            <span className="block text-[11px] font-medium text-[#556877]">
                              Thuế (0% - 8% - 10%)
                            </span>
                            <div className="mt-1 flex items-center gap-1.5">
                              <div className="grid h-9 flex-1 grid-cols-3 gap-0.5 rounded-md bg-[#EFF5F7] p-0.5">
                                {([0, 8, 10] as const).map((rate) => (
                                  <button
                                    key={rate}
                                    type="button"
                                    onClick={() => updateItem(item.id, { vatRate: rate })}
                                    className={`rounded text-xs font-medium transition-colors whitespace-nowrap ${
                                      vatRate === rate
                                        ? 'bg-white text-[#16232E] shadow-xs'
                                        : 'text-[#556877] hover:text-[#16232E]'
                                    }`}
                                  >
                                    {rate}%
                                  </button>
                                ))}
                              </div>
                              <label className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md border border-[#DCE6EA] bg-[#F6FAFB] px-1.5 text-[11px] font-medium text-[#16232E] whitespace-nowrap shrink-0">
                                <input
                                  type="checkbox"
                                  checked={vatIncluded}
                                  onChange={(e) =>
                                    updateItem(item.id, { vatIncluded: e.target.checked })
                                  }
                                  className="h-3.5 w-3.5 accent-[#0F8C7D]"
                                />
                                <span>Đã gồm</span>
                              </label>
                            </div>
                          </div>

                          <div className="sm:col-span-2 lg:col-span-1">
                            <label className="block text-[11px] font-medium text-[#556877]">
                              Ghi chú
                            </label>
                            <input
                              type="text"
                              placeholder="Ghi chú in trên BBGN"
                              value={item.itemNote ?? ''}
                              onChange={(e) => updateItem(item.id, { itemNote: e.target.value })}
                              className="mt-1 h-9 w-full rounded border border-[#DCE6EA] bg-white px-2.5 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={addItem}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-dashed border-[#0F8C7D]/55 bg-[#EBF7F5]/60 px-4 text-sm font-medium text-[#0C7568] transition-colors hover:bg-[#DCF1ED]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Thêm sản phẩm</span>
              </button>
            </div>

            {/* Section 2: Delivery location with 5 exclusive checkboxes + Liên hệ */}
            <div className="rounded-xl border border-[#DCE6EA] bg-white p-4 space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-[#16232E]">Địa điểm giao hàng</h3>
                <p className="mt-0.5 text-xs text-[#556877]">
                  Chỉ được tick chọn 1 trong 5 tùy chọn (hoặc không chọn để dùng mặc định{' '}
                  <span className="font-semibold text-[#16232E]">{DEFAULT_BBGN_LOCATION}</span>).
                  Có thể chỉnh sửa thủ công và xuống dòng trực tiếp.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {DELIVERY_OPTIONS.map((opt) => {
                  const checked = draft.deliveryType === opt.type;
                  return (
                    <label
                      key={opt.type}
                      className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                        checked
                          ? 'border-[#0F8C7D] bg-[#EBF7F5] text-[#0C7568]'
                          : 'border-[#DCE6EA] bg-[#F6FAFB] text-[#16232E] hover:bg-[#EFF5F7]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleDeliveryType(opt.type)}
                        className="h-3.5 w-3.5 accent-[#0F8C7D]"
                      />
                      <span>{opt.label}</span>
                    </label>
                  );
                })}
              </div>

              <div>
                <label
                  htmlFor="bbgn-delivery-location"
                  className="block text-xs font-medium text-[#556877]"
                >
                  Nội dung địa điểm giao hàng
                </label>
                <textarea
                  id="bbgn-delivery-location"
                  rows={3}
                  value={draft.deliveryLocation}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      deliveryLocation: e.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-md border border-[#DCE6EA] bg-white px-3 py-2 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="bbgn-delivery-contact"
                  className="block text-xs font-medium text-[#556877]"
                >
                  Liên hệ:
                </label>
                <input
                  id="bbgn-delivery-contact"
                  type="text"
                  placeholder="Tên & số điện thoại người liên hệ giao nhận…"
                  value={draft.deliveryContact}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({ ...prev, deliveryContact: e.target.value }))
                  }
                  className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Live A4 Portrait Preview */}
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
              {(() => {
                const isStampActive =
                  draft.showStamp !== undefined ? draft.showStamp : Boolean(seller.bbgnShowStamp);
                return (
                  <button
                    type="button"
                    onClick={() => {
                      const checked = !isStampActive;
                      onUpdateDraft((prev) => ({
                        ...prev,
                        showStamp: checked,
                        signerTitle:
                          prev.signerTitle !== undefined
                            ? prev.signerTitle
                            : seller.signerTitle || '',
                        signerName:
                          prev.signerName !== undefined
                            ? prev.signerName
                            : seller.signerName || '',
                        signerTopGap:
                          prev.signerTopGap !== undefined
                            ? prev.signerTopGap
                            : (seller.signerTopGap ?? 48),
                      }));
                      onUpdateSeller({ ...seller, bbgnShowStamp: checked });
                    }}
                    className={`inline-flex h-6 items-center gap-1 rounded border px-2 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isStampActive
                        ? 'border-[#CC0000] bg-[#FDF2F0] text-[#CC0000]'
                        : 'border-[#DCE6EA] bg-white text-[#334857] hover:bg-[#EFF5F7]'
                    }`}
                  >
                    <Stamp className="h-3 w-3" aria-hidden="true" />
                    <span>{isStampActive ? 'Đang đóng mộc công ty' : 'Đóng mộc công ty'}</span>
                  </button>
                );
              })()}
            </div>

            {!draft.hideUnitPrice && (
              <span className="font-mono font-semibold text-[#16232E] tabular-nums">
                Tổng cộng: {formatVnd(totals.grandTotal)} đ
              </span>
            )}
          </div>

          <div
            ref={previewViewportRef}
            className={
              isScaledDown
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
                isScaledDown
                  ? 'preview-scale-canvas relative'
                  : 'relative mx-auto flex w-full flex-row items-stretch justify-center'
              }
            >
              <BbgnPreview
                printSheetRef={printSheetRef}
                draft={draft}
                seller={seller}
                totals={totals}
                pageBreakPositions={pageBreakPositions}
                defaultPageHeightPx={defaultPageHeightPx}
                sheetHeightPx={sheetMetrics.height}
                previewScale={fitScale}
                onDragPageBreak={handleDragPageBreak}
              />
            </div>
          </div>
        </div>
      </div>

      <BbgnDefaultsModal
        open={isDefaultsModalOpen}
        defaults={bbgnDefaults}
        onSave={onSaveBbgnDefaults}
        onClose={() => setIsDefaultsModalOpen(false)}
      />

      <BbgnHistoryModal
        open={isHistoryModalOpen}
        draft={draft}
        seller={seller}
        customers={customers}
        quotationDefaults={quotationDefaults}
        savedBbgns={savedBbgns}
        archivedQuotes={archivedQuotes}
        quotationHistory={quotationHistory}
        hasLinkedQuoteSheet={hasLinkedQuoteSheet}
        isSyncingQuotes={isSyncingQuotes}
        isSavingBbgn={isSavingBbgn}
        {...(storeSummaryText !== undefined ? { storeSummaryText } : {})}
        onRefreshQuotes={onRefreshQuotes}
        {...(onOpenSyncSettings ? { onOpenSyncSettings } : {})}
        onSaveCurrentBbgn={onSaveCurrentBbgn}
        onOpenSavedBbgn={async (record, mode) => {
          setIsManualCode(mode === 'reopen');
          await onOpenSavedBbgn(record, mode);
        }}
        onDeleteSavedBbgn={onDeleteSavedBbgn}
        onDeleteBbgnBatch={onDeleteBbgnBatch}
        onCreateFromArchivedQuote={(archived, sourceQuoteKey, existingBatches) => {
          setIsManualCode(false);
          onCreateFromArchivedQuote(archived, sourceQuoteKey, existingBatches);
        }}
        onCreateFromHistoryGroup={(group, sourceQuoteKey, existingBatches) => {
          setIsManualCode(false);
          onCreateFromHistoryGroup(group, sourceQuoteKey, existingBatches);
        }}
        onToggleQuoteBbgnCompleted={onToggleQuoteBbgnCompleted}
        onEnsureArchivedLoaded={onEnsureArchivedLoaded}
        {...(onHydrateSavedBbgn ? { onHydrateSavedBbgn } : {})}
        {...(onCreateQuoteFromBbgn ? { onCreateQuoteFromBbgn } : {})}
        savedHdns={savedHdns}
        {...(onOpenLinkedHdn ? { onOpenLinkedHdn } : {})}
        {...(onCreateHdnFromArchived ? { onCreateHdnFromArchived } : {})}
        {...(onCreateHdnFromHistoryGroup ? { onCreateHdnFromHistoryGroup } : {})}
        {...(onCreateHdnFromBbgn ? { onCreateHdnFromBbgn } : {})}
        {...(onDeleteSavedHdn ? { onDeleteSavedHdn } : {})}
        {...(onToggleQuoteHdnCompleted ? { onToggleQuoteHdnCompleted } : {})}
        onClose={() => setIsHistoryModalOpen(false)}
      />

      <BbgnCustomerQuotesModal
        open={Boolean(pendingSuggestCustomer)}
        customer={pendingSuggestCustomer}
        pendingQuotes={pendingSuggestQuotes}
        seller={seller}
        customers={customers}
        quotationDefaults={quotationDefaults}
        onSelectQuote={async (entry, existingBatches) => {
          setIsManualCode(false);
          if (entry.kind === 'archived') {
            const loaded = entry.archived.draft
              ? entry.archived
              : await onEnsureArchivedLoaded(entry.archived);
            if (loaded) {
              onCreateFromArchivedQuote(loaded, entry.sourceQuoteKey, existingBatches);
            }
          } else {
            onCreateFromHistoryGroup(entry.group, entry.sourceQuoteKey, existingBatches);
          }
        }}
        onOpenBatch={async (record, mode) => {
          setIsManualCode(mode === 'reopen');
          await onOpenSavedBbgn(record, mode);
        }}
        onDeleteBbgnBatch={onDeleteBbgnBatch}
        onToggleQuoteBbgnCompleted={onToggleQuoteBbgnCompleted}
        onStartEmptyBbgn={(customer) => {
          setIsManualCode(false);
          setCustomerFeedback(null);
          onStartEmptyBbgnForCustomer(customer);
        }}
        onEnsureArchivedLoaded={onEnsureArchivedLoaded}
        onClose={() => {
          setPendingSuggestCustomer(null);
          setPendingSuggestQuotes([]);
        }}
      />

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
