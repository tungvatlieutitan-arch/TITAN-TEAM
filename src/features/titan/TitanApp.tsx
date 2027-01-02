import type { User } from 'firebase/auth';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { BbgnTab } from './components/BbgnTab';
import { CompanyCodeModal } from './components/CompanyCodeModal';
import { ConfirmModal } from './components/ConfirmModal';
import { CustomerFolderModal } from './components/CustomerFolderModal';
import { DnttTab, DEFAULT_DNTT_ACTION_TEXT } from './components/dntt/DnttTab';
import { ExportedFilePreviewModal } from './components/ExportedFilePreviewModal';
import { HdnTab } from './components/hdn/HdnTab';
import { QuotationTab } from './components/QuotationTab';
import { SettingsTab } from './components/SettingsTab';
import { TaxLookupTab, type SaveCustomerResult } from './components/TaxLookupTab';
import { TopBar, type ActiveTab } from './components/TopBar';
import {
  computeLineAmounts,
  computeSupplierAmounts,
  convertImageDataUrlToWebp,
  groupQuotationHistory,
  parseCustomerContactAndPhone,
  parseVatLabel,
  parseViDateToIso,
  type GroupedQuotationHistory,
} from './components/quotation/quotationHelpers';
import type {
  QueuedQuoteSaveStatus,
  SaveQueuedQuoteResult,
} from './components/quotation/QuotationQueueBar';
import {
  clearCachedAccessToken,
  getAccessTokenExpiresAt,
  googleSignIn,
  initAuth,
  isAccessTokenExpired,
  isAccessTokenExpiringSoon,
  logoutGoogle,
} from './services/googleAuth';
import {
  clearExportDirectory,
  createCustomerSubfolder,
  ensureDirectoryWritePermission,
  getCustomerSubfolderIfExists,
  getStoredExportDirHandle,
  isAbsoluteOsPath,
  pickExportDirectory,
  splitRelativeFolderSegments,
  triggerBrowserDownload,
  writeBlobToDirectory,
} from './services/saveFolder';
import {
  appendCustomerToSheet,
  appendQuotationHistoryToSheet,
  buildArchivedHdnId,
  buildArchivedQuoteId,
  buildStandaloneBbgnId,
  clearHdnFromQuoteStoreSheet,
  COMPACT_ITEMS_HEADERS,
  compareUnifiedTabTitles,
  createCustomerSpreadsheet,
  createSheetTabWithHeaders,
  createSystemConfigSpreadsheet,
  deleteBbgnBatchFromStoreSheet,
  deleteCustomerRowFromSheet,
  deleteHdnFromStoreSheet,
  deleteStandaloneHdnFromQuoteStoreSheet,
  deleteStoreRowFromSheet,
  fetchAllQuoteDraftsFromStoreSheet,
  fetchArchivedHdnsFromSheet,
  fetchArchivedQuoteDraftFromSheet,
  fetchArchivedQuoteDraftsBatchFromSheet,
  fetchArchivedQuoteIndexFromSheet,
  type HydratedStoreQuoteDraft,
  fetchCustomersFromSheet,
  fetchQuotationHistoryFromSheet,
  fetchSystemConfigFromSheet,
  getSpreadsheetMetadata,
  HISTORY_STORE_HEADERS,
  invalidateSpreadsheetMetadataCache,
  isDsDonHangTab,
  isDsHangMucTab,
  bumpSyncVersionInSheet,
  releaseActiveDocLock,
  saveSystemConfigToSheet,
  setCustomerFirstBbgnDateIfEmpty,
  setQuoteBbgnCompletionInStoreSheet,
  setQuoteHdnCompletionInStoreSheet,
  SheetsAuthError,
  SheetConflictError,
  sortUnifiedTabsInSpreadsheet,
  syncLocksAndVersionsFromSheet,
  syncAllQuotesToCompactItemsSheet,
  type SyncVersionSection,
  type SyncVersions,
  updateCustomerRowInSheet,
  upsertArchivedQuoteToSheet,
  upsertBbgnToStoreSheet,
  upsertHdnPointerToQuoteStoreSheet,
  upsertHdnToQuoteStoreSheet,
  upsertStandaloneHdnToQuoteStoreSheet,
  type ActiveDocLock,
  type SheetMetadata,
} from './services/googleSheets';
import {
  clearLegacyQuotationHistoryStorage,
  decodeBbgnDeliveryInfo,
  DEFAULT_BBGN_DEFAULTS,
  DEFAULT_BBGN_LOCATION,
  DEFAULT_HDN_DEFAULTS,
  DEFAULT_QUOTATION_DEFAULTS,
  DEFAULT_SELLER_PROFILE,
  extractSequenceFromQuoteCode,
  getDailyCompanyQuoteSequence,
  loadActiveBbgnDraft,
  loadActiveHdnDraft,
  loadActiveQuoteDraft,
  loadArchivedBbgnsFromIdb,
  loadArchivedBbgnsFromStorage,
  loadArchivedHdnsFromIdb,
  loadArchivedHdnsFromStorage,
  loadArchivedQuotesFromIdb,
  loadArchivedQuotesFromStorage,
  loadBbgnDefaults,
  loadBbgnQueueFromIdb,
  loadBbgnQueueFromStorage,
  loadGoogleSheetTab,
  loadGoogleSheetUrl,
  loadHdnDefaults,
  loadHdnQueueFromIdb,
  loadHdnQueueFromStorage,
  loadHistoryLookupSheetUrl,
  loadHistoryLookupTab,
  loadHistoryStoreSheetUrl,
  loadHistoryStoreTab,
  loadPdfExportPrefs,
  loadQuotationDefaults,
  loadQuotationLookupSheetUrl,
  loadQuotationLookupTab,
  loadQuotationQueueFromIdb,
  loadQuotationQueueFromStorage,
  loadQuotationSheetTab,
  loadQuotationSheetUrl,
  loadCustomersFromIdb,
  loadSavedCustomers,
  loadSellerImagesFromIdb,
  loadSellerProfile,
  loadSystemConfigSheetUrl,
  loadUnifiedDataSheetUrl,
  MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET,
  MAX_LOCAL_ARCHIVED_BBGNS,
  MAX_LOCAL_ARCHIVED_HDNS,
  MAX_LOCAL_ARCHIVED_QUOTES,
  mergeDailyQuoteSeqMap,
  readDailySeqMap,
  recordUsedCompanyQuoteSequence,
  saveActiveBbgnDraft,
  saveActiveHdnDraft,
  saveActiveQuoteDraft,
  saveArchivedBbgnsToStorage,
  saveArchivedHdnsToStorage,
  saveArchivedQuotesToStorage,
  saveBbgnDefaults,
  saveBbgnQueueToStorage,
  saveCustomersToStorage,
  saveGoogleSheetTab,
  saveGoogleSheetUrl,
  saveHdnDefaults,
  saveHdnQueueToStorage,
  saveHistoryLookupSheetUrl,
  saveHistoryLookupTab,
  saveHistoryStoreSheetUrl,
  saveHistoryStoreTab,
  savePdfExportPrefs,
  saveQuotationDefaults,
  saveQuotationLookupSheetUrl,
  saveQuotationLookupTab,
  saveQuotationQueueToStorage,
  saveQuotationSheetTab,
  saveQuotationSheetUrl,
  saveSellerProfile,
  saveSystemConfigSheetUrl,
  saveUnifiedDataSheetUrl,
  setCompanyQuoteNextSequence,
  STORAGE_QUOTA_EVENT,
  type StorageQuotaWarningDetail,
} from './services/taxLookup';
import type {
  ArchivedBbgn,
  ArchivedHdn,
  ArchivedQuotation,
  BbgnDefaults,
  BbgnDraft,
  DnttDraft,
  HdnDefaults,
  HdnDraft,
  HdnSourceQuoteLink,
  QueuedBbgn,
  QueuedHdn,
  QueuedQuotation,
  QuotationDefaults,
  QuotationDraft,
  QuotationHistoryRecord,
  QuotationItem,
  SavedCustomer,
  SellerProfile,
} from './types/business';
import {
  areBbgnsEquivalent,
  areHdnsEquivalent,
  areQuotesEquivalent,
} from './utils/draftComparison';
import {
  computeHdnDocumentTotals,
  getNextHdnGroupStart,
  initializeHdnItemLinks,
  reconcileHdnAfterSourceRemoval,
} from './utils/hdnGrouping';
import {
  computeHdnDraftGrandTotal,
  getHdnIdentityKey,
  isHdnAmountFullyMatched,
} from './utils/hdnStatus';
import {
  buildAutoProductNameParts,
  formatDimensionsSummary,
  getDefaultDensityForGrade,
  getFullCatalogSnapshot,
  mergeCustomCatalogSnapshot,
  parseDecimalInput,
} from './utils/materialCatalog';
import { evaluatePriceFormula } from './utils/priceFormula';
import {
  buildQuotationCode,
  downloadCustomersCsv,
  formatIsoToday,
  formatIsoToYyMmDd,
  formatTodayVi,
  isSameTaxCode,
} from './utils/vietnameseMoney';
import {
  captureElementPngDataUrl,
  exportElementToA4Pdf,
  exportElementToPngImage,
  parsePageRangeInput,
  type ExportedFilePreview,
} from './utils/exportQuotationPdf';

function isSameDocumentCode(
  aCode: string | undefined,
  aDate: string | undefined,
  bCode: string | undefined,
  bDate: string | undefined
): boolean {
  const normA = (aCode ?? '').trim().toLocaleUpperCase('vi');
  const normB = (bCode ?? '').trim().toLocaleUpperCase('vi');
  if (!normA || !normB || normA !== normB) return false;
  const dateA = (aDate ?? '').trim();
  const dateB = (bDate ?? '').trim();
  return !dateA || !dateB || dateA === dateB;
}

function createEmptyHdnDraft(
  defaults: HdnDefaults = DEFAULT_HDN_DEFAULTS
): HdnDraft {
  const todayIso = formatIsoToday();
  return {
    serial: defaults.serial || '1C26TYY',
    invoiceNumber: '',
    invoiceDate: todayIso,
    vatRate: 10,
    buyerName: '',
    customerId: null,
    customerName: '',
    customerTaxCode: '',
    customerAddress: '',
    customerPhone: '',
    customerEmail: '',
    paymentMethod: defaults.paymentMethod || 'TM/CK',
    showSignatureBox: defaults.showSignatureBox,
    minRows: defaults.minRows || 8,
    items: [
      {
        id: `hdn-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: '',
        unit: 'Cái',
        quantity: 1,
        quantityInput: '1',
        unitPrice: 0,
        unitPriceInput: '',
        vatRate: 10,
        vatIncluded: false,
        itemNote: '',
      },
    ],
  };
}

function createEmptyBbgnDraft(
  defaults: BbgnDefaults = DEFAULT_BBGN_DEFAULTS
): BbgnDraft {
  const todayIso = formatIsoToday();
  return {
    documentTitle: defaults.documentTitle,
    bbgnNumber: buildQuotationCode('', todayIso, 1),
    bbgnDate: todayIso,
    vatRate: 10,
    customerId: null,
    customerName: '',
    customerTaxCode: '',
    customerAddress: '',
    customerContact: '',
    customerPhone: '',
    customerEmail: '',
    deliveryType: null,
    deliveryLocation: DEFAULT_BBGN_LOCATION,
    deliveryContact: '',
    hideUnitPrice: false,
    hideSpecs: false,
    items: [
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
  };
}

function isBbgnDraftMeaningful(draft: BbgnDraft): boolean {
  return Boolean(
    draft.customerName.trim() ||
      draft.customerTaxCode.trim() ||
      draft.customerAddress.trim()
  );
}

function createEmptyQuotationDraft(
  defaults: QuotationDefaults = DEFAULT_QUOTATION_DEFAULTS
): QuotationDraft {
  const todayIso = formatIsoToday();
  return {
    documentTitle: defaults.documentTitle,
    quoteNumber: buildQuotationCode('', todayIso, 1),
    quoteDate: todayIso,
    validDays: 3,
    vatRate: 10,
    highlightNotes: defaults.highlightNotes ?? '',
    notes: defaults.notes,
    customerId: null,
    customerName: '',
    customerTaxCode: '',
    customerAddress: '',
    customerContact: '',
    customerPhone: '',
    customerEmail: '',
    deliveryTime: defaults.deliveryTime,
    deliveryLocation: defaults.deliveryLocation,
    origin: defaults.origin,
    paymentMethod: defaults.paymentMethod,
    paymentTerm: defaults.paymentTerm,
    items: [
      {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: '',
        unit: '',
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
  };
}

const QUEUE_STORAGE_FULL_WARNING =
  'Không thể lưu hàng chờ báo giá vào bộ nhớ trình duyệt (có thể bộ nhớ ~5 MB đã đầy). Vui lòng xóa bớt đơn cũ trong hàng chờ hoặc mở Lưu & Tra cứu để kiểm tra dung lượng.';

function isPlaceholderCustomerQuoteNumber(quoteNumber: string): boolean {
  return /^KHACHHANG-\d{6}-\d+/i.test(quoteNumber.trim());
}

function isPlaceholderLockName(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return /(?:^|[_-])KHACHHANG(?:$|[_-])/i.test(trimmed);
}

function isDraftMeaningful(draft: QuotationDraft): boolean {
  const hasCustomerInfo = Boolean(
    draft.customerName.trim() || draft.customerTaxCode.trim() || draft.customerAddress.trim()
  );
  if (!hasCustomerInfo) return false;
  if (isPlaceholderCustomerQuoteNumber(draft.quoteNumber)) return false;
  return true;
}

function normQuoteIdentityKey(qDate: string, qNo: string): string {
  const num = qNo.trim().normalize('NFC').toLocaleUpperCase('vi');
  return num ? `${qDate.trim()}||${num}` : '';
}

function buildHistoryRowSignature(r: Omit<QuotationHistoryRecord, 'id' | 'rowNumber'>): string {
  return [
    r.quoteDate.trim(),
    r.quoteNumber.trim().toLocaleUpperCase('vi'),
    r.customerTaxCode.trim(),
    r.customerName.trim(),
    r.itemName.trim(),
    r.materialGrade.trim(),
    r.materialShape.trim(),
    r.dimensions.trim(),
    r.unit.trim(),
    r.quantity.trim(),
    String(Number(r.unitPrice) || 0),
    r.vatLabel.trim(),
    String(Number(r.lineTotal) || 0),
    (r.supplierName ?? '').trim(),
    (r.supplierQty ?? '').trim(),
    (r.supplierWeight ?? '').trim(),
    r.supplierPriceMode ?? '',
    String(Number(r.supplierUnitPrice) || 0),
  ].join('|');
}

function buildDraftForArchive(draft: QuotationDraft, hasStructuredLink: boolean): QuotationDraft {
  const cloned = JSON.parse(JSON.stringify(draft)) as QuotationDraft;
  if (!hasStructuredLink) {
    cloned.items = cloned.items.map((item) => ({
      ...item,
      materialGrade: '',
      materialShape: '',
      materialDims: {},
      materialDensity: '',
      supplierName: '',
      supplierPriceInput: '',
      supplierQty: '',
      supplierWeight: '',
      supplierWeightManual: false,
      supplierVatRate: item.vatRate,
      supplierVatIncluded: false,
      supplierCollapsed: true,
      supplierPriceMode: 'kg',
    }));
  }
  return cloned;
}

function stripUiOnlyDraftFields(draft: QuotationDraft): QuotationDraft {
  return {
    ...draft,
    items: draft.items.map((item) => ({
      ...item,
      supplierCollapsed: true,
    })),
  };
}

function getValidDraftItems(draft: QuotationDraft): QuotationItem[] {
  return draft.items.filter(
    (item) =>
      item.name.trim().length > 0 ||
      (item.materialGrade ?? '').trim().length > 0 ||
      (item.materialShape ?? '').trim().length > 0 ||
      Number(item.unitPrice) > 0 ||
      (item.unitPriceInput ?? '').trim().length > 0
  );
}

function buildHistoryRowsForDraft(
  targetDraft: QuotationDraft,
  validItems: QuotationItem[],
  quoteDateVi: string
): Array<Omit<QuotationHistoryRecord, 'id' | 'rowNumber'>> {
  return validItems.map((item) => {
    const qtyEval = item.quantityInput?.trim() ? evaluatePriceFormula(item.quantityInput) : null;
    const qty =
      qtyEval && qtyEval.value !== null
        ? Math.max(0, Math.round(qtyEval.value * 100) / 100)
        : Number(item.quantity) || 0;
    const unitPriceEval = item.unitPriceInput?.trim()
      ? evaluatePriceFormula(item.unitPriceInput)
      : null;
    const price =
      unitPriceEval && unitPriceEval.value !== null
        ? Math.round(unitPriceEval.value)
        : Number(item.unitPrice) || 0;
    const vatRate = item.vatRate ?? targetDraft.vatRate ?? 10;
    const vatIncluded = Boolean(item.vatIncluded);
    const unitVatAmount = vatIncluded ? 0 : Math.round((price * vatRate) / 100);
    const lineTotal = qty * (price + unitVatAmount);
    const supplierCalc = computeSupplierAmounts(item, targetDraft.vatRate);
    const supplierName = (item.supplierName ?? '').trim();
    const hasSupplierData = Boolean(
      supplierName ||
        supplierCalc.hasPrice ||
        (item.supplierQty ?? '').trim() ||
        (item.supplierWeightManual && (item.supplierWeight ?? '').trim())
    );
    const supplierUnitPrice = supplierCalc.hasPrice
      ? Math.round(supplierCalc.unitPrice * 100) / 100
      : 0;
    const supplierQty =
      hasSupplierData && supplierCalc.qty > 0
        ? String(Math.round(supplierCalc.qty * 1000) / 1000)
        : '';
    const supplierWeight = hasSupplierData
      ? supplierCalc.weightState.displayValue ||
        (supplierCalc.mode === 'kg' ? String(supplierCalc.weight) : '')
      : '';
    const dimsMap = item.materialDims ?? {};
    return {
      quoteDate: quoteDateVi,
      quoteNumber: targetDraft.quoteNumber.trim(),
      customerTaxCode: targetDraft.customerTaxCode.trim(),
      customerName: targetDraft.customerName.trim(),
      itemName: item.name.trim(),
      materialGrade: (item.materialGrade ?? '').trim(),
      materialShape: (item.materialShape ?? '').trim(),
      dimensions: formatDimensionsSummary(item.materialShape, item.materialDims),
      ...(Object.keys(dimsMap).length > 0 ? { dimsMap } : {}),
      unit: item.unit.trim(),
      quantity: String(qty),
      unitPrice: price,
      vatLabel: vatIncluded ? `Đã gồm VAT ${vatRate}%` : `${vatRate}%`,
      lineTotal,
      ...(supplierName ? { supplierName } : {}),
      ...(supplierQty ? { supplierQty } : {}),
      ...(supplierWeight ? { supplierWeight } : {}),
      ...(hasSupplierData ? { supplierPriceMode: supplierCalc.mode } : {}),
      supplierUnitPrice,
    };
  });
}

function doHistoryRowsMatchExact(
  incomingRows: Array<Omit<QuotationHistoryRecord, 'id' | 'rowNumber'>>,
  existingRows: Array<Omit<QuotationHistoryRecord, 'id' | 'rowNumber'>>
): boolean {
  if (incomingRows.length !== existingRows.length) return false;
  const remaining = new Map<string, number>();
  for (const row of existingRows) {
    const sig = buildHistoryRowSignature(row);
    remaining.set(sig, (remaining.get(sig) ?? 0) + 1);
  }
  for (const row of incomingRows) {
    const sig = buildHistoryRowSignature(row);
    const count = remaining.get(sig) ?? 0;
    if (count <= 0) return false;
    remaining.set(sig, count - 1);
  }
  return true;
}

const DNTT_DRAFT_STORAGE_KEY = 'alu_dntt_draft_v1';

function createEmptyDnttDraft(seller: SellerProfile): DnttDraft {
  return {
    customerId: null,
    customerName: '',
    customerTaxCode: '',
    quoteNumber: '',
    invoiceNumber: '',
    paymentAmount: 0,
    actionText: DEFAULT_DNTT_ACTION_TEXT,
    bankOwner: seller.bankOwner?.trim() || seller.companyName?.trim() || '',
    bankInfo: [seller.bankAccount?.trim() || '', seller.bankName?.trim() || '']
      .filter(Boolean)
      .join(' - '),
    showStamp: false,
  };
}

function loadDnttDraftFromStorage(seller: SellerProfile): DnttDraft {
  const fallback = createEmptyDnttDraft(seller);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(DNTT_DRAFT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DnttDraft>;
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      customerId: typeof parsed.customerId === 'string' ? parsed.customerId : null,
      customerName: typeof parsed.customerName === 'string' ? parsed.customerName : '',
      customerTaxCode: typeof parsed.customerTaxCode === 'string' ? parsed.customerTaxCode : '',
      quoteNumber: typeof parsed.quoteNumber === 'string' ? parsed.quoteNumber : '',
      invoiceNumber: typeof parsed.invoiceNumber === 'string' ? parsed.invoiceNumber : '',
      paymentAmount:
        typeof parsed.paymentAmount === 'number' && Number.isFinite(parsed.paymentAmount)
          ? parsed.paymentAmount
          : 0,
      actionText:
        typeof parsed.actionText === 'string' ? parsed.actionText : DEFAULT_DNTT_ACTION_TEXT,
      bankOwner:
        typeof parsed.bankOwner === 'string' ? parsed.bankOwner : fallback.bankOwner,
      bankInfo: typeof parsed.bankInfo === 'string' ? parsed.bankInfo : fallback.bankInfo,
      showStamp: Boolean(parsed.showStamp),
    };
  } catch {
    return fallback;
  }
}

export default function App() {
  const customersSectionRef = useRef<HTMLElement | null>(null);
  const printSheetRef = useRef<HTMLElement | null>(null);
  const bbgnPrintSheetRef = useRef<HTMLElement | null>(null);
  const hdnPrintSheetRef = useRef<HTMLElement | null>(null);
  const dnttPrintSheetRef = useRef<HTMLElement | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('lookup');
  const [customers, setCustomers] = useState<SavedCustomer[]>(() => loadSavedCustomers());
  const [seller, setSeller] = useState<SellerProfile>(() => loadSellerProfile());
  const [quotationDefaults, setQuotationDefaults] = useState<QuotationDefaults>(() =>
    loadQuotationDefaults()
  );
  const [bbgnDefaults, setBbgnDefaults] = useState<BbgnDefaults>(() => loadBbgnDefaults());
  const [hdnDefaults, setHdnDefaults] = useState<HdnDefaults>(() => loadHdnDefaults());

  // Google Auth & Google Sheets state (token kept strictly in memory)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [authResolved, setAuthResolved] = useState<boolean>(false);
  const [exportRootHandle, setExportRootHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [missingFolderConfirm, setMissingFolderConfirm] = useState<{
    fileName: string;
    folderName: string;
    rootName: string;
    blob: Blob;
    rootHandle: FileSystemDirectoryHandle;
    resolve: (saved: boolean) => void;
  } | null>(null);
  const [customerFolderPrompt, setCustomerFolderPrompt] = useState<{
    customer: SavedCustomer | null;
    companyName: string;
    taxCode: string;
    initialValue: string;
    title: string;
    description: string;
    confirmLabel: string;
    secondaryActionLabel?: string;
    onSecondaryAction?: () => void;
    busy: boolean;
    error: string | null;
    onConfirm: (folderName: string) => void | Promise<void>;
    onCancel?: () => void;
  } | null>(null);
  const lastExportSavedPathRef = useRef<string | null>(null);
  const lastExportActualFileNameRef = useRef<string | null>(null);
  const [lastExportSavedPath, setLastExportSavedPath] = useState<string | null>(null);
  const [lastExportCustomerFolder, setLastExportCustomerFolder] = useState<string | null>(null);
  const activeExportDocRef = useRef<{
    customerId: string | null;
    taxCode: string;
    companyName: string;
  } | null>(null);

  const [sheetUrl, setSheetUrl] = useState<string>(() => loadGoogleSheetUrl());
  const [selectedSheetTab, setSelectedSheetTab] = useState<string>(() => loadGoogleSheetTab());
  const [sheetMeta, setSheetMeta] = useState<SheetMetadata | null>(null);
  const [isSyncingSheet, setIsSyncingSheet] = useState<boolean>(false);
  const [sheetSyncError, setSheetSyncError] = useState<string | null>(null);

  const [unifiedDataSheetUrl, setUnifiedDataSheetUrl] = useState<string>(() =>
    loadUnifiedDataSheetUrl()
  );
  const [unifiedDataSheetMeta, setUnifiedDataSheetMeta] = useState<SheetMetadata | null>(null);
  const [isSyncingUnifiedData, setIsSyncingUnifiedData] = useState<boolean>(false);
  const [unifiedDataError, setUnifiedDataError] = useState<string | null>(null);
  const [isBackfillingItems, setIsBackfillingItems] = useState<boolean>(false);
  const [backfillItemsStatus, setBackfillItemsStatus] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [quotationLookupTab, setQuotationLookupTab] = useState<string>(() =>
    loadQuotationLookupTab()
  );
  const [historyStoreTab, setHistoryStoreTab] = useState<string>(() => loadHistoryStoreTab());
  const [historyLookupTab, setHistoryLookupTab] = useState<string>(() => loadHistoryLookupTab());
  const unifiedDataSectionRef = useRef<HTMLDivElement | null>(null);
  const [autoExpandUnifiedTrigger, setAutoExpandUnifiedTrigger] = useState<number>(0);

  const [quotationSheetUrl, setQuotationSheetUrl] = useState<string>(
    () => loadUnifiedDataSheetUrl() || loadQuotationSheetUrl()
  );
  const [quotationSheetTab, setQuotationSheetTab] = useState<string>(() => loadQuotationSheetTab());
  const [quotationSheetMeta, setQuotationSheetMeta] = useState<SheetMetadata | null>(null);
  const [isSyncingQuotationSheet, setIsSyncingQuotationSheet] = useState<boolean>(false);
  const [quotationSheetError, setQuotationSheetError] = useState<string | null>(null);
  const [quotationLookupSheetUrl, setQuotationLookupSheetUrl] = useState<string>(
    () => loadUnifiedDataSheetUrl() || loadQuotationLookupSheetUrl()
  );
  const [quotationLookupMeta, setQuotationLookupMeta] = useState<SheetMetadata | null>(null);
  const [isSyncingQuotationLookup, setIsSyncingQuotationLookup] = useState<boolean>(false);
  const [quotationLookupError, setQuotationLookupError] = useState<string | null>(null);
  const [quotationLookupHistory, setQuotationLookupHistory] = useState<QuotationHistoryRecord[]>(
    []
  );
  const [historyStoreSheetUrl, setHistoryStoreSheetUrl] = useState<string>(
    () => loadUnifiedDataSheetUrl() || loadHistoryStoreSheetUrl()
  );
  const [historyStoreMeta, setHistoryStoreMeta] = useState<SheetMetadata | null>(null);
  const [isSyncingHistoryStore, setIsSyncingHistoryStore] = useState<boolean>(false);
  const [historyStoreError, setHistoryStoreError] = useState<string | null>(null);
  const [historyLookupSheetUrl, setHistoryLookupSheetUrl] = useState<string>(
    () => loadUnifiedDataSheetUrl() || loadHistoryLookupSheetUrl()
  );
  const [historyLookupMeta, setHistoryLookupMeta] = useState<SheetMetadata | null>(null);
  const [isSyncingHistoryLookup, setIsSyncingHistoryLookup] = useState<boolean>(false);
  const [historyLookupError, setHistoryLookupError] = useState<string | null>(null);
  const [historyLookupQuotes, setHistoryLookupQuotes] = useState<ArchivedQuotation[]>([]);
  const [archivedQuotes, setArchivedQuotes] = useState<ArchivedQuotation[]>(() =>
    loadArchivedQuotesFromStorage()
  );
  // Keep item-level duplicate-check history in RAM only (synced from Google Sheet)
  const [quotationHistory, setQuotationHistory] = useState<QuotationHistoryRecord[]>([]);
  useEffect(() => {
    clearLegacyQuotationHistoryStorage();
    let cancelled = false;
    // Hydrate large base64 logo/stamp from IndexedDB (and migrate legacy localStorage copies automatically)
    void loadSellerImagesFromIdb().then((imgs) => {
      if (cancelled || !imgs) return;
      if (imgs.logoDataUrl || imgs.stampDataUrl) {
        setSeller((prev) => {
          const nextLogo = prev.logoDataUrl || imgs.logoDataUrl || '';
          const nextStamp = prev.stampDataUrl || imgs.stampDataUrl || '';
          if (nextLogo === (prev.logoDataUrl || '') && nextStamp === (prev.stampDataUrl || '')) {
            return prev;
          }
          return {
            ...prev,
            ...(nextLogo ? { logoDataUrl: nextLogo } : {}),
            ...(nextStamp ? { stampDataUrl: nextStamp } : {}),
          };
        });
      }
    });
    // Hydrate cached customer list from IndexedDB when localStorage was cleared/kept light
    void loadCustomersFromIdb().then((cached) => {
      if (cancelled || !cached || cached.length === 0) return;
      setCustomers((prev) => (prev.length === 0 ? cached : prev));
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const [isSavingQuotationHistory, setIsSavingQuotationHistory] = useState<boolean>(false);
  const [storageQuotaWarning, setStorageQuotaWarning] =
    useState<StorageQuotaWarningDetail | null>(null);
  const [duplicateQuoteConfirm, setDuplicateQuoteConfirm] = useState<{
    draft: QuotationDraft;
    existingQuoteNumber: string;
    quoteDateVi: string;
    nextQuoteNumber: string;
  } | null>(null);
  const [sheetConflictConfirm, setSheetConflictConfirm] = useState<{
    tab: 'quotation' | 'bbgn' | 'hdn';
    draft?: QuotationDraft;
    bbgnDraft?: BbgnDraft;
    bbgnCompletedOverride?: boolean;
    hdnDraft?: HdnDraft;
    message: string;
    onReloadLatest?: () => void;
  } | null>(null);
  const [companyCodePrompt, setCompanyCodePrompt] = useState<{
    customer: SavedCustomer;
    onReady: (updated: SavedCustomer) => void;
    busy: boolean;
    error: string | null;
  } | null>(null);
  const [closeConfirmState, setCloseConfirmState] = useState<{
    tab: 'quotation' | 'bbgn' | 'hdn';
    status: 'unsaved' | 'modified';
    title: string;
    description: string;
    busy: boolean;
    errorText: string | null;
  } | null>(null);
  const activeQuoteEditContextRef = useRef<{
    id: string;
    updatedAt?: string;
    sourceSheetUrl?: string;
    isSecondary?: boolean;
  } | null>(null);
  const activeBbgnEditContextRef = useRef<{
    id: string;
    updatedAt?: string;
    sourceSheetUrl?: string;
    isSecondary?: boolean;
  } | null>(null);
  const activeHdnEditContextRef = useRef<{
    id: string;
    updatedAt?: string;
    sourceSheetUrl?: string;
    isSecondary?: boolean;
    hdnKey?: string;
  } | null>(null);

  useEffect(() => {
    const onQuotaWarning = (event: Event) => {
      const custom = event as CustomEvent<StorageQuotaWarningDetail>;
      if (custom.detail?.message) {
        setStorageQuotaWarning(custom.detail);
      }
    };
    window.addEventListener(STORAGE_QUOTA_EVENT, onQuotaWarning);
    return () => window.removeEventListener(STORAGE_QUOTA_EVENT, onQuotaWarning);
  }, []);

  // Multi-tab browser sync so queues, customers, and seller stay consistent across open tabs
  useEffect(() => {
    const onStorageSync = (event: StorageEvent) => {
      if (!event.key) return;
      if (event.key === 'alu_quotation_queue_v1') {
        setQuotationQueue(loadQuotationQueueFromStorage());
      } else if (event.key === 'alu_bbgn_queue_v1') {
        setBbgnQueue(loadBbgnQueueFromStorage());
      } else if (event.key === 'alu_hdn_queue_v1') {
        setHdnQueue(loadHdnQueueFromStorage());
      } else if (event.key === 'alu_saved_customers_v1') {
        setCustomers(loadSavedCustomers());
      } else if (event.key === 'alu_seller_profile_v3') {
        setSeller(loadSellerProfile());
      }
    };
    window.addEventListener('storage', onStorageSync);
    return () => window.removeEventListener('storage', onStorageSync);
  }, []);
  const [quotationHistoryStatus, setQuotationHistoryStatus] = useState<{
    kind: 'success' | 'error' | 'warning' | 'info';
    text: string;
  } | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [isExportingImage, setIsExportingImage] = useState<boolean>(false);
  const [isPreviewingHdn, setIsPreviewingHdn] = useState<boolean>(false);
  const [exportedPreview, setExportedPreview] = useState<ExportedFilePreview | null>(null);
  const [isPdfPageModalOpen, setIsPdfPageModalOpen] = useState<boolean>(false);
  const [pdfPageMode, setPdfPageMode] = useState<'all' | 'custom'>('custom');
  const [pdfPageRangeInput, setPdfPageRangeInput] = useState<string>('1');
  const [pdfModalTotalPages, setPdfModalTotalPages] = useState<number>(1);
  const [pdfModalCustomerFolder, setPdfModalCustomerFolder] = useState<string>('');
  const [pdfModalFolderError, setPdfModalFolderError] = useState<string | null>(null);
  const [pdfModalFolderBusy, setPdfModalFolderBusy] = useState<boolean>(false);
  const [pdfModalCustomerInfo, setPdfModalCustomerInfo] = useState<{
    customer: SavedCustomer | null;
    companyName: string;
    taxCode: string;
    isAbsolutePath: boolean;
    rawFolder: string;
  }>({
    customer: null,
    companyName: '',
    taxCode: '',
    isAbsolutePath: false,
    rawFolder: '',
  });
  const pageBreakConfigRef = useRef<{ breaksPx: number[]; sourceHeightPx: number }>({
    breaksPx: [],
    sourceHeightPx: 0,
  });
  const bbgnPageBreakConfigRef = useRef<{ breaksPx: number[]; sourceHeightPx: number }>({
    breaksPx: [],
    sourceHeightPx: 0,
  });
  const hdnPageBreakConfigRef = useRef<{ breaksPx: number[]; sourceHeightPx: number }>({
    breaksPx: [],
    sourceHeightPx: 0,
  });
  const dnttPageBreakConfigRef = useRef<{ breaksPx: number[]; sourceHeightPx: number }>({
    breaksPx: [],
    sourceHeightPx: 0,
  });
  const [bbgnStatus, setBbgnStatus] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [isSavingBbgn, setIsSavingBbgn] = useState(false);
  const [hdnStatus, setHdnStatus] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [isSavingHdn, setIsSavingHdn] = useState(false);
  const [fitPdfToPages, setFitPdfToPages] = useState<boolean>(() => loadPdfExportPrefs().fitToPages);
  const [targetPdfPages, setTargetPdfPages] = useState<string>(() => loadPdfExportPrefs().targetPages);
  const [pdfStatus, setPdfStatus] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [systemConfigSheetUrl, setSystemConfigSheetUrl] = useState<string>(() =>
    loadSystemConfigSheetUrl()
  );
  const [systemConfigMeta, setSystemConfigMeta] = useState<SheetMetadata | null>(null);
  const [isSyncingSystemConfig, setIsSyncingSystemConfig] = useState<boolean>(false);
  const [systemConfigError, setSystemConfigError] = useState<string | null>(null);
  const [systemConfigLastSyncedAt, setSystemConfigLastSyncedAt] = useState<string | null>(null);

  const isHydratingSystemConfigRef = useRef<boolean>(false);
  const hasLoadedSystemConfigForUrlRef = useRef<string>('');
  const latestSystemConfigRef = useRef({
    seller,
    sheetUrl,
    selectedSheetTab,
    unifiedDataSheetUrl,
    quotationSheetUrl,
    quotationSheetTab,
    quotationLookupSheetUrl,
    quotationLookupTab,
    historyStoreSheetUrl,
    historyStoreTab,
    historyLookupSheetUrl,
    historyLookupTab,
    fitPdfToPages,
    targetPdfPages,
    quotationDefaults,
    bbgnDefaults,
    hdnDefaults,
  });

  useEffect(() => {
    latestSystemConfigRef.current = {
      seller,
      sheetUrl,
      selectedSheetTab,
      unifiedDataSheetUrl,
      quotationSheetUrl,
      quotationSheetTab,
      quotationLookupSheetUrl,
      quotationLookupTab,
      historyStoreSheetUrl,
      historyStoreTab,
      historyLookupSheetUrl,
      historyLookupTab,
      fitPdfToPages,
      targetPdfPages,
      quotationDefaults,
      bbgnDefaults,
      hdnDefaults,
    };
  }, [
    seller,
    sheetUrl,
    selectedSheetTab,
    unifiedDataSheetUrl,
    quotationSheetUrl,
    quotationSheetTab,
    quotationLookupSheetUrl,
    quotationLookupTab,
    historyStoreSheetUrl,
    historyStoreTab,
    historyLookupSheetUrl,
    historyLookupTab,
    fitPdfToPages,
    targetPdfPages,
    quotationDefaults,
    bbgnDefaults,
    hdnDefaults,
  ]);

  const missingGoogleSheetLinks = useMemo(() => {
    const missing: string[] = [];
    if (!systemConfigSheetUrl.trim()) missing.push('Cấu hình hệ thống');
    if (!sheetUrl.trim()) missing.push('Danh sách Khách hàng');
    const hasUnifiedOrLegacyPair =
      Boolean(unifiedDataSheetUrl.trim()) ||
      (Boolean(quotationSheetUrl.trim()) && Boolean(historyStoreSheetUrl.trim()));
    if (!hasUnifiedOrLegacyPair) missing.push('Dữ liệu Báo giá, Hạng mục & Đơn hàng');
    return missing;
  }, [
    systemConfigSheetUrl,
    sheetUrl,
    unifiedDataSheetUrl,
    quotationSheetUrl,
    historyStoreSheetUrl,
  ]);

  const missingLinksMessage =
    missingGoogleSheetLinks.length > 0
      ? `Thiếu liên kết Google Sheet (${missingGoogleSheetLinks.join(', ')}). Hệ thống tạm khóa các thao tác lưu và xóa dữ liệu — vui lòng vào CÀI ĐẶT để liên kết đầy đủ.`
      : '';

  useEffect(() => {
    savePdfExportPrefs({ fitToPages: fitPdfToPages, targetPages: targetPdfPages });
  }, [fitPdfToPages, targetPdfPages]);

  const [quotationQueue, setQuotationQueue] = useState<QueuedQuotation[]>(() =>
    loadQuotationQueueFromStorage()
  );
  const [quoteDraft, setQuoteDraft] = useState<QuotationDraft>(
    () => loadActiveQuoteDraft() ?? createEmptyQuotationDraft(loadQuotationDefaults())
  );
  const [bbgnQueue, setBbgnQueue] = useState<QueuedBbgn[]>(() => loadBbgnQueueFromStorage());
  const [savedBbgns, setSavedBbgns] = useState<ArchivedBbgn[]>(() =>
    loadArchivedBbgnsFromStorage()
  );
  const [bbgnDraft, setBbgnDraft] = useState<BbgnDraft>(
    () => loadActiveBbgnDraft() ?? createEmptyBbgnDraft(loadBbgnDefaults())
  );
  const [hdnQueue, setHdnQueue] = useState<QueuedHdn[]>(() => loadHdnQueueFromStorage());
  const [savedHdns, setSavedHdns] = useState<ArchivedHdn[]>(() => loadArchivedHdnsFromStorage());
  const [hdnDraft, setHdnDraft] = useState<HdnDraft>(
    () => loadActiveHdnDraft() ?? createEmptyHdnDraft(loadHdnDefaults())
  );

  const historyStoreSyncedRef = useRef<boolean>(false);
  const historyLookupSyncedRef = useRef<boolean>(false);
  const hdnStoreSyncedRef = useRef<boolean>(false);
  const legacyHdnIdsRef = useRef<Set<string>>(new Set());
  const [hasSyncedHistoryStore, setHasSyncedHistoryStore] = useState<boolean>(false);

  // Hydrate all 6 bulky history/queue collections from IndexedDB on mount (and migrate any legacy localStorage copies once)
  useEffect(() => {
    let cancelled = false;
    const migrateOrHydrate = <T,>(
      loadIdb: () => Promise<T[] | null>,
      saveIdbOnly: (items: T[]) => boolean,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      options?: {
        onHydrated?: (items: T[]) => void;
        shouldSkipHydrate?: () => boolean;
      }
    ) => {
      void loadIdb()
        .then((cached) => {
          if (cancelled || options?.shouldSkipHydrate?.()) return;
          if (cached !== null) {
            setter((prev) => {
              if (options?.shouldSkipHydrate?.()) return prev;
              if (prev.length === 0 && cached.length > 0) {
                options?.onHydrated?.(cached);
                return cached;
              }
              return prev;
            });
          } else {
            setter((prev) => {
              if (prev.length > 0) {
                saveIdbOnly(prev);
              }
              return prev;
            });
          }
        })
        .catch(() => {
          // Non-fatal: continue with in-memory / Sheet-synced state
        });
    };

    migrateOrHydrate(
      loadArchivedQuotesFromIdb,
      (items) => saveArchivedQuotesToStorage(items, MAX_LOCAL_ARCHIVED_QUOTES),
      setArchivedQuotes,
      { shouldSkipHydrate: () => historyStoreSyncedRef.current }
    );
    migrateOrHydrate(loadQuotationQueueFromIdb, saveQuotationQueueToStorage, setQuotationQueue);
    migrateOrHydrate(
      loadArchivedBbgnsFromIdb,
      (items) => saveArchivedBbgnsToStorage(items, MAX_LOCAL_ARCHIVED_BBGNS),
      setSavedBbgns,
      { shouldSkipHydrate: () => historyStoreSyncedRef.current }
    );
    migrateOrHydrate(loadBbgnQueueFromIdb, saveBbgnQueueToStorage, setBbgnQueue);
    migrateOrHydrate(
      loadArchivedHdnsFromIdb,
      (items) => saveArchivedHdnsToStorage(items, MAX_LOCAL_ARCHIVED_HDNS),
      setSavedHdns,
      { shouldSkipHydrate: () => historyStoreSyncedRef.current && hdnStoreSyncedRef.current }
    );
    migrateOrHydrate(loadHdnQueueFromIdb, saveHdnQueueToStorage, setHdnQueue);

    return () => {
      cancelled = true;
    };
  }, []);
  const [dnttDraft, setDnttDraft] = useState<DnttDraft>(() =>
    loadDnttDraftFromStorage(loadSellerProfile())
  );
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [tokenExpiryNotice, setTokenExpiryNotice] = useState<{
    kind: 'warning' | 'expired';
    text: string;
  } | null>(null);
  const [dismissedExpiryKind, setDismissedExpiryKind] = useState<'warning' | 'expired' | null>(
    null
  );

  // Auto-save active quotation draft so F5 / reloads never lose work
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveActiveQuoteDraft(quoteDraft);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [quoteDraft]);

  // Auto-save active BBGN draft so reloads never lose work
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveActiveBbgnDraft(bbgnDraft);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [bbgnDraft]);

  // Auto-save active HĐN draft so reloads never lose work
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveActiveHdnDraft(hdnDraft);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [hdnDraft]);

  // Auto-save single GIẤY ĐNTT draft locally in browser storage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(DNTT_DRAFT_STORAGE_KEY, JSON.stringify(dnttDraft));
      } catch {
        // Ignore storage errors for local-only draft
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [dnttDraft]);

  // Sync isolated _TitanHdnStore tab when Google Sheet is connected
  const activeHdnSheetUrl = (
    historyStoreSheetUrl.trim() || quotationSheetUrl.trim()
  );
  const syncHdnsFromSheet = useCallback(
    async (url: string, token: string) => {
      if (!url || !token) return;
      try {
        const remote = await fetchArchivedHdnsFromSheet(url, token);
        legacyHdnIdsRef.current = new Set(remote.map((r) => r.id));
        hdnStoreSyncedRef.current = true;
        setSavedHdns((prev) => {
          const validQuoteIds = new Set<string>();
          for (const q of [...archivedQuotesRef.current, ...historyLookupQuotesRef.current]) {
            const clean = q.id.startsWith('lookup-') ? q.id.slice('lookup-'.length) : q.id;
            validQuoteIds.add(q.id);
            validQuoteIds.add(clean);
          }
          const map = new Map<string, ArchivedHdn>();
          for (const rec of remote) {
            map.set(rec.id, rec);
          }
          // Preserve only local HĐNs whose backing row still exists on _TitanQuoteStore
          if (!historyStoreSyncedRef.current) {
            for (const rec of prev) {
              if (!map.has(rec.id)) map.set(rec.id, rec);
            }
          } else {
            for (const rec of prev) {
              if (map.has(rec.id)) continue;
              const cleanSrc = (rec.sourceArchivedId || '').replace(/^lookup-/, '');
              const cleanPrimary = (rec.primaryRowId || '').replace(/^lookup-/, '');
              const stillInQuoteStore =
                validQuoteIds.has(rec.id) ||
                (cleanSrc && validQuoteIds.has(cleanSrc)) ||
                (cleanPrimary && validQuoteIds.has(cleanPrimary));
              if (stillInQuoteStore) {
                map.set(rec.id, rec);
              }
            }
          }
          const next = [...map.values()].sort((a, b) => {
            const cmp = (b.invoiceDate || '').localeCompare(a.invoiceDate || '');
            if (cmp !== 0) return cmp;
            return (b.updatedAt || '').localeCompare(a.updatedAt || '');
          });
          saveArchivedHdnsToStorage(next, MAX_LOCAL_ARCHIVED_HDNS);
          return next;
        });
      } catch {
        // Keep local cache silently if _TitanHdnStore is unreachable
      }
    },
    []
  );

  useEffect(() => {
    if (!accessToken || !activeHdnSheetUrl) return;
    void syncHdnsFromSheet(activeHdnSheetUrl, accessToken);
  }, [accessToken, activeHdnSheetUrl, syncHdnsFromSheet]);

  // Monitor Google OAuth access token expiration proactively
  useEffect(() => {
    const checkExpiry = () => {
      if (!accessToken) return;
      if (isAccessTokenExpired()) {
        clearCachedAccessToken();
        setAccessToken(null);
        setNeedsAuth(true);
        setTokenExpiryNotice({
          kind: 'expired',
          text: 'Phiên đăng nhập Google đã hết hạn. Vui lòng đăng nhập lại để tiếp tục đồng bộ Google Sheet.',
        });
      } else if (isAccessTokenExpiringSoon(5 * 60 * 1000)) {
        const exp = getAccessTokenExpiresAt();
        const minsLeft = exp ? Math.max(1, Math.ceil((exp - Date.now()) / 60000)) : 5;
        setTokenExpiryNotice({
          kind: 'warning',
          text: `Phiên Google sắp hết hạn (còn khoảng ${minsLeft} phút). Bấm "Gia hạn" để tránh gián đoạn khi lưu.`,
        });
      } else {
        setTokenExpiryNotice(null);
        setDismissedExpiryKind(null);
      }
    };

    checkExpiry();
    const timer = window.setInterval(checkExpiry, 30000);
    return () => window.clearInterval(timer);
  }, [accessToken]);

  const [activeLockConflicts, setActiveLockConflicts] = useState<ActiveDocLock[]>([]);
  const tabPresenceRef = useRef<{ deviceId: string; deviceLabel: string } | null>(null);
  if (typeof window !== 'undefined' && !tabPresenceRef.current) {
    let deviceId = '';
    try {
      deviceId = window.sessionStorage.getItem('titan_tab_device_id_v1') || '';
      if (!deviceId) {
        deviceId = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
        window.sessionStorage.setItem('titan_tab_device_id_v1', deviceId);
      }
    } catch {
      deviceId = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    }
    const ua = navigator.userAgent || '';
    const browser = /Edg\//.test(ua)
      ? 'Edge'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Firefox\//.test(ua)
          ? 'Firefox'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Trình duyệt';
    const os = /Windows/.test(ua)
      ? 'Windows'
      : /Mac OS X/.test(ua)
        ? 'Mac'
        : /Linux/.test(ua)
          ? 'Linux'
          : '';
    const shortId = deviceId.slice(-4).toUpperCase();
    tabPresenceRef.current = {
      deviceId,
      deviceLabel: [browser, os, `#${shortId}`].filter(Boolean).join(' '),
    };
  }

  const currentLockDescriptor = useMemo<{
    lockKey: string;
    tabKind: 'quotation' | 'bbgn' | 'hdn';
    docLabel: string;
  } | null>(() => {
    if (activeTab === 'quotation') {
      const num = quoteDraft.quoteNumber.trim();
      const date = (quoteDraft.quoteDate || '').trim();
      if (!num || isPlaceholderLockName(num)) return null;
      const rawLabel = num.replace(/^BG_/i, '');
      const normNum = num.toLocaleUpperCase('vi');
      return {
        lockKey: `bg|${date}||${normNum};;bg-num|${normNum}`,
        tabKind: 'quotation',
        docLabel: `BG_${rawLabel}`,
      };
    }
    if (activeTab === 'bbgn') {
      const num = bbgnDraft.bbgnNumber.trim();
      const date = (bbgnDraft.bbgnDate || '').trim();
      if (!num || isPlaceholderLockName(num)) return null;
      const rawLabel = num.replace(/^BBGN_/i, '');
      const normNum = num.toLocaleUpperCase('vi');
      return {
        lockKey: `bbgn|${date}||${normNum};;bbgn-num|${normNum}`,
        tabKind: 'bbgn',
        docLabel: `BBGN_${rawLabel}`,
      };
    }
    if (activeTab === 'hdn') {
      const num = hdnDraft.invoiceNumber.trim();
      const serial = (hdnDraft.serial || '').trim();
      const primarySource = hdnDraft.sourceQuotes?.[0];
      const srcNum = (hdnDraft.sourceQuoteNumber || primarySource?.sourceQuoteNumber || '').trim();
      const srcKey = (hdnDraft.sourceQuoteKey || primarySource?.sourceQuoteKey || '').trim();
      const srcArchId = (hdnDraft.sourceArchivedId || primarySource?.sourceArchivedId || '')
        .trim()
        .replace(/^lookup-/i, '');

      const keys = new Set<string>();
      if (num && !isPlaceholderLockName(num)) {
        keys.add(`hdn|${serial.toLocaleUpperCase('vi')}||${num.toLocaleUpperCase('vi')}`);
        keys.add(`hdn-num|${num.toLocaleUpperCase('vi')}`);
      }
      if (srcNum && !isPlaceholderLockName(srcNum)) {
        keys.add(`hdn-qnum|${srcNum.replace(/^BG_/i, '').toLocaleUpperCase('vi')}`);
      }
      if (srcKey && !isPlaceholderLockName(srcKey)) {
        keys.add(`hdn-qkey|${srcKey.toLocaleUpperCase('vi')}`);
      }
      if (srcArchId && !isPlaceholderLockName(srcArchId)) {
        keys.add(`hdn-id|${srcArchId.toLocaleUpperCase('vi')}`);
      }
      if (keys.size === 0) return null;

      let docLabel = 'HĐN';
      if (num && !isPlaceholderLockName(num)) {
        const combined = serial ? `${serial}-${num}` : num;
        docLabel = `HĐN_${combined.replace(/^H[ĐD]N_/i, '')}`;
      } else {
        const displaySrc = (srcNum || srcKey || srcArchId)
          .replace(/^H[ĐD]N_/i, '')
          .replace(/^BG_/i, '');
        docLabel = `HĐN_${displaySrc} (Chưa cấp số)`;
      }
      return {
        lockKey: [...keys].join(';;'),
        tabKind: 'hdn',
        docLabel,
      };
    }
    return null;
  }, [
    activeTab,
    bbgnDraft.bbgnDate,
    bbgnDraft.bbgnNumber,
    hdnDraft.invoiceNumber,
    hdnDraft.serial,
    hdnDraft.sourceArchivedId,
    hdnDraft.sourceQuoteKey,
    hdnDraft.sourceQuoteNumber,
    hdnDraft.sourceQuotes,
    quoteDraft.quoteDate,
    quoteDraft.quoteNumber,
  ]);

  const lockSheetUrl = (unifiedDataSheetUrl || historyStoreSheetUrl).trim();
  const lockKeyStr = currentLockDescriptor?.lockKey ?? '';
  const lockKindVal = currentLockDescriptor?.tabKind ?? 'quotation';
  const lockDocLabel = currentLockDescriptor?.docLabel ?? '';
  const lockUserEmail = googleUser?.email || '';

  const lastSeenSyncVersionsRef = useRef<SyncVersions | null>(null);
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);

  const notifyRemoteSync = useCallback(
    (section: SyncVersionSection) => {
      const senderId = tabPresenceRef.current?.deviceId || '';
      try {
        broadcastChannelRef.current?.postMessage({ section, senderId, ts: Date.now() });
      } catch {
        // Ignore BroadcastChannel errors
      }
      if (!accessToken || !lockSheetUrl) return;
      void bumpSyncVersionInSheet(lockSheetUrl, accessToken, section, lockUserEmail)
        .then((nextVersions) => {
          lastSeenSyncVersionsRef.current = nextVersions;
        })
        .catch(() => {
          // Non-fatal: version bump must never block saving documents
        });
    },
    [accessToken, lockSheetUrl, lockUserEmail]
  );

  const pushSystemConfigToSheet = useCallback(
    async (
      urlOverride?: string,
      tokenOverride?: string,
      expectedUpdatedAtOverride?: string
    ): Promise<boolean> => {
      const targetUrl = urlOverride ?? systemConfigSheetUrl;
      const targetToken = tokenOverride ?? accessToken;
      if (!targetUrl || !targetToken) return false;
      const snap = latestSystemConfigRef.current;
      const effectiveExpectedUpdatedAt =
        expectedUpdatedAtOverride !== undefined
          ? expectedUpdatedAtOverride
          : systemConfigLastSyncedAt ?? undefined;
      try {
        const res = await saveSystemConfigToSheet(
          targetUrl,
          targetToken,
          {
            seller: snap.seller,
            catalog: getFullCatalogSnapshot(),
            dailySeq: readDailySeqMap(),
            sheetLinks: {
              customersUrl: snap.sheetUrl,
              customersTab: snap.selectedSheetTab,
              unifiedDataSheetUrl: snap.unifiedDataSheetUrl,
              quotationUrl: snap.unifiedDataSheetUrl || snap.quotationSheetUrl,
              quotationTab: snap.quotationSheetTab,
              quotationLookupUrl: snap.unifiedDataSheetUrl || snap.quotationLookupSheetUrl,
              quotationLookupTab: snap.quotationLookupTab,
              historyStoreUrl: snap.unifiedDataSheetUrl || snap.historyStoreSheetUrl,
              historyStoreTab: snap.historyStoreTab,
              historyLookupUrl: snap.unifiedDataSheetUrl || snap.historyLookupSheetUrl,
              historyLookupTab: snap.historyLookupTab,
            },
            pdfPrefs: {
              fitToPages: snap.fitPdfToPages,
              targetPages: snap.targetPdfPages,
            },
            quotationDefaults: snap.quotationDefaults,
            bbgnDefaults: snap.bbgnDefaults,
            hdnDefaults: snap.hdnDefaults,
          },
          effectiveExpectedUpdatedAt ? { expectedUpdatedAt: effectiveExpectedUpdatedAt } : undefined
        );
        if (res.mergedDailySeq) {
          mergeDailyQuoteSeqMap(res.mergedDailySeq);
        }
        setSystemConfigMeta(res.metadata);
        setSystemConfigLastSyncedAt(res.updatedAt);
        setSystemConfigError(
          res.skippedStaleConfig
            ? 'Cấu hình trên Google Sheet mới hơn từ máy khác nên đã giữ nguyên cấu hình mới đó (chỉ gộp bộ đếm STT). Hãy bấm Đồng bộ cấu hình để tải bản mới nhất.'
            : null
        );
        if (!res.skippedStaleConfig) {
          notifyRemoteSync('config');
        }
        return true;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setSystemConfigError(
          err instanceof Error
            ? err.message
            : 'Không lưu được cấu hình lên Google Sheet Cấu hình hệ thống.'
        );
        return false;
      }
    },
    [accessToken, notifyRemoteSync, systemConfigLastSyncedAt, systemConfigSheetUrl]
  );

  const pushAppConfigToSheet = useCallback(
    async (_urlOverride?: string, tokenOverride?: string) => {
      const targetToken = tokenOverride ?? accessToken;
      if (
        systemConfigSheetUrl &&
        targetToken &&
        hasLoadedSystemConfigForUrlRef.current === systemConfigSheetUrl &&
        !isHydratingSystemConfigRef.current
      ) {
        void pushSystemConfigToSheet(systemConfigSheetUrl, targetToken);
      }
    },
    [accessToken, pushSystemConfigToSheet, systemConfigSheetUrl]
  );

  const syncSystemConfigFromSheet = useCallback(
    async (urlOverride?: string, tokenOverride?: string): Promise<boolean> => {
      const targetUrl = urlOverride ?? systemConfigSheetUrl;
      const targetToken = tokenOverride ?? accessToken;
      if (!targetUrl || !targetToken) return false;

      setIsSyncingSystemConfig(true);
      setSystemConfigError(null);
      try {
        const res = await fetchSystemConfigFromSheet(targetUrl, targetToken);
        setSystemConfigMeta(res.metadata);

        if (res.config) {
          isHydratingSystemConfigRef.current = true;
          const cfg = res.config;

          const prevSnap = latestSystemConfigRef.current;
          const nextSnap = { ...prevSnap };
          let needsLinkBackfill = false;
          if (cfg.seller) {
            const nextSeller: SellerProfile = { ...DEFAULT_SELLER_PROFILE, ...cfg.seller };
            nextSnap.seller = nextSeller;
            setSeller(nextSeller);
            saveSellerProfile(nextSeller);
          }
          if (cfg.catalog) {
            mergeCustomCatalogSnapshot(cfg.catalog);
            setCatalogVersion((v) => v + 1);
          }
          if (cfg.dailySeq) {
            mergeDailyQuoteSeqMap(cfg.dailySeq);
          }
          if (cfg.pdfPrefs) {
            nextSnap.fitPdfToPages = cfg.pdfPrefs.fitToPages;
            nextSnap.targetPdfPages = cfg.pdfPrefs.targetPages;
            setFitPdfToPages(cfg.pdfPrefs.fitToPages);
            setTargetPdfPages(cfg.pdfPrefs.targetPages);
            savePdfExportPrefs(cfg.pdfPrefs);
          }
          if (cfg.quotationDefaults) {
            const nextDefaults: QuotationDefaults = {
              ...DEFAULT_QUOTATION_DEFAULTS,
              ...cfg.quotationDefaults,
            };
            nextSnap.quotationDefaults = nextDefaults;
            setQuotationDefaults(nextDefaults);
            saveQuotationDefaults(nextDefaults);
          }
          if (cfg.bbgnDefaults) {
            const nextBbgnDefaults: BbgnDefaults = {
              ...DEFAULT_BBGN_DEFAULTS,
              ...cfg.bbgnDefaults,
            };
            nextSnap.bbgnDefaults = nextBbgnDefaults;
            setBbgnDefaults(nextBbgnDefaults);
            saveBbgnDefaults(nextBbgnDefaults);
          }
          if (cfg.hdnDefaults) {
            const nextHdnDefaults: HdnDefaults = {
              ...DEFAULT_HDN_DEFAULTS,
              ...cfg.hdnDefaults,
              serial: cfg.hdnDefaults.serial?.trim() || DEFAULT_HDN_DEFAULTS.serial,
              paymentMethod:
                cfg.hdnDefaults.paymentMethod?.trim() || DEFAULT_HDN_DEFAULTS.paymentMethod,
            };
            nextSnap.hdnDefaults = nextHdnDefaults;
            setHdnDefaults(nextHdnDefaults);
            saveHdnDefaults(nextHdnDefaults);
          }
          const links = cfg.sheetLinks ?? {};
          const remoteCustomersUrl = (links.customersUrl ?? '').trim();
          if (remoteCustomersUrl) {
            saveGoogleSheetUrl(remoteCustomersUrl);
            setSheetUrl(remoteCustomersUrl);
            nextSnap.sheetUrl = remoteCustomersUrl;
          } else if (prevSnap.sheetUrl.trim()) {
            needsLinkBackfill = true;
          }
          const remoteCustomersTab = (links.customersTab ?? '').trim();
          if (remoteCustomersTab) {
            saveGoogleSheetTab(remoteCustomersTab);
            setSelectedSheetTab(remoteCustomersTab);
            nextSnap.selectedSheetTab = remoteCustomersTab;
          } else if (prevSnap.selectedSheetTab.trim()) {
            needsLinkBackfill = true;
          }
          const remoteUnifiedUrl = (links.unifiedDataSheetUrl ?? '').trim();
          if (remoteUnifiedUrl) {
            saveUnifiedDataSheetUrl(remoteUnifiedUrl);
            setUnifiedDataSheetUrl(remoteUnifiedUrl);
            saveQuotationSheetUrl(remoteUnifiedUrl);
            setQuotationSheetUrl(remoteUnifiedUrl);
            saveQuotationLookupSheetUrl(remoteUnifiedUrl);
            setQuotationLookupSheetUrl(remoteUnifiedUrl);
            saveHistoryStoreSheetUrl(remoteUnifiedUrl);
            setHistoryStoreSheetUrl(remoteUnifiedUrl);
            saveHistoryLookupSheetUrl(remoteUnifiedUrl);
            setHistoryLookupSheetUrl(remoteUnifiedUrl);
            nextSnap.unifiedDataSheetUrl = remoteUnifiedUrl;
            nextSnap.quotationSheetUrl = remoteUnifiedUrl;
            nextSnap.quotationLookupSheetUrl = remoteUnifiedUrl;
            nextSnap.historyStoreSheetUrl = remoteUnifiedUrl;
            nextSnap.historyLookupSheetUrl = remoteUnifiedUrl;
          } else {
            if (prevSnap.unifiedDataSheetUrl.trim()) {
              needsLinkBackfill = true;
            }
            if (links.quotationUrl?.trim()) {
              const qUrl = links.quotationUrl.trim();
              saveQuotationSheetUrl(qUrl);
              setQuotationSheetUrl(qUrl);
              nextSnap.quotationSheetUrl = qUrl;
            }
            if (links.quotationLookupUrl?.trim()) {
              const qlUrl = links.quotationLookupUrl.trim();
              saveQuotationLookupSheetUrl(qlUrl);
              setQuotationLookupSheetUrl(qlUrl);
              nextSnap.quotationLookupSheetUrl = qlUrl;
            }
            if (links.historyStoreUrl?.trim()) {
              const hsUrl = links.historyStoreUrl.trim();
              saveHistoryStoreSheetUrl(hsUrl);
              setHistoryStoreSheetUrl(hsUrl);
              nextSnap.historyStoreSheetUrl = hsUrl;
            }
            if (links.historyLookupUrl?.trim()) {
              const hlUrl = links.historyLookupUrl.trim();
              saveHistoryLookupSheetUrl(hlUrl);
              setHistoryLookupSheetUrl(hlUrl);
              nextSnap.historyLookupSheetUrl = hlUrl;
            }
          }
          if (links.quotationTab?.trim()) {
            const qTab = links.quotationTab.trim();
            saveQuotationSheetTab(qTab);
            setQuotationSheetTab(qTab);
            nextSnap.quotationSheetTab = qTab;
          } else if (prevSnap.quotationSheetTab.trim()) {
            needsLinkBackfill = true;
          }
          if (links.quotationLookupTab !== undefined) {
            saveQuotationLookupTab(links.quotationLookupTab);
            setQuotationLookupTab(links.quotationLookupTab);
            nextSnap.quotationLookupTab = links.quotationLookupTab;
          } else if (prevSnap.quotationLookupTab.trim()) {
            needsLinkBackfill = true;
          }
          if (links.historyStoreTab?.trim()) {
            const hsTab = links.historyStoreTab.trim();
            saveHistoryStoreTab(hsTab);
            setHistoryStoreTab(hsTab);
            nextSnap.historyStoreTab = hsTab;
          } else if (prevSnap.historyStoreTab.trim()) {
            needsLinkBackfill = true;
          }
          if (links.historyLookupTab !== undefined) {
            saveHistoryLookupTab(links.historyLookupTab);
            setHistoryLookupTab(links.historyLookupTab);
            nextSnap.historyLookupTab = links.historyLookupTab;
          } else if (prevSnap.historyLookupTab.trim()) {
            needsLinkBackfill = true;
          }

          latestSystemConfigRef.current = nextSnap;
          setSystemConfigLastSyncedAt(cfg.updatedAt);
          hasLoadedSystemConfigForUrlRef.current = targetUrl;
          window.setTimeout(() => {
            isHydratingSystemConfigRef.current = false;
          }, 100);
          if (needsLinkBackfill) {
            void pushSystemConfigToSheet(targetUrl, targetToken, cfg.updatedAt);
          }
          return true;
        }

        // First-time connection to an empty sheet: initialize _SYSTEM_CONFIG with current settings
        const pushed = await pushSystemConfigToSheet(targetUrl, targetToken);
        if (pushed) {
          hasLoadedSystemConfigForUrlRef.current = targetUrl;
        }
        return pushed;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setSystemConfigMeta(null);
        setSystemConfigError(
          err instanceof Error
            ? err.message
            : 'Không tải được dữ liệu từ Google Sheet Cấu hình hệ thống.'
        );
        return false;
      } finally {
        setIsSyncingSystemConfig(false);
      }
    },
    [accessToken, pushSystemConfigToSheet, systemConfigSheetUrl]
  );

  const handleCatalogUpdated = useCallback(() => {
    setCatalogVersion((v) => v + 1);
    void pushAppConfigToSheet();
  }, [pushAppConfigToSheet]);

  const syncFromGoogleSheet = useCallback(
    async (
      urlOverride?: string,
      tokenOverride?: string,
      tabOverride?: string
    ): Promise<boolean> => {
      const targetUrl = urlOverride ?? sheetUrl;
      const targetToken = tokenOverride ?? accessToken;
      const targetTab = tabOverride ?? selectedSheetTab;

      if (!targetUrl || !targetToken) {
        return false;
      }

      setIsSyncingSheet(true);
      setSheetSyncError(null);
      try {
        const res = await fetchCustomersFromSheet(
          targetUrl,
          targetToken,
          targetTab || undefined
        );
        setSheetMeta(res.metadata);
        setSelectedSheetTab(res.metadata.sheetTitle);
        saveGoogleSheetTab(res.metadata.sheetTitle);
        setCustomers(res.customers);
        saveCustomersToStorage(res.customers, { skipLocalStorage: true });
        return true;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setSheetSyncError(
          err instanceof Error ? err.message : 'Không tải được dữ liệu từ Google Sheet.'
        );
        return false;
      } finally {
        setIsSyncingSheet(false);
      }
    },
    [accessToken, selectedSheetTab, sheetUrl]
  );

  const syncQuotationSheetMeta = useCallback(
    async (
      urlOverride?: string,
      tokenOverride?: string,
      tabOverride?: string
    ): Promise<boolean> => {
      const targetUrl = urlOverride ?? quotationSheetUrl;
      const targetToken = tokenOverride ?? accessToken;
      const targetTab = tabOverride ?? quotationSheetTab;

      if (!targetUrl || !targetToken) {
        return false;
      }

      setIsSyncingQuotationSheet(true);
      setQuotationSheetError(null);
      try {
        const res = await fetchQuotationHistoryFromSheet(
          targetUrl,
          targetToken,
          targetTab || undefined,
          targetTab ? { singleTabOnly: true } : undefined
        );
        setQuotationSheetMeta(res.metadata);
        setUnifiedDataSheetMeta(res.metadata);
        setQuotationSheetTab(res.metadata.sheetTitle);
        saveQuotationSheetTab(res.metadata.sheetTitle);
        setQuotationHistory(res.records);
        return true;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setQuotationSheetMeta(null);
        setQuotationSheetError(
          err instanceof Error
            ? err.message
            : 'Không tải được lịch sử từ Google Sheet Thông tin báo giá.'
        );
        return false;
      } finally {
        setIsSyncingQuotationSheet(false);
      }
    },
    [accessToken, quotationSheetTab, quotationSheetUrl]
  );

  const syncQuotationLookupFromSheet = useCallback(
    async (urlOverride?: string, tokenOverride?: string, tabOverride?: string): Promise<boolean> => {
      const targetUrl = urlOverride ?? quotationLookupSheetUrl;
      const targetToken = tokenOverride ?? accessToken;
      const targetTab = (tabOverride ?? quotationLookupTab).trim();
      const mainTabNorm = quotationSheetTab.trim().normalize('NFC').toLocaleLowerCase('vi');
      const secondaryNorm = targetTab.normalize('NFC').toLocaleLowerCase('vi');
      const isSameFile = Boolean(
        targetUrl && quotationSheetUrl && targetUrl.trim() === quotationSheetUrl.trim()
      );
      if (!targetUrl || !targetToken) return false;
      if (isSameFile && (!targetTab || secondaryNorm === mainTabNorm)) {
        setQuotationLookupHistory([]);
        return true;
      }

      setIsSyncingQuotationLookup(true);
      setQuotationLookupError(null);
      try {
        // Read-only fetch for duplicate detection; never writes or alters config on this sheet
        const res = await fetchQuotationHistoryFromSheet(
          targetUrl,
          targetToken,
          targetTab || undefined,
          targetTab ? { singleTabOnly: true } : undefined
        );
        setQuotationLookupMeta(res.metadata);
        setQuotationLookupHistory(
          res.records.map((r) => ({ ...r, id: `lookup-${r.id}` }))
        );
        return true;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setQuotationLookupMeta(null);
        setQuotationLookupError(
          err instanceof Error
            ? err.message
            : 'Không tải được dữ liệu từ Google Sheet Cảnh báo trùng hạng mục.'
        );
        return false;
      } finally {
        setIsSyncingQuotationLookup(false);
      }
    },
    [accessToken, quotationLookupSheetUrl, quotationLookupTab, quotationSheetTab, quotationSheetUrl]
  );

  const archivedQuotesRef = useRef<ArchivedQuotation[]>(archivedQuotes);
  const historyLookupQuotesRef = useRef<ArchivedQuotation[]>(historyLookupQuotes);
  useEffect(() => {
    archivedQuotesRef.current = archivedQuotes;
  }, [archivedQuotes]);
  useEffect(() => {
    historyLookupQuotesRef.current = historyLookupQuotes;
  }, [historyLookupQuotes]);

  const mergeIndexWithCachedDrafts = (
    indexQuotes: ArchivedQuotation[],
    cachedQuotes: ArchivedQuotation[]
  ): ArchivedQuotation[] => {
    const cachedById = new Map<string, ArchivedQuotation>();
    for (const c of cachedQuotes) {
      if (
        c.draft ||
        c.bbgnDraft ||
        (c.bbgnDrafts && c.bbgnDrafts.length > 0) ||
        c.hdnDraft ||
        (c.hdnDrafts && c.hdnDrafts.length > 0)
      ) {
        cachedById.set(c.id, c);
      }
    }
    return indexQuotes.map((item) => {
      const prev = cachedById.get(item.id);
      if (!prev) return item;
      const keepDraft = Boolean(prev.draft && prev.updatedAt === item.updatedAt);
      const keepBbgnDraft = Boolean(
        (prev.bbgnDraft || (prev.bbgnDrafts && prev.bbgnDrafts.length > 0)) &&
          (prev.bbgnUpdatedAt === item.bbgnUpdatedAt || prev.updatedAt === item.updatedAt)
      );
      const keepHdnDraft = Boolean(
        (prev.hdnDraft || (prev.hdnDrafts && prev.hdnDrafts.length > 0)) &&
          (prev.hdnUpdatedAt === item.hdnUpdatedAt || prev.updatedAt === item.updatedAt)
      );
      if (!keepDraft && !keepBbgnDraft && !keepHdnDraft) return item;
      return {
        ...item,
        ...(keepDraft && prev.draft ? { itemCount: prev.draft.items.length, draft: prev.draft } : {}),
        ...(keepBbgnDraft && prev.bbgnDraft ? { bbgnDraft: prev.bbgnDraft } : {}),
        ...(keepBbgnDraft && prev.bbgnDrafts && prev.bbgnDrafts.length > 0
          ? { bbgnDrafts: prev.bbgnDrafts }
          : {}),
        ...(keepHdnDraft && prev.hdnDraft ? { hdnDraft: prev.hdnDraft, hasHdn: true } : {}),
        ...(keepHdnDraft && prev.hdnDrafts && prev.hdnDrafts.length > 0
          ? { hdnDrafts: prev.hdnDrafts, hdnCount: prev.hdnDrafts.length }
          : {}),
        ...(keepHdnDraft && prev.hdnTotalAmount !== undefined
          ? { hdnTotalAmount: prev.hdnTotalAmount }
          : {}),
        ...(keepHdnDraft && prev.hdnCompleted !== undefined
          ? { hdnCompleted: prev.hdnCompleted }
          : {}),
      };
    });
  };

  const MAX_FULL_SYNC_RECORDS = 100;
  const MAX_CACHED_LOOKUP_DRAFTS = 100;
  const primaryDraftLruRef = useRef<string[]>([]);
  const lookupDraftLruRef = useRef<string[]>([]);
  const hydrateSeqRef = useRef<number>(0);
  const syncedPrimaryQuotationKeyRef = useRef<string>('');
  const syncedQuotationLookupKeyRef = useRef<string>('');
  const syncedHistoryStoreKeyRef = useRef<string>('');
  const syncedHistoryLookupKeyRef = useRef<string>('');

  const stripQuoteToIndexOnly = (q: ArchivedQuotation): ArchivedQuotation => {
    if (
      !q.draft &&
      !q.bbgnDraft &&
      !(q.bbgnDrafts && q.bbgnDrafts.length > 0) &&
      !q.hdnDraft &&
      !(q.hdnDrafts && q.hdnDrafts.length > 0)
    ) {
      return q;
    }
    const {
      draft: _removed,
      bbgnDraft: _removedBbgn,
      bbgnDrafts: _removedBbgns,
      hdnDraft: _removedHdn,
      hdnDrafts: _removedHdns,
      ...indexOnly
    } = q;
    return { ...indexOnly, itemCount: q.hasBbgn ? q.itemCount : 0 };
  };

  const isQuoteFullyHydrated = (q: ArchivedQuotation): boolean => {
    if (q.recordType === 'bbgn') return Boolean(q.bbgnDraft);
    if (q.recordType === 'hdn') return Boolean(q.hdnDraft);
    if (!q.draft) return false;
    const hasExpectedBatches =
      !q.hasBbgn ||
      Boolean(q.bbgnDrafts && q.bbgnDrafts.length > 0) ||
      Boolean(q.bbgnDraft && (q.bbgnCount ?? 1) <= 1);
    const isPointerOnlyHdn = Boolean(q.hdnPrimaryRowId || q.hdnPointer);
    const hasExpectedHdn =
      !q.hasHdn ||
      isPointerOnlyHdn ||
      Boolean(q.hdnDrafts && q.hdnDrafts.length > 0) ||
      Boolean(q.hdnDraft && (q.hdnCount ?? 1) <= 1);
    return hasExpectedBatches && hasExpectedHdn;
  };

  const applyHydratedDraftToRecord = (
    base: ArchivedQuotation,
    loaded: HydratedStoreQuoteDraft
  ): ArchivedQuotation => {
    const isStandaloneBbgn = Boolean(loaded.isStandaloneBbgn || base.recordType === 'bbgn');
    const isStandaloneHdn = Boolean(loaded.isStandaloneHdn || base.recordType === 'hdn');
    const resolvedBatches =
      loaded.bbgnDrafts && loaded.bbgnDrafts.length > 0
        ? loaded.bbgnDrafts
        : loaded.bbgnDraft
          ? [loaded.bbgnDraft]
          : [];
    const resolvedHdns =
      loaded.hdnDrafts && loaded.hdnDrafts.length > 0
        ? loaded.hdnDrafts
        : loaded.hdnDraft
          ? [loaded.hdnDraft]
          : [];
    const resolvedHdnTotal =
      resolvedHdns.length > 0
        ? resolvedHdns.reduce((sum, h) => sum + computeHdnDraftGrandTotal(h), 0)
        : base.hdnTotalAmount;
    return {
      ...base,
      rowNumber: loaded.rowNumber,
      itemCount:
        isStandaloneBbgn && loaded.bbgnDraft
          ? loaded.bbgnDraft.items.length
          : isStandaloneHdn && loaded.hdnDraft
            ? loaded.hdnDraft.items.length
            : loaded.draft.items.length,
      draft: loaded.draft,
      ...(loaded.bbgnDraft ? { bbgnDraft: loaded.bbgnDraft, hasBbgn: true } : {}),
      ...(resolvedBatches.length > 0
        ? { bbgnDrafts: resolvedBatches, bbgnCount: resolvedBatches.length }
        : {}),
      ...(loaded.bbgnCompleted !== undefined ? { bbgnCompleted: loaded.bbgnCompleted } : {}),
      ...(loaded.hdnDraft ? { hdnDraft: loaded.hdnDraft, hasHdn: true } : {}),
      ...(resolvedHdns.length > 0
        ? { hdnDrafts: resolvedHdns, hdnCount: resolvedHdns.length, hasHdn: true }
        : {}),
      ...(resolvedHdnTotal !== undefined ? { hdnTotalAmount: resolvedHdnTotal } : {}),
      ...(loaded.hdnCompleted !== undefined ? { hdnCompleted: loaded.hdnCompleted } : {}),
      ...(loaded.hdnPointer
        ? {
            hdnPointer: loaded.hdnPointer,
            hdnPrimaryRowId: loaded.hdnPointer.primaryRowId,
            hasHdn: true,
          }
        : {}),
      ...(isStandaloneBbgn
        ? { recordType: 'bbgn' as const }
        : isStandaloneHdn
          ? { recordType: 'hdn' as const }
          : {}),
    };
  };

  const hydrateTopRecentAcrossStores = useCallback(
    async (
      primaryList: ArchivedQuotation[],
      lookupList: ArchivedQuotation[],
      token: string
    ): Promise<void> => {
      const mySeq = ++hydrateSeqRef.current;

      type CombinedRef = { isLookup: boolean; record: ArchivedQuotation };
      const seenIds = new Set<string>();
      const seenNums = new Set<string>();
      const combined: CombinedRef[] = [];

      for (const q of primaryList) {
        seenIds.add(q.id);
        const qn = q.quoteNumber.trim().toUpperCase();
        if (qn) seenNums.add(qn);
        combined.push({ isLookup: false, record: q });
      }
      for (const q of lookupList) {
        const qn = q.quoteNumber.trim().toUpperCase();
        if (seenIds.has(q.id) || (qn && seenNums.has(qn))) continue;
        seenIds.add(q.id);
        if (qn) seenNums.add(qn);
        combined.push({ isLookup: true, record: q });
      }

      combined.sort((a, b) => {
        const cmpDate = (b.record.quoteDate || '').localeCompare(a.record.quoteDate || '');
        if (cmpDate !== 0) return cmpDate;
        const cmpUpd = (b.record.updatedAt || '').localeCompare(a.record.updatedAt || '');
        if (cmpUpd !== 0) return cmpUpd;
        return (b.record.rowNumber ?? 0) - (a.record.rowNumber ?? 0);
      });

      const topEntries = combined.slice(0, MAX_FULL_SYNC_RECORDS);
      const keepPrimaryIds = new Set<string>();
      const keepLookupIds = new Set<string>();
      const groups = new Map<
        string,
        {
          url: string;
          tab: string;
          isLookup: boolean;
          targets: Array<{ id: string; rowNumber?: number }>;
        }
      >();

      for (const entry of topEntries) {
        if (entry.isLookup) keepLookupIds.add(entry.record.id);
        else keepPrimaryIds.add(entry.record.id);

        if (isQuoteFullyHydrated(entry.record)) continue;
        if (!entry.record.rowNumber || entry.record.rowNumber < 2) continue;

        const url = (
          entry.record.sourceSheetUrl ||
          (entry.isLookup ? historyLookupSheetUrl : historyStoreSheetUrl)
        ).trim();
        const tab = (
          entry.record.sourceStoreTab ||
          (entry.isLookup ? historyLookupTab || historyStoreTab : historyStoreTab)
        ).trim();
        if (!url) continue;

        const groupKey = `${entry.isLookup ? 'L' : 'P'}::${url}::${tab}`;
        let group = groups.get(groupKey);
        if (!group) {
          group = { url, tab, isLookup: entry.isLookup, targets: [] };
          groups.set(groupKey, group);
        }
        group.targets.push({ id: entry.record.id, rowNumber: entry.record.rowNumber });
      }

      const hydratedPrimaryMap = new Map<string, HydratedStoreQuoteDraft>();
      const hydratedLookupMap = new Map<string, HydratedStoreQuoteDraft>();

      for (const group of groups.values()) {
        try {
          const batchRes = await fetchArchivedQuoteDraftsBatchFromSheet(
            group.url,
            token,
            group.targets,
            group.tab
          );
          const dest = group.isLookup ? hydratedLookupMap : hydratedPrimaryMap;
          for (const [id, data] of batchRes.entries()) {
            dest.set(id, data);
          }
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            clearCachedAccessToken();
            setAccessToken(null);
            setNeedsAuth(true);
            return;
          }
          // Non-fatal: keep index entries if background hydration fails for a group
        }
      }

      if (hydrateSeqRef.current !== mySeq) return;

      const latestPrimary = archivedQuotesRef.current.length > 0 ? archivedQuotesRef.current : primaryList;
      const latestLookup = historyLookupQuotesRef.current.length > 0 ? historyLookupQuotesRef.current : lookupList;

      const nextPrimary = latestPrimary.map((q) => {
        if (!keepPrimaryIds.has(q.id)) return stripQuoteToIndexOnly(q);
        const loaded = hydratedPrimaryMap.get(q.id);
        return loaded ? applyHydratedDraftToRecord(q, loaded) : q;
      });
      const nextLookup = latestLookup.map((q) => {
        if (!keepLookupIds.has(q.id)) return stripQuoteToIndexOnly(q);
        const loaded = hydratedLookupMap.get(q.id);
        return loaded ? applyHydratedDraftToRecord(q, loaded) : q;
      });

      primaryDraftLruRef.current = [...keepPrimaryIds];
      lookupDraftLruRef.current = [...keepLookupIds];

      archivedQuotesRef.current = nextPrimary;
      setArchivedQuotes(nextPrimary);
      if (!saveArchivedQuotesToStorage(nextPrimary, MAX_FULL_SYNC_RECORDS)) {
        setQuotationHistoryStatus({
          kind: 'warning',
          text: 'Bộ nhớ trình duyệt (localStorage) đã đầy nên không thể lưu bản đệm các đơn gần nhất trên máy. Dữ liệu trên Google Sheet vẫn an toàn.',
        });
      }

      if (latestLookup.length > 0) {
        historyLookupQuotesRef.current = nextLookup;
        setHistoryLookupQuotes(nextLookup);
      }
    },
    [historyLookupSheetUrl, historyLookupTab, historyStoreSheetUrl, historyStoreTab]
  );

  const applyDraftLru = useCallback(
    (
      quotes: ArchivedQuotation[],
      lruRef: React.MutableRefObject<string[]>,
      touchId: string | null,
      limit: number
    ): ArchivedQuotation[] => {
      const hydratedById = new Map<string, ArchivedQuotation>();
      for (const q of quotes) {
        if (q.draft || q.bbgnDraft || (q.bbgnDrafts && q.bbgnDrafts.length > 0) || q.hdnDraft) {
          hydratedById.set(q.id, q);
        }
      }

      const tracked = new Set<string>();
      const nextLru: string[] = [];
      for (const id of lruRef.current) {
        if (id !== touchId && hydratedById.has(id) && !tracked.has(id)) {
          tracked.add(id);
          nextLru.push(id);
        }
      }

      // Seed any untracked hydrated entries oldest-first so newest stay retained longer
      const untracked = [...hydratedById.values()]
        .filter((q) => q.id !== touchId && !tracked.has(q.id))
        .sort((a, b) => {
          const cmpDate = (a.quoteDate || '').localeCompare(b.quoteDate || '');
          if (cmpDate !== 0) return cmpDate;
          return (a.updatedAt || '').localeCompare(b.updatedAt || '');
        });
      for (const q of untracked) {
        tracked.add(q.id);
        nextLru.push(q.id);
      }

      if (touchId && hydratedById.has(touchId)) {
        nextLru.push(touchId);
      }

      const evictedIds = new Set<string>();
      while (nextLru.length > limit) {
        const oldest = nextLru.shift();
        if (oldest) evictedIds.add(oldest);
      }
      lruRef.current = nextLru;

      if (evictedIds.size === 0) return quotes;
      return quotes.map((q) => (evictedIds.has(q.id) ? stripQuoteToIndexOnly(q) : q));
    },
    []
  );

  const pruneLocalRecordsAgainstSheet = useCallback(
    (
      primaryQuotes: ArchivedQuotation[],
      lookupQuotes: ArchivedQuotation[],
      lookupSheetUrlIfPending?: string
    ) => {
      const validIds = new Set<string>();
      const validBbgnSigs = new Set<string>();
      const validHdnSigs = new Set<string>();
      for (const q of [...primaryQuotes, ...lookupQuotes]) {
        const cleanId = q.id.startsWith('lookup-') ? q.id.slice('lookup-'.length) : q.id;
        validIds.add(q.id);
        validIds.add(cleanId);
        if (q.hasBbgn || q.recordType === 'bbgn') {
          if (q.bbgnDrafts && q.bbgnDrafts.length > 0) {
            for (const b of q.bbgnDrafts) {
              if (b.bbgnBatchId) validIds.add(`${cleanId}::${b.bbgnBatchId}`);
              const bn = b.bbgnNumber.trim().toLocaleUpperCase('vi');
              if (bn) validBbgnSigs.add(`${b.bbgnDate}||${bn}`);
            }
          } else {
            const bn = (q.bbgnNumber || q.bbgnDraft?.bbgnNumber || '')
              .trim()
              .toLocaleUpperCase('vi');
            const bd = (q.bbgnDate || q.bbgnDraft?.bbgnDate || q.quoteDate || '').trim();
            if (bn) validBbgnSigs.add(`${bd}||${bn}`);
          }
        }
        if (q.hasHdn || q.recordType === 'hdn') {
          if (q.hdnDrafts && q.hdnDrafts.length > 0) {
            for (const h of q.hdnDrafts) {
              const key = getHdnIdentityKey(h);
              if (key) validHdnSigs.add(key);
            }
          }
          const s = (q.hdnSerial || q.hdnDraft?.serial || '1C26TYY').trim().toUpperCase();
          const n = (q.hdnNumber || q.hdnDraft?.invoiceNumber || (q.recordType === 'hdn' ? q.quoteNumber : ''))
            .trim()
            .toUpperCase();
          const d = (q.hdnDate || q.hdnDraft?.invoiceDate || q.quoteDate || '').trim();
          if (n) validHdnSigs.add(`${s}|${n}|${d}`);
        }
      }
      const pendingLookupUrl = (lookupSheetUrlIfPending || '').trim();
      const isFromPendingLookup = (srcUrl?: string) =>
        Boolean(pendingLookupUrl && srcUrl && srcUrl.trim() === pendingLookupUrl);

      setSavedBbgns((prev) => {
        const next = prev.filter((rec) => {
          if (isFromPendingLookup(rec.sourceSheetUrl)) return true;
          const cleanId = rec.id.startsWith('lookup-') ? rec.id.slice('lookup-'.length) : rec.id;
          const cleanSrc = (rec.sourceArchivedId || '').replace(/^lookup-/, '');
          const baseId = cleanId.includes('::') ? cleanId.split('::')[0]! : cleanId;
          const sig = rec.bbgnNumber
            ? `${rec.bbgnDate}||${rec.bbgnNumber.trim().toLocaleUpperCase('vi')}`
            : '';
          return (
            validIds.has(rec.id) ||
            validIds.has(cleanId) ||
            (cleanSrc && validIds.has(cleanSrc)) ||
            (baseId && validIds.has(baseId)) ||
            (sig && validBbgnSigs.has(sig))
          );
        });
        if (next.length !== prev.length) {
          saveArchivedBbgnsToStorage(next, MAX_LOCAL_ARCHIVED_BBGNS);
          return next;
        }
        return prev;
      });

      setSavedHdns((prev) => {
        const next = prev.filter((rec) => {
          if (legacyHdnIdsRef.current.has(rec.id)) return true;
          if (isFromPendingLookup(rec.sourceSheetUrl)) return true;
          const cleanId = rec.id.startsWith('lookup-') ? rec.id.slice('lookup-'.length) : rec.id;
          const cleanSrc = (rec.sourceArchivedId || '').replace(/^lookup-/, '');
          const cleanPrimary = (rec.primaryRowId || '').replace(/^lookup-/, '');
          const sig = rec.invoiceNumber
            ? `${(rec.serial || '1C26TYY').trim().toUpperCase()}|${rec.invoiceNumber.trim().toUpperCase()}|${(rec.invoiceDate || '').trim()}`
            : '';
          // If _TitanHdnStore has not responded yet, keep non-quote-store legacy records until it does
          const isQuoteStoreRecord =
            rec.id.startsWith('hdn|') ||
            rec.id.startsWith('hdn-row|') ||
            Boolean(cleanSrc) ||
            Boolean(cleanPrimary);
          if (!hdnStoreSyncedRef.current && !isQuoteStoreRecord) return true;
          return (
            validIds.has(rec.id) ||
            validIds.has(cleanId) ||
            (cleanSrc && validIds.has(cleanSrc)) ||
            (cleanPrimary && validIds.has(cleanPrimary)) ||
            (sig && validHdnSigs.has(sig))
          );
        });
        if (next.length !== prev.length) {
          saveArchivedHdnsToStorage(next, MAX_LOCAL_ARCHIVED_HDNS);
          return next;
        }
        return prev;
      });
    },
    []
  );

  const syncHistoryLookupFromSheet = useCallback(
    async (urlOverride?: string, tokenOverride?: string, tabOverride?: string): Promise<boolean> => {
      const targetUrl = urlOverride ?? historyLookupSheetUrl;
      const targetToken = tokenOverride ?? accessToken;
      const targetTab = (tabOverride ?? historyLookupTab).trim();
      const mainTabNorm = historyStoreTab.trim().normalize('NFC').toLocaleLowerCase('vi');
      const secTabNorm = targetTab.normalize('NFC').toLocaleLowerCase('vi');
      const isSameFile = Boolean(
        targetUrl && historyStoreSheetUrl && targetUrl.trim() === historyStoreSheetUrl.trim()
      );
      if (!targetUrl || !targetToken) return false;
      if (isSameFile && (!targetTab || secTabNorm === mainTabNorm)) {
        historyLookupSyncedRef.current = true;
        historyLookupQuotesRef.current = [];
        setHistoryLookupQuotes([]);
        return true;
      }

      setIsSyncingHistoryLookup(true);
      setHistoryLookupError(null);
      try {
        // Lightweight index fetch (columns A–C), then hydrate top 100 newest combined
        const res = await fetchArchivedQuoteIndexFromSheet(
          targetUrl,
          targetToken,
          targetTab || '_TitanQuoteStore'
        );
        const merged = mergeIndexWithCachedDrafts(res.quotes, historyLookupQuotesRef.current);
        syncedHistoryLookupKeyRef.current = `${targetToken}::${targetUrl}::${targetTab}`;
        historyLookupSyncedRef.current = true;
        historyLookupQuotesRef.current = merged;
        setHistoryLookupMeta(res.metadata);
        setHistoryLookupQuotes(merged);
        if (historyStoreSyncedRef.current) {
          pruneLocalRecordsAgainstSheet(archivedQuotesRef.current, merged);
        }
        void hydrateTopRecentAcrossStores(archivedQuotesRef.current, merged, targetToken);
        return true;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setHistoryLookupMeta(null);
        setHistoryLookupError(
          err instanceof Error
            ? err.message
            : 'Không tải được dữ liệu từ Google Sheet Tra cứu Đơn hàng.'
        );
        return false;
      } finally {
        setIsSyncingHistoryLookup(false);
      }
    },
    [
      accessToken,
      hydrateTopRecentAcrossStores,
      historyLookupSheetUrl,
      historyLookupTab,
      historyStoreSheetUrl,
      historyStoreTab,
      pruneLocalRecordsAgainstSheet,
    ]
  );

  const syncHistoryStoreFromSheet = useCallback(
    async (urlOverride?: string, tokenOverride?: string, tabOverride?: string): Promise<boolean> => {
      const targetUrl = urlOverride ?? historyStoreSheetUrl;
      const targetToken = tokenOverride ?? accessToken;
      const targetTab = (tabOverride ?? historyStoreTab).trim() || '_TitanQuoteStore';
      if (!targetUrl || !targetToken) return false;

      setIsSyncingHistoryStore(true);
      setHistoryStoreError(null);
      try {
        // Lightweight index fetch (columns A–C), then hydrate top 100 newest combined across main + secondary
        const res = await fetchArchivedQuoteIndexFromSheet(targetUrl, targetToken, targetTab);
        const merged = mergeIndexWithCachedDrafts(res.quotes, archivedQuotesRef.current);
        historyStoreSyncedRef.current = true;
        setHasSyncedHistoryStore(true);
        archivedQuotesRef.current = merged;
        setHistoryStoreMeta(res.metadata);
        setUnifiedDataSheetMeta(res.metadata);
        setArchivedQuotes(merged);
        if (merged.length === 0) {
          saveArchivedQuotesToStorage([], MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET);
        }

        const hasDistinctSecondary = Boolean(
          historyLookupSheetUrl.trim() &&
            !(
              historyLookupSheetUrl.trim() === targetUrl.trim() &&
              (!historyLookupTab.trim() ||
                historyLookupTab.trim().normalize('NFC').toLocaleLowerCase('vi') ===
                  targetTab.normalize('NFC').toLocaleLowerCase('vi'))
            )
        );
        pruneLocalRecordsAgainstSheet(
          merged,
          historyLookupQuotesRef.current,
          hasDistinctSecondary && !historyLookupSyncedRef.current ? historyLookupSheetUrl : undefined
        );
        if (
          merged.length < MAX_FULL_SYNC_RECORDS &&
          hasDistinctSecondary &&
          historyLookupQuotesRef.current.length === 0
        ) {
          void syncHistoryLookupFromSheet(historyLookupSheetUrl, targetToken, historyLookupTab);
        } else {
          void hydrateTopRecentAcrossStores(merged, historyLookupQuotesRef.current, targetToken);
        }
        return true;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setHistoryStoreMeta(null);
        setHistoryStoreError(
          err instanceof Error
            ? err.message
            : 'Không tải được dữ liệu từ Google Sheet Lưu và Tra cứu Đơn hàng.'
        );
        return false;
      } finally {
        setIsSyncingHistoryStore(false);
      }
    },
    [
      accessToken,
      historyLookupSheetUrl,
      historyLookupTab,
      historyStoreSheetUrl,
      historyStoreTab,
      hydrateTopRecentAcrossStores,
      pruneLocalRecordsAgainstSheet,
      syncHistoryLookupFromSheet,
    ]
  );

  const syncUnifiedDataMetadata = useCallback(
    async (urlOverride?: string, tokenOverride?: string): Promise<SheetMetadata | null> => {
      const targetUrl = (urlOverride ?? unifiedDataSheetUrl).trim();
      const targetToken = tokenOverride ?? accessToken;
      if (!targetUrl || !targetToken) return null;
      setIsSyncingUnifiedData(true);
      setUnifiedDataError(null);
      try {
        let meta = await getSpreadsheetMetadata(targetUrl, targetToken, undefined, {
          skipCache: true,
        });
        try {
          const sortedRes = await sortUnifiedTabsInSpreadsheet(targetUrl, targetToken);
          meta = sortedRes.metadata;
        } catch {
          // Keep fetched metadata if sorting fails due to transient permissions or race
        }
        setUnifiedDataSheetMeta(meta);
        setQuotationSheetMeta((prev) => prev ?? meta);
        setHistoryStoreMeta((prev) => prev ?? meta);
        return meta;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setUnifiedDataSheetMeta(null);
        setUnifiedDataError(
          err instanceof Error
            ? err.message
            : 'Không đọc được danh sách sheet từ file Google Sheet đã nhập.'
        );
        return null;
      } finally {
        setIsSyncingUnifiedData(false);
      }
    },
    [accessToken, unifiedDataSheetUrl]
  );

  const ensureArchivedQuoteLoaded = useCallback(
    async (archived: ArchivedQuotation): Promise<ArchivedQuotation | null> => {
      const isLookup =
        archived.id.startsWith('lookup-') &&
        !archivedQuotesRef.current.some((q) => q.id === archived.id);
      const sheetId = isLookup ? archived.id.slice('lookup-'.length) : archived.id;

      const hasExpectedBatches =
        !archived.hasBbgn ||
        Boolean(archived.bbgnDrafts && archived.bbgnDrafts.length > 0) ||
        Boolean(archived.bbgnDraft && (archived.bbgnCount ?? 1) <= 1);
      const isPointerOnlyHdn = Boolean(archived.hdnPrimaryRowId || archived.hdnPointer);
      const hasExpectedHdn =
        !archived.hasHdn ||
        isPointerOnlyHdn ||
        Boolean(archived.hdnDrafts && archived.hdnDrafts.length > 0) ||
        Boolean(archived.hdnDraft && (archived.hdnCount ?? 1) <= 1);
      if (
        (archived.recordType === 'bbgn' && archived.bbgnDraft) ||
        (archived.recordType === 'hdn' && archived.hdnDraft) ||
        (archived.recordType !== 'bbgn' &&
          archived.recordType !== 'hdn' &&
          archived.draft &&
          hasExpectedBatches &&
          hasExpectedHdn)
      ) {
        const lruRef = isLookup ? lookupDraftLruRef : primaryDraftLruRef;
        lruRef.current = [...lruRef.current.filter((id) => id !== sheetId), sheetId];
        return archived;
      }

      const targetUrl =
        archived.sourceSheetUrl || (isLookup ? historyLookupSheetUrl : historyStoreSheetUrl);

      if (!accessToken) {
        throw new Error('Vui lòng đăng nhập Google để tải chi tiết báo giá từ Google Sheet.');
      }
      if (!targetUrl) {
        throw new Error('Chưa kết nối Google Sheet để tải chi tiết báo giá này.');
      }

      try {
        const storeTabToUse =
          archived.sourceStoreTab || (isLookup ? historyLookupTab || historyStoreTab : historyStoreTab);
        const loaded = await fetchArchivedQuoteDraftFromSheet(
          targetUrl,
          accessToken,
          {
            id: sheetId,
            ...(archived.rowNumber !== undefined ? { rowNumber: archived.rowNumber } : {}),
          },
          storeTabToUse
        );
        const isStandaloneBbgn = Boolean(loaded.isStandaloneBbgn || archived.recordType === 'bbgn');
        const isStandaloneHdn = Boolean(loaded.isStandaloneHdn || archived.recordType === 'hdn');
        const resolvedBatches =
          loaded.bbgnDrafts && loaded.bbgnDrafts.length > 0
            ? loaded.bbgnDrafts
            : loaded.bbgnDraft
              ? [loaded.bbgnDraft]
              : [];
        const resolvedHdns =
          loaded.hdnDrafts && loaded.hdnDrafts.length > 0
            ? loaded.hdnDrafts
            : loaded.hdnDraft
              ? [loaded.hdnDraft]
              : [];
        const resolvedHdnTotal =
          resolvedHdns.length > 0
            ? resolvedHdns.reduce((sum, h) => sum + computeHdnDraftGrandTotal(h), 0)
            : archived.hdnTotalAmount;
        const hydrated: ArchivedQuotation = {
          ...archived,
          rowNumber: loaded.rowNumber,
          itemCount:
            isStandaloneBbgn && loaded.bbgnDraft
              ? loaded.bbgnDraft.items.length
              : isStandaloneHdn && loaded.hdnDraft
                ? loaded.hdnDraft.items.length
                : loaded.draft.items.length,
          draft: loaded.draft,
          ...(loaded.bbgnDraft ? { bbgnDraft: loaded.bbgnDraft, hasBbgn: true } : {}),
          ...(resolvedBatches.length > 0
            ? { bbgnDrafts: resolvedBatches, bbgnCount: resolvedBatches.length }
            : {}),
          ...(loaded.bbgnCompleted !== undefined ? { bbgnCompleted: loaded.bbgnCompleted } : {}),
          ...(loaded.hdnDraft ? { hdnDraft: loaded.hdnDraft, hasHdn: true } : {}),
          ...(resolvedHdns.length > 0
            ? { hdnDrafts: resolvedHdns, hdnCount: resolvedHdns.length, hasHdn: true }
            : {}),
          ...(resolvedHdnTotal !== undefined ? { hdnTotalAmount: resolvedHdnTotal } : {}),
          ...(loaded.hdnCompleted !== undefined ? { hdnCompleted: loaded.hdnCompleted } : {}),
          ...(loaded.hdnPointer
            ? {
                hdnPointer: loaded.hdnPointer,
                hdnPrimaryRowId: loaded.hdnPointer.primaryRowId,
                hasHdn: true,
              }
            : {}),
          ...(isStandaloneBbgn
            ? { recordType: 'bbgn' as const }
            : isStandaloneHdn
              ? { recordType: 'hdn' as const }
              : {}),
        };
        if (isLookup) {
          const updatedLookup = historyLookupQuotesRef.current.map((q) =>
            q.id === sheetId
              ? {
                  ...q,
                  rowNumber: loaded.rowNumber,
                  itemCount: hydrated.itemCount,
                  draft: loaded.draft,
                  ...(loaded.bbgnDraft ? { bbgnDraft: loaded.bbgnDraft, hasBbgn: true } : {}),
                  ...(resolvedBatches.length > 0
                    ? { bbgnDrafts: resolvedBatches, bbgnCount: resolvedBatches.length }
                    : {}),
                  ...(loaded.bbgnCompleted !== undefined
                    ? { bbgnCompleted: loaded.bbgnCompleted }
                    : {}),
                  ...(loaded.hdnDraft ? { hdnDraft: loaded.hdnDraft, hasHdn: true } : {}),
                  ...(resolvedHdns.length > 0
                    ? { hdnDrafts: resolvedHdns, hdnCount: resolvedHdns.length, hasHdn: true }
                    : {}),
                  ...(resolvedHdnTotal !== undefined ? { hdnTotalAmount: resolvedHdnTotal } : {}),
                  ...(loaded.hdnCompleted !== undefined
                    ? { hdnCompleted: loaded.hdnCompleted }
                    : {}),
                  ...(loaded.hdnPointer
                    ? {
                        hdnPointer: loaded.hdnPointer,
                        hdnPrimaryRowId: loaded.hdnPointer.primaryRowId,
                        hasHdn: true,
                      }
                    : {}),
                  ...(isStandaloneBbgn
                    ? { recordType: 'bbgn' as const }
                    : isStandaloneHdn
                      ? { recordType: 'hdn' as const }
                      : {}),
                }
              : q
          );
          const cappedLookup = applyDraftLru(
            updatedLookup,
            lookupDraftLruRef,
            sheetId,
            MAX_CACHED_LOOKUP_DRAFTS
          );
          historyLookupQuotesRef.current = cappedLookup;
          setHistoryLookupQuotes(cappedLookup);
        } else {
          const updatedPrimary = archivedQuotesRef.current.map((q) =>
            q.id === sheetId ? hydrated : q
          );
          const primaryCacheLimit = historyStoreSheetUrl.trim()
            ? MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET
            : MAX_LOCAL_ARCHIVED_QUOTES;
          const cappedPrimary = applyDraftLru(
            updatedPrimary,
            primaryDraftLruRef,
            sheetId,
            primaryCacheLimit
          );
          archivedQuotesRef.current = cappedPrimary;
          setArchivedQuotes(cappedPrimary);
          saveArchivedQuotesToStorage(cappedPrimary, primaryCacheLimit);
        }
        return hydrated;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        throw err;
      }
    },
    [
      accessToken,
      applyDraftLru,
      historyLookupSheetUrl,
      historyLookupTab,
      historyStoreSheetUrl,
      historyStoreTab,
    ]
  );

  const mergedQuotationHistory = useMemo(() => {
    if (quotationLookupHistory.length === 0) return quotationHistory;
    const seen = new Set<string>();
    const out: QuotationHistoryRecord[] = [];
    for (const r of [...quotationHistory, ...quotationLookupHistory]) {
      const sig = [
        r.quoteNumber.trim().toUpperCase(),
        r.quoteDate.trim(),
        r.customerTaxCode.trim(),
        r.itemName.trim().toLowerCase(),
        r.materialGrade.trim().toLowerCase(),
        r.materialShape.trim().toLowerCase(),
        r.dimensions.trim().toLowerCase(),
        String(r.unitPrice),
      ].join('|');
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push(r);
    }
    return out;
  }, [quotationHistory, quotationLookupHistory]);

  const mergedArchivedQuotes = useMemo(() => {
    if (historyLookupQuotes.length === 0) return archivedQuotes;
    const seenIds = new Set<string>();
    const seenNums = new Set<string>();
    const out: ArchivedQuotation[] = [];
    for (const q of archivedQuotes) {
      seenIds.add(q.id);
      const qn = q.quoteNumber.trim().toUpperCase();
      if (qn) seenNums.add(qn);
      out.push(q);
    }
    for (const q of historyLookupQuotes) {
      const qn = q.quoteNumber.trim().toUpperCase();
      if (seenIds.has(q.id) || (qn && seenNums.has(qn))) continue;
      seenIds.add(q.id);
      if (qn) seenNums.add(qn);
      out.push({ ...q, id: `lookup-${q.id}` });
    }
    return out;
  }, [archivedQuotes, historyLookupQuotes]);

  const mergedArchivedQuotesOnly = useMemo(
    () => mergedArchivedQuotes.filter((q) => q.recordType !== 'bbgn' && q.recordType !== 'hdn'),
    [mergedArchivedQuotes]
  );

  const mergedSavedBbgns = useMemo<ArchivedBbgn[]>(() => {
    const out: ArchivedBbgn[] = [];
    const seenIds = new Set<string>();
    const seenBatchKeys = new Set<string>();

    for (const q of mergedArchivedQuotes) {
      if (!q.hasBbgn && q.recordType !== 'bbgn') continue;
      const isStandalone = q.recordType === 'bbgn' || q.id.startsWith('bbgn|');
      const rawId = q.id.startsWith('lookup-') ? q.id.slice('lookup-'.length) : q.id;
      const quoteKeyDefault = `${q.quoteDate}||${q.quoteNumber.trim().toLocaleUpperCase('vi')}`;

      if (!isStandalone && q.bbgnDrafts && q.bbgnDrafts.length > 0) {
        for (let idx = 0; idx < q.bbgnDrafts.length; idx++) {
          const batchDraft = q.bbgnDrafts[idx]!;
          const batchId = batchDraft.bbgnBatchId || `legacy-${rawId}-${idx + 1}`;
          const batchNumber = batchDraft.deliveryBatchNumber ?? idx + 1;
          const recordKey = `${rawId}::${batchId}`;
          const sig = batchDraft.bbgnNumber
            ? `${batchDraft.bbgnDate}||${batchDraft.bbgnNumber.trim().toLocaleUpperCase('vi')}`
            : '';
          seenIds.add(recordKey);
          seenIds.add(`${q.id}::${batchId}`);
          if (sig) seenBatchKeys.add(sig);
          const batchTotal = batchDraft.items.reduce(
            (sum, it) => sum + computeLineAmounts(it, batchDraft.vatRate).lineTotal,
            0
          );
          out.push({
            id: recordKey,
            ...(q.rowNumber !== undefined ? { rowNumber: q.rowNumber } : {}),
            ...(q.sourceSheetUrl ? { sourceSheetUrl: q.sourceSheetUrl } : {}),
            updatedAt: q.bbgnUpdatedAt || q.updatedAt,
            bbgnNumber: batchDraft.bbgnNumber.trim(),
            bbgnDate: batchDraft.bbgnDate,
            customerName: batchDraft.customerName || q.customerName || '',
            customerTaxCode: batchDraft.customerTaxCode || q.customerTaxCode || '',
            itemCount: batchDraft.items.length,
            totalAmount: batchTotal,
            hideUnitPrice: Boolean(batchDraft.hideUnitPrice),
            batchId,
            batchNumber,
            isDeliveryComplete: Boolean(batchDraft.isDeliveryComplete ?? q.bbgnCompleted),
            isStandalone: false,
            sourceArchivedId: q.id,
            ...(q.rowNumber !== undefined ? { sourceRowNumber: q.rowNumber } : {}),
            sourceQuoteKey: batchDraft.sourceQuoteKey || quoteKeyDefault,
            sourceQuoteNumber: batchDraft.sourceQuoteNumber || q.quoteNumber,
            draft: batchDraft,
          });
        }
        seenIds.add(q.id);
        seenIds.add(rawId);
        continue;
      }

      const bbgnNumber = (q.bbgnNumber || q.bbgnDraft?.bbgnNumber || '').trim();
      const bbgnDate = (q.bbgnDate || q.bbgnDraft?.bbgnDate || q.quoteDate || '').trim();
      const sig = bbgnNumber ? `${bbgnDate}||${bbgnNumber.toLocaleUpperCase('vi')}` : '';
      seenIds.add(q.id);
      seenIds.add(rawId);
      if (sig) seenBatchKeys.add(sig);
      out.push({
        id: rawId,
        ...(q.rowNumber !== undefined ? { rowNumber: q.rowNumber } : {}),
        ...(q.sourceSheetUrl ? { sourceSheetUrl: q.sourceSheetUrl } : {}),
        updatedAt: q.bbgnUpdatedAt || q.updatedAt,
        bbgnNumber,
        bbgnDate,
        customerName: q.bbgnDraft?.customerName || q.customerName || '',
        customerTaxCode: q.bbgnDraft?.customerTaxCode || q.customerTaxCode || '',
        itemCount: q.bbgnItemCount ?? q.bbgnDraft?.items.length ?? q.itemCount,
        totalAmount: q.bbgnTotalAmount ?? q.totalAmount,
        hideUnitPrice: Boolean(q.bbgnHideUnitPrice ?? q.bbgnDraft?.hideUnitPrice),
        ...(q.bbgnDraft?.bbgnBatchId ? { batchId: q.bbgnDraft.bbgnBatchId } : {}),
        ...(q.bbgnDraft?.deliveryBatchNumber
          ? { batchNumber: q.bbgnDraft.deliveryBatchNumber }
          : {}),
        ...(q.bbgnCompleted !== undefined ? { isDeliveryComplete: q.bbgnCompleted } : {}),
        isStandalone,
        ...(!isStandalone
          ? {
              sourceArchivedId: q.id,
              ...(q.rowNumber !== undefined ? { sourceRowNumber: q.rowNumber } : {}),
              sourceQuoteKey: q.bbgnDraft?.sourceQuoteKey || quoteKeyDefault,
              sourceQuoteNumber: q.bbgnDraft?.sourceQuoteNumber || q.quoteNumber,
            }
          : {
              ...(q.bbgnDraft?.sourceQuoteKey ? { sourceQuoteKey: q.bbgnDraft.sourceQuoteKey } : {}),
              ...(q.bbgnDraft?.sourceQuoteNumber ? { sourceQuoteNumber: q.bbgnDraft.sourceQuoteNumber } : {}),
            }),
        ...(q.bbgnDraft ? { draft: q.bbgnDraft } : {}),
      });
    }

    // Once Google Sheet is synced, do not resurrect stale browser-cached BBGNs that no longer exist on Sheet
    if (!(hasSyncedHistoryStore && historyStoreSheetUrl.trim())) {
      for (const s of savedBbgns) {
        const sig = s.bbgnNumber ? `${s.bbgnDate}||${s.bbgnNumber.trim().toLocaleUpperCase('vi')}` : '';
        const batchKey = s.sourceArchivedId && s.batchId ? `${s.sourceArchivedId}::${s.batchId}` : '';
        if (
          seenIds.has(s.id) ||
          (batchKey && seenIds.has(batchKey)) ||
          (sig && seenBatchKeys.has(sig))
        ) {
          continue;
        }
        seenIds.add(s.id);
        if (sig) seenBatchKeys.add(sig);
        out.push(s);
      }
    }

    return out.sort((a, b) => (b.updatedAt || b.bbgnDate || '').localeCompare(a.updatedAt || a.bbgnDate || ''));
  }, [hasSyncedHistoryStore, historyStoreSheetUrl, mergedArchivedQuotes, savedBbgns]);

  const mergedSavedHdns = useMemo<ArchivedHdn[]>(() => {
    const out: ArchivedHdn[] = [];
    const seenIds = new Set<string>();
    const seenSigs = new Set<string>();

    const makeSig = (serial: string, num: string, date: string) => {
      const s = serial.trim().toUpperCase();
      const n = num.trim().toUpperCase();
      const d = date.trim();
      return n ? `${s}|${n}|${d}` : '';
    };

    const localHdnById = new Map<string, ArchivedHdn>();
    const localHdnByPrimaryRowId = new Map<string, ArchivedHdn>();
    for (const rec of savedHdns) {
      localHdnById.set(rec.id, rec);
      if (rec.primaryRowId) {
        localHdnByPrimaryRowId.set(rec.primaryRowId, rec);
      }
      if (rec.sourceArchivedId) {
        const cleanSrc = rec.sourceArchivedId.replace(/^lookup-/, '');
        localHdnByPrimaryRowId.set(cleanSrc, rec);
      }
    }

    for (const q of mergedArchivedQuotes) {
      const isStandalone = q.recordType === 'hdn' || q.id.startsWith('hdn|');
      if (!isStandalone && !q.hasHdn) continue;
      // Skip pointer-only secondary BG rows — the primary row holds the full HĐN record(s)
      const draftsToEmit: Array<HdnDraft | undefined> =
        !isStandalone && q.hdnDrafts && q.hdnDrafts.length > 0
          ? q.hdnDrafts
          : q.hdnDraft
            ? [q.hdnDraft]
            : isStandalone || !(q.hdnPrimaryRowId || q.hdnPointer)
              ? [undefined]
              : [];
      if (draftsToEmit.length === 0) continue;

      const rawId = q.id.startsWith('lookup-') ? q.id.slice('lookup-'.length) : q.id;
      for (let dIdx = 0; dIdx < draftsToEmit.length; dIdx++) {
        const d = draftsToEmit[dIdx];
        const baseHdnId = isStandalone
          ? rawId
          : d
            ? buildArchivedHdnId(d)
            : `hdn-row|${rawId}`;
        const hdnId =
          !isStandalone && draftsToEmit.length > 1 && seenIds.has(baseHdnId)
            ? `${baseHdnId}#${dIdx + 1}`
            : baseHdnId;
        const localMatch =
          localHdnById.get(hdnId) ||
          localHdnById.get(baseHdnId) ||
          (draftsToEmit.length === 1
            ? localHdnById.get(rawId) || localHdnByPrimaryRowId.get(rawId)
            : undefined);
        const serial = (
          d?.serial ||
          q.hdnSerial ||
          localMatch?.serial ||
          localMatch?.draft?.serial ||
          '1C26TYY'
        ).trim();
        const invoiceNumber = (
          d?.invoiceNumber ||
          (draftsToEmit.length === 1 ? q.hdnNumber : '') ||
          localMatch?.invoiceNumber ||
          localMatch?.draft?.invoiceNumber ||
          (isStandalone ? q.quoteNumber : '') ||
          ''
        ).trim();
        const invoiceDate = (
          d?.invoiceDate ||
          (draftsToEmit.length === 1 ? q.hdnDate : '') ||
          localMatch?.invoiceDate ||
          localMatch?.draft?.invoiceDate ||
          q.quoteDate ||
          ''
        ).trim();
        const sig = makeSig(serial, invoiceNumber, invoiceDate);
        if (seenIds.has(hdnId) || (sig && seenSigs.has(sig))) continue;
        seenIds.add(hdnId);
        if (draftsToEmit.length === 1) seenIds.add(rawId);
        if (sig) seenSigs.add(sig);

        const resolvedDraft = d ?? localMatch?.draft;
        const totals = resolvedDraft
          ? computeHdnDocumentTotals(resolvedDraft.items, resolvedDraft.vatRate)
          : null;
        const sourceQuotes =
          resolvedDraft?.sourceQuotes && resolvedDraft.sourceQuotes.length > 0
            ? resolvedDraft.sourceQuotes
            : localMatch?.sourceQuotes;
        const sourceQuoteNumber =
          resolvedDraft?.sourceQuoteNumber ||
          sourceQuotes?.map((sq) => sq.sourceQuoteNumber).filter(Boolean).join(', ') ||
          localMatch?.sourceQuoteNumber ||
          (!isStandalone ? q.quoteNumber : '');
        const sourceQuoteKey =
          resolvedDraft?.sourceQuoteKey ||
          sourceQuotes?.[0]?.sourceQuoteKey ||
          localMatch?.sourceQuoteKey ||
          (!isStandalone ? `${q.quoteDate}||${q.quoteNumber.trim().toLocaleUpperCase('vi')}` : '');

        const sourceBbgnBatchId =
          resolvedDraft?.sourceBbgnBatchId ||
          sourceQuotes?.find((sq) => sq.sourceBbgnBatchId)?.sourceBbgnBatchId ||
          localMatch?.sourceBbgnBatchId;
        const sourceBbgnNumber =
          resolvedDraft?.sourceBbgnNumber ||
          sourceQuotes?.find((sq) => sq.sourceBbgnNumber)?.sourceBbgnNumber ||
          localMatch?.sourceBbgnNumber;

        out.push({
          id: hdnId,
          ...(q.rowNumber !== undefined ? { rowNumber: q.rowNumber } : {}),
          ...(q.sourceSheetUrl ? { sourceSheetUrl: q.sourceSheetUrl } : {}),
          updatedAt: q.hdnUpdatedAt || localMatch?.updatedAt || q.updatedAt,
          serial,
          invoiceNumber,
          invoiceDate,
          customerName:
            resolvedDraft?.customerName || localMatch?.customerName || q.customerName || '',
          customerTaxCode:
            resolvedDraft?.customerTaxCode ||
            localMatch?.customerTaxCode ||
            q.customerTaxCode ||
            '',
          itemCount: resolvedDraft?.items.length ?? localMatch?.itemCount ?? q.itemCount,
          totalAmount: totals
            ? totals.grandTotal
            : draftsToEmit.length === 1 && q.hdnTotalAmount !== undefined && q.hdnTotalAmount > 0
              ? q.hdnTotalAmount
              : localMatch?.totalAmount ?? q.totalAmount,
          isStandalone,
          primaryRowId: rawId,
          ...(sourceQuoteNumber ? { sourceQuoteNumber } : {}),
          ...(sourceQuoteKey ? { sourceQuoteKey } : {}),
          ...(sourceBbgnBatchId ? { sourceBbgnBatchId } : {}),
          ...(sourceBbgnNumber ? { sourceBbgnNumber } : {}),
          ...(!isStandalone ? { sourceArchivedId: q.id } : {}),
          ...(sourceQuotes ? { sourceQuotes } : {}),
          ...(resolvedDraft ? { draft: resolvedDraft } : {}),
        });
      }
    }

    // Merge legacy _TitanHdnStore records (or offline localStorage cache before Sheet sync) without resurrecting deleted rows
    const sheetSynced = hasSyncedHistoryStore && Boolean(historyStoreSheetUrl.trim());
    for (const rec of savedHdns) {
      if (sheetSynced && !legacyHdnIdsRef.current.has(rec.id)) continue;
      const sig = makeSig(rec.serial, rec.invoiceNumber, rec.invoiceDate);
      if (seenIds.has(rec.id) || (sig && seenSigs.has(sig))) continue;
      seenIds.add(rec.id);
      if (sig) seenSigs.add(sig);
      out.push(rec);
    }

    return out.sort((a, b) => {
      const cmp = (b.invoiceDate || '').localeCompare(a.invoiceDate || '');
      if (cmp !== 0) return cmp;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
  }, [hasSyncedHistoryStore, historyStoreSheetUrl, mergedArchivedQuotes, savedHdns]);

  const bbgnStoreSummaryText = useMemo(() => {
    const parts: string[] = [];
    if (historyStoreSheetUrl.trim()) {
      parts.push(`Link chính: ${historyStoreMeta?.spreadsheetTitle || 'đã kết nối'}`);
    }
    if (historyLookupSheetUrl.trim()) {
      parts.push(`Link phụ: ${historyLookupMeta?.spreadsheetTitle || 'đã kết nối'}`);
    }
    if (parts.length > 0) {
      return `Đang dùng chung ${parts.join(' · ')} (tự tải đầy đủ ${MAX_FULL_SYNC_RECORDS} bản mới nhất gộp cả link chính & phụ).`;
    }
    return `Lưu tạm trên trình duyệt (tối đa ${MAX_LOCAL_ARCHIVED_QUOTES} đơn). Đăng nhập Google & gắn link ở tab BÁO GIÁ để lưu BBGN vào _TitanQuoteStore.`;
  }, [historyStoreSheetUrl, historyStoreMeta, historyLookupSheetUrl, historyLookupMeta]);

  useEffect(() => {
    void getStoredExportDirHandle().then((handle) => {
      if (handle) setExportRootHandle(handle);
    });
  }, []);

  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
        setNeedsAuth(false);
        setAuthResolved(true);
      },
      (user) => {
        setGoogleUser(user);
        setAccessToken(null);
        setNeedsAuth(true);
        setAuthResolved(true);
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (accessToken && sheetUrl) {
      void syncFromGoogleSheet(sheetUrl, accessToken, selectedSheetTab);
    }
  }, [accessToken, sheetUrl, selectedSheetTab, syncFromGoogleSheet]);

  useEffect(() => {
    if (accessToken && unifiedDataSheetUrl.trim()) {
      void syncUnifiedDataMetadata(unifiedDataSheetUrl, accessToken);
    }
  }, [accessToken, unifiedDataSheetUrl, syncUnifiedDataMetadata]);

  useEffect(() => {
    if ((activeTab !== 'quotation' && activeTab !== 'bbgn') || !accessToken || !quotationSheetUrl)
      return;
    const key = `${accessToken}::${quotationSheetUrl}::${quotationSheetTab}`;
    if (syncedPrimaryQuotationKeyRef.current === key) return;
    syncedPrimaryQuotationKeyRef.current = key;
    void syncQuotationSheetMeta(quotationSheetUrl, accessToken, quotationSheetTab);
  }, [activeTab, accessToken, quotationSheetUrl, quotationSheetTab, syncQuotationSheetMeta]);

  useEffect(() => {
    if (
      (activeTab !== 'quotation' && activeTab !== 'bbgn') ||
      !accessToken ||
      !historyStoreSheetUrl
    )
      return;
    const key = `${accessToken}::${historyStoreSheetUrl}::${historyStoreTab}`;
    if (syncedHistoryStoreKeyRef.current === key) return;
    syncedHistoryStoreKeyRef.current = key;
    void syncHistoryStoreFromSheet(historyStoreSheetUrl, accessToken, historyStoreTab);
  }, [activeTab, accessToken, historyStoreSheetUrl, historyStoreTab, syncHistoryStoreFromSheet]);

  // Defer read-only quotation lookup sheet slightly so primary sheets finish first
  useEffect(() => {
    if (
      (activeTab !== 'quotation' && activeTab !== 'bbgn') ||
      !accessToken ||
      !quotationLookupSheetUrl
    )
      return;
    const key = `${accessToken}::${quotationLookupSheetUrl}::${quotationLookupTab}`;
    if (syncedQuotationLookupKeyRef.current === key) return;
    const timer = window.setTimeout(() => {
      syncedQuotationLookupKeyRef.current = key;
      void syncQuotationLookupFromSheet(quotationLookupSheetUrl, accessToken, quotationLookupTab);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [activeTab, accessToken, quotationLookupSheetUrl, quotationLookupTab, syncQuotationLookupFromSheet]);

  const ensureHistoryLookupSynced = useCallback(() => {
    if (!accessToken || !historyLookupSheetUrl) return;
    const key = `${accessToken}::${historyLookupSheetUrl}::${historyLookupTab}`;
    if (syncedHistoryLookupKeyRef.current === key) return;
    syncedHistoryLookupKeyRef.current = key;
    void syncHistoryLookupFromSheet(historyLookupSheetUrl, accessToken, historyLookupTab);
  }, [accessToken, historyLookupSheetUrl, historyLookupTab, syncHistoryLookupFromSheet]);

  useEffect(() => {
    if (
      accessToken &&
      systemConfigSheetUrl &&
      hasLoadedSystemConfigForUrlRef.current !== systemConfigSheetUrl
    ) {
      void syncSystemConfigFromSheet(systemConfigSheetUrl, accessToken);
    }
  }, [accessToken, systemConfigSheetUrl, syncSystemConfigFromSheet]);

  // Same-machine instant sync (BroadcastChannel) + unified single-batchGet `_ActiveLocks` + `_SyncVersions` watcher
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSectionChanged = (section: SyncVersionSection) => {
      if (!accessToken) return;
      if (section === 'orders' && historyStoreSheetUrl) {
        invalidateSpreadsheetMetadataCache(historyStoreSheetUrl);
        void syncHistoryStoreFromSheet(historyStoreSheetUrl, accessToken, historyStoreTab);
        if (historyLookupSheetUrl && historyLookupTab) {
          invalidateSpreadsheetMetadataCache(historyLookupSheetUrl);
          void syncHistoryLookupFromSheet(historyLookupSheetUrl, accessToken, historyLookupTab);
        }
      } else if (section === 'customers' && sheetUrl) {
        void syncFromGoogleSheet(sheetUrl, accessToken, selectedSheetTab);
      } else if (section === 'config' && systemConfigSheetUrl) {
        void syncSystemConfigFromSheet(systemConfigSheetUrl, accessToken);
      }
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel('titan_sync_versions_v1');
        broadcastChannelRef.current = channel;
        channel.onmessage = (
          event: MessageEvent<{ section?: SyncVersionSection; senderId?: string }>
        ) => {
          const data = event.data;
          if (!data?.section) return;
          if (data.senderId && data.senderId === tabPresenceRef.current?.deviceId) return;
          handleSectionChanged(data.section);
        };
      } catch {
        channel = null;
      }
    }

    const presence = tabPresenceRef.current;
    if (!accessToken || !lockSheetUrl || !presence) {
      setActiveLockConflicts([]);
      return () => {
        channel?.close();
        if (broadcastChannelRef.current === channel) broadcastChannelRef.current = null;
      };
    }

    let cancelled = false;
    const currentLock = lockKeyStr
      ? { lockKey: lockKeyStr, tabKind: lockKindVal, docLabel: lockDocLabel }
      : null;

    const runUnifiedPoll = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const res = await syncLocksAndVersionsFromSheet({
          spreadsheetUrlOrId: lockSheetUrl,
          accessToken,
          deviceId: presence.deviceId,
          deviceLabel: presence.deviceLabel,
          userEmail: lockUserEmail,
          currentLock,
        });
        if (cancelled) return;
        setActiveLockConflicts(res.conflicts);

        const remote = res.versions;
        if (!remote) return;
        const prev = lastSeenSyncVersionsRef.current;
        lastSeenSyncVersionsRef.current = remote;
        if (!prev) return; // Seed baseline on first read without re-downloading everything

        if (remote.ordersVersion && remote.ordersVersion !== prev.ordersVersion) {
          handleSectionChanged('orders');
        }
        if (remote.customersVersion && remote.customersVersion !== prev.customersVersion) {
          handleSectionChanged('customers');
        }
        if (remote.configVersion && remote.configVersion !== prev.configVersion) {
          handleSectionChanged('config');
        }
      } catch {
        // Non-fatal: background lock/version polling must never interrupt editing or saving
      }
    };

    void runUnifiedPoll();
    const timer = window.setInterval(() => void runUnifiedPoll(), 20_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runUnifiedPoll();
      }
    };
    const onPageHide = () => {
      void releaseActiveDocLock({
        spreadsheetUrlOrId: lockSheetUrl,
        accessToken,
        deviceId: presence.deviceId,
      });
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      channel?.close();
      if (broadcastChannelRef.current === channel) broadcastChannelRef.current = null;
    };
  }, [
    accessToken,
    historyLookupSheetUrl,
    historyLookupTab,
    historyStoreSheetUrl,
    historyStoreTab,
    lockDocLabel,
    lockKeyStr,
    lockKindVal,
    lockSheetUrl,
    lockUserEmail,
    selectedSheetTab,
    sheetUrl,
    syncFromGoogleSheet,
    syncHistoryLookupFromSheet,
    syncHistoryStoreFromSheet,
    syncSystemConfigFromSheet,
    systemConfigSheetUrl,
  ]);

  useEffect(() => {
    if (
      !accessToken ||
      !systemConfigSheetUrl ||
      hasLoadedSystemConfigForUrlRef.current !== systemConfigSheetUrl ||
      isHydratingSystemConfigRef.current
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void pushSystemConfigToSheet(systemConfigSheetUrl, accessToken);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    accessToken,
    systemConfigSheetUrl,
    seller,
    catalogVersion,
    sheetUrl,
    selectedSheetTab,
    unifiedDataSheetUrl,
    quotationSheetUrl,
    quotationSheetTab,
    quotationLookupSheetUrl,
    quotationLookupTab,
    historyStoreSheetUrl,
    historyStoreTab,
    historyLookupSheetUrl,
    historyLookupTab,
    fitPdfToPages,
    targetPdfPages,
    quotationDefaults,
    bbgnDefaults,
    hdnDefaults,
    pushSystemConfigToSheet,
  ]);

  const attemptedWebpImagesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (isSyncingSystemConfig) return;
    let cancelled = false;
    let retryTimer: number | undefined;

    const runMigration = () => {
      if (cancelled) return;
      if (isHydratingSystemConfigRef.current) {
        retryTimer = window.setTimeout(runMigration, 150);
        return;
      }

      const currentLogo = seller.logoDataUrl;
      const currentStamp = seller.stampDataUrl;
      const shouldConvert = (raw: string) =>
        raw.startsWith('data:image/') &&
        !raw.startsWith('data:image/webp') &&
        !raw.startsWith('data:image/svg+xml') &&
        !attemptedWebpImagesRef.current.has(raw);

      const convertLogo = shouldConvert(currentLogo);
      const convertStamp = shouldConvert(currentStamp);
      if (!convertLogo && !convertStamp) return;

      if (convertLogo) attemptedWebpImagesRef.current.add(currentLogo);
      if (convertStamp) attemptedWebpImagesRef.current.add(currentStamp);

      void (async () => {
        const [nextLogo, nextStamp] = await Promise.all([
          convertLogo ? convertImageDataUrlToWebp(currentLogo) : Promise.resolve(currentLogo),
          convertStamp ? convertImageDataUrlToWebp(currentStamp) : Promise.resolve(currentStamp),
        ]);
        if (cancelled) return;
        if (nextLogo === currentLogo && nextStamp === currentStamp) return;

        setSeller((prev) => {
          const updatedLogo =
            prev.logoDataUrl === currentLogo && nextLogo !== currentLogo
              ? nextLogo
              : prev.logoDataUrl;
          const updatedStamp =
            prev.stampDataUrl === currentStamp && nextStamp !== currentStamp
              ? nextStamp
              : prev.stampDataUrl;
          if (updatedLogo === prev.logoDataUrl && updatedStamp === prev.stampDataUrl) return prev;
          const nextSeller: SellerProfile = {
            ...prev,
            logoDataUrl: updatedLogo,
            stampDataUrl: updatedStamp,
          };
          saveSellerProfile(nextSeller);
          return nextSeller;
        });
      })();
    };

    runMigration();

    return () => {
      cancelled = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
    };
  }, [seller.logoDataUrl, seller.stampDataUrl, isSyncingSystemConfig]);

  async function handleGoogleLogin(
    loginHint?: string
  ): Promise<{ user: User; accessToken: string } | null> {
    setIsLoggingIn(true);
    setSheetSyncError(null);
    try {
      const result = await googleSignIn(loginHint ? { loginHint } : undefined);
      setGoogleUser(result.user);
      setAccessToken(result.accessToken);
      setNeedsAuth(false);
      setTokenExpiryNotice(null);
      setDismissedExpiryKind(null);
      return result;
    } catch (err) {
      setSheetSyncError(
        err instanceof Error ? err.message : 'Đăng nhập Google chưa thành công. Vui lòng thử lại.'
      );
      return null;
    } finally {
      setIsLoggingIn(false);
    }
  }

  async function handleGoogleLogout(): Promise<void> {
    await logoutGoogle();
    setGoogleUser(null);
    setAccessToken(null);
    setNeedsAuth(true);
    setTokenExpiryNotice(null);
    setDismissedExpiryKind(null);

    // Keep saved Sheet URLs and tab names so logging back in reconnects every link automatically
    setSheetMeta(null);
    setSheetSyncError(null);

    setUnifiedDataSheetMeta(null);
    setUnifiedDataError(null);

    setQuotationSheetMeta(null);
    setQuotationSheetError(null);
    setQuotationHistoryStatus(null);

    setQuotationLookupMeta(null);
    setQuotationLookupError(null);
    setQuotationLookupHistory([]);

    setHistoryStoreMeta(null);
    setHistoryStoreError(null);

    setHistoryLookupMeta(null);
    setHistoryLookupError(null);
    setHistoryLookupQuotes([]);
    primaryDraftLruRef.current = [];
    lookupDraftLruRef.current = [];
    syncedPrimaryQuotationKeyRef.current = '';
    syncedQuotationLookupKeyRef.current = '';
    syncedHistoryStoreKeyRef.current = '';
    syncedHistoryLookupKeyRef.current = '';
    invalidateSpreadsheetMetadataCache();

    setSystemConfigMeta(null);
    setSystemConfigError(null);
    setSystemConfigLastSyncedAt(null);
    hasLoadedSystemConfigForUrlRef.current = '';

    setCustomers(loadSavedCustomers());
    setQuotationHistory([]);
    setArchivedQuotes(loadArchivedQuotesFromStorage());
  }

  async function handleCreateNewGoogleSheet(): Promise<string | null> {
    let token = accessToken;
    if (!token) {
      const authRes = await handleGoogleLogin();
      if (!authRes) return null;
      token = authRes.accessToken;
    }

    setIsSyncingSheet(true);
    setSheetSyncError(null);
    try {
      const created = await createCustomerSpreadsheet(token);
      saveGoogleSheetUrl(created.spreadsheetUrl);
      saveGoogleSheetTab(created.sheetTitle);
      setSheetUrl(created.spreadsheetUrl);
      setSelectedSheetTab(created.sheetTitle);
      await syncFromGoogleSheet(created.spreadsheetUrl, token, created.sheetTitle);
      return created.spreadsheetUrl;
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        clearCachedAccessToken();
        setAccessToken(null);
        setNeedsAuth(true);
      }
      setSheetSyncError(
        err instanceof Error ? err.message : 'Không tạo được Google Sheet mới.'
      );
      return null;
    } finally {
      setIsSyncingSheet(false);
    }
  }

  function handleSaveSheetUrlConfig(nextUrl: string, nextTab?: string) {
    saveGoogleSheetUrl(nextUrl);
    setSheetUrl(nextUrl);
    setSheetSyncError(null);
    if (!nextUrl) {
      setSheetMeta(null);
      setSelectedSheetTab('');
      saveGoogleSheetTab('');
      latestSystemConfigRef.current = {
        ...latestSystemConfigRef.current,
        sheetUrl: '',
        selectedSheetTab: '',
      };
      setCustomers(loadSavedCustomers());
      return;
    }
    const tabToUse = nextTab ?? '';
    setSelectedSheetTab(tabToUse);
    saveGoogleSheetTab(tabToUse);
    latestSystemConfigRef.current = {
      ...latestSystemConfigRef.current,
      sheetUrl: nextUrl,
      selectedSheetTab: tabToUse,
    };
    if (accessToken) {
      void syncFromGoogleSheet(nextUrl, accessToken, tabToUse);
    }
    void pushAppConfigToSheet();
  }

  function handleSaveUnifiedDataSheetUrlConfig(url: string) {
    const nextUrl = url.trim();
    saveUnifiedDataSheetUrl(nextUrl);
    setUnifiedDataSheetUrl(nextUrl);
    saveQuotationSheetUrl(nextUrl);
    setQuotationSheetUrl(nextUrl);
    saveQuotationLookupSheetUrl(nextUrl);
    setQuotationLookupSheetUrl(nextUrl);
    saveHistoryStoreSheetUrl(nextUrl);
    setHistoryStoreSheetUrl(nextUrl);
    saveHistoryLookupSheetUrl(nextUrl);
    setHistoryLookupSheetUrl(nextUrl);
    latestSystemConfigRef.current = {
      ...latestSystemConfigRef.current,
      unifiedDataSheetUrl: nextUrl,
      quotationSheetUrl: nextUrl,
      quotationLookupSheetUrl: nextUrl,
      historyStoreSheetUrl: nextUrl,
      historyLookupSheetUrl: nextUrl,
    };
    setUnifiedDataError(null);
    setQuotationSheetError(null);
    setQuotationLookupError(null);
    setHistoryStoreError(null);
    setHistoryLookupError(null);
    if (!nextUrl) {
      setUnifiedDataSheetMeta(null);
      setQuotationSheetMeta(null);
      setQuotationLookupMeta(null);
      setHistoryStoreMeta(null);
      setHistoryLookupMeta(null);
      return;
    }
    if (accessToken) {
      invalidateSpreadsheetMetadataCache(nextUrl);
      void (async () => {
        const meta = await syncUnifiedDataMetadata(nextUrl, accessToken);
        if (!meta) return;
        const sortedHangMucTabs = meta.allTabs
          .filter((t) => isDsHangMucTab(t.title))
          .sort((a, b) => compareUnifiedTabTitles(a.title, b.title));
        const sortedDonHangTabs = meta.allTabs
          .filter((t) => isDsDonHangTab(t.title))
          .sort((a, b) => compareUnifiedTabTitles(a.title, b.title));
        const nextQTab =
          quotationSheetTab && sortedHangMucTabs.some((t) => t.title === quotationSheetTab)
            ? quotationSheetTab
            : (sortedHangMucTabs[0]?.title ?? '');
        const nextHTab =
          historyStoreTab && sortedDonHangTabs.some((t) => t.title === historyStoreTab)
            ? historyStoreTab
            : (sortedDonHangTabs[0]?.title ?? '');
        if (nextQTab) {
          setQuotationSheetTab(nextQTab);
          saveQuotationSheetTab(nextQTab);
          void syncQuotationSheetMeta(nextUrl, accessToken, nextQTab);
        }
        if (nextHTab) {
          setHistoryStoreTab(nextHTab);
          saveHistoryStoreTab(nextHTab);
          void syncHistoryStoreFromSheet(nextUrl, accessToken, nextHTab);
        }
        if (quotationLookupTab && sortedHangMucTabs.some((t) => t.title === quotationLookupTab)) {
          void syncQuotationLookupFromSheet(nextUrl, accessToken, quotationLookupTab);
        }
        if (historyLookupTab && sortedDonHangTabs.some((t) => t.title === historyLookupTab)) {
          void syncHistoryLookupFromSheet(nextUrl, accessToken, historyLookupTab);
        }
      })();
    }
    void pushAppConfigToSheet();
  }

  function handleSelectQuotationMainTab(tab: string) {
    setQuotationSheetTab(tab);
    saveQuotationSheetTab(tab);
    latestSystemConfigRef.current = {
      ...latestSystemConfigRef.current,
      quotationSheetTab: tab,
    };
    if (accessToken && quotationSheetUrl) {
      syncedPrimaryQuotationKeyRef.current = `${accessToken}::${quotationSheetUrl}::${tab}`;
      void syncQuotationSheetMeta(quotationSheetUrl, accessToken, tab);
    }
    void pushAppConfigToSheet();
  }

  function handleSelectQuotationSecondaryTab(tab: string) {
    setQuotationLookupTab(tab);
    saveQuotationLookupTab(tab);
    latestSystemConfigRef.current = {
      ...latestSystemConfigRef.current,
      quotationLookupTab: tab,
    };
    if (accessToken && quotationLookupSheetUrl) {
      syncedQuotationLookupKeyRef.current = `${accessToken}::${quotationLookupSheetUrl}::${tab}`;
      void syncQuotationLookupFromSheet(quotationLookupSheetUrl, accessToken, tab);
    }
    void pushAppConfigToSheet();
  }

  function handleSelectHistoryMainTab(tab: string) {
    setHistoryStoreTab(tab);
    saveHistoryStoreTab(tab);
    latestSystemConfigRef.current = {
      ...latestSystemConfigRef.current,
      historyStoreTab: tab,
    };
    if (accessToken && historyStoreSheetUrl) {
      syncedHistoryStoreKeyRef.current = `${accessToken}::${historyStoreSheetUrl}::${tab}`;
      void syncHistoryStoreFromSheet(historyStoreSheetUrl, accessToken, tab);
    }
    void pushAppConfigToSheet();
  }

  function handleSelectHistorySecondaryTab(tab: string) {
    setHistoryLookupTab(tab);
    saveHistoryLookupTab(tab);
    latestSystemConfigRef.current = {
      ...latestSystemConfigRef.current,
      historyLookupTab: tab,
    };
    if (accessToken && historyLookupSheetUrl) {
      syncedHistoryLookupKeyRef.current = `${accessToken}::${historyLookupSheetUrl}::${tab}`;
      void syncHistoryLookupFromSheet(historyLookupSheetUrl, accessToken, tab);
    }
    void pushAppConfigToSheet();
  }

  async function handleCreateUnifiedTab(
    kind: 'quotation' | 'history',
    newTabTitle: string
  ): Promise<boolean> {
    const targetUrl = unifiedDataSheetUrl.trim();
    if (!targetUrl || !accessToken) return false;
    try {
      const headers = kind === 'quotation' ? COMPACT_ITEMS_HEADERS : HISTORY_STORE_HEADERS;
      const res = await createSheetTabWithHeaders(targetUrl, accessToken, newTabTitle, headers);
      setUnifiedDataSheetMeta(res.metadata);
      if (kind === 'quotation') {
        const oldMain = quotationSheetTab.trim();
        if (oldMain && oldMain !== res.tabTitle) {
          setQuotationLookupTab(oldMain);
          saveQuotationLookupTab(oldMain);
          syncedQuotationLookupKeyRef.current = `${accessToken}::${targetUrl}::${oldMain}`;
          void syncQuotationLookupFromSheet(targetUrl, accessToken, oldMain);
        }
        setQuotationSheetTab(res.tabTitle);
        saveQuotationSheetTab(res.tabTitle);
        syncedPrimaryQuotationKeyRef.current = `${accessToken}::${targetUrl}::${res.tabTitle}`;
        void syncQuotationSheetMeta(targetUrl, accessToken, res.tabTitle);
      } else {
        const oldMain = historyStoreTab.trim();
        if (oldMain && oldMain !== res.tabTitle) {
          setHistoryLookupTab(oldMain);
          saveHistoryLookupTab(oldMain);
          syncedHistoryLookupKeyRef.current = `${accessToken}::${targetUrl}::${oldMain}`;
          void syncHistoryLookupFromSheet(targetUrl, accessToken, oldMain);
        }
        setHistoryStoreTab(res.tabTitle);
        saveHistoryStoreTab(res.tabTitle);
        syncedHistoryStoreKeyRef.current = `${accessToken}::${targetUrl}::${res.tabTitle}`;
        void syncHistoryStoreFromSheet(targetUrl, accessToken, res.tabTitle);
      }
      void pushAppConfigToSheet();
      return true;
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        clearCachedAccessToken();
        setAccessToken(null);
        setNeedsAuth(true);
      }
      setUnifiedDataError(
        err instanceof Error ? err.message : 'Không tạo được sheet mới trên Google Sheet.'
      );
      return false;
    }
  }

  async function handleBackfillQuotesToItems(): Promise<void> {
    const targetUrl = (unifiedDataSheetUrl || quotationSheetUrl || historyStoreSheetUrl).trim();
    if (!accessToken) {
      setBackfillItemsStatus({
        kind: 'error',
        text: 'Vui lòng đăng nhập Google trước khi đồng bộ Báo giá sang Hạng mục.',
      });
      return;
    }
    if (!targetUrl) {
      setBackfillItemsStatus({
        kind: 'error',
        text: 'Chưa kết nối link Google Sheet Dữ liệu Báo giá Hạng mục & Đơn hàng.',
      });
      return;
    }
    const targetItemsTab = quotationSheetTab.trim();
    if (!targetItemsTab || !isDsHangMucTab(targetItemsTab)) {
      setBackfillItemsStatus({
        kind: 'error',
        text: 'Vui lòng chọn Sheet chính: Lưu và Tra cứu có tên chứa _DSHạngMục ở mục Cảnh báo trùng hạng mục.',
      });
      return;
    }
    const sourceTabs: string[] = [];
    if (historyStoreTab.trim() && isDsDonHangTab(historyStoreTab.trim())) {
      sourceTabs.push(historyStoreTab.trim());
    }
    if (
      historyLookupTab.trim() &&
      isDsDonHangTab(historyLookupTab.trim()) &&
      historyLookupTab.trim() !== historyStoreTab.trim()
    ) {
      sourceTabs.push(historyLookupTab.trim());
    }
    if (sourceTabs.length === 0) {
      setBackfillItemsStatus({
        kind: 'error',
        text: 'Vui lòng chọn ít nhất một sheet _DSĐơnHàng ở mục Tra cứu & Lưu Đơn hàng để lấy dữ liệu báo giá.',
      });
      return;
    }

    setIsBackfillingItems(true);
    setBackfillItemsStatus({
      kind: 'info',
      text: `Đang đọc toàn bộ Báo giá từ ${sourceTabs.join(', ')} và nén sang ${targetItemsTab}...`,
    });
    try {
      const uniqueDrafts = new Map<string, { id: string; updatedAt: string; draft: QuotationDraft }>();
      for (const tabTitle of sourceTabs) {
        const fetched = await fetchAllQuoteDraftsFromStoreSheet(targetUrl, accessToken, tabTitle);
        for (const entry of fetched) {
          if (!uniqueDrafts.has(entry.id)) {
            uniqueDrafts.set(entry.id, entry);
          }
        }
      }

      const payloadQuotes: Array<{
        quoteKey: string;
        updatedAt?: string;
        rows: Array<Omit<QuotationHistoryRecord, 'id' | 'rowNumber'>>;
      }> = [];
      for (const entry of uniqueDrafts.values()) {
        const validItems = getValidDraftItems(entry.draft);
        if (validItems.length === 0) continue;
        const dateParts = entry.draft.quoteDate.split('-');
        const quoteDateVi =
          dateParts.length === 3
            ? `${dateParts[2]}/${dateParts[1]}/${dateParts[0]}`
            : entry.draft.quoteDate;
        const rows = buildHistoryRowsForDraft(entry.draft, validItems, quoteDateVi);
        if (rows.length === 0) continue;
        const quoteKey =
          normQuoteIdentityKey(quoteDateVi, entry.draft.quoteNumber) || entry.id;
        payloadQuotes.push({
          quoteKey,
          ...(entry.updatedAt ? { updatedAt: entry.updatedAt } : {}),
          rows,
        });
      }

      const result = await syncAllQuotesToCompactItemsSheet({
        spreadsheetUrlOrId: targetUrl,
        accessToken,
        targetTabTitle: targetItemsTab,
        quotes: payloadQuotes,
      });

      setUnifiedDataSheetMeta(result.metadata);
      setQuotationSheetMeta(result.metadata);
      const reloaded = await fetchQuotationHistoryFromSheet(
        targetUrl,
        accessToken,
        targetItemsTab,
        { singleTabOnly: true }
      );
      setQuotationHistory(reloaded.records);

      const kb = (result.payloadBytes / 1024).toFixed(1);
      setBackfillItemsStatus({
        kind: 'success',
        text: `Đã đồng bộ ${result.quoteCount} báo giá (${result.itemCount} hạng mục) thành ${result.rowCount} dòng nén (~${kb} KB) vào ${targetItemsTab}.`,
      });
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        clearCachedAccessToken();
        setAccessToken(null);
        setNeedsAuth(true);
      }
      setBackfillItemsStatus({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Không đồng bộ được dữ liệu Báo giá sang Hạng mục.',
      });
    } finally {
      setIsBackfillingItems(false);
    }
  }

  function handleSaveQuotationSheetUrlConfig(nextUrl: string, nextTab?: string) {
    saveQuotationSheetUrl(nextUrl);
    setQuotationSheetUrl(nextUrl);
    setQuotationSheetError(null);
    if (!nextUrl) {
      setQuotationSheetMeta(null);
      setQuotationSheetTab('');
      saveQuotationSheetTab('');
      return;
    }
    const tabToUse = nextTab ?? '';
    setQuotationSheetTab(tabToUse);
    saveQuotationSheetTab(tabToUse);
    if (accessToken) {
      void syncQuotationSheetMeta(nextUrl, accessToken, tabToUse);
    }
  }

  function handleSaveQuotationLookupSheetUrlConfig(url: string) {
    const nextUrl = url.trim();
    saveQuotationLookupSheetUrl(nextUrl);
    setQuotationLookupSheetUrl(nextUrl);
    setQuotationLookupError(null);
    if (!nextUrl) {
      setQuotationLookupMeta(null);
      setQuotationLookupHistory([]);
      return;
    }
    if (accessToken) {
      void syncQuotationLookupFromSheet(nextUrl, accessToken);
    }
  }

  function handleSaveHistoryStoreSheetUrlConfig(url: string) {
    const nextUrl = url.trim();
    saveHistoryStoreSheetUrl(nextUrl);
    setHistoryStoreSheetUrl(nextUrl);
    setHistoryStoreError(null);
    if (!nextUrl) {
      setHistoryStoreMeta(null);
      return;
    }
    if (accessToken) {
      void syncHistoryStoreFromSheet(nextUrl, accessToken);
    }
  }

  function handleSaveHistoryLookupSheetUrlConfig(url: string) {
    const nextUrl = url.trim();
    saveHistoryLookupSheetUrl(nextUrl);
    setHistoryLookupSheetUrl(nextUrl);
    setHistoryLookupError(null);
    if (!nextUrl) {
      setHistoryLookupMeta(null);
      setHistoryLookupQuotes([]);
      lookupDraftLruRef.current = [];
      syncedHistoryLookupKeyRef.current = '';
      return;
    }
    if (accessToken) {
      syncedHistoryLookupKeyRef.current = `${accessToken}::${nextUrl}::${historyLookupTab}`;
      void syncHistoryLookupFromSheet(nextUrl, accessToken, historyLookupTab);
    }
  }

  function handleSaveSystemConfigSheetUrlConfig(url: string) {
    const nextUrl = url.trim();
    saveSystemConfigSheetUrl(nextUrl);
    setSystemConfigSheetUrl(nextUrl);
    setSystemConfigError(null);
    hasLoadedSystemConfigForUrlRef.current = '';
    if (!nextUrl) {
      setSystemConfigMeta(null);
      setSystemConfigLastSyncedAt(null);
      return;
    }
    if (accessToken) {
      void syncSystemConfigFromSheet(nextUrl, accessToken);
    }
  }

  async function handleCreateNewSystemConfigSheet(): Promise<string | null> {
    let token = accessToken;
    if (!token) {
      const authRes = await handleGoogleLogin();
      if (!authRes) return null;
      token = authRes.accessToken;
    }

    setIsSyncingSystemConfig(true);
    setSystemConfigError(null);
    try {
      const created = await createSystemConfigSpreadsheet(token);
      saveSystemConfigSheetUrl(created.spreadsheetUrl);
      setSystemConfigSheetUrl(created.spreadsheetUrl);
      const pushed = await pushSystemConfigToSheet(created.spreadsheetUrl, token);
      if (pushed) {
        hasLoadedSystemConfigForUrlRef.current = created.spreadsheetUrl;
      }
      return created.spreadsheetUrl;
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        clearCachedAccessToken();
        setAccessToken(null);
        setNeedsAuth(true);
      }
      setSystemConfigError(
        err instanceof Error ? err.message : 'Không tạo được Google Sheet Cấu hình hệ thống mới.'
      );
      return null;
    } finally {
      setIsSyncingSystemConfig(false);
    }
  }

  function saveCustomerLocally(input: Omit<SavedCustomer, 'id' | 'rowNumber'>): SavedCustomer {
    const existingIdx = customers.findIndex((c) => c.taxCode === input.taxCode);
    const maxRow = customers.reduce((m, c) => Math.max(m, c.rowNumber), 100);

    let savedRecord: SavedCustomer;
    let nextList: SavedCustomer[];

    const existing = existingIdx >= 0 ? customers[existingIdx] : undefined;
    if (existing) {
      savedRecord = {
        ...existing,
        ...input,
      };
      nextList = [savedRecord, ...customers.filter((_, i) => i !== existingIdx)];
    } else {
      savedRecord = {
        ...input,
        id: `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        rowNumber: maxRow + 1,
      };
      nextList = [savedRecord, ...customers];
    }

    setCustomers(nextList);
    saveCustomersToStorage(nextList, { skipLocalStorage: Boolean(sheetUrl.trim()) });
    return savedRecord;
  }

  async function checkTaxCodeInSheet(taxCode: string): Promise<SavedCustomer | null> {
    if (accessToken && sheetUrl) {
      setIsSyncingSheet(true);
      setSheetSyncError(null);
      try {
        const res = await fetchCustomersFromSheet(
          sheetUrl,
          accessToken,
          selectedSheetTab || undefined
        );
        setSheetMeta(res.metadata);
        setSelectedSheetTab(res.metadata.sheetTitle);
        saveGoogleSheetTab(res.metadata.sheetTitle);
        setCustomers(res.customers);
        return res.customers.find((c) => isSameTaxCode(c.taxCode, taxCode)) ?? null;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setSheetSyncError(
          err instanceof Error
            ? err.message
            : 'Không kiểm tra được dữ liệu trùng lặp trên Google Sheet.'
        );
        return customers.find((c) => isSameTaxCode(c.taxCode, taxCode)) ?? null;
      } finally {
        setIsSyncingSheet(false);
      }
    }

    return customers.find((c) => isSameTaxCode(c.taxCode, taxCode)) ?? null;
  }

  async function handleSaveCustomer(
    input: Omit<SavedCustomer, 'id' | 'rowNumber'>,
    options?: { overwriteRowNumber?: number }
  ): Promise<SaveCustomerResult> {
    if (missingLinksMessage) {
      setSheetSyncError(missingLinksMessage);
      return { status: 'error', message: missingLinksMessage };
    }
    if (!accessToken || !sheetUrl) {
      const existingLocal = customers.find((c) => isSameTaxCode(c.taxCode, input.taxCode));
      if (existingLocal && !options?.overwriteRowNumber) {
        return {
          status: 'duplicate_blocked',
          existingCustomer: existingLocal,
        };
      }
      const localSaved = saveCustomerLocally(input);
      return {
        status: 'local_only',
        customer: localSaved,
        reason: !accessToken ? 'needs_auth' : 'needs_sheet',
      };
    }

    setIsSyncingSheet(true);
    setSheetSyncError(null);
    try {
      // Live check against Google Sheet right before writing so duplicates can never be inserted
      const liveSheet = await fetchCustomersFromSheet(
        sheetUrl,
        accessToken,
        selectedSheetTab || undefined
      );
      setSheetMeta(liveSheet.metadata);
      setSelectedSheetTab(liveSheet.metadata.sheetTitle);
      saveGoogleSheetTab(liveSheet.metadata.sheetTitle);
      setCustomers(liveSheet.customers);

      if (options?.overwriteRowNumber) {
        const expectedTaxCode =
          customers.find((c) => c.rowNumber === options.overwriteRowNumber)?.taxCode ??
          input.taxCode;
        await updateCustomerRowInSheet({
          spreadsheetId: liveSheet.metadata.spreadsheetId,
          sheetId: liveSheet.metadata.sheetId,
          sheetTitle: liveSheet.metadata.sheetTitle,
          rowNumber: options.overwriteRowNumber,
          accessToken,
          allTabs: liveSheet.metadata.allTabs,
          expectedTaxCode,
          row: {
            dateAdded: input.dateAdded,
            addedBy: input.addedBy,
            taxCode: input.taxCode,
            companyName: input.companyName,
            address: input.address,
            phone: input.phone,
            email: input.email,
            ...(input.bbgnDeliveryInfo !== undefined
              ? { bbgnDeliveryInfo: input.bbgnDeliveryInfo }
              : {}),
            ...(input.firstBbgnDate !== undefined ? { firstBbgnDate: input.firstBbgnDate } : {}),
            ...(input.companyCode !== undefined ? { companyCode: input.companyCode.trim() } : {}),
            ...(input.customerFolder !== undefined
              ? { customerFolder: input.customerFolder.trim() }
              : {}),
          },
        });
        await syncFromGoogleSheet(sheetUrl, accessToken, liveSheet.metadata.sheetTitle);
        notifyRemoteSync('customers');
        return {
          status: 'updated_sheet',
          rowNumber: options.overwriteRowNumber,
          sheetTitle: liveSheet.metadata.sheetTitle,
        };
      }

      const existingInSheet = liveSheet.customers.find((c) =>
        isSameTaxCode(c.taxCode, input.taxCode)
      );
      if (existingInSheet) {
        return {
          status: 'duplicate_blocked',
          existingCustomer: existingInSheet,
        };
      }

      const appended = await appendCustomerToSheet({
        spreadsheetUrlOrId: sheetUrl,
        accessToken,
        preferredSheetTitle: liveSheet.metadata.sheetTitle,
        row: {
          dateAdded: input.dateAdded,
          addedBy: input.addedBy,
          taxCode: input.taxCode,
          companyName: input.companyName,
          address: input.address,
          phone: input.phone,
          email: input.email,
          ...(input.bbgnDeliveryInfo !== undefined
            ? { bbgnDeliveryInfo: input.bbgnDeliveryInfo }
            : {}),
          ...(input.firstBbgnDate !== undefined ? { firstBbgnDate: input.firstBbgnDate } : {}),
          ...(input.companyCode !== undefined ? { companyCode: input.companyCode.trim() } : {}),
          ...(input.customerFolder !== undefined
            ? { customerFolder: input.customerFolder.trim() }
            : {}),
        },
      });
      await syncFromGoogleSheet(sheetUrl, accessToken, appended.metadata.sheetTitle);
      notifyRemoteSync('customers');
      return {
        status: 'appended_sheet',
        rowNumber: appended.appendedRowNumber,
        sheetTitle: appended.metadata.sheetTitle,
      };
    } catch (err) {
      if (err instanceof SheetsAuthError) {
        clearCachedAccessToken();
        setAccessToken(null);
        setNeedsAuth(true);
      }
      const message =
        err instanceof Error ? err.message : 'Không ghi được dữ liệu lên Google Sheet.';
      setSheetSyncError(message);
      return {
        status: 'error',
        message,
      };
    } finally {
      setIsSyncingSheet(false);
    }
  }

  async function handleDeleteCustomer(customer: SavedCustomer): Promise<boolean> {
    if (missingLinksMessage) {
      setSheetSyncError(missingLinksMessage);
      return false;
    }
    if (accessToken && sheetMeta && customer.id.startsWith('gs-')) {
      setIsSyncingSheet(true);
      setSheetSyncError(null);
      try {
        await deleteCustomerRowFromSheet({
          spreadsheetId: sheetMeta.spreadsheetId,
          sheetId: sheetMeta.sheetId,
          rowNumber: customer.rowNumber,
          accessToken,
          sheetTitle: sheetMeta.sheetTitle,
          expectedTaxCode: customer.taxCode,
        });
        await syncFromGoogleSheet(sheetUrl, accessToken, sheetMeta.sheetTitle);
        notifyRemoteSync('customers');
        return true;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setSheetSyncError(
          err instanceof Error ? err.message : 'Không xóa được dòng trên Google Sheet.'
        );
        return false;
      } finally {
        setIsSyncingSheet(false);
      }
    }

    setCustomers((prev) => {
      const next = prev.filter((c) => c.id !== customer.id);
      saveCustomersToStorage(next, { skipLocalStorage: Boolean(sheetUrl.trim()) });
      return next;
    });
    return true;
  }

  async function handleRefreshCustomers() {
    if (accessToken && sheetUrl) {
      await syncFromGoogleSheet();
    } else {
      setCustomers(loadSavedCustomers());
    }
  }

  function handleUpdateSeller(next: SellerProfile) {
    const prev = seller;
    setSeller(next);
    saveSellerProfile(next);
    const stampChanged = Boolean(prev.showStamp) !== Boolean(next.showStamp);
    const titleChanged = (prev.signerTitle || '') !== (next.signerTitle || '');
    const nameChanged = (prev.signerName || '') !== (next.signerName || '');
    const gapChanged = (prev.signerTopGap ?? 48) !== (next.signerTopGap ?? 48);
    if (stampChanged || titleChanged || nameChanged || gapChanged) {
      setQuoteDraft((cur) => ({
        ...cur,
        ...(stampChanged ? { showStamp: Boolean(next.showStamp) } : {}),
        ...(titleChanged ? { signerTitle: next.signerTitle || '' } : {}),
        ...(nameChanged ? { signerName: next.signerName || '' } : {}),
        ...(gapChanged ? { signerTopGap: next.signerTopGap ?? 48 } : {}),
      }));
    }
  }

  function findCustomerCompanyCode(taxCode?: string, customerId?: string | null): string {
    if (customerId) {
      const byId = customers.find((c) => c.id === customerId);
      if (byId?.companyCode?.trim()) return byId.companyCode.trim();
    }
    if (taxCode && taxCode.trim()) {
      const byTax = customers.find((c) => isSameTaxCode(c.taxCode, taxCode));
      if (byTax?.companyCode?.trim()) return byTax.companyCode.trim();
    }
    return '';
  }

  function ensureCustomerCompanyCode(
    customer: SavedCustomer,
    onReady: (updated: SavedCustomer) => void
  ) {
    if ((customer.companyCode ?? '').trim()) {
      onReady(customer);
      return;
    }
    setCompanyCodePrompt({
      customer,
      onReady,
      busy: false,
      error: null,
    });
  }

  async function handleConfirmCompanyCodePrompt(code: string) {
    const prompt = companyCodePrompt;
    if (!prompt) return;
    const cleaned = code.trim();
    if (!cleaned) {
      setCompanyCodePrompt((prev) =>
        prev ? { ...prev, error: 'Vui lòng nhập Mã số Doanh nghiệp.' } : prev
      );
      return;
    }
    setCompanyCodePrompt((prev) => (prev ? { ...prev, busy: true, error: null } : prev));
    const c = prompt.customer;
    const updatedCustomer: SavedCustomer = { ...c, companyCode: cleaned };

    if (c.id.startsWith('gs-') && accessToken && sheetUrl && c.rowNumber) {
      const result = await handleSaveCustomer(
        {
          dateAdded: c.dateAdded || formatTodayVi(),
          addedBy: c.addedBy || googleUser?.email || 'titan',
          taxCode: c.taxCode,
          companyName: c.companyName,
          address: c.address,
          phone: c.phone,
          email: c.email,
          status: c.status || 'NNT đang hoạt động',
          companyCode: cleaned,
          ...(c.bbgnDeliveryInfo !== undefined ? { bbgnDeliveryInfo: c.bbgnDeliveryInfo } : {}),
          ...(c.firstBbgnDate !== undefined ? { firstBbgnDate: c.firstBbgnDate } : {}),
        },
        { overwriteRowNumber: c.rowNumber }
      );
      if (result.status === 'error') {
        setCompanyCodePrompt((prev) =>
          prev ? { ...prev, busy: false, error: result.message } : prev
        );
        return;
      }
    } else {
      const nextList = customers.map((item) => (item.id === c.id ? updatedCustomer : item));
      setCustomers(nextList);
      saveCustomersToStorage(nextList, { skipLocalStorage: Boolean(sheetUrl.trim()) });
    }

    const done = prompt.onReady;
    setCompanyCodePrompt(null);
    done(updatedCustomer);
  }

  function handleUseCustomerForQuote(
    customer: {
      id?: string;
      taxCode: string;
      companyName: string;
      address: string;
      phone: string;
      email: string;
      companyCode?: string;
    },
    options?: { stayOnQuotation?: boolean }
  ) {
    const matchedSaved =
      (customer.id ? customers.find((c) => c.id === customer.id) : undefined) ??
      (customer.taxCode.trim()
        ? customers.find((c) => isSameTaxCode(c.taxCode, customer.taxCode))
        : undefined);
    const effectiveCompanyCode = (
      customer.companyCode ??
      matchedSaved?.companyCode ??
      ''
    ).trim();
    if (matchedSaved && !effectiveCompanyCode) {
      ensureCustomerCompanyCode(matchedSaved, (updated) => {
        handleUseCustomerForQuote(
          { ...customer, id: updated.id, companyCode: updated.companyCode ?? '' },
          options
        );
      });
      return;
    }

    const { contact, phone } = parseCustomerContactAndPhone(customer.phone);
    const prev = quoteDraft;
    let nextQueue = quotationQueue;
    let stashedCurrent = false;
    let queueSavedOk = true;

    if (isDraftMeaningful(prev)) {
      const nowLabel = new Date().toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      const entry: QueuedQuotation = {
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        queuedAt: nowLabel,
        draft: JSON.parse(JSON.stringify(prev)) as QuotationDraft,
      };
      nextQueue = [entry, ...quotationQueue];
      setQuotationQueue(nextQueue);
      queueSavedOk = saveQuotationQueueToStorage(nextQueue);
      stashedCurrent = true;

      if (prev.customerName.trim()) {
        const usedYyMmDd = formatIsoToYyMmDd(prev.quoteDate || formatIsoToday());
        const usedSeq = extractSequenceFromQuoteCode(prev.quoteNumber, usedYyMmDd) ?? 1;
        recordUsedCompanyQuoteSequence(
          prev.quoteDate || formatIsoToday(),
          prev.customerName,
          usedSeq
        );
        void pushAppConfigToSheet();
      }
    }

    const freshDraft = createEmptyQuotationDraft(quotationDefaults);
    const seq = getDailyCompanyQuoteSequence(
      freshDraft.quoteDate,
      customer.companyName,
      customer.taxCode,
      mergedQuotationHistory,
      nextQueue,
      mergedArchivedQuotes
    );
    const nextQuoteNumber = buildQuotationCode(
      customer.companyName,
      freshDraft.quoteDate,
      seq,
      customer.taxCode,
      phone,
      effectiveCompanyCode
    );

    setQuoteDraft({
      ...freshDraft,
      quoteNumber: nextQuoteNumber,
      customerId: customer.id ?? null,
      customerName: customer.companyName,
      customerTaxCode: customer.taxCode,
      customerAddress: customer.address,
      customerContact: contact,
      customerPhone: phone,
      customerEmail: customer.email,
    });
    setPdfStatus(null);
    setQuotationHistoryStatus(
      !queueSavedOk
        ? { kind: 'warning', text: QUEUE_STORAGE_FULL_WARNING }
        : stashedCurrent
          ? {
              kind: 'success',
              text: `Đã đưa báo giá "${prev.quoteNumber || 'Chưa đặt số'}" đang làm dở vào hàng chờ và mở báo giá mới "${nextQuoteNumber}" cho ${customer.companyName || 'khách hàng mới'}.`,
            }
          : null
    );
    if (!options?.stayOnQuotation) {
      setActiveTab('quotation');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function handleSelectTab(tab: ActiveTab) {
    setActiveTab(tab);
    if (tab === 'lookup') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function handleJumpToCustomers() {
    setActiveTab('lookup');
    window.setTimeout(() => {
      customersSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  }

  function getActiveExportDocInfo() {
    const isBbgn = activeTab === 'bbgn';
    const isHdn = activeTab === 'hdn';
    const isDntt = activeTab === 'dntt';
    return {
      customerId: isDntt
        ? dnttDraft.customerId
        : isHdn
          ? hdnDraft.customerId
          : isBbgn
            ? bbgnDraft.customerId
            : quoteDraft.customerId,
      taxCode: isDntt
        ? dnttDraft.customerTaxCode
        : isHdn
          ? hdnDraft.customerTaxCode
          : isBbgn
            ? bbgnDraft.customerTaxCode
            : quoteDraft.customerTaxCode,
      companyName: isDntt
        ? dnttDraft.customerName
        : isHdn
          ? hdnDraft.customerName
          : isBbgn
            ? bbgnDraft.customerName
            : quoteDraft.customerName,
    };
  }

  function openPdfPageSelectModal() {
    const isBbgn = activeTab === 'bbgn';
    const isHdn = activeTab === 'hdn';
    const isDntt = activeTab === 'dntt';
    const targetEl = isDntt
      ? dnttPrintSheetRef.current
      : isHdn
        ? hdnPrintSheetRef.current
        : isBbgn
          ? bbgnPrintSheetRef.current
          : printSheetRef.current;
    if (!targetEl) {
      setPdfStatus({
        kind: 'error',
        text: isDntt
          ? 'Không tìm thấy khung xem trước GIẤY ĐNTT để xuất PDF.'
          : isHdn
            ? 'Không tìm thấy khung xem trước HĐN để xuất PDF.'
            : isBbgn
              ? 'Không tìm thấy khung xem trước BBGN để xuất PDF.'
              : 'Không tìm thấy khung xem trước báo giá để xuất PDF.',
      });
      return;
    }
    const { breaksPx, sourceHeightPx } = isDntt
      ? dnttPageBreakConfigRef.current
      : isHdn
        ? hdnPageBreakConfigRef.current
        : isBbgn
          ? bbgnPageBreakConfigRef.current
          : pageBreakConfigRef.current;
    const effectiveHeight =
      sourceHeightPx > 0 ? sourceHeightPx : targetEl.clientHeight || targetEl.scrollHeight;
    const validBreaks = breaksPx.filter((b) => b > 10 && b < effectiveHeight - 8);
    const totalPages = validBreaks.length + 1;

    const docInfo = getActiveExportDocInfo();
    const folderInfo = resolveCustomerFolderInfoForDoc(docInfo);
    setPdfModalCustomerInfo({
      customer: folderInfo.customer ?? null,
      companyName: folderInfo.customer?.companyName || docInfo.companyName || '',
      taxCode: folderInfo.customer?.taxCode || docInfo.taxCode || '',
      isAbsolutePath: folderInfo.isAbsolutePath,
      rawFolder: folderInfo.rawFolder,
    });
    setPdfModalCustomerFolder(
      folderInfo.isAbsolutePath ? '' : folderInfo.normalizedFolder || folderInfo.rawFolder
    );
    setPdfModalFolderError(
      folderInfo.isAbsolutePath
        ? `Giá trị cũ đang là đường dẫn đầy đủ ("${folderInfo.rawFolder}"). Vui lòng nhập chỉ tên thư mục con nằm trong thư mục lưu trữ gốc.`
        : null
    );
    setPdfModalFolderBusy(false);

    setPdfModalTotalPages(totalPages);
    setPdfPageMode(totalPages <= 1 ? 'all' : 'custom');
    setPdfPageRangeInput('1');
    setIsPdfPageModalOpen(true);
  }

  async function handleExportQuotationPdf(selectedPages?: number[], folderOverride?: string) {
    const isBbgn = activeTab === 'bbgn';
    const isHdn = activeTab === 'hdn';
    const isDntt = activeTab === 'dntt';
    const targetEl = isDntt
      ? dnttPrintSheetRef.current
      : isHdn
        ? hdnPrintSheetRef.current
        : isBbgn
          ? bbgnPrintSheetRef.current
          : printSheetRef.current;
    if (!targetEl) {
      setPdfStatus({
        kind: 'error',
        text: isDntt
          ? 'Không tìm thấy khung xem trước GIẤY ĐNTT để xuất PDF.'
          : isHdn
            ? 'Không tìm thấy khung xem trước HĐN để xuất PDF.'
            : isBbgn
              ? 'Không tìm thấy khung xem trước BBGN để xuất PDF.'
              : 'Không tìm thấy khung xem trước báo giá để xuất PDF.',
      });
      return;
    }

    const { breaksPx, sourceHeightPx } = isDntt
      ? dnttPageBreakConfigRef.current
      : isHdn
        ? hdnPageBreakConfigRef.current
        : isBbgn
          ? bbgnPageBreakConfigRef.current
          : pageBreakConfigRef.current;
    const effectiveHeight =
      sourceHeightPx > 0 ? sourceHeightPx : targetEl.clientHeight || targetEl.scrollHeight;
    const docNumber = isDntt
      ? dnttDraft.invoiceNumber.trim() ||
        dnttDraft.quoteNumber.trim() ||
        dnttDraft.customerName.trim() ||
        'dntt'
      : isHdn
        ? hdnDraft.invoiceNumber?.trim() ||
          hdnDraft.sourceQuoteNumber?.trim() ||
          hdnDraft.serial ||
          'nhap'
        : isBbgn
          ? bbgnDraft.bbgnNumber
          : quoteDraft.quoteNumber;
    const filePrefix = isDntt ? 'DNTT_' : isHdn ? 'HDN_' : isBbgn ? 'BBGN_' : 'BG_';

    setIsPdfPageModalOpen(false);
    setIsExportingPdf(true);
    setPdfStatus(null);
    lastExportSavedPathRef.current = null;
    lastExportActualFileNameRef.current = null;
    setLastExportSavedPath(null);
    const activeDocInfo = {
      customerId: isDntt
        ? dnttDraft.customerId
        : isHdn
          ? hdnDraft.customerId
          : isBbgn
            ? bbgnDraft.customerId
            : quoteDraft.customerId,
      taxCode: isDntt
        ? dnttDraft.customerTaxCode
        : isHdn
          ? hdnDraft.customerTaxCode
          : isBbgn
            ? bbgnDraft.customerTaxCode
            : quoteDraft.customerTaxCode,
      companyName: isDntt
        ? dnttDraft.customerName
        : isHdn
          ? hdnDraft.customerName
          : isBbgn
            ? bbgnDraft.customerName
            : quoteDraft.customerName,
    };
    activeExportDocRef.current = activeDocInfo;
    const customerFolderInfo = resolveCustomerFolderInfoForDoc(activeDocInfo);
    const effectiveOverride = folderOverride?.trim()
      ? splitRelativeFolderSegments(folderOverride).join('\\')
      : undefined;
    setLastExportCustomerFolder(
      effectiveOverride || customerFolderInfo.normalizedFolder || customerFolderInfo.rawFolder || null
    );
    try {
      const fileName = await exportElementToA4Pdf(targetEl, docNumber, {
        pageBreakPositionsPx: breaksPx,
        sourceHeightPx: effectiveHeight,
        filePrefix,
        ...(selectedPages && selectedPages.length > 0 ? { selectedPages } : {}),
        ...(exportRootHandle
          ? {
              customSave: (blob, name) =>
                saveExportedBlobWithFolder(blob, name, activeDocInfo, effectiveOverride),
            }
          : {}),
        onExported: (preview) =>
          setExportedPreview((prev) => {
            if (prev?.fileUrl.startsWith('blob:') && prev.fileUrl !== preview.fileUrl) {
              URL.revokeObjectURL(prev.fileUrl);
            }
            const actualName = lastExportActualFileNameRef.current;
            return actualName ? { ...preview, fileName: actualName } : preview;
          }),
      });
      const finalFileName = lastExportActualFileNameRef.current || fileName;
      const validBreaks = breaksPx.filter((b) => b > 10 && b < effectiveHeight - 8);
      const totalPages = validBreaks.length + 1;
      const exportedLabel =
        selectedPages && selectedPages.length > 0 && selectedPages.length < totalPages
          ? `trang ${selectedPages.join(', ')}`
          : totalPages > 1
            ? `${totalPages} trang`
            : '1 trang';
      const savedLocationNote = lastExportSavedPathRef.current
        ? ` → ${lastExportSavedPathRef.current}`
        : '';
      const renamedNote =
        finalFileName !== fileName ? ' (đã tự thêm đuôi số do file cũ đang bận/đổi trạng thái)' : '';
      setPdfStatus({
        kind: 'success',
        text: `Đã xuất file "${finalFileName}" (${exportedLabel})${savedLocationNote}${renamedNote}.`,
      });
    } catch (err) {
      setPdfStatus({
        kind: 'error',
        text:
          err instanceof Error
            ? `Không thể xuất PDF (${err.message}). Bạn có thể thử nút In trang.`
            : 'Không thể xuất PDF lúc này. Vui lòng thử lại.',
      });
    } finally {
      setIsExportingPdf(false);
    }
  }

  function findCustomerForDoc(info: {
    customerId?: string | null;
    taxCode?: string;
    companyName?: string;
  }): SavedCustomer | undefined {
    return (
      (info.customerId ? customers.find((c) => c.id === info.customerId) : undefined) ??
      (info.taxCode?.trim()
        ? customers.find((c) => isSameTaxCode(c.taxCode, info.taxCode ?? ''))
        : undefined) ??
      (info.companyName?.trim()
        ? customers.find(
            (c) =>
              c.companyName.trim().toLocaleLowerCase('vi') ===
              (info.companyName ?? '').trim().toLocaleLowerCase('vi')
          )
        : undefined)
    );
  }

  function resolveCustomerFolderInfoForDoc(info: {
    customerId?: string | null;
    taxCode?: string;
    companyName?: string;
  }): {
    customer: SavedCustomer | undefined;
    rawFolder: string;
    normalizedFolder: string;
    isAbsolutePath: boolean;
  } {
    const customer = findCustomerForDoc(info);
    const rawFolder = (customer?.customerFolder ?? '').trim();
    const isAbs = Boolean(rawFolder && isAbsoluteOsPath(rawFolder));
    const segments = rawFolder && !isAbs ? splitRelativeFolderSegments(rawFolder) : [];
    return {
      customer,
      rawFolder,
      normalizedFolder: segments.join('\\'),
      isAbsolutePath: isAbs,
    };
  }

  function setSavedExportPath(path: string | null) {
    lastExportSavedPathRef.current = path;
    setLastExportSavedPath(path);
  }

  async function persistCustomerFolderForCustomer(
    customer: SavedCustomer,
    folderName: string
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    const cleaned = splitRelativeFolderSegments(folderName).join('\\');
    if (!cleaned) {
      return {
        ok: false,
        error: 'Tên thư mục không hợp lệ.',
      };
    }
    const updatedCustomer: SavedCustomer = { ...customer, customerFolder: cleaned };
    if (customer.id.startsWith('gs-') && accessToken && sheetUrl && customer.rowNumber) {
      const result = await handleSaveCustomer(
        {
          dateAdded: customer.dateAdded || formatTodayVi(),
          addedBy: customer.addedBy || googleUser?.email || 'titan',
          taxCode: customer.taxCode,
          companyName: customer.companyName,
          address: customer.address,
          phone: customer.phone,
          email: customer.email,
          status: customer.status || 'NNT đang hoạt động',
          customerFolder: cleaned,
          ...(customer.companyCode !== undefined ? { companyCode: customer.companyCode } : {}),
          ...(customer.bbgnDeliveryInfo !== undefined
            ? { bbgnDeliveryInfo: customer.bbgnDeliveryInfo }
            : {}),
          ...(customer.firstBbgnDate !== undefined
            ? { firstBbgnDate: customer.firstBbgnDate }
            : {}),
        },
        { overwriteRowNumber: customer.rowNumber }
      );
      if (result.status === 'error') {
        return { ok: false, error: result.message };
      }
      return { ok: true };
    }
    const nextList = customers.map((item) => (item.id === customer.id ? updatedCustomer : item));
    setCustomers(nextList);
    saveCustomersToStorage(nextList, { skipLocalStorage: Boolean(sheetUrl.trim()) });
    return { ok: true };
  }

  function openChangeCustomerFolderPrompt(docInfo: {
    customerId?: string | null;
    taxCode?: string;
    companyName?: string;
  }) {
    const info = resolveCustomerFolderInfoForDoc(docInfo);
    setCustomerFolderPrompt({
      customer: info.customer ?? null,
      companyName: info.customer?.companyName || docInfo.companyName || '',
      taxCode: info.customer?.taxCode || docInfo.taxCode || '',
      initialValue: info.isAbsolutePath ? '' : info.normalizedFolder || info.rawFolder,
      title: 'Đổi Thư mục Khách hàng',
      description: info.customer
        ? 'Nhập tên thư mục con mới nằm trong thư mục lưu trữ gốc. Hệ thống sẽ cập nhật lại thông tin khách hàng và dùng cho lần xuất tiếp theo.'
        : 'Khách hàng này chưa lưu trong danh sách. Tên thư mục bạn nhập sẽ dùng để lưu file cho lần xuất tiếp theo.',
      confirmLabel: 'Lưu thư mục',
      busy: false,
      error: info.isAbsolutePath
        ? 'Giá trị cũ đang là đường dẫn đầy đủ (VD: D:\\...). Vui lòng nhập chỉ tên thư mục con (VD: CIMEC_071).'
        : null,
      onConfirm: async (newFolder) => {
        if (info.customer) {
          setCustomerFolderPrompt((prev) => (prev ? { ...prev, busy: true, error: null } : prev));
          const res = await persistCustomerFolderForCustomer(info.customer, newFolder);
          if (!res.ok) {
            setCustomerFolderPrompt((prev) =>
              prev ? { ...prev, busy: false, error: res.error } : prev
            );
            return;
          }
        }
        setLastExportCustomerFolder(newFolder);
        setCustomerFolderPrompt(null);
        setPdfStatus({
          kind: 'success',
          text: `Đã cập nhật Thư mục Khách hàng thành "${newFolder}".`,
        });
      },
    });
  }

  async function saveToSubfolderOrPromptCreate(
    rootHandle: FileSystemDirectoryHandle,
    folderName: string,
    fileName: string,
    blob: Blob
  ): Promise<boolean> {
    const existingSub = await getCustomerSubfolderIfExists(rootHandle, folderName);
    if (existingSub) {
      const savedName = await writeBlobToDirectory(existingSub, fileName, blob);
      lastExportActualFileNameRef.current = savedName;
      setSavedExportPath(`${rootHandle.name}\\${folderName}`);
      setLastExportCustomerFolder(folderName);
      return true;
    }
    return new Promise<boolean>((resolve) => {
      setMissingFolderConfirm({
        fileName,
        folderName,
        rootName: rootHandle.name,
        blob,
        rootHandle,
        resolve,
      });
    });
  }

  async function saveExportedBlobWithFolder(
    blob: Blob,
    fileName: string,
    docInfo: {
      customerId?: string | null;
      taxCode?: string;
      companyName?: string;
    },
    folderOverride?: string
  ): Promise<boolean> {
    if (!exportRootHandle) {
      triggerBrowserDownload(blob, fileName);
      lastExportActualFileNameRef.current = fileName;
      setSavedExportPath(null);
      return true;
    }
    const granted = await ensureDirectoryWritePermission(exportRootHandle, true);
    if (!granted) {
      triggerBrowserDownload(blob, fileName);
      lastExportActualFileNameRef.current = fileName;
      setSavedExportPath('Downloads (chưa cấp quyền thư mục)');
      return true;
    }
    const folderInfo = resolveCustomerFolderInfoForDoc(docInfo);
    const cleanedOverride = folderOverride?.trim()
      ? splitRelativeFolderSegments(folderOverride).join('\\')
      : '';
    const targetFolder = cleanedOverride || folderInfo.normalizedFolder;
    if (targetFolder) {
      return saveToSubfolderOrPromptCreate(
        exportRootHandle,
        targetFolder,
        fileName,
        blob
      );
    }
    // Never silently save to root when Thư mục Khách hàng is missing or invalid (e.g. full OS path)
    return new Promise<boolean>((resolve) => {
      setCustomerFolderPrompt({
        customer: folderInfo.customer ?? null,
        companyName: folderInfo.customer?.companyName || docInfo.companyName || '',
        taxCode: folderInfo.customer?.taxCode || docInfo.taxCode || '',
        initialValue: '',
        title: folderInfo.isAbsolutePath
          ? 'Cấp lại tên Thư mục Khách hàng'
          : 'Chưa có Thư mục Khách hàng',
        description: folderInfo.isAbsolutePath
          ? `Khách hàng đang lưu đường dẫn đầy đủ ("${folderInfo.rawFolder}"). Trình duyệt chỉ ghép được tên thư mục con nằm bên trong "${exportRootHandle.name}". Vui lòng nhập lại tên thư mục con để lưu và xuất file.`
          : `Khách hàng này chưa được cấp Thư mục Khách hàng. Vui lòng nhập tên thư mục con nằm trong "${exportRootHandle.name}" để hệ thống lưu lại và xuất file vào đúng chỗ.`,
        confirmLabel: 'Lưu & Xuất file',
        secondaryActionLabel: 'Lưu tạm thư mục gốc',
        busy: false,
        error: null,
        onSecondaryAction: () => {
          setCustomerFolderPrompt(null);
          void writeBlobToDirectory(exportRootHandle, fileName, blob)
            .then((savedName) => {
              lastExportActualFileNameRef.current = savedName;
              setSavedExportPath(exportRootHandle.name);
              resolve(true);
            })
            .catch(() => {
              triggerBrowserDownload(blob, fileName);
              lastExportActualFileNameRef.current = fileName;
              setSavedExportPath('Downloads (lỗi ghi thư mục)');
              resolve(true);
            });
        },
        onCancel: () => {
          setCustomerFolderPrompt(null);
          resolve(false);
        },
        onConfirm: async (enteredFolder) => {
          if (folderInfo.customer) {
            setCustomerFolderPrompt((prev) => (prev ? { ...prev, busy: true, error: null } : prev));
            const res = await persistCustomerFolderForCustomer(folderInfo.customer, enteredFolder);
            if (!res.ok) {
              setCustomerFolderPrompt((prev) =>
                prev ? { ...prev, busy: false, error: res.error } : prev
              );
              return;
            }
          }
          setLastExportCustomerFolder(enteredFolder);
          setCustomerFolderPrompt(null);
          try {
            const ok = await saveToSubfolderOrPromptCreate(
              exportRootHandle,
              enteredFolder,
              fileName,
              blob
            );
            resolve(ok);
          } catch {
            triggerBrowserDownload(blob, fileName);
            lastExportActualFileNameRef.current = fileName;
            setSavedExportPath('Downloads (lỗi ghi thư mục)');
            resolve(true);
          }
        },
      });
    });
  }

  async function handleExportHdnImage() {
    const targetEl = hdnPrintSheetRef.current;
    if (!targetEl) {
      setPdfStatus({
        kind: 'error',
        text: 'Không tìm thấy khung xem trước HĐN để xuất ảnh.',
      });
      return;
    }
    const docNumber =
      hdnDraft.invoiceNumber?.trim() ||
      hdnDraft.sourceQuoteNumber?.trim() ||
      hdnDraft.serial ||
      'nhap';
    setIsExportingImage(true);
    setPdfStatus(null);
    lastExportSavedPathRef.current = null;
    lastExportActualFileNameRef.current = null;
    setLastExportSavedPath(null);
    const hdnDocInfo = {
      customerId: hdnDraft.customerId,
      taxCode: hdnDraft.customerTaxCode,
      companyName: hdnDraft.customerName,
    };
    activeExportDocRef.current = hdnDocInfo;
    const hdnFolderInfo = resolveCustomerFolderInfoForDoc(hdnDocInfo);
    setLastExportCustomerFolder(hdnFolderInfo.normalizedFolder || hdnFolderInfo.rawFolder || null);
    try {
      const fileName = await exportElementToPngImage(targetEl, docNumber, {
        filePrefix: 'HDN_',
        ...(exportRootHandle
          ? {
              customSave: (blob, name) =>
                saveExportedBlobWithFolder(blob, name, hdnDocInfo),
            }
          : {}),
        onExported: (preview) =>
          setExportedPreview((prev) => {
            if (prev?.fileUrl.startsWith('blob:') && prev.fileUrl !== preview.fileUrl) {
              URL.revokeObjectURL(prev.fileUrl);
            }
            const actualName = lastExportActualFileNameRef.current;
            return actualName ? { ...preview, fileName: actualName } : preview;
          }),
      });
      const finalFileName = lastExportActualFileNameRef.current || fileName;
      const savedLocationNote = lastExportSavedPathRef.current
        ? ` → ${lastExportSavedPathRef.current}`
        : '';
      setPdfStatus({
        kind: 'success',
        text: `Đã xuất file ảnh "${finalFileName}"${savedLocationNote}.`,
      });
    } catch (err) {
      setPdfStatus({
        kind: 'error',
        text:
          err instanceof Error
            ? `Không thể xuất ảnh (${err.message}). Vui lòng thử lại.`
            : 'Không thể xuất ảnh lúc này. Vui lòng thử lại.',
      });
    } finally {
      setIsExportingImage(false);
    }
  }

  async function handlePreviewHdn() {
    const targetEl = hdnPrintSheetRef.current;
    if (!targetEl) {
      setPdfStatus({
        kind: 'error',
        text: 'Không tìm thấy khung xem trước HĐN để mở xem trước.',
      });
      return;
    }
    const docNumber =
      hdnDraft.invoiceNumber?.trim() ||
      hdnDraft.sourceQuoteNumber?.trim() ||
      hdnDraft.serial ||
      'nhap';
    setIsPreviewingHdn(true);
    setPdfStatus(null);
    try {
      const { fileName, dataUrl } = await captureElementPngDataUrl(targetEl, docNumber, {
        filePrefix: 'HDN_',
      });
      setExportedPreview((prev) => {
        if (prev?.fileUrl.startsWith('blob:')) {
          URL.revokeObjectURL(prev.fileUrl);
        }
        return {
          kind: 'preview',
          fileName,
          fileUrl: dataUrl,
          previewImageUrl: dataUrl,
          fitScreen: true,
        };
      });
    } catch (err) {
      setPdfStatus({
        kind: 'error',
        text:
          err instanceof Error
            ? `Không thể tạo bản xem trước (${err.message}).`
            : 'Không thể tạo bản xem trước lúc này. Vui lòng thử lại.',
      });
    } finally {
      setIsPreviewingHdn(false);
    }
  }

  function handleUnlinkResetBbgn() {
    setBbgnDraft(createEmptyBbgnDraft(bbgnDefaults));
    setPdfStatus(null);
    setBbgnStatus({
      kind: 'info',
      text: 'Đã gỡ liên kết Báo giá và mở bản BBGN trống mới.',
    });
  }

  function handlePrintQuotationPage() {
    window.print();
    if (window.self !== window.top) {
      setPdfStatus({
        kind: 'info',
        text: 'Nếu trình duyệt xem trước chặn hộp thoại in của window.print(), bạn hãy bấm nút "Xuất PDF" để tải file PDF về máy rồi mở in.',
      });
    }
  }

  function handleTopBarAction() {
    if (activeTab === 'lookup') {
      downloadCustomersCsv(customers);
    } else if (activeTab !== 'settings') {
      openPdfPageSelectModal();
    }
  }

  const getNextBbgnSeq = useCallback(
    (isoDate: string, customerName: string, customerTaxCode = '') => {
      const base = getDailyCompanyQuoteSequence(
        isoDate,
        customerName,
        customerTaxCode,
        mergedQuotationHistory,
        quotationQueue,
        mergedArchivedQuotesOnly
      );
      const yymmdd = formatIsoToYyMmDd(isoDate);
      let maxBbgn = 0;
      const checkCode = (code: string, dateStr: string) => {
        if (dateStr && dateStr !== isoDate) return;
        const seq = extractSequenceFromQuoteCode(code, yymmdd);
        if (seq !== null && seq > maxBbgn) maxBbgn = seq;
      };
      for (const q of bbgnQueue) {
        if (
          (customerTaxCode && q.draft.customerTaxCode && isSameTaxCode(customerTaxCode, q.draft.customerTaxCode)) ||
          (!customerTaxCode && customerName && q.draft.customerName.trim().toLowerCase() === customerName.trim().toLowerCase())
        ) {
          checkCode(q.draft.bbgnNumber, q.draft.bbgnDate);
        }
      }
      for (const s of mergedSavedBbgns) {
        if (
          (customerTaxCode && s.customerTaxCode && isSameTaxCode(customerTaxCode, s.customerTaxCode)) ||
          (!customerTaxCode && customerName && s.customerName.trim().toLowerCase() === customerName.trim().toLowerCase())
        ) {
          checkCode(s.bbgnNumber, s.bbgnDate);
        }
      }
      return Math.max(base, maxBbgn + 1, 1);
    },
    [mergedQuotationHistory, quotationQueue, mergedArchivedQuotesOnly, bbgnQueue, mergedSavedBbgns]
  );

  const getNextHdnSeq = useCallback(
    (isoDate: string, customerName: string, customerTaxCode = '') => {
      const base = getDailyCompanyQuoteSequence(
        isoDate,
        customerName,
        customerTaxCode,
        mergedQuotationHistory,
        quotationQueue,
        mergedArchivedQuotesOnly
      );
      const yymmdd = formatIsoToYyMmDd(isoDate);
      let maxHdn = 0;
      const checkCode = (code: string, dateStr: string) => {
        if (dateStr && dateStr !== isoDate) return;
        const seq = extractSequenceFromQuoteCode(code, yymmdd);
        if (seq !== null && seq > maxHdn) maxHdn = seq;
      };
      const sameCustomer = (tax: string, name: string) =>
        Boolean(
          (customerTaxCode && tax && isSameTaxCode(customerTaxCode, tax)) ||
            (!customerTaxCode &&
              customerName &&
              name.trim().toLowerCase() === customerName.trim().toLowerCase())
        );
      for (const q of hdnQueue) {
        if (sameCustomer(q.draft.customerTaxCode, q.draft.customerName)) {
          checkCode(q.draft.invoiceNumber, q.draft.invoiceDate);
        }
      }
      for (const s of mergedSavedHdns) {
        if (sameCustomer(s.customerTaxCode, s.customerName)) {
          checkCode(s.invoiceNumber, s.invoiceDate);
        }
      }
      return Math.max(base, maxHdn + 1, 1);
    },
    [mergedQuotationHistory, quotationQueue, mergedArchivedQuotesOnly, hdnQueue, mergedSavedHdns]
  );

  function queueCurrentBbgnIfMeaningful(prev: BbgnDraft): boolean {
    if (!isBbgnDraftMeaningful(prev)) return false;
    const nowLabel = new Date().toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const entry: QueuedBbgn = {
      id: `bbgnq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      queuedAt: nowLabel,
      draft: JSON.parse(JSON.stringify(prev)) as BbgnDraft,
    };
    const nextQueue = [entry, ...bbgnQueue];
    setBbgnQueue(nextQueue);
    saveBbgnQueueToStorage(nextQueue);
    return true;
  }

  function handleNewBbgnNumber() {
    const prev = bbgnDraft;
    const targetDate = prev.bbgnDate || formatIsoToday();
    const targetYyMmDd = formatIsoToYyMmDd(targetDate);
    const displayedSeq = extractSequenceFromQuoteCode(prev.bbgnNumber, targetYyMmDd) ?? 1;

    let nextQueue = bbgnQueue;
    let stashedCurrent = false;
    if (isBbgnDraftMeaningful(prev)) {
      const nowLabel = new Date().toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      const entry: QueuedBbgn = {
        id: `bbgnq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        queuedAt: nowLabel,
        draft: JSON.parse(JSON.stringify(prev)) as BbgnDraft,
      };
      nextQueue = [entry, ...bbgnQueue];
      setBbgnQueue(nextQueue);
      saveBbgnQueueToStorage(nextQueue);
      stashedCurrent = true;
    }

    const nextSeq = Math.max(
      displayedSeq + 1,
      getNextBbgnSeq(targetDate, prev.customerName, prev.customerTaxCode)
    );
    const nextCode = buildQuotationCode(
      prev.customerName,
      targetDate,
      nextSeq,
      prev.customerTaxCode,
      prev.customerPhone,
      findCustomerCompanyCode(prev.customerTaxCode, prev.customerId)
    );
    setBbgnDraft({
      ...prev,
      bbgnDate: targetDate,
      bbgnNumber: nextCode,
    });
    setPdfStatus(null);
    setBbgnStatus({
      kind: stashedCurrent ? 'success' : 'info',
      text: stashedCurrent
        ? `Đã đưa BBGN "${prev.bbgnNumber || 'Chưa đặt số'}" vào hàng chờ và mở số mới "${nextCode}".`
        : `Đã mở số BBGN mới "${nextCode}".`,
    });
  }

  function handleQueueCurrentBbgn() {
    const prev = bbgnDraft;
    if (!isBbgnDraftMeaningful(prev)) {
      setBbgnStatus({
        kind: 'info',
        text: 'BBGN hiện tại chưa có thông tin khách hàng nên không được đưa vào hàng chờ.',
      });
      return;
    }
    const nowLabel = new Date().toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const entry: QueuedBbgn = {
      id: `bbgnq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      queuedAt: nowLabel,
      draft: JSON.parse(JSON.stringify(prev)) as BbgnDraft,
    };
    const nextQueue = [entry, ...bbgnQueue];
    setBbgnQueue(nextQueue);
    saveBbgnQueueToStorage(nextQueue);
    activeBbgnEditContextRef.current = null;
    setBbgnDraft(createEmptyBbgnDraft(bbgnDefaults));
    setPdfStatus(null);
    setBbgnStatus({
      kind: 'success',
      text: `Đã đưa BBGN "${prev.bbgnNumber || 'Chưa đặt số'}" vào hàng chờ và mở BBGN trống mới.`,
    });
  }

  function handleResumeQueuedBbgn(queueId: string) {
    const target = bbgnQueue.find((q) => q.id === queueId);
    if (!target) return;
    let nextQueue = bbgnQueue.filter((q) => q.id !== queueId);
    const isSame = isSameDocumentCode(
      bbgnDraft.bbgnNumber,
      bbgnDraft.bbgnDate,
      target.draft.bbgnNumber,
      target.draft.bbgnDate
    );
    if (isBbgnDraftMeaningful(bbgnDraft) && !isSame) {
      const nowLabel = new Date().toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      const currentEntry: QueuedBbgn = {
        id: `bbgnq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        queuedAt: nowLabel,
        draft: JSON.parse(JSON.stringify(bbgnDraft)) as BbgnDraft,
      };
      nextQueue = [currentEntry, ...nextQueue];
    }
    setBbgnQueue(nextQueue);
    saveBbgnQueueToStorage(nextQueue);
    activeBbgnEditContextRef.current = null;
    setBbgnDraft(JSON.parse(JSON.stringify(target.draft)) as BbgnDraft);
    setPdfStatus(null);
    setBbgnStatus({
      kind: 'info',
      text: `Đã mở lại BBGN "${target.draft.bbgnNumber || 'Chưa đặt số'}" từ hàng chờ.`,
    });
  }

  function handleDeleteQueuedBbgn(queueId: string) {
    const nextQueue = bbgnQueue.filter((q) => q.id !== queueId);
    setBbgnQueue(nextQueue);
    saveBbgnQueueToStorage(nextQueue);
  }

  async function handleCheckQueuedBbgnSaveStatus(
    entry: QueuedBbgn
  ): Promise<QueuedQuoteSaveStatus> {
    const targetDraft = entry.draft;
    if (!isBbgnDraftMeaningful(targetDraft)) return 'saved';

    const normNum = (targetDraft.bbgnNumber || '').trim().toLocaleUpperCase('vi');
    const targetDate = (targetDraft.bbgnDate || '').trim();
    const matched = mergedSavedBbgns.find((rec) => {
      if (normNum && rec.bbgnNumber.trim().toLocaleUpperCase('vi') === normNum) {
        return !targetDate || !rec.bbgnDate || rec.bbgnDate === targetDate;
      }
      if (targetDraft.bbgnBatchId && rec.batchId && rec.batchId === targetDraft.bbgnBatchId) {
        return true;
      }
      return false;
    });

    if (!matched) return 'unsaved';
    let savedDraft = matched.draft;
    if (!savedDraft && matched.sourceArchivedId) {
      const arch = mergedArchivedQuotes.find(
        (q) =>
          q.id === matched.sourceArchivedId ||
          q.id === `lookup-${matched.sourceArchivedId}` ||
          (matched.sourceArchivedId?.startsWith('lookup-') &&
            q.id === matched.sourceArchivedId.slice('lookup-'.length))
      );
      if (arch) {
        try {
          const hydrated = await ensureArchivedQuoteLoaded(arch);
          savedDraft =
            (matched.batchId &&
              hydrated?.bbgnDrafts?.find((b) => b.bbgnBatchId === matched.batchId)) ||
            hydrated?.bbgnDraft;
        } catch {
          // Ignore network failure during check
        }
      }
    }
    if (!savedDraft) return 'modified';
    return areBbgnsEquivalent(targetDraft, savedDraft) ? 'saved' : 'modified';
  }

  async function handleSaveQueuedBbgn(entry: QueuedBbgn): Promise<SaveQueuedQuoteResult> {
    const ok = await handleSaveCurrentBbgn(undefined, entry.draft);
    return ok ? { ok: true } : { ok: false, error: 'Chưa lưu được BBGN.' };
  }

  function resolveBbgnStoreTarget(sourceArchivedId?: string, sourceSheetUrl?: string) {
    const rawSourceId = (sourceArchivedId || '').trim();
    const isLookupPrefix = rawSourceId.startsWith('lookup-');
    const cleanId = isLookupPrefix ? rawSourceId.slice('lookup-'.length) : rawSourceId;
    const isStandaloneId = cleanId.startsWith('bbgn|');
    const isQuoteRow = Boolean(cleanId) && !isStandaloneId;

    const inPrimary = Boolean(cleanId && archivedQuotesRef.current.some((q) => q.id === cleanId));
    const inLookup = Boolean(
      cleanId && historyLookupQuotesRef.current.some((q) => q.id === cleanId)
    );
    const isSecondary =
      !inPrimary &&
      (isLookupPrefix ||
        inLookup ||
        Boolean(
          sourceSheetUrl &&
            historyLookupSheetUrl.trim() &&
            sourceSheetUrl.trim() === historyLookupSheetUrl.trim() &&
            sourceSheetUrl.trim() !== historyStoreSheetUrl.trim()
        ));
    const targetSheetUrl = isQuoteRow || (isStandaloneId && isSecondary)
      ? isSecondary
        ? (sourceSheetUrl || historyLookupSheetUrl).trim()
        : (sourceSheetUrl || historyStoreSheetUrl).trim()
      : historyStoreSheetUrl.trim();
    const matchedArchived = isSecondary
      ? historyLookupQuotesRef.current.find((q) => q.id === cleanId)
      : archivedQuotesRef.current.find((q) => q.id === cleanId);
    const storeSheetTitle =
      matchedArchived?.sourceStoreTab ||
      (isSecondary ? historyLookupTab.trim() || historyStoreTab : historyStoreTab);

    return {
      rawSourceId,
      cleanId,
      isStandaloneId,
      isQuoteRow,
      isSecondary: (isQuoteRow || isStandaloneId) && isSecondary,
      targetSheetUrl,
      storeSheetTitle,
    };
  }

  function findArchivedQuoteByLink(sourceQuoteNumber?: string, sourceQuoteKey?: string) {
    const normCode = (sourceQuoteNumber || '').trim().toLocaleUpperCase('vi');
    const keyDate = (sourceQuoteKey || '').includes('||')
      ? (sourceQuoteKey || '').split('||')[0]!.trim()
      : '';
    if (!normCode) return null;
    const primaryMatch = archivedQuotesRef.current.find(
      (q) =>
        q.recordType !== 'bbgn' &&
        q.quoteNumber.trim().toLocaleUpperCase('vi') === normCode &&
        (!keyDate || !q.quoteDate || q.quoteDate === keyDate)
    );
    if (primaryMatch) {
      return { archived: primaryMatch, isSecondary: false };
    }
    const lookupMatch = historyLookupQuotesRef.current.find(
      (q) =>
        q.recordType !== 'bbgn' &&
        q.quoteNumber.trim().toLocaleUpperCase('vi') === normCode &&
        (!keyDate || !q.quoteDate || q.quoteDate === keyDate)
    );
    if (lookupMatch) {
      return { archived: lookupMatch, isSecondary: true };
    }
    return null;
  }

  async function recordFirstCustomerBbgnHdnDate(
    customerTaxCode?: string,
    customerId?: string | null
  ): Promise<string> {
    const cleanTax = (customerTaxCode ?? '').trim();
    const matched = customers.find(
      (c) => (cleanTax && isSameTaxCode(c.taxCode, cleanTax)) || (customerId && c.id === customerId)
    );
    if (!matched || matched.firstBbgnDate?.trim()) return '';
    const todayVi = formatTodayVi();
    let resolvedDate = todayVi;
    let updatedSheet = false;
    if (accessToken && sheetMeta && matched.id.startsWith('gs-')) {
      try {
        const dateRes = await setCustomerFirstBbgnDateIfEmpty({
          spreadsheetId: sheetMeta.spreadsheetId,
          sheetId: sheetMeta.sheetId,
          sheetTitle: sheetMeta.sheetTitle,
          rowNumber: matched.rowNumber,
          accessToken,
          dateVi: todayVi,
          allTabs: sheetMeta.allTabs,
          expectedTaxCode: matched.taxCode,
        });
        resolvedDate = dateRes.date;
        updatedSheet = dateRes.updated;
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
      }
    }
    const nextCustomers = customers.map((c) =>
      c.id === matched.id && !c.firstBbgnDate?.trim() ? { ...c, firstBbgnDate: resolvedDate } : c
    );
    setCustomers(nextCustomers);
    saveCustomersToStorage(nextCustomers, { skipLocalStorage: Boolean(sheetUrl.trim()) });
    return updatedSheet ? ` · Đã ghi Ngày lập BBGN-HĐ đầu tiên (${resolvedDate})` : '';
  }

  async function handleSaveCurrentBbgn(
    completedOverride?: boolean,
    draftOverride?: BbgnDraft,
    saveOptions?: { allowOverwriteNewer?: boolean }
  ): Promise<boolean> {
    if (missingLinksMessage) {
      setBbgnStatus({ kind: 'error', text: missingLinksMessage });
      return false;
    }
    const activeDraft = draftOverride ?? bbgnDraft;
    const isCurrentDraft = !draftOverride;
    const nowIso = new Date().toISOString();
    const totalAmount = activeDraft.items.reduce(
      (sum, it) => sum + computeLineAmounts(it, activeDraft.vatRate).lineTotal,
      0
    );
    let effectiveSourceArchivedId = activeDraft.sourceArchivedId;
    let effectiveSourceRowNumber = activeDraft.sourceRowNumber;
    let effectiveSourceSheetUrl = activeDraft.sourceSheetUrl;
    const cleanEffId = (effectiveSourceArchivedId || '').trim().replace(/^lookup-/, '');
    if ((!cleanEffId || cleanEffId.startsWith('bbgn|')) && activeDraft.sourceQuoteNumber) {
      const matched = findArchivedQuoteByLink(
        activeDraft.sourceQuoteNumber,
        activeDraft.sourceQuoteKey
      );
      if (matched) {
        effectiveSourceArchivedId = matched.isSecondary
          ? `lookup-${matched.archived.id}`
          : matched.archived.id;
        effectiveSourceRowNumber = matched.archived.rowNumber;
        effectiveSourceSheetUrl =
          matched.archived.sourceSheetUrl ||
          (matched.isSecondary ? historyLookupSheetUrl.trim() : historyStoreSheetUrl.trim());
      }
    }
    const target = resolveBbgnStoreTarget(effectiveSourceArchivedId, effectiveSourceSheetUrl);
    const recordId = target.isStandaloneId
      ? target.cleanId
      : target.isQuoteRow
        ? target.cleanId
        : buildStandaloneBbgnId(activeDraft.bbgnNumber.trim(), activeDraft.bbgnDate);

    const batchId =
      activeDraft.bbgnBatchId?.trim() ||
      `batch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const clonedDraft: BbgnDraft = {
      ...(JSON.parse(JSON.stringify(activeDraft)) as BbgnDraft),
      showStamp:
        activeDraft.showStamp !== undefined ? activeDraft.showStamp : Boolean(seller.bbgnShowStamp),
      signerTitle:
        activeDraft.signerTitle !== undefined ? activeDraft.signerTitle : (seller.signerTitle || ''),
      signerName:
        activeDraft.signerName !== undefined ? activeDraft.signerName : (seller.signerName || ''),
      signerTopGap:
        activeDraft.signerTopGap !== undefined
          ? activeDraft.signerTopGap
          : (seller.signerTopGap ?? 48),
      bbgnBatchId: batchId,
      ...(completedOverride !== undefined ? { isDeliveryComplete: completedOverride } : {}),
    };
    const storedSourceId = target.isSecondary
      ? `lookup-${recordId}`
      : target.isQuoteRow
        ? recordId
        : target.isStandaloneId
          ? recordId
          : activeDraft.sourceArchivedId;
    const baseRecord: ArchivedBbgn = {
      id: target.isQuoteRow ? `${recordId}::${batchId}` : recordId,
      updatedAt: nowIso,
      bbgnNumber: activeDraft.bbgnNumber.trim(),
      bbgnDate: activeDraft.bbgnDate,
      customerName: activeDraft.customerName.trim(),
      customerTaxCode: activeDraft.customerTaxCode.trim(),
      itemCount: activeDraft.items.length,
      totalAmount,
      hideUnitPrice: activeDraft.hideUnitPrice,
      batchId,
      ...(clonedDraft.deliveryBatchNumber !== undefined
        ? { batchNumber: clonedDraft.deliveryBatchNumber }
        : {}),
      isDeliveryComplete: Boolean(clonedDraft.isDeliveryComplete),
      isStandalone: !target.isQuoteRow,
      ...(storedSourceId ? { sourceArchivedId: storedSourceId } : {}),
      ...(effectiveSourceRowNumber !== undefined
        ? { sourceRowNumber: effectiveSourceRowNumber }
        : {}),
      ...(activeDraft.sourceQuoteKey ? { sourceQuoteKey: activeDraft.sourceQuoteKey } : {}),
      ...(activeDraft.sourceQuoteNumber ? { sourceQuoteNumber: activeDraft.sourceQuoteNumber } : {}),
      draft: clonedDraft,
    };

    const persistLocalBbgn = (rec: ArchivedBbgn) => {
      const nextList = [rec, ...savedBbgns.filter((r) => r.id !== rec.id)].slice(
        0,
        MAX_LOCAL_ARCHIVED_BBGNS
      );
      setSavedBbgns(nextList);
      saveArchivedBbgnsToStorage(nextList, MAX_LOCAL_ARCHIVED_BBGNS);
    };

    const recordFirstCustomerDate = async (): Promise<string> =>
      recordFirstCustomerBbgnHdnDate(activeDraft.customerTaxCode, activeDraft.customerId);

    const sheetUrlToWrite = target.targetSheetUrl || historyStoreSheetUrl.trim();
    if (accessToken && sheetUrlToWrite) {
      setIsSavingBbgn(true);
      try {
        const expectedBbgnUpdatedAt =
          activeBbgnEditContextRef.current?.id === recordId
            ? activeBbgnEditContextRef.current.updatedAt
            : undefined;
        const res = await upsertBbgnToStoreSheet({
          spreadsheetUrlOrId: sheetUrlToWrite,
          accessToken,
          bbgnRecord: baseRecord,
          ...(target.isQuoteRow
            ? {
                targetQuote: {
                  id: target.cleanId,
                  ...(effectiveSourceRowNumber !== undefined
                    ? { rowNumber: effectiveSourceRowNumber }
                    : {}),
                },
              }
            : {}),
          ...(completedOverride !== undefined ? { completedOverride } : {}),
          ...(expectedBbgnUpdatedAt ? { expectedUpdatedAt: expectedBbgnUpdatedAt } : {}),
          ...(saveOptions?.allowOverwriteNewer ? { allowOverwriteNewer: true } : {}),
          ...(!target.isQuoteRow &&
          activeBbgnEditContextRef.current?.id !== recordId &&
          !saveOptions?.allowOverwriteNewer
            ? { rejectIfRowExists: true }
            : {}),
          storeSheetTitle: target.storeSheetTitle,
        });

        const updatedDraft: BbgnDraft = {
          ...res.savedBatch,
          sourceArchivedId: target.isSecondary ? `lookup-${res.id}` : res.id,
          sourceRowNumber: res.rowNumber,
          sourceSheetUrl: sheetUrlToWrite,
        };
        const syncedRecord: ArchivedBbgn = {
          ...baseRecord,
          id:
            res.mode === 'updated_quote_row'
              ? `${res.id}::${res.savedBatch.bbgnBatchId || batchId}`
              : res.id,
          rowNumber: res.rowNumber,
          sourceSheetUrl: sheetUrlToWrite,
          sourceArchivedId: target.isSecondary ? `lookup-${res.id}` : res.id,
          sourceRowNumber: res.rowNumber,
          ...(res.savedBatch.bbgnBatchId ? { batchId: res.savedBatch.bbgnBatchId } : {}),
          ...(res.savedBatch.deliveryBatchNumber !== undefined
            ? { batchNumber: res.savedBatch.deliveryBatchNumber }
            : {}),
          isDeliveryComplete: Boolean(res.savedBatch.isDeliveryComplete),
          isStandalone: res.mode !== 'updated_quote_row',
          draft: updatedDraft,
        };

        if (isCurrentDraft) {
          setBbgnDraft(updatedDraft);
          activeBbgnEditContextRef.current = {
            id: res.id,
            updatedAt: nowIso,
            sourceSheetUrl: sheetUrlToWrite,
            ...(target.isSecondary ? { isSecondary: true } : {}),
          };
        }
        persistLocalBbgn(syncedRecord);
        notifyRemoteSync('orders');

        if (res.mode === 'updated_quote_row' && target.isSecondary) {
          const nextLookup = historyLookupQuotesRef.current.map((q) =>
            q.id === res.id
              ? {
                  ...q,
                  rowNumber: res.rowNumber,
                  sourceSheetUrl: sheetUrlToWrite,
                  hasBbgn: true,
                  bbgnNumber: syncedRecord.bbgnNumber,
                  bbgnDate: syncedRecord.bbgnDate,
                  bbgnHideUnitPrice: syncedRecord.hideUnitPrice,
                  bbgnItemCount: syncedRecord.itemCount,
                  bbgnTotalAmount: syncedRecord.totalAmount,
                  bbgnUpdatedAt: nowIso,
                  bbgnCount: res.bbgnCount,
                  bbgnCompleted: res.bbgnCompleted,
                  bbgnDraft: updatedDraft,
                  bbgnDrafts: res.bbgnDrafts,
                }
              : q
          );
          const cappedLookup = applyDraftLru(
            nextLookup,
            lookupDraftLruRef,
            res.id,
            MAX_CACHED_LOOKUP_DRAFTS
          );
          historyLookupQuotesRef.current = cappedLookup;
          setHistoryLookupQuotes(cappedLookup);
        } else {
          const prevPrimary = archivedQuotesRef.current;
          let nextPrimary: ArchivedQuotation[];
          if (res.mode === 'updated_quote_row') {
            const exists = prevPrimary.some((q) => q.id === res.id);
            nextPrimary = exists
              ? prevPrimary.map((q) =>
                  q.id === res.id
                    ? {
                        ...q,
                        rowNumber: res.rowNumber,
                        sourceSheetUrl: sheetUrlToWrite,
                        hasBbgn: true,
                        bbgnNumber: syncedRecord.bbgnNumber,
                        bbgnDate: syncedRecord.bbgnDate,
                        bbgnHideUnitPrice: syncedRecord.hideUnitPrice,
                        bbgnItemCount: syncedRecord.itemCount,
                        bbgnTotalAmount: syncedRecord.totalAmount,
                        bbgnUpdatedAt: nowIso,
                        bbgnCount: res.bbgnCount,
                        bbgnCompleted: res.bbgnCompleted,
                        bbgnDraft: updatedDraft,
                        bbgnDrafts: res.bbgnDrafts,
                      }
                    : q
                )
              : [
                  {
                    id: res.id,
                    rowNumber: res.rowNumber,
                    sourceSheetUrl: sheetUrlToWrite,
                    updatedAt: nowIso,
                    quoteNumber: activeDraft.sourceQuoteNumber || '',
                    quoteDate: activeDraft.bbgnDate,
                    customerName: activeDraft.customerName.trim(),
                    customerTaxCode: activeDraft.customerTaxCode.trim(),
                    itemCount: activeDraft.items.length,
                    totalAmount,
                    hasBbgn: true,
                    bbgnNumber: syncedRecord.bbgnNumber,
                    bbgnDate: syncedRecord.bbgnDate,
                    bbgnHideUnitPrice: syncedRecord.hideUnitPrice,
                    bbgnItemCount: syncedRecord.itemCount,
                    bbgnTotalAmount: syncedRecord.totalAmount,
                    bbgnUpdatedAt: nowIso,
                    bbgnCount: res.bbgnCount,
                    bbgnCompleted: res.bbgnCompleted,
                    bbgnDraft: updatedDraft,
                    bbgnDrafts: res.bbgnDrafts,
                  },
                  ...prevPrimary,
                ];
          } else {
            const standaloneArch: ArchivedQuotation = {
              id: res.id,
              rowNumber: res.rowNumber,
              sourceSheetUrl: sheetUrlToWrite,
              updatedAt: nowIso,
              quoteNumber: syncedRecord.bbgnNumber,
              quoteDate: syncedRecord.bbgnDate,
              customerName: syncedRecord.customerName,
              customerTaxCode: syncedRecord.customerTaxCode,
              itemCount: syncedRecord.itemCount,
              totalAmount: syncedRecord.totalAmount,
              recordType: 'bbgn',
              hasBbgn: true,
              bbgnNumber: syncedRecord.bbgnNumber,
              bbgnDate: syncedRecord.bbgnDate,
              bbgnHideUnitPrice: syncedRecord.hideUnitPrice,
              bbgnItemCount: syncedRecord.itemCount,
              bbgnTotalAmount: syncedRecord.totalAmount,
              bbgnUpdatedAt: nowIso,
              bbgnCount: 1,
              bbgnCompleted: res.bbgnCompleted,
              bbgnDraft: updatedDraft,
              bbgnDrafts: [updatedDraft],
            };
            nextPrimary = [standaloneArch, ...prevPrimary.filter((q) => q.id !== res.id)];
          }

          const cappedPrimary = applyDraftLru(
            nextPrimary,
            primaryDraftLruRef,
            res.id,
            MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET
          );
          archivedQuotesRef.current = cappedPrimary;
          setArchivedQuotes(cappedPrimary);
          saveArchivedQuotesToStorage(cappedPrimary, MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET);
        }

        const dateNote = await recordFirstCustomerDate();
        const batchLabel = res.savedBatch.deliveryBatchNumber
          ? ` (Đợt ${res.savedBatch.deliveryBatchNumber}/${res.bbgnCount}${res.bbgnCompleted ? ' · Đã giao xong' : ' · Đang giao'})`
          : '';
        const storeLabel = target.isSecondary ? 'Sheet link phụ' : 'Sheet';
        setBbgnStatus({
          kind: 'success',
          text:
            res.mode === 'updated_quote_row'
              ? `Đã lưu BBGN "${syncedRecord.bbgnNumber}"${batchLabel} — ${storeLabel} (cùng dòng BG) #${res.rowNumber}${dateNote}.`
              : res.mode === 'updated_standalone'
                ? `Đã cập nhật BBGN "${syncedRecord.bbgnNumber}" — ${storeLabel} (dòng riêng) #${res.rowNumber}${dateNote}.`
                : `Đã lưu BBGN mới (chưa có BG) "${syncedRecord.bbgnNumber}" — ${storeLabel} (dòng riêng) #${res.rowNumber}${dateNote}.`,
        });
        return true;
      } catch (err) {
        if (err instanceof SheetConflictError) {
          setSheetConflictConfirm({
            tab: 'bbgn',
            bbgnDraft: activeDraft,
            ...(completedOverride !== undefined
              ? { bbgnCompletedOverride: completedOverride }
              : {}),
            message: err.message,
            onReloadLatest: () => {
              void (async () => {
                if (!accessToken || !sheetUrlToWrite) return;
                try {
                  const fresh = await fetchArchivedQuoteDraftFromSheet(
                    sheetUrlToWrite,
                    accessToken,
                    { id: recordId, ...(effectiveSourceRowNumber !== undefined ? { rowNumber: effectiveSourceRowNumber } : {}) },
                    target.storeSheetTitle
                  );
                  const drafts = fresh.bbgnDrafts ?? [];
                  const matched =
                    (batchId && drafts.find((b) => b.bbgnBatchId === batchId)) ||
                    fresh.bbgnDraft ||
                    drafts[drafts.length - 1];
                  if (matched) {
                    setBbgnDraft({
                      ...matched,
                      sourceArchivedId: target.isSecondary ? `lookup-${recordId}` : recordId,
                      sourceRowNumber: fresh.rowNumber,
                      sourceSheetUrl: sheetUrlToWrite,
                    });
                    activeBbgnEditContextRef.current = {
                      id: recordId,
                      ...(fresh.updatedAt ? { updatedAt: fresh.updatedAt } : {}),
                      sourceSheetUrl: sheetUrlToWrite,
                      ...(target.isSecondary ? { isSecondary: true } : {}),
                    };
                    setBbgnStatus({
                      kind: 'info',
                      text: 'Đã tải lại bản BBGN mới nhất từ Google Sheet.',
                    });
                  }
                } catch (reloadErr) {
                  setBbgnStatus({
                    kind: 'error',
                    text:
                      reloadErr instanceof Error
                        ? `Không tải lại được bản BBGN mới nhất: ${reloadErr.message}`
                        : 'Không tải lại được bản BBGN mới nhất từ Google Sheet.',
                  });
                }
              })();
            },
          });
          setBbgnStatus({ kind: 'error', text: err.message });
          return false;
        }
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        const errMsg = err instanceof Error ? err.message : 'lỗi kết nối';
        const isPermissionErr = target.isSecondary && /403|permission/i.test(errMsg);
        persistLocalBbgn(baseRecord);
        setBbgnStatus({
          kind: 'error',
          text: isPermissionErr
            ? 'Tài khoản Google chưa có quyền chỉnh sửa file link phụ — đã lưu tạm BBGN trên trình duyệt.'
            : `Không lưu được BBGN lên Google Sheet (${errMsg}). Đã lưu tạm trên trình duyệt.`,
        });
        return false;
      } finally {
        setIsSavingBbgn(false);
      }
    }

    if (isCurrentDraft) {
      setBbgnDraft(clonedDraft);
    }
    persistLocalBbgn(baseRecord);
    const dateNote = await recordFirstCustomerDate();
    setBbgnStatus({
      kind: 'info',
      text: `Đã lưu tạm BBGN "${baseRecord.bbgnNumber || 'Chưa đặt số'}" trên trình duyệt${dateNote}. (Đăng nhập Google & gắn link ở tab BÁO GIÁ để đồng bộ Sheet).`,
    });
    return true;
  }

  async function handleOpenSavedBbgn(record: ArchivedBbgn, mode: 'reopen' | 'duplicate') {
    let loadedDraft = record.draft;
    if (!loadedDraft && record.sourceArchivedId) {
      const targetArch = mergedArchivedQuotes.find(
        (q) =>
          q.id === record.sourceArchivedId ||
          q.id === `lookup-${record.sourceArchivedId}` ||
          (record.sourceArchivedId?.startsWith('lookup-') &&
            q.id === record.sourceArchivedId.slice('lookup-'.length)) ||
          q.id === `lookup-${record.id}` ||
          q.id === record.id
      );
      if (targetArch) {
        try {
          const hydrated = await ensureArchivedQuoteLoaded(targetArch);
          const drafts = hydrated?.bbgnDrafts ?? [];
          const matchedBatch =
            (record.batchId && drafts.find((b) => b.bbgnBatchId === record.batchId)) ||
            (record.batchNumber !== undefined &&
              drafts.find((b) => b.deliveryBatchNumber === record.batchNumber)) ||
            (record.bbgnNumber &&
              drafts.find(
                (b) =>
                  b.bbgnNumber.trim().toLocaleUpperCase('vi') ===
                    record.bbgnNumber.trim().toLocaleUpperCase('vi') &&
                  (!record.bbgnDate || b.bbgnDate === record.bbgnDate)
              )) ||
            hydrated?.bbgnDraft;
          loadedDraft = matchedBatch;
        } catch (err) {
          setBbgnStatus({
            kind: 'error',
            text:
              err instanceof Error
                ? `Không tải được chi tiết BBGN: ${err.message}`
                : 'Không tải được chi tiết BBGN từ Google Sheet.',
          });
          return;
        }
      }
    }
    if (!loadedDraft) {
      setBbgnStatus({
        kind: 'error',
        text: 'Không tìm thấy chi tiết nội dung BBGN này để mở lại.',
      });
      return;
    }

    const isSameBbgnOpen =
      mode === 'reopen' &&
      isSameDocumentCode(
        bbgnDraft.bbgnNumber,
        bbgnDraft.bbgnDate,
        loadedDraft.bbgnNumber || record.bbgnNumber,
        loadedDraft.bbgnDate || record.bbgnDate
      );
    const stashed = isSameBbgnOpen ? false : queueCurrentBbgnIfMeaningful(bbgnDraft);
    const cloned = JSON.parse(JSON.stringify(loadedDraft)) as BbgnDraft;
    if (mode === 'duplicate') {
      const todayIso = formatIsoToday();
      const seq = getNextBbgnSeq(todayIso, cloned.customerName, cloned.customerTaxCode);
      cloned.bbgnDate = todayIso;
      cloned.bbgnNumber = buildQuotationCode(
        cloned.customerName,
        todayIso,
        seq,
        cloned.customerTaxCode,
        cloned.customerPhone,
        findCustomerCompanyCode(cloned.customerTaxCode, cloned.customerId)
      );
      delete cloned.sourceArchivedId;
      delete cloned.sourceRowNumber;
      delete cloned.sourceSheetUrl;
      delete cloned.sourceQuoteKey;
      delete cloned.sourceQuoteNumber;
      delete cloned.bbgnBatchId;
      delete cloned.deliveryBatchNumber;
      cloned.isDeliveryComplete = false;
    } else {
      if (record.sourceArchivedId || record.id) {
        cloned.sourceArchivedId = record.sourceArchivedId || record.id;
      }
      const resolvedRowNumber = record.sourceRowNumber ?? record.rowNumber;
      if (resolvedRowNumber !== undefined) {
        cloned.sourceRowNumber = resolvedRowNumber;
      }
      if (record.sourceSheetUrl) {
        cloned.sourceSheetUrl = record.sourceSheetUrl;
      }
      if (record.batchId) {
        cloned.bbgnBatchId = record.batchId;
      }
      if (record.batchNumber !== undefined) {
        cloned.deliveryBatchNumber = record.batchNumber;
      }
    }
    if (mode === 'duplicate') {
      activeBbgnEditContextRef.current = null;
    } else {
      const ctxId = (record.sourceArchivedId || record.id || '').replace(/^lookup-/, '').split('::')[0]!;
      const isSecCtx = Boolean(record.sourceArchivedId?.startsWith('lookup-'));
      if (ctxId) {
        activeBbgnEditContextRef.current = {
          id: ctxId,
          ...(record.updatedAt ? { updatedAt: record.updatedAt } : {}),
          ...(record.sourceSheetUrl ? { sourceSheetUrl: record.sourceSheetUrl } : {}),
          ...(isSecCtx ? { isSecondary: true } : {}),
        };
      }
    }
    setBbgnDraft(cloned);
    setPdfStatus(null);
    setBbgnStatus({
      kind: 'success',
      text:
        mode === 'duplicate'
          ? `Đã nhân bản BBGN "${record.bbgnNumber}" thành "${cloned.bbgnNumber}"${stashed ? ' (đã cất đơn đang làm vào hàng chờ)' : ''}.`
          : `Đã mở lại BBGN "${cloned.bbgnNumber}"${stashed ? ' (đã cất đơn đang làm vào hàng chờ)' : ''}.`,
    });
  }

  async function handleHydrateSavedBbgn(record: ArchivedBbgn): Promise<BbgnDraft | null> {
    if (record.draft) return record.draft;
    const rawId = (record.sourceArchivedId || record.id).trim();
    const cleanId = rawId.startsWith('lookup-') ? rawId.slice('lookup-'.length) : rawId;
    const candidates = [...archivedQuotesRef.current, ...historyLookupQuotesRef.current];
    const targetArch = candidates.find(
      (q) =>
        q.id === rawId ||
        q.id === cleanId ||
        q.id === `lookup-${cleanId}` ||
        (Boolean(record.sourceRowNumber) &&
          q.rowNumber === record.sourceRowNumber &&
          q.recordType === 'bbgn')
    );
    if (!targetArch) {
      setBbgnStatus({
        kind: 'error',
        text: 'Không tìm thấy chi tiết nội dung BBGN này để xem trước.',
      });
      return null;
    }
    try {
      const hydrated = await ensureArchivedQuoteLoaded(targetArch);
      const drafts = hydrated?.bbgnDrafts ?? [];
      const matched =
        (record.batchId && drafts.find((b) => b.bbgnBatchId === record.batchId)) ||
        (record.batchNumber !== undefined &&
          drafts.find((b) => b.deliveryBatchNumber === record.batchNumber)) ||
        (record.bbgnNumber &&
          drafts.find(
            (b) =>
              b.bbgnNumber.trim().toLocaleUpperCase('vi') ===
                record.bbgnNumber.trim().toLocaleUpperCase('vi') &&
              (!record.bbgnDate || b.bbgnDate === record.bbgnDate)
          )) ||
        hydrated?.bbgnDraft ||
        null;
      if (!matched) {
        setBbgnStatus({
          kind: 'error',
          text: 'Không tìm thấy chi tiết nội dung BBGN này để xem trước.',
        });
      }
      return matched;
    } catch (err) {
      setBbgnStatus({
        kind: 'error',
        text:
          err instanceof Error
            ? `Không tải được chi tiết BBGN: ${err.message}`
            : 'Không tải được chi tiết BBGN từ Google Sheet.',
      });
      return null;
    }
  }

  async function handleCreateQuoteFromBbgn(record: ArchivedBbgn) {
    const loadedDraft = await handleHydrateSavedBbgn(record);
    if (!loadedDraft) return;

    const rawSourceId = (record.sourceArchivedId || record.id || '').trim();
    const cleanStandaloneId = rawSourceId.startsWith('lookup-')
      ? rawSourceId.slice('lookup-'.length)
      : rawSourceId;
    const standaloneSheetUrl = (
      record.sourceSheetUrl ||
      loadedDraft.sourceSheetUrl ||
      ''
    ).trim();

    // Stash active quotation draft into queue if it has meaningful content
    const hasCurrentContent =
      Boolean(quoteDraft.customerName.trim()) ||
      getValidDraftItems(quoteDraft).length > 0;
    let stashed = false;
    if (hasCurrentContent) {
      const nowLabel = new Date().toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      const nextQueue: QueuedQuotation[] = [
        {
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          queuedAt: nowLabel,
          draft: JSON.parse(JSON.stringify(quoteDraft)) as QuotationDraft,
        },
        ...quotationQueue,
      ];
      setQuotationQueue(nextQueue);
      saveQuotationQueueToStorage(nextQueue);
      stashed = true;
    }

    const todayIso = formatIsoToday();
    const seq = getNextQuoteSeq(
      todayIso,
      loadedDraft.customerName,
      loadedDraft.customerTaxCode
    );
    const nextQuoteNumber = buildQuotationCode(
      loadedDraft.customerName,
      todayIso,
      seq,
      loadedDraft.customerTaxCode,
      loadedDraft.customerPhone,
      findCustomerCompanyCode(loadedDraft.customerTaxCode, loadedDraft.customerId)
    );

    const mappedItems: QuotationItem[] = loadedDraft.items.map((it, idx) => {
      const autoParts = buildAutoProductNameParts({
        shape: it.materialShape,
        grade: it.materialGrade,
        dims: it.materialDims,
      });
      const fallbackName = [
        (it.bbgnTitle || autoParts.headerText || '').trim(),
        (it.bbgnSize || autoParts.sizeText || '').trim(),
      ]
        .filter(Boolean)
        .join(' ');
      return {
        ...it,
        id: `q-item-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: (it.name || fallbackName).trim(),
      };
    });

    activeQuoteEditContextRef.current = null;
    setQuoteDraft({
      documentTitle: quotationDefaults.documentTitle,
      quoteNumber: nextQuoteNumber,
      quoteDate: todayIso,
      validDays: 3,
      vatRate: loadedDraft.vatRate ?? 10,
      highlightNotes: quotationDefaults.highlightNotes ?? '',
      notes: quotationDefaults.notes,
      customerId: loadedDraft.customerId,
      customerName: loadedDraft.customerName,
      customerTaxCode: loadedDraft.customerTaxCode,
      customerAddress: loadedDraft.customerAddress,
      customerContact: loadedDraft.customerContact,
      customerPhone: loadedDraft.customerPhone,
      customerEmail: loadedDraft.customerEmail,
      deliveryTime: quotationDefaults.deliveryTime,
      deliveryLocation: loadedDraft.deliveryLocation || quotationDefaults.deliveryLocation,
      origin: quotationDefaults.origin,
      paymentMethod: quotationDefaults.paymentMethod,
      paymentTerm: quotationDefaults.paymentTerm,
      showStamp: Boolean(seller.showStamp),
      signerTitle: seller.signerTitle || '',
      signerName: seller.signerName || '',
      signerTopGap: seller.signerTopGap ?? 48,
      ...(cleanStandaloneId ? { linkedStandaloneBbgnId: cleanStandaloneId } : {}),
      ...(standaloneSheetUrl ? { linkedStandaloneBbgnSheetUrl: standaloneSheetUrl } : {}),
      items:
        mappedItems.length > 0
          ? mappedItems
          : createEmptyQuotationDraft(quotationDefaults).items,
    });
    setPdfStatus(null);
    const isSecondarySource = Boolean(
      standaloneSheetUrl &&
        historyLookupSheetUrl.trim() &&
        standaloneSheetUrl === historyLookupSheetUrl.trim()
    );
    setQuotationHistoryStatus({
      kind: 'success',
      text: `Đã lập Báo giá "${nextQuoteNumber}" từ BBGN "${record.bbgnNumber || 'Chưa đặt số'}"${
        isSecondarySource ? ' (link phụ)' : ''
      }. Khi lưu sẽ tự cập nhật và liên kết vào đúng dòng BBGN này${
        stashed ? ' (đã cất báo giá đang làm vào hàng chờ)' : ''
      }.`,
    });
    setActiveTab('quotation');
  }

  async function handleDeleteSavedBbgn(id: string) {
    if (missingLinksMessage) {
      setBbgnStatus({ kind: 'error', text: missingLinksMessage });
      return;
    }
    const targetRec =
      mergedSavedBbgns.find((r) => r.id === id) ?? savedBbgns.find((r) => r.id === id);
    const rawId = id.startsWith('lookup-') ? id.slice('lookup-'.length) : id;
    const sheetTargetId =
      targetRec?.sourceArchivedId && targetRec.sourceArchivedId.startsWith('bbgn|')
        ? targetRec.sourceArchivedId
        : rawId;
    const targetNumNorm = (targetRec?.bbgnNumber || '').trim().toLocaleUpperCase('vi');
    const targetDate = (targetRec?.bbgnDate || '').trim();
    setSavedBbgns((prev) => {
      const nextList = prev.filter((r) => {
        const cleanRId = r.id.startsWith('lookup-') ? r.id.slice('lookup-'.length) : r.id;
        const cleanRSrc = (r.sourceArchivedId || '').replace(/^lookup-/, '');
        if (r.id === id || cleanRId === rawId || cleanRId === sheetTargetId) return false;
        if (cleanRSrc && (cleanRSrc === rawId || cleanRSrc === sheetTargetId)) return false;
        if (targetRec?.batchId && r.batchId && r.batchId === targetRec.batchId) return false;
        if (
          targetNumNorm &&
          r.bbgnNumber.trim().toLocaleUpperCase('vi') === targetNumNorm &&
          (!targetDate || !r.bbgnDate || r.bbgnDate === targetDate)
        ) {
          return false;
        }
        return true;
      });
      saveArchivedBbgnsToStorage(nextList, MAX_LOCAL_ARCHIVED_BBGNS);
      return nextList;
    });

    const isStandaloneRow =
      Boolean(targetRec?.isStandalone) ||
      rawId.startsWith('bbgn|') ||
      Boolean(targetRec?.sourceArchivedId?.startsWith('bbgn|'));
    const isLookupStandalone =
      (id.startsWith('lookup-') ||
        historyLookupQuotesRef.current.some(
          (q) => q.id === sheetTargetId || q.id === `lookup-${sheetTargetId}`
        )) &&
      !archivedQuotesRef.current.some((q) => q.id === sheetTargetId);
    const sheetUrl = (
      targetRec?.sourceSheetUrl ||
      (isLookupStandalone ? historyLookupSheetUrl : historyStoreSheetUrl)
    ).trim();
    const storeTabToUse = isLookupStandalone
      ? historyLookupTab.trim() || historyStoreTab
      : historyStoreTab;

    if (isStandaloneRow && sheetTargetId.startsWith('bbgn|') && accessToken && sheetUrl) {
      setIsSavingBbgn(true);
      try {
        await deleteStoreRowFromSheet({
          spreadsheetUrlOrId: sheetUrl,
          accessToken,
          targetId: sheetTargetId,
          ...(targetRec?.rowNumber !== undefined ? { rowNumber: targetRec.rowNumber } : {}),
          storeSheetTitle: storeTabToUse,
        });
        const nextPrimary = archivedQuotesRef.current.filter((q) => q.id !== sheetTargetId);
        archivedQuotesRef.current = nextPrimary;
        setArchivedQuotes(nextPrimary);
        saveArchivedQuotesToStorage(nextPrimary, MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET);
        const nextLookup = historyLookupQuotesRef.current.filter((q) => q.id !== sheetTargetId);
        if (nextLookup.length !== historyLookupQuotesRef.current.length) {
          historyLookupQuotesRef.current = nextLookup;
          setHistoryLookupQuotes(nextLookup);
        }
        setBbgnStatus({
          kind: 'success',
          text: `Đã xóa BBGN "${targetRec?.bbgnNumber || ''}" khỏi Google Sheet (_TitanQuoteStore).`,
        });
        notifyRemoteSync('orders');
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setBbgnStatus({
          kind: 'error',
          text: `Đã xóa trên trình duyệt nhưng chưa xóa được trên Sheet: ${err instanceof Error ? err.message : 'lỗi kết nối'}.`,
        });
      } finally {
        setIsSavingBbgn(false);
      }
    }
  }

  async function handleDeleteArchivedQuote(archived: ArchivedQuotation): Promise<void> {
    if (missingLinksMessage) {
      setQuotationHistoryStatus({ kind: 'error', text: missingLinksMessage });
      return;
    }
    const isLookup =
      archived.id.startsWith('lookup-') &&
      !archivedQuotesRef.current.some((q) => q.id === archived.id);
    const sheetId = isLookup ? archived.id.slice('lookup-'.length) : archived.id;
    const targetUrl = (
      archived.sourceSheetUrl ||
      (isLookup ? historyLookupSheetUrl : historyStoreSheetUrl)
    ).trim();
    const storeTabToUse = (
      archived.sourceStoreTab ||
      (isLookup ? historyLookupTab || historyStoreTab : historyStoreTab)
    ).trim();

    if (accessToken && targetUrl) {
      try {
        await deleteStoreRowFromSheet({
          spreadsheetUrlOrId: targetUrl,
          accessToken,
          targetId: sheetId,
          ...(archived.rowNumber !== undefined ? { rowNumber: archived.rowNumber } : {}),
          ...(storeTabToUse ? { storeSheetTitle: storeTabToUse } : {}),
        });
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setQuotationHistoryStatus({
          kind: 'error',
          text: `Không thể xóa báo giá "${archived.quoteNumber || ''}" trên Google Sheet: ${
            err instanceof Error ? err.message : 'lỗi kết nối'
          }.`,
        });
        return;
      }
    }

    if (isLookup) {
      const nextLookup = historyLookupQuotesRef.current.filter((q) => q.id !== sheetId);
      historyLookupQuotesRef.current = nextLookup;
      setHistoryLookupQuotes(nextLookup);
    } else {
      const nextPrimary = archivedQuotesRef.current.filter((q) => q.id !== archived.id);
      archivedQuotesRef.current = nextPrimary;
      setArchivedQuotes(nextPrimary);
      saveArchivedQuotesToStorage(nextPrimary, MAX_FULL_SYNC_RECORDS);
    }
    // Also clean up any linked local BBGN / HĐN caches so deleted rows cannot resurrect
    setSavedBbgns((prev) => {
      const next = prev.filter((r) => {
        const cleanRId = r.id.startsWith('lookup-') ? r.id.slice('lookup-'.length) : r.id;
        const baseRId = cleanRId.includes('::') ? cleanRId.split('::')[0]! : cleanRId;
        const cleanSrc = (r.sourceArchivedId || '').replace(/^lookup-/, '');
        return baseRId !== sheetId && cleanRId !== sheetId && cleanSrc !== sheetId;
      });
      if (next.length !== prev.length) {
        saveArchivedBbgnsToStorage(next, MAX_LOCAL_ARCHIVED_BBGNS);
        return next;
      }
      return prev;
    });
    setSavedHdns((prev) => {
      const next = prev.filter((r) => {
        const cleanRId = r.id.startsWith('lookup-') ? r.id.slice('lookup-'.length) : r.id;
        const cleanSrc = (r.sourceArchivedId || '').replace(/^lookup-/, '');
        const cleanPrimary = (r.primaryRowId || '').replace(/^lookup-/, '');
        return cleanRId !== sheetId && cleanSrc !== sheetId && cleanPrimary !== sheetId;
      });
      if (next.length !== prev.length) {
        saveArchivedHdnsToStorage(next, MAX_LOCAL_ARCHIVED_HDNS);
        return next;
      }
      return prev;
    });

    if (accessToken && targetUrl) {
      notifyRemoteSync('orders');
    }
    setQuotationHistoryStatus({
      kind: 'success',
      text:
        accessToken && targetUrl
          ? `Đã xóa báo giá "${archived.quoteNumber || ''}" khỏi Google Sheet (${storeTabToUse || '_TitanQuoteStore'}).`
          : `Đã xóa báo giá "${archived.quoteNumber || ''}" khỏi danh sách đã lưu trên trình duyệt.`,
    });
  }

  async function handleDeleteBbgnBatch(record: ArchivedBbgn) {
    if (missingLinksMessage) {
      setBbgnStatus({ kind: 'error', text: missingLinksMessage });
      return;
    }
    const target = resolveBbgnStoreTarget(record.sourceArchivedId, record.sourceSheetUrl);
    const batchId = record.batchId;

    setSavedBbgns((prev) => {
      const nextLocal = prev.filter((r) => {
        const cleanRId = r.id.startsWith('lookup-') ? r.id.slice('lookup-'.length) : r.id;
        const cleanRecId = record.id.startsWith('lookup-')
          ? record.id.slice('lookup-'.length)
          : record.id;
        const cleanRSrc = (r.sourceArchivedId || '').replace(/^lookup-/, '');
        if (r.id === record.id || cleanRId === cleanRecId) return false;
        if (batchId && r.batchId === batchId && (!cleanRSrc || cleanRSrc === target.cleanId)) {
          return false;
        }
        return true;
      });
      saveArchivedBbgnsToStorage(nextLocal, MAX_LOCAL_ARCHIVED_BBGNS);
      return nextLocal;
    });

    const applyLocalQuoteBbgnDelete = (list: ArchivedQuotation[]) =>
      list.map((q) => {
        if (q.id !== target.cleanId && q.id !== `lookup-${target.cleanId}`) return q;
        const existingDrafts =
          q.bbgnDrafts && q.bbgnDrafts.length > 0
            ? q.bbgnDrafts
            : q.bbgnDraft
              ? [q.bbgnDraft]
              : [];
        const normalized = existingDrafts.map((b, idx) => ({
          ...b,
          bbgnBatchId: b.bbgnBatchId || `legacy-${target.cleanId}-${idx + 1}`,
          deliveryBatchNumber: b.deliveryBatchNumber ?? idx + 1,
        }));
        const remainingRaw = batchId
          ? normalized
              .filter((b) => b.bbgnBatchId !== batchId)
              .map((b, idx) => ({ ...b, deliveryBatchNumber: idx + 1 }))
          : [];
        if (remainingRaw.length === 0) {
          const {
            hasBbgn: _h,
            bbgnNumber: _n,
            bbgnDate: _d,
            bbgnHideUnitPrice: _hp,
            bbgnItemCount: _ic,
            bbgnTotalAmount: _ta,
            bbgnUpdatedAt: _ua,
            bbgnCount: _c,
            bbgnCompleted: _cp,
            bbgnDraft: _bd,
            bbgnDrafts: _bds,
            ...rest
          } = q;
          return rest;
        }
        const remDeliveredTotal = remainingRaw.reduce(
          (sum, b) =>
            sum + b.items.reduce((s, it) => s + computeLineAmounts(it, b.vatRate).lineTotal, 0),
          0
        );
        const nextCompleted =
          q.totalAmount > 0 ? remDeliveredTotal >= q.totalAmount - 1000 : false;
        const remaining = nextCompleted
          ? remainingRaw
          : remainingRaw.map((b) => (b.isDeliveryComplete ? { ...b, isDeliveryComplete: false } : b));
        const latest = remaining[remaining.length - 1]!;
        const latestTotal = latest.items.reduce(
          (sum, it) => sum + computeLineAmounts(it, latest.vatRate).lineTotal,
          0
        );
        return {
          ...q,
          hasBbgn: true,
          bbgnCount: remaining.length,
          bbgnCompleted: nextCompleted,
          bbgnDrafts: remaining,
          bbgnDraft: latest,
          bbgnNumber: latest.bbgnNumber,
          bbgnDate: latest.bbgnDate,
          bbgnTotalAmount: latestTotal,
          bbgnItemCount: latest.items.length,
          bbgnHideUnitPrice: Boolean(latest.hideUnitPrice),
        };
      });

    if (target.isQuoteRow) {
      if (target.isSecondary) {
        const nextLookup = applyLocalQuoteBbgnDelete(historyLookupQuotesRef.current);
        historyLookupQuotesRef.current = nextLookup;
        setHistoryLookupQuotes(nextLookup);
      } else {
        const nextPrimary = applyLocalQuoteBbgnDelete(archivedQuotesRef.current);
        archivedQuotesRef.current = nextPrimary;
        setArchivedQuotes(nextPrimary);
        saveArchivedQuotesToStorage(
          nextPrimary,
          historyStoreSheetUrl.trim()
            ? MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET
            : MAX_LOCAL_ARCHIVED_QUOTES
        );
      }
    }

    if (accessToken && target.targetSheetUrl && target.isQuoteRow && batchId) {
      setIsSavingBbgn(true);
      try {
        const res = await deleteBbgnBatchFromStoreSheet({
          spreadsheetUrlOrId: target.targetSheetUrl,
          accessToken,
          targetQuote: {
            id: target.cleanId,
            ...(record.sourceRowNumber !== undefined || record.rowNumber !== undefined
              ? { rowNumber: record.sourceRowNumber ?? record.rowNumber ?? 2 }
              : {}),
          },
          batchId,
          storeSheetTitle: target.storeSheetTitle,
        });
        if (!res.bbgnCompleted) {
          setSavedBbgns((prev) => {
            const nextLocal = prev.map((r) => {
              const cleanRSrc = (r.sourceArchivedId || '').replace(/^lookup-/, '');
              return cleanRSrc && cleanRSrc === target.cleanId && r.isDeliveryComplete
                ? {
                    ...r,
                    isDeliveryComplete: false,
                    ...(r.draft ? { draft: { ...r.draft, isDeliveryComplete: false } } : {}),
                  }
                : r;
            });
            saveArchivedBbgnsToStorage(nextLocal, MAX_LOCAL_ARCHIVED_BBGNS);
            return nextLocal;
          });
        }
        const updateList = (list: ArchivedQuotation[]) =>
          list.map((q) => {
            if (q.id !== target.cleanId && q.id !== `lookup-${target.cleanId}`) return q;
            if (res.bbgnCount === 0) {
              const {
                hasBbgn: _h,
                bbgnNumber: _n,
                bbgnDate: _d,
                bbgnHideUnitPrice: _hp,
                bbgnItemCount: _ic,
                bbgnTotalAmount: _ta,
                bbgnUpdatedAt: _ua,
                bbgnCount: _c,
                bbgnCompleted: _cp,
                bbgnDraft: _bd,
                bbgnDrafts: _bds,
                ...rest
              } = q;
              return rest;
            }
            const latest = res.bbgnDrafts[res.bbgnDrafts.length - 1];
            return {
              ...q,
              rowNumber: res.rowNumber,
              hasBbgn: true,
              bbgnCount: res.bbgnCount,
              bbgnCompleted: res.bbgnCompleted,
              bbgnDrafts: res.bbgnDrafts,
              bbgnTotalAmount: res.latestTotalAmount,
              bbgnItemCount: res.latestItemCount,
              bbgnHideUnitPrice: res.latestHideUnitPrice,
              ...(latest
                ? { bbgnDraft: latest, bbgnNumber: latest.bbgnNumber, bbgnDate: latest.bbgnDate }
                : {}),
            };
          });
        if (target.isSecondary) {
          const nextLookup = updateList(historyLookupQuotesRef.current);
          historyLookupQuotesRef.current = nextLookup;
          setHistoryLookupQuotes(nextLookup);
        } else {
          const nextPrimary = updateList(archivedQuotesRef.current);
          archivedQuotesRef.current = nextPrimary;
          setArchivedQuotes(nextPrimary);
          saveArchivedQuotesToStorage(nextPrimary, MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET);
        }
        setBbgnStatus({
          kind: 'success',
          text: `Đã xóa đợt giao BBGN "${record.bbgnNumber || ''}" trên ${target.isSecondary ? 'link phụ (_TitanQuoteStore)' : '_TitanQuoteStore'}.`,
        });
        notifyRemoteSync('orders');
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        setBbgnStatus({
          kind: 'error',
          text: `Không xóa được đợt giao trên Sheet: ${err instanceof Error ? err.message : 'lỗi kết nối'}.`,
        });
      } finally {
        setIsSavingBbgn(false);
      }
    }
  }

  async function handleToggleQuoteBbgnCompleted(archived: ArchivedQuotation, completed: boolean) {
    const target = resolveBbgnStoreTarget(archived.id, archived.sourceSheetUrl);
    if (accessToken && target.targetSheetUrl && target.isQuoteRow) {
      setIsSavingBbgn(true);
      try {
        const res = await setQuoteBbgnCompletionInStoreSheet({
          spreadsheetUrlOrId: target.targetSheetUrl,
          accessToken,
          targetQuote: {
            id: target.cleanId,
            ...(archived.rowNumber !== undefined ? { rowNumber: archived.rowNumber } : {}),
          },
          completed,
          storeSheetTitle: target.storeSheetTitle,
        });
        const updateList = (list: ArchivedQuotation[]) =>
          list.map((q) =>
            q.id === target.cleanId
              ? {
                  ...q,
                  rowNumber: res.rowNumber,
                  bbgnCompleted: res.bbgnCompleted,
                  bbgnCount: res.bbgnCount,
                  bbgnDrafts: res.bbgnDrafts,
                }
              : q
          );
        if (target.isSecondary) {
          const nextLookup = updateList(historyLookupQuotesRef.current);
          historyLookupQuotesRef.current = nextLookup;
          setHistoryLookupQuotes(nextLookup);
        } else {
          const nextPrimary = updateList(archivedQuotesRef.current);
          archivedQuotesRef.current = nextPrimary;
          setArchivedQuotes(nextPrimary);
          saveArchivedQuotesToStorage(nextPrimary, MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET);
        }
        setBbgnStatus({
          kind: 'success',
          text: completed
            ? `Đã chốt hoàn tất giao hàng cho báo giá "${archived.quoteNumber}".`
            : `Đã chuyển báo giá "${archived.quoteNumber}" về trạng thái đang giao.`,
        });
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        const errMsg = err instanceof Error ? err.message : 'lỗi kết nối';
        const isPermissionErr = target.isSecondary && /403|permission/i.test(errMsg);
        setBbgnStatus({
          kind: 'error',
          text: isPermissionErr
            ? 'Tài khoản Google chưa có quyền chỉnh sửa file link phụ để đổi trạng thái.'
            : `Không cập nhật được trạng thái trên Sheet: ${errMsg}.`,
        });
      } finally {
        setIsSavingBbgn(false);
      }
      return;
    }

    const nextLocal = savedBbgns.map((r) =>
      r.sourceArchivedId === archived.id ||
      (archived.quoteNumber && r.sourceQuoteNumber === archived.quoteNumber)
        ? { ...r, isDeliveryComplete: completed }
        : r
    );
    setSavedBbgns(nextLocal);
    saveArchivedBbgnsToStorage(nextLocal, MAX_LOCAL_ARCHIVED_BBGNS);
  }

  async function handleToggleQuoteHdnCompleted(archived: ArchivedQuotation, completed: boolean) {
    const cleanId = archived.id.startsWith('lookup-')
      ? archived.id.slice('lookup-'.length)
      : archived.id;
    const isSecondary =
      archived.id.startsWith('lookup-') &&
      !archivedQuotesRef.current.some((q) => q.id === archived.id);
    const targetSheetUrl = (
      archived.sourceSheetUrl ||
      (isSecondary ? historyLookupSheetUrl.trim() : historyStoreSheetUrl.trim())
    ).trim();
    const storeSheetTitle =
      archived.sourceStoreTab ||
      (isSecondary ? historyLookupTab.trim() || historyStoreTab : historyStoreTab);

    if (accessToken && targetSheetUrl) {
      setIsSavingHdn(true);
      try {
        const res = await setQuoteHdnCompletionInStoreSheet({
          spreadsheetUrlOrId: targetSheetUrl,
          accessToken,
          targetQuote: {
            id: cleanId,
            ...(archived.rowNumber !== undefined ? { rowNumber: archived.rowNumber } : {}),
          },
          completed,
          storeSheetTitle,
        });
        const updateList = (list: ArchivedQuotation[]) =>
          list.map((q) =>
            q.id === cleanId || q.id === archived.id
              ? {
                  ...q,
                  rowNumber: res.rowNumber,
                  hdnCompleted: res.hdnCompleted,
                  hdnCount: res.hdnCount,
                  hdnTotalAmount: res.hdnTotalAmount,
                  ...(res.hdnDrafts.length > 0 ? { hdnDrafts: res.hdnDrafts } : {}),
                }
              : q
          );
        if (isSecondary) {
          const nextLookup = updateList(historyLookupQuotesRef.current);
          historyLookupQuotesRef.current = nextLookup;
          setHistoryLookupQuotes(nextLookup);
        } else {
          const nextPrimary = updateList(archivedQuotesRef.current);
          archivedQuotesRef.current = nextPrimary;
          setArchivedQuotes(nextPrimary);
          saveArchivedQuotesToStorage(
            nextPrimary,
            historyStoreSheetUrl.trim()
              ? MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET
              : MAX_LOCAL_ARCHIVED_QUOTES
          );
        }
        notifyRemoteSync('orders');
        setHdnStatus({
          kind: 'success',
          text: completed
            ? `Đã đánh dấu "Đã xuất VAT đủ" cho báo giá "${archived.quoteNumber}".`
            : `Đã bỏ đánh dấu "Đã xuất VAT đủ" cho báo giá "${archived.quoteNumber}".`,
        });
      } catch (err) {
        if (err instanceof SheetsAuthError) {
          clearCachedAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }
        const errMsg = err instanceof Error ? err.message : 'lỗi kết nối';
        const isPermissionErr = isSecondary && /403|permission/i.test(errMsg);
        setHdnStatus({
          kind: 'error',
          text: isPermissionErr
            ? 'Tài khoản Google chưa có quyền chỉnh sửa file link phụ để đổi trạng thái VAT.'
            : `Không cập nhật được trạng thái VAT trên Sheet: ${errMsg}.`,
        });
      } finally {
        setIsSavingHdn(false);
      }
      return;
    }

    const updateOffline = (list: ArchivedQuotation[]) =>
      list.map((q) => (q.id === cleanId || q.id === archived.id ? { ...q, hdnCompleted: completed } : q));
    const nextPrimary = updateOffline(archivedQuotesRef.current);
    archivedQuotesRef.current = nextPrimary;
    setArchivedQuotes(nextPrimary);
    saveArchivedQuotesToStorage(nextPrimary, MAX_LOCAL_ARCHIVED_QUOTES);
    const nextLookup = updateOffline(historyLookupQuotesRef.current);
    historyLookupQuotesRef.current = nextLookup;
    setHistoryLookupQuotes(nextLookup);
  }

  function handleStartEmptyBbgnForCustomer(customer: SavedCustomer) {
    const stashed = queueCurrentBbgnIfMeaningful(bbgnDraft);
    const { contact, phone } = parseCustomerContactAndPhone(customer.phone);
    const todayIso = formatIsoToday();
    const seq = getNextBbgnSeq(todayIso, customer.companyName, customer.taxCode);
    const nextCode = buildQuotationCode(
      customer.companyName,
      todayIso,
      seq,
      customer.taxCode,
      phone,
      customer.companyCode ?? ''
    );
    const savedBuyerInfo = decodeBbgnDeliveryInfo(customer.bbgnDeliveryInfo);
    const hasSavedBuyerInfo = Boolean(savedBuyerInfo?.location || savedBuyerInfo?.contact);
    setBbgnDraft({
      ...createEmptyBbgnDraft(bbgnDefaults),
      bbgnDate: todayIso,
      bbgnNumber: nextCode,
      customerId: customer.id,
      customerName: customer.companyName,
      customerTaxCode: customer.taxCode,
      customerAddress: customer.address,
      customerContact: contact,
      customerPhone: phone,
      customerEmail: customer.email,
      ...(hasSavedBuyerInfo && savedBuyerInfo
        ? {
            deliveryType: 'kho_mua' as const,
            deliveryLocation:
              savedBuyerInfo.location ||
              [customer.companyName.trim(), customer.address.trim()].filter(Boolean).join('\n'),
            deliveryContact: savedBuyerInfo.contact,
          }
        : {}),
    });
    setPdfStatus(null);
    setBbgnStatus({
      kind: 'info',
      text: `Đã tạo BBGN mới (chưa có BG) "${nextCode}" cho ${customer.companyName}${stashed ? ' (đã cất đơn đang làm vào hàng chờ)' : ''}.`,
    });
  }

  function applyRemainingBatchQuantities(
    items: QuotationItem[],
    existingBatches?: BbgnDraft[]
  ): QuotationItem[] {
    if (!existingBatches || existingBatches.length === 0) return items;
    const itemSig = (it: QuotationItem) =>
      `${(it.materialShape ?? '').trim().toLowerCase()}|${(it.materialGrade ?? '').trim().toLowerCase()}|${(it.bbgnSize || it.name || '').trim().toLowerCase()}`;
    const deliveredBySig = new Map<string, number>();
    for (const batch of existingBatches) {
      for (const bit of batch.items) {
        const sig = itemSig(bit);
        deliveredBySig.set(sig, (deliveredBySig.get(sig) ?? 0) + (Number(bit.quantity) || 0));
      }
    }
    const adjusted = items.map((it) => {
      const delivered = deliveredBySig.get(itemSig(it)) ?? 0;
      if (delivered <= 0) return it;
      const rem = Math.round(((Number(it.quantity) || 0) - delivered) * 1000) / 1000;
      return {
        ...it,
        quantity: rem > 0 ? rem : 0,
        quantityInput: rem > 0 ? String(rem).replace('.', ',') : '0',
      };
    });
    return adjusted.some((it) => (Number(it.quantity) || 0) > 0) ? adjusted : items;
  }

  function handleCreateBbgnFromArchivedQuote(
    archived: ArchivedQuotation,
    sourceQuoteKey: string,
    existingBatches?: BbgnDraft[]
  ) {
    const qDraft = archived.draft;
    if (!qDraft) {
      setBbgnStatus({
        kind: 'error',
        text: 'Chưa tải được chi tiết báo giá này từ Google Sheet.',
      });
      return;
    }
    const stashed = queueCurrentBbgnIfMeaningful(bbgnDraft);
    const todayIso = formatIsoToday();
    const seq = getNextBbgnSeq(todayIso, qDraft.customerName, qDraft.customerTaxCode);
    const nextCode = buildQuotationCode(
      qDraft.customerName,
      todayIso,
      seq,
      qDraft.customerTaxCode,
      qDraft.customerPhone,
      findCustomerCompanyCode(qDraft.customerTaxCode, qDraft.customerId)
    );
    const mappedItems: QuotationItem[] = qDraft.items.map((it, idx) => {
      const autoParts = buildAutoProductNameParts({
        shape: it.materialShape,
        grade: it.materialGrade,
        dims: it.materialDims,
      });
      return {
        ...it,
        id: `bbgn-item-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        bbgnTitle: autoParts.headerText || (it.materialGrade ?? '').trim(),
        bbgnTitleManual: false,
        bbgnSize: autoParts.sizeText || (it.nameManual ? it.name : ''),
        bbgnSizeManual: false,
      };
    });
    const batchItems = applyRemainingBatchQuantities(mappedItems, existingBatches);
    const nextBatchNumber = (existingBatches?.length ?? 0) + 1;
    const sourceQuoteNumber = (qDraft.quoteNumber || archived.quoteNumber || '').trim();
    const isLookupSource = archived.id.startsWith('lookup-');
    const resolvedSheetUrl =
      archived.sourceSheetUrl ||
      (isLookupSource ? historyLookupSheetUrl.trim() : historyStoreSheetUrl.trim());
    setBbgnDraft({
      documentTitle: bbgnDefaults.documentTitle,
      bbgnNumber: nextCode,
      bbgnDate: todayIso,
      vatRate: qDraft.vatRate ?? 10,
      customerId: qDraft.customerId,
      customerName: qDraft.customerName,
      customerTaxCode: qDraft.customerTaxCode,
      customerAddress: qDraft.customerAddress,
      customerContact: qDraft.customerContact,
      customerPhone: qDraft.customerPhone,
      customerEmail: qDraft.customerEmail,
      deliveryType: null,
      deliveryLocation: DEFAULT_BBGN_LOCATION,
      deliveryContact: '',
      hideUnitPrice: false,
      hideSpecs: false,
      bbgnBatchId: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      deliveryBatchNumber: nextBatchNumber,
      isDeliveryComplete: false,
      sourceQuoteKey,
      sourceQuoteNumber,
      sourceArchivedId: archived.id,
      ...(archived.rowNumber !== undefined ? { sourceRowNumber: archived.rowNumber } : {}),
      ...(resolvedSheetUrl ? { sourceSheetUrl: resolvedSheetUrl } : {}),
      items: batchItems.length > 0 ? batchItems : createEmptyBbgnDraft(bbgnDefaults).items,
    });
    setPdfStatus(null);
    setBbgnStatus({
      kind: 'success',
      text: `Đã lập BBGN Đợt ${nextBatchNumber} "${nextCode}" từ báo giá "${sourceQuoteNumber}"${stashed ? ' (đã cất đơn đang làm vào hàng chờ)' : ''}.`,
    });
  }

  function isHdnDraftMeaningful(d: HdnDraft): boolean {
    return Boolean(
      d.customerName.trim() || d.customerTaxCode.trim() || d.customerAddress.trim()
    );
  }

  function queueCurrentHdnIfMeaningful(prev: HdnDraft): boolean {
    if (!isHdnDraftMeaningful(prev)) return false;
    const entry: QueuedHdn = {
      id: `hdn-q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      queuedAt: new Date().toISOString(),
      draft: prev,
    };
    const nextQueue = [entry, ...hdnQueue];
    setHdnQueue(nextQueue);
    saveHdnQueueToStorage(nextQueue);
    return true;
  }

  function handleQueueCurrentHdn() {
    if (!isHdnDraftMeaningful(hdnDraft)) {
      setHdnStatus({
        kind: 'info',
        text: 'Hóa đơn nháp hiện tại chưa có thông tin khách hàng nên không được đưa vào hàng chờ.',
      });
      return;
    }
    queueCurrentHdnIfMeaningful(hdnDraft);
    activeHdnEditContextRef.current = null;
    setHdnDraft(createEmptyHdnDraft(hdnDefaults));
    setHdnStatus({ kind: 'success', text: 'Đã cất hóa đơn nháp hiện tại vào hàng chờ.' });
  }

  function handleResumeQueuedHdn(queueId: string) {
    const target = hdnQueue.find((q) => q.id === queueId);
    if (!target) return;
    let nextQueue = hdnQueue.filter((q) => q.id !== queueId);
    const isSame = isSameDocumentCode(
      hdnDraft.invoiceNumber,
      hdnDraft.invoiceDate,
      target.draft.invoiceNumber,
      target.draft.invoiceDate
    );
    if (isHdnDraftMeaningful(hdnDraft) && !isSame) {
      nextQueue = [
        {
          id: `hdn-q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          queuedAt: new Date().toISOString(),
          draft: hdnDraft,
        },
        ...nextQueue,
      ];
    }
    setHdnQueue(nextQueue);
    saveHdnQueueToStorage(nextQueue);
    activeHdnEditContextRef.current = null;
    setHdnDraft(target.draft);
    setHdnStatus({ kind: 'info', text: 'Đã mở lại hóa đơn nháp từ hàng chờ.' });
  }

  function handleDeleteQueuedHdn(queueId: string) {
    const nextQueue = hdnQueue.filter((q) => q.id !== queueId);
    setHdnQueue(nextQueue);
    saveHdnQueueToStorage(nextQueue);
  }

  async function handleCheckQueuedHdnSaveStatus(
    entry: QueuedHdn
  ): Promise<QueuedQuoteSaveStatus> {
    const targetDraft = entry.draft;
    if (!isHdnDraftMeaningful(targetDraft)) return 'saved';

    const targetId = buildArchivedHdnId(targetDraft);
    const normNum = (targetDraft.invoiceNumber || '').trim().toUpperCase();
    const normSerial = (targetDraft.serial || '1C26TYY').trim().toUpperCase();
    const targetDate = (targetDraft.invoiceDate || '').trim();
    const sourceKey = (
      targetDraft.sourceQuoteKey ||
      targetDraft.sourceQuotes?.[0]?.sourceQuoteKey ||
      ''
    ).trim();

    const matched =
      mergedSavedHdns.find((rec) => rec.id === targetId) ??
      (normNum
        ? mergedSavedHdns.find(
            (rec) =>
              rec.serial.trim().toUpperCase() === normSerial &&
              rec.invoiceNumber.trim().toUpperCase() === normNum &&
              (!targetDate || !rec.invoiceDate || rec.invoiceDate === targetDate)
          )
        : undefined) ??
      (sourceKey
        ? mergedSavedHdns.find(
            (rec) =>
              rec.sourceQuoteKey === sourceKey ||
              rec.sourceQuotes?.some((sq) => sq.sourceQuoteKey === sourceKey)
          )
        : undefined);

    if (!matched) return 'unsaved';
    let savedDraft = matched.draft;
    if (!savedDraft && matched.primaryRowId) {
      const arch = mergedArchivedQuotes.find(
        (q) => q.id === matched.primaryRowId || q.id === `lookup-${matched.primaryRowId}`
      );
      if (arch) {
        try {
          const hydrated = await ensureArchivedQuoteLoaded(arch);
          savedDraft = hydrated?.hdnDraft;
        } catch {
          // Ignore network error during check
        }
      }
    }
    if (!savedDraft) return 'modified';
    return areHdnsEquivalent(targetDraft, savedDraft) ? 'saved' : 'modified';
  }

  async function handleSaveQueuedHdn(entry: QueuedHdn): Promise<SaveQueuedQuoteResult> {
    const ok = await handleSaveCurrentHdn(entry.draft);
    return ok ? { ok: true } : { ok: false, error: 'Chưa lưu được hóa đơn nháp.' };
  }

  function normalizeHdnSourceQuotes(draft: HdnDraft): HdnSourceQuoteLink[] {
    if (draft.sourceQuotes && draft.sourceQuotes.length > 0) {
      return draft.sourceQuotes.map((sq, idx) => ({
        ...sq,
        isPrimary: idx === 0,
      }));
    }
    if (draft.sourceQuoteNumber || draft.sourceQuoteKey || draft.sourceArchivedId) {
      const keyDate = (draft.sourceQuoteKey || '').includes('||')
        ? draft.sourceQuoteKey!.split('||')[0]!.trim()
        : '';
      return [
        {
          ...(draft.sourceArchivedId ? { sourceArchivedId: draft.sourceArchivedId } : {}),
          sourceQuoteKey: draft.sourceQuoteKey || '',
          sourceQuoteNumber: draft.sourceQuoteNumber || '',
          ...(keyDate ? { quoteDate: keyDate } : {}),
          ...(draft.sourceRowNumber !== undefined ? { sourceRowNumber: draft.sourceRowNumber } : {}),
          ...(draft.sourceSheetUrl ? { sourceSheetUrl: draft.sourceSheetUrl } : {}),
          isPrimary: true,
          customerName: draft.customerName,
          customerTaxCode: draft.customerTaxCode,
          ...(draft.referenceItems ? { referenceItems: draft.referenceItems } : {}),
        },
      ];
    }
    return [];
  }

  async function handleSaveCurrentHdn(
    draftOverride?: HdnDraft,
    saveOptions?: { allowOverwriteNewer?: boolean }
  ): Promise<boolean> {
    if (missingLinksMessage) {
      setHdnStatus({ kind: 'error', text: missingLinksMessage });
      return false;
    }
    const activeDraft = draftOverride ?? hdnDraft;
    const isCurrentDraft = !draftOverride;
    setIsSavingHdn(true);
    setHdnStatus(null);
    try {
      const nowIso = new Date().toISOString();
      const totals = computeHdnDocumentTotals(activeDraft.items, activeDraft.vatRate);
      const id = buildArchivedHdnId(activeDraft);
      const resolvedSourceQuotes = normalizeHdnSourceQuotes(activeDraft).map((sq) => {
        if (sq.sourceArchivedId) return sq;
        const found = findArchivedQuoteByLink(sq.sourceQuoteNumber, sq.sourceQuoteKey);
        if (!found) return sq;
        return {
          ...sq,
          sourceArchivedId: found.isSecondary ? `lookup-${found.archived.id}` : found.archived.id,
          ...(found.archived.rowNumber !== undefined
            ? { sourceRowNumber: found.archived.rowNumber }
            : {}),
          sourceSheetUrl:
            found.archived.sourceSheetUrl ||
            (found.isSecondary ? historyLookupSheetUrl.trim() : historyStoreSheetUrl.trim()),
        };
      });

      const primarySource = resolvedSourceQuotes[0];
      const secondarySources = resolvedSourceQuotes.slice(1);
      const combinedQuoteNumbers = resolvedSourceQuotes
        .map((sq) => sq.sourceQuoteNumber)
        .filter(Boolean)
        .join(', ');

      const resolvedInvoiceNumber = (activeDraft.invoiceNumber ?? '').trim();
      const draftToSave: HdnDraft = {
        ...activeDraft,
        invoiceNumber: resolvedInvoiceNumber,
        ...(resolvedSourceQuotes.length > 0
          ? {
              sourceQuotes: resolvedSourceQuotes,
              sourceQuoteKey: primarySource?.sourceQuoteKey || activeDraft.sourceQuoteKey || '',
              sourceQuoteNumber: combinedQuoteNumbers || activeDraft.sourceQuoteNumber || '',
              ...(primarySource?.sourceArchivedId
                ? { sourceArchivedId: primarySource.sourceArchivedId }
                : {}),
              ...(primarySource?.sourceRowNumber !== undefined
                ? { sourceRowNumber: primarySource.sourceRowNumber }
                : {}),
              ...(primarySource?.sourceSheetUrl
                ? { sourceSheetUrl: primarySource.sourceSheetUrl }
                : {}),
            }
          : {}),
      };

      const patchArchiveQuote = (
        targetId: string,
        patcher: (q: ArchivedQuotation) => ArchivedQuotation
      ) => {
        const cleanId = targetId.startsWith('lookup-') ? targetId.slice('lookup-'.length) : targetId;
        const nextPrimary = archivedQuotesRef.current.map((q) =>
          q.id === targetId || q.id === cleanId ? patcher(q) : q
        );
        archivedQuotesRef.current = nextPrimary;
        setArchivedQuotes(nextPrimary);
        saveArchivedQuotesToStorage(
          nextPrimary,
          historyStoreSheetUrl.trim()
            ? MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET
            : MAX_LOCAL_ARCHIVED_QUOTES
        );
        const nextLookup = historyLookupQuotesRef.current.map((q) =>
          q.id === targetId || q.id === cleanId ? patcher(q) : q
        );
        historyLookupQuotesRef.current = nextLookup;
        setHistoryLookupQuotes(nextLookup);
      };

      let syncedPrimaryRow = false;
      let syncedPrimarySheetLabel = '';
      let syncedSecondaryCount = 0;
      let syncedStandaloneRow = false;
      const primaryCleanRowId = primarySource?.sourceArchivedId
        ? primarySource.sourceArchivedId.replace(/^lookup-/, '')
        : '';
      let primaryRowSheetUrl = primarySource?.sourceSheetUrl || '';

      // 1) If linked to >= 1 Báo giá, store the FULL HĐN on the primary BG row inside _TitanQuoteStore
      if (primarySource?.sourceArchivedId && accessToken) {
        const isLookupLink =
          primarySource.sourceArchivedId.startsWith('lookup-') &&
          !archivedQuotesRef.current.some((q) => q.id === primarySource.sourceArchivedId);
        primaryRowSheetUrl = (
          primarySource.sourceSheetUrl ||
          (isLookupLink ? historyLookupSheetUrl.trim() : historyStoreSheetUrl.trim()) ||
          activeHdnSheetUrl
        ).trim();
        if (primaryRowSheetUrl) {
          const matchedPrimaryArchived = isLookupLink
            ? historyLookupQuotesRef.current.find((q) => q.id === primaryCleanRowId)
            : archivedQuotesRef.current.find((q) => q.id === primaryCleanRowId);
          const primaryStoreTab =
            matchedPrimaryArchived?.sourceStoreTab ||
            (isLookupLink ? historyLookupTab.trim() || historyStoreTab : historyStoreTab);
          try {
            const expectedHdnUpdatedAt =
              activeHdnEditContextRef.current?.id === primaryCleanRowId
                ? activeHdnEditContextRef.current.updatedAt
                : undefined;
            const replaceHdnKey =
              activeHdnEditContextRef.current?.id === primaryCleanRowId
                ? activeHdnEditContextRef.current.hdnKey
                : undefined;
            const matchedQuoteTotal = matchedPrimaryArchived?.totalAmount ?? 0;
            const quoteRes = await upsertHdnToQuoteStoreSheet({
              spreadsheetUrlOrId: primaryRowSheetUrl,
              accessToken,
              targetQuoteId: primarySource.sourceArchivedId,
              ...(primarySource.sourceRowNumber !== undefined
                ? { targetRowNumber: primarySource.sourceRowNumber }
                : {}),
              hdnDraft: draftToSave,
              updatedAt: nowIso,
              ...(expectedHdnUpdatedAt ? { expectedUpdatedAt: expectedHdnUpdatedAt } : {}),
              ...(saveOptions?.allowOverwriteNewer ? { allowOverwriteNewer: true } : {}),
              ...(replaceHdnKey ? { replaceHdnKey } : {}),
              ...(matchedQuoteTotal > 0 ? { quoteTotalAmount: matchedQuoteTotal } : {}),
              storeSheetTitle: primaryStoreTab,
            });
            if (quoteRes.updated) {
              syncedPrimaryRow = true;
              syncedPrimarySheetLabel = isLookupLink ? 'link phụ' : 'Google Sheet';
              draftToSave.sourceRowNumber = quoteRes.rowNumber;
              draftToSave.sourceSheetUrl = primaryRowSheetUrl;
              if (draftToSave.sourceQuotes && draftToSave.sourceQuotes[0]) {
                draftToSave.sourceQuotes[0] = {
                  ...draftToSave.sourceQuotes[0],
                  sourceRowNumber: quoteRes.rowNumber,
                  sourceSheetUrl: primaryRowSheetUrl,
                };
              }
              patchArchiveQuote(primarySource.sourceArchivedId, (q) => ({
                ...q,
                hasHdn: true,
                hdnSerial: quoteRes.hdnDraft.serial || '1C26TYY',
                hdnNumber: quoteRes.hdnDraft.invoiceNumber || '',
                hdnDate: quoteRes.hdnDraft.invoiceDate || '',
                hdnUpdatedAt: nowIso,
                hdnDraft: quoteRes.hdnDraft,
                hdnDrafts: quoteRes.hdnDrafts,
                hdnCount: quoteRes.hdnCount,
                hdnTotalAmount: quoteRes.hdnTotalAmount,
                hdnCompleted: quoteRes.hdnCompleted,
                rowNumber: quoteRes.rowNumber,
              }));
              notifyRemoteSync('orders');
            }
          } catch (err) {
            if (err instanceof SheetConflictError) {
              setSheetConflictConfirm({
                tab: 'hdn',
                hdnDraft: activeDraft,
                message: err.message,
                onReloadLatest: () => {
                  void (async () => {
                    try {
                      const fresh = await fetchArchivedQuoteDraftFromSheet(
                        primaryRowSheetUrl,
                        accessToken,
                        {
                          id: primaryCleanRowId,
                          ...(primarySource.sourceRowNumber !== undefined
                            ? { rowNumber: primarySource.sourceRowNumber }
                            : {}),
                        },
                        primaryStoreTab
                      );
                      if (fresh.hdnDraft) {
                        setHdnDraft(fresh.hdnDraft);
                        const freshKey = getHdnIdentityKey(fresh.hdnDraft);
                        activeHdnEditContextRef.current = {
                          id: primaryCleanRowId,
                          ...(fresh.updatedAt ? { updatedAt: fresh.updatedAt } : {}),
                          sourceSheetUrl: primaryRowSheetUrl,
                          ...(isLookupLink ? { isSecondary: true } : {}),
                          ...(freshKey ? { hdnKey: freshKey } : {}),
                        };
                        setHdnStatus({
                          kind: 'info',
                          text: 'Đã tải lại bản HĐN mới nhất từ Google Sheet.',
                        });
                      }
                    } catch (reloadErr) {
                      setHdnStatus({
                        kind: 'error',
                        text:
                          reloadErr instanceof Error
                            ? `Không tải lại được bản HĐN mới nhất: ${reloadErr.message}`
                            : 'Không tải lại được bản HĐN mới nhất từ Google Sheet.',
                      });
                    }
                  })();
                },
              });
              setHdnStatus({ kind: 'error', text: err.message });
              return false;
            }
            syncedPrimaryRow = false;
          }
        }
      }

      // 2) For every other linked BG in a multi-BG HĐN, write only a tiny pointer on its row!
      if (secondarySources.length > 0 && primaryCleanRowId && accessToken) {
        const pointer = {
          primaryRowId: primaryCleanRowId,
          ...(primaryRowSheetUrl ? { primarySheetUrl: primaryRowSheetUrl } : {}),
          hdnId: id,
          serial: draftToSave.serial || '1C26TYY',
          invoiceNumber: draftToSave.invoiceNumber || '',
          invoiceDate: draftToSave.invoiceDate || formatIsoToday(),
          updatedAt: nowIso,
        };
        for (const sq of secondarySources) {
          if (!sq.sourceArchivedId) continue;
          const isSecLookup =
            sq.sourceArchivedId.startsWith('lookup-') &&
            !archivedQuotesRef.current.some((q) => q.id === sq.sourceArchivedId);
          const secSheetUrl = (
            sq.sourceSheetUrl ||
            (isSecLookup ? historyLookupSheetUrl.trim() : historyStoreSheetUrl.trim()) ||
            activeHdnSheetUrl
          ).trim();
          if (!secSheetUrl) continue;
          const secCleanId = sq.sourceArchivedId.replace(/^lookup-/, '');
          const matchedSecArchived = isSecLookup
            ? historyLookupQuotesRef.current.find((q) => q.id === secCleanId)
            : archivedQuotesRef.current.find((q) => q.id === secCleanId);
          const secStoreTab =
            matchedSecArchived?.sourceStoreTab ||
            (isSecLookup ? historyLookupTab.trim() || historyStoreTab : historyStoreTab);
          try {
            const pRes = await upsertHdnPointerToQuoteStoreSheet({
              spreadsheetUrlOrId: secSheetUrl,
              accessToken,
              targetQuoteId: sq.sourceArchivedId,
              ...(sq.sourceRowNumber !== undefined ? { targetRowNumber: sq.sourceRowNumber } : {}),
              pointer,
              updatedAt: nowIso,
              storeSheetTitle: secStoreTab,
            });
            if (pRes.updated) {
              syncedSecondaryCount += 1;
              patchArchiveQuote(sq.sourceArchivedId, (q) => ({
                ...q,
                hasHdn: true,
                hdnSerial: pointer.serial,
                hdnNumber: pointer.invoiceNumber,
                hdnDate: pointer.invoiceDate,
                hdnUpdatedAt: nowIso,
                hdnPrimaryRowId: primaryCleanRowId,
                hdnPointer: pointer,
                rowNumber: pRes.rowNumber,
              }));
            }
          } catch {
            // Best-effort pointer write; keep primary HĐN saved safely
          }
        }
      }

      const isStandalone = resolvedSourceQuotes.length === 0;
      const topSourceBbgnBatchId = (
        draftToSave.sourceBbgnBatchId ||
        resolvedSourceQuotes.find((sq) => sq.sourceBbgnBatchId)?.sourceBbgnBatchId ||
        ''
      ).trim();
      const topSourceBbgnNumber = (
        draftToSave.sourceBbgnNumber ||
        resolvedSourceQuotes.find((sq) => sq.sourceBbgnNumber)?.sourceBbgnNumber ||
        ''
      ).trim();
      const record: ArchivedHdn = {
        id,
        updatedAt: nowIso,
        serial: (draftToSave.serial || '1C26TYY').trim(),
        invoiceNumber: (draftToSave.invoiceNumber || '').trim(),
        invoiceDate: draftToSave.invoiceDate || formatIsoToday(),
        customerName: (draftToSave.customerName || '').trim(),
        customerTaxCode: (draftToSave.customerTaxCode || '').trim(),
        itemCount: draftToSave.items.length,
        totalAmount: totals.grandTotal,
        isStandalone,
        ...(primaryCleanRowId ? { primaryRowId: primaryCleanRowId } : {}),
        ...(draftToSave.sourceQuoteKey ? { sourceQuoteKey: draftToSave.sourceQuoteKey } : {}),
        ...(draftToSave.sourceQuoteNumber
          ? { sourceQuoteNumber: draftToSave.sourceQuoteNumber }
          : {}),
        ...(topSourceBbgnBatchId ? { sourceBbgnBatchId: topSourceBbgnBatchId } : {}),
        ...(topSourceBbgnNumber ? { sourceBbgnNumber: topSourceBbgnNumber } : {}),
        ...(draftToSave.sourceArchivedId ? { sourceArchivedId: draftToSave.sourceArchivedId } : {}),
        ...(resolvedSourceQuotes.length > 0 ? { sourceQuotes: resolvedSourceQuotes } : {}),
        draft: draftToSave,
      };

      // 3) Standalone HĐN (no linked BG): store directly inside _TitanQuoteStore as an `hdn|...` row (no extra tab!)
      if (isStandalone && accessToken && activeHdnSheetUrl) {
        try {
          const expectedStandaloneHdnUpdatedAt =
            activeHdnEditContextRef.current?.id === record.id
              ? activeHdnEditContextRef.current.updatedAt
              : undefined;
          const sRes = await upsertStandaloneHdnToQuoteStoreSheet({
            spreadsheetUrlOrId: activeHdnSheetUrl,
            accessToken,
            record,
            ...(expectedStandaloneHdnUpdatedAt
              ? { expectedUpdatedAt: expectedStandaloneHdnUpdatedAt }
              : {}),
            ...(saveOptions?.allowOverwriteNewer ? { allowOverwriteNewer: true } : {}),
            storeSheetTitle: historyStoreTab,
          });
          record.rowNumber = sRes.rowNumber;
          record.sourceSheetUrl = activeHdnSheetUrl;
          record.primaryRowId = record.id;
          syncedStandaloneRow = true;

          const standaloneArch: ArchivedQuotation = {
            id: record.id,
            rowNumber: sRes.rowNumber,
            sourceSheetUrl: activeHdnSheetUrl,
            updatedAt: nowIso,
            quoteNumber: record.invoiceNumber || record.serial,
            quoteDate: record.invoiceDate,
            customerName: record.customerName,
            customerTaxCode: record.customerTaxCode,
            itemCount: record.itemCount,
            totalAmount: record.totalAmount,
            recordType: 'hdn',
            hasHdn: true,
            hdnSerial: record.serial,
            hdnNumber: record.invoiceNumber,
            hdnDate: record.invoiceDate,
            hdnUpdatedAt: nowIso,
            hdnDraft: draftToSave,
          };
          const nextPrimary = [
            standaloneArch,
            ...archivedQuotesRef.current.filter((q) => q.id !== record.id),
          ];
          archivedQuotesRef.current = nextPrimary;
          setArchivedQuotes(nextPrimary);
          saveArchivedQuotesToStorage(
            nextPrimary,
            historyStoreSheetUrl.trim()
              ? MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET
              : MAX_LOCAL_ARCHIVED_QUOTES
          );
          notifyRemoteSync('orders');
        } catch (err) {
          if (err instanceof SheetConflictError) {
            setSheetConflictConfirm({
              tab: 'hdn',
              hdnDraft: activeDraft,
              message: err.message,
              onReloadLatest: () => {
                void (async () => {
                  try {
                    const fresh = await fetchArchivedQuoteDraftFromSheet(
                      activeHdnSheetUrl,
                      accessToken,
                      { id: record.id },
                      historyStoreTab
                    );
                    if (fresh.hdnDraft) {
                      setHdnDraft(fresh.hdnDraft);
                      activeHdnEditContextRef.current = {
                        id: record.id,
                        ...(fresh.updatedAt ? { updatedAt: fresh.updatedAt } : {}),
                        sourceSheetUrl: activeHdnSheetUrl,
                      };
                      setHdnStatus({
                        kind: 'info',
                        text: 'Đã tải lại bản HĐN mới nhất từ Google Sheet.',
                      });
                    }
                  } catch (reloadErr) {
                    setHdnStatus({
                      kind: 'error',
                      text:
                        reloadErr instanceof Error
                          ? `Không tải lại được bản HĐN mới nhất: ${reloadErr.message}`
                          : 'Không tải lại được bản HĐN mới nhất từ Google Sheet.',
                    });
                  }
                })();
              },
            });
            setHdnStatus({ kind: 'error', text: err.message });
            return false;
          }
          syncedStandaloneRow = false;
        }
      }

      if (isCurrentDraft) {
        setHdnDraft(draftToSave);
        const savedCtxId = syncedPrimaryRow ? primaryCleanRowId : syncedStandaloneRow ? record.id : '';
        if (savedCtxId) {
          const savedHdnKey = getHdnIdentityKey(draftToSave);
          activeHdnEditContextRef.current = {
            id: savedCtxId,
            updatedAt: nowIso,
            sourceSheetUrl: syncedPrimaryRow ? primaryRowSheetUrl : activeHdnSheetUrl,
            ...(savedHdnKey ? { hdnKey: savedHdnKey } : {}),
          };
        }
      }
      setSavedHdns((prev) => {
        const next = [record, ...prev.filter((r) => r.id !== record.id)];
        saveArchivedHdnsToStorage(next, MAX_LOCAL_ARCHIVED_HDNS);
        return next;
      });
      const dateNote = await recordFirstCustomerBbgnHdnDate(
        draftToSave.customerTaxCode,
        draftToSave.customerId
      );
      const primaryKindLabel =
        primarySource?.sourceType === 'bbgn' ? 'cùng dòng BBGN' : 'cùng dòng BG';
      setHdnStatus({
        kind: 'success',
        text: syncedPrimaryRow
          ? syncedSecondaryCount > 0
            ? `Đã lưu HĐN — ${syncedPrimarySheetLabel} (${primaryKindLabel}) và gắn liên kết cho ${syncedSecondaryCount} BG còn lại${dateNote}.`
            : `Đã lưu HĐN — ${syncedPrimarySheetLabel} (${primaryKindLabel})${dateNote}.`
          : syncedStandaloneRow
            ? `Đã lưu HĐN — Sheet (dòng riêng)${dateNote}.`
            : `Đã lưu HĐN vào lịch sử trên máy${dateNote}.`,
      });
      return true;
    } catch (err) {
      setHdnStatus({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không lưu được hóa đơn nháp.',
      });
      return false;
    } finally {
      setIsSavingHdn(false);
    }
  }

  async function handleOpenSavedHdn(record: ArchivedHdn, mode: 'reopen' | 'duplicate') {
    let src = record.draft;
    if (!src && record.primaryRowId) {
      const targetArch = mergedArchivedQuotes.find(
        (q) => q.id === record.primaryRowId || q.id === `lookup-${record.primaryRowId}`
      );
      if (targetArch) {
        try {
          const hydrated = await ensureArchivedQuoteLoaded(targetArch);
          src = hydrated?.hdnDraft;
        } catch {
          // Ignore error; report below
        }
      }
    }
    if (!src) {
      setHdnStatus({ kind: 'error', text: 'Không tìm thấy chi tiết hóa đơn nháp này.' });
      return;
    }
    const isSameHdnOpen =
      mode === 'reopen' &&
      isSameDocumentCode(
        hdnDraft.invoiceNumber,
        hdnDraft.invoiceDate,
        src.invoiceNumber || record.invoiceNumber,
        src.invoiceDate || record.invoiceDate
      );
    const stashed = isSameHdnOpen ? false : queueCurrentHdnIfMeaningful(hdnDraft);
    const clonedItems = src.items.map((it, idx) => ({
      ...it,
      id: `hdn-item-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    const todayIso = formatIsoToday();
    const nextDraft: HdnDraft = {
      ...src,
      ...(mode === 'duplicate'
        ? { invoiceNumber: '', invoiceDate: todayIso }
        : {}),
      items: clonedItems.length > 0 ? clonedItems : createEmptyHdnDraft(hdnDefaults).items,
    };
    if (mode === 'duplicate') {
      delete nextDraft.sourceQuoteKey;
      delete nextDraft.sourceQuoteNumber;
      delete nextDraft.sourceArchivedId;
      delete nextDraft.sourceRowNumber;
      delete nextDraft.sourceSheetUrl;
      delete nextDraft.sourceQuotes;
      activeHdnEditContextRef.current = null;
    } else {
      const ctxId = (record.primaryRowId || record.sourceArchivedId || record.id || '').replace(/^lookup-/, '');
      const isSecCtx = Boolean(record.sourceArchivedId?.startsWith('lookup-'));
      const reopenKey = getHdnIdentityKey(src);
      if (ctxId) {
        activeHdnEditContextRef.current = {
          id: ctxId,
          ...(record.updatedAt ? { updatedAt: record.updatedAt } : {}),
          ...(record.sourceSheetUrl ? { sourceSheetUrl: record.sourceSheetUrl } : {}),
          ...(isSecCtx ? { isSecondary: true } : {}),
          ...(reopenKey ? { hdnKey: reopenKey } : {}),
        };
      }
    }
    setHdnDraft(nextDraft);
    setPdfStatus(null);
    setHdnStatus({
      kind: 'info',
      text: `${mode === 'duplicate' ? 'Đã nhân bản hóa đơn nháp' : 'Đã mở lại hóa đơn nháp'}${stashed ? ' (đã cất bản đang làm vào hàng chờ)' : ''}.`,
    });
  }

  async function handleOpenLinkedHdn(
    archived: ArchivedQuotation | null,
    linkedHdn: ArchivedHdn | null,
    _sourceQuoteKey: string
  ) {
    if (linkedHdn?.draft) {
      await handleOpenSavedHdn(linkedHdn, 'reopen');
      setActiveTab('hdn');
      return;
    }
    const openHdnDraft = (draftData: HdnDraft, labelSuffix: string) => {
      const isSameHdnOpen = isSameDocumentCode(
        hdnDraft.invoiceNumber,
        hdnDraft.invoiceDate,
        draftData.invoiceNumber,
        draftData.invoiceDate
      );
      const stashed = isSameHdnOpen ? false : queueCurrentHdnIfMeaningful(hdnDraft);
      const clonedItems = draftData.items.map((it, idx) => ({
        ...it,
        id: `hdn-item-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      }));
      setHdnDraft({
        ...draftData,
        items: clonedItems.length > 0 ? clonedItems : createEmptyHdnDraft(hdnDefaults).items,
      });
      setPdfStatus(null);
      setHdnStatus({
        kind: 'info',
        text: `Đã mở hóa đơn nháp đã liên kết${labelSuffix}${stashed ? ' (đã cất bản đang làm vào hàng chờ)' : ''}.`,
      });
      setActiveTab('hdn');
    };
    if (archived?.hdnDraft) {
      openHdnDraft(archived.hdnDraft, '');
      return;
    }
    // Check if this archived quote is a pointer row to a primary BG row holding the full HĐN
    const primaryRowId = (
      archived?.hdnPrimaryRowId ||
      archived?.hdnPointer?.primaryRowId ||
      linkedHdn?.primaryRowId ||
      ''
    ).trim();
    if (primaryRowId) {
      const primaryArch = mergedArchivedQuotes.find(
        (q) => q.id === primaryRowId || q.id === `lookup-${primaryRowId}`
      );
      if (primaryArch) {
        if (primaryArch.hdnDraft) {
          openHdnDraft(primaryArch.hdnDraft, '');
          return;
        }
        try {
          const loadedPrimary = await ensureArchivedQuoteLoaded(primaryArch);
          if (loadedPrimary?.hdnDraft) {
            openHdnDraft(loadedPrimary.hdnDraft, ' từ dòng BG chính');
            return;
          }
        } catch {
          // Fall through to direct fetch below
        }
      }
      const primarySheetUrl =
        archived?.hdnPointer?.primarySheetUrl ||
        historyStoreSheetUrl.trim() ||
        historyLookupSheetUrl.trim();
      if (accessToken && primarySheetUrl) {
        try {
          const direct = await fetchArchivedQuoteDraftFromSheet(
            primarySheetUrl,
            accessToken,
            {
              id: primaryRowId,
            },
            historyStoreTab
          );
          if (direct.hdnDraft) {
            openHdnDraft(direct.hdnDraft, ' từ Google Sheet');
            return;
          }
        } catch {
          // Fall through
        }
      }
    }
    if (archived) {
      const loaded = await ensureArchivedQuoteLoaded(archived);
      if (loaded?.hdnDraft) {
        openHdnDraft(loaded.hdnDraft, ' từ Google Sheet');
        return;
      }
      if (loaded?.hdnPointer?.primaryRowId) {
        const ptrArch = mergedArchivedQuotes.find(
          (q) =>
            q.id === loaded.hdnPointer!.primaryRowId ||
            q.id === `lookup-${loaded.hdnPointer!.primaryRowId}`
        );
        if (ptrArch) {
          const loadedPtr = ptrArch.hdnDraft ? ptrArch : await ensureArchivedQuoteLoaded(ptrArch);
          if (loadedPtr?.hdnDraft) {
            openHdnDraft(loadedPtr.hdnDraft, ' từ dòng BG chính');
            return;
          }
        }
      }
    }
    setHdnStatus({
      kind: 'error',
      text: 'Chưa tải được dữ liệu hóa đơn nháp đã liên kết với báo giá này.',
    });
  }

  async function handleReopenSourceQuoteFromHdn(sourceQuote?: HdnSourceQuoteLink) {
    const rawSourceId = (sourceQuote?.sourceArchivedId || hdnDraft.sourceArchivedId || '').trim();
    const cleanSourceId = rawSourceId.startsWith('lookup-')
      ? rawSourceId.slice('lookup-'.length)
      : rawSourceId;
    const sourceQuoteNumber = (
      sourceQuote?.sourceQuoteNumber ||
      hdnDraft.sourceQuoteNumber ||
      ''
    ).trim();
    const normCode = sourceQuoteNumber.toLocaleUpperCase('vi');
    const sourceQuoteKey = (sourceQuote?.sourceQuoteKey || hdnDraft.sourceQuoteKey || '').trim();
    const keyDate = sourceQuoteKey.includes('||') ? sourceQuoteKey.split('||')[0]!.trim() : '';

    let matchedArchived: ArchivedQuotation | null = null;
    if (cleanSourceId) {
      matchedArchived =
        mergedArchivedQuotesOnly.find((q) => q.id === rawSourceId || q.id === cleanSourceId) ??
        mergedArchivedQuotesOnly.find(
          (q) => (q.id.startsWith('lookup-') ? q.id.slice('lookup-'.length) : q.id) === cleanSourceId
        ) ??
        null;
    }
    if (!matchedArchived && normCode) {
      matchedArchived =
        mergedArchivedQuotesOnly.find(
          (q) =>
            q.quoteNumber.trim().toLocaleUpperCase('vi') === normCode &&
            (!keyDate || !q.quoteDate || q.quoteDate === keyDate)
        ) ??
        mergedArchivedQuotesOnly.find(
          (q) => q.quoteNumber.trim().toLocaleUpperCase('vi') === normCode
        ) ??
        null;
    }

    if (matchedArchived) {
      try {
        const loaded = matchedArchived.draft
          ? matchedArchived
          : await ensureArchivedQuoteLoaded(matchedArchived);
        if (loaded?.draft) {
          handleLoadArchivedQuote(loaded, 'reopen');
          setActiveTab('quotation');
          return;
        }
      } catch (err) {
        setHdnStatus({
          kind: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Chưa tải được chi tiết báo giá gốc từ Google Sheet.',
        });
        return;
      }
    }

    if (normCode) {
      const groups = groupQuotationHistory(mergedQuotationHistory);
      const matchedGroup =
        groups.find(
          (g) =>
            g.quoteNumber.trim().toLocaleUpperCase('vi') === normCode &&
            (!keyDate || parseViDateToIso(g.quoteDate) === keyDate)
        ) ?? groups.find((g) => g.quoteNumber.trim().toLocaleUpperCase('vi') === normCode);
      if (matchedGroup) {
        handleLoadHistoryQuote(matchedGroup, 'reopen');
        setActiveTab('quotation');
        return;
      }
    }

    setHdnStatus({
      kind: 'error',
      text: 'Không tìm thấy báo giá gốc đã liên kết để mở lại.',
    });
  }

  async function handleDeleteSavedHdn(id: string) {
    if (missingLinksMessage) {
      setHdnStatus({ kind: 'error', text: missingLinksMessage });
      return;
    }
    const target = mergedSavedHdns.find((r) => r.id === id) ?? savedHdns.find((r) => r.id === id);
    const cleanTargetId = id.startsWith('lookup-') ? id.slice('lookup-'.length) : id;
    if (activeHdnEditContextRef.current?.id === id || activeHdnEditContextRef.current?.id === cleanTargetId) {
      activeHdnEditContextRef.current = null;
    }
    const targetHdnKey = target
      ? getHdnIdentityKey({
          serial: target.draft?.serial ?? target.serial,
          invoiceNumber: target.draft?.invoiceNumber ?? target.invoiceNumber,
          invoiceDate: target.draft?.invoiceDate ?? target.invoiceDate,
        })
      : '';
    const suffixIdxMatch = /#(\d+)$/.exec(cleanTargetId);
    const targetHdnIndex = suffixIdxMatch
      ? Math.max(0, Number.parseInt(suffixIdxMatch[1] ?? '1', 10) - 1)
      : undefined;
    const isTrulyStandalone = Boolean(target ? target.isStandalone : cleanTargetId.startsWith('hdn|'));

    setSavedHdns((prev) => {
      const next = prev.filter((r) => {
        const cleanRId = r.id.startsWith('lookup-') ? r.id.slice('lookup-'.length) : r.id;
        if (r.id === id || cleanRId === cleanTargetId) return false;
        const rKey = getHdnIdentityKey({
          serial: r.draft?.serial ?? r.serial,
          invoiceNumber: r.draft?.invoiceNumber ?? r.invoiceNumber,
          invoiceDate: r.draft?.invoiceDate ?? r.invoiceDate,
        });
        if (targetHdnKey && rKey && rKey === targetHdnKey) return false;
        if (isTrulyStandalone) {
          const cleanRSrc = (r.sourceArchivedId || '').replace(/^lookup-/, '');
          const cleanRPrimary = (r.primaryRowId || '').replace(/^lookup-/, '');
          if (cleanRSrc && cleanRSrc === cleanTargetId) return false;
          if (cleanRPrimary && cleanRPrimary === cleanTargetId) return false;
        }
        return true;
      });
      saveArchivedHdnsToStorage(next, MAX_LOCAL_ARCHIVED_HDNS);
      return next;
    });

    const removeHdnFromLocalQuote = (targetId: string, removedKey: string) => {
      const cleanId = targetId.startsWith('lookup-') ? targetId.slice('lookup-'.length) : targetId;
      const patch = (q: ArchivedQuotation): ArchivedQuotation => {
        if (q.id !== targetId && q.id !== cleanId && q.id !== `lookup-${cleanId}`) return q;
        const existingDrafts =
          q.hdnDrafts && q.hdnDrafts.length > 0
            ? q.hdnDrafts
            : q.hdnDraft
              ? [q.hdnDraft]
              : [];
        const remaining =
          existingDrafts.length > 1
            ? removedKey
              ? existingDrafts.filter((h) => getHdnIdentityKey(h) !== removedKey)
              : targetHdnIndex !== undefined &&
                  targetHdnIndex >= 0 &&
                  targetHdnIndex < existingDrafts.length
                ? existingDrafts.filter((_, idx) => idx !== targetHdnIndex)
                : existingDrafts.slice(0, -1)
            : [];
        if (remaining.length > 0) {
          const latest = remaining[remaining.length - 1]!;
          const nextTotal = remaining.reduce((sum, h) => sum + computeHdnDraftGrandTotal(h), 0);
          const nextCompleted =
            q.totalAmount > 0 ? isHdnAmountFullyMatched(q.totalAmount, nextTotal) : false;
          return {
            ...q,
            hasHdn: true,
            hdnSerial: latest.serial || '1C26TYY',
            hdnNumber: latest.invoiceNumber || '',
            hdnDate: latest.invoiceDate || '',
            hdnDraft: latest,
            hdnDrafts: remaining,
            hdnCount: remaining.length,
            hdnTotalAmount: nextTotal,
            hdnCompleted: nextCompleted,
          };
        }
        const {
          hasHdn: _h,
          hdnSerial: _s,
          hdnNumber: _n,
          hdnDate: _d,
          hdnUpdatedAt: _u,
          hdnPrimaryRowId: _p,
          hdnPointer: _pt,
          hdnDraft: _hd,
          hdnDrafts: _hds,
          hdnCount: _hc,
          hdnTotalAmount: _ht,
          hdnCompleted: _hcomp,
          ...rest
        } = q;
        return rest;
      };
      const nextPrimary = archivedQuotesRef.current.map(patch);
      archivedQuotesRef.current = nextPrimary;
      setArchivedQuotes(nextPrimary);
      saveArchivedQuotesToStorage(
        nextPrimary,
        historyStoreSheetUrl.trim()
          ? MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET
          : MAX_LOCAL_ARCHIVED_QUOTES
      );
      const nextLookup = historyLookupQuotesRef.current.map(patch);
      historyLookupQuotesRef.current = nextLookup;
      setHistoryLookupQuotes(nextLookup);
    };

    const remoteErrors: string[] = [];
    let hadRemoteSuccess = false;
    if (isTrulyStandalone) {
      const isLookupStandalone =
        (id.startsWith('lookup-') ||
          historyLookupQuotesRef.current.some(
            (q) => q.id === id || q.id === cleanTargetId || q.id === `lookup-${cleanTargetId}`
          )) &&
        !archivedQuotesRef.current.some((q) => q.id === cleanTargetId);
      const nextPrimary = archivedQuotesRef.current.filter(
        (q) => q.id !== id && q.id !== cleanTargetId
      );
      archivedQuotesRef.current = nextPrimary;
      setArchivedQuotes(nextPrimary);
      saveArchivedQuotesToStorage(
        nextPrimary,
        historyStoreSheetUrl.trim()
          ? MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET
          : MAX_LOCAL_ARCHIVED_QUOTES
      );
      const nextLookup = historyLookupQuotesRef.current.filter(
        (q) => q.id !== id && q.id !== cleanTargetId && q.id !== `lookup-${cleanTargetId}`
      );
      if (nextLookup.length !== historyLookupQuotesRef.current.length) {
        historyLookupQuotesRef.current = nextLookup;
        setHistoryLookupQuotes(nextLookup);
      }
      const sheetUrlToUse =
        target?.sourceSheetUrl ||
        (isLookupStandalone ? historyLookupSheetUrl.trim() : '') ||
        activeHdnSheetUrl;
      const storeTabToUse = isLookupStandalone
        ? historyLookupTab.trim() || historyStoreTab
        : historyStoreTab;
      if (accessToken && sheetUrlToUse) {
        try {
          const delRes = await deleteStandaloneHdnFromQuoteStoreSheet(
            sheetUrlToUse,
            accessToken,
            cleanTargetId,
            storeTabToUse
          );
          if (delRes.deleted) hadRemoteSuccess = true;
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            clearCachedAccessToken();
            setAccessToken(null);
            setNeedsAuth(true);
          }
          remoteErrors.push(
            err instanceof Error ? err.message : 'Không xóa được HĐN độc lập trên Google Sheet.'
          );
        }
        try {
          const legacyRes = await deleteHdnFromStoreSheet(
            sheetUrlToUse,
            accessToken,
            cleanTargetId
          );
          if (legacyRes.deleted) hadRemoteSuccess = true;
        } catch (err) {
          if (err instanceof SheetsAuthError) {
            clearCachedAccessToken();
            setAccessToken(null);
            setNeedsAuth(true);
          }
          remoteErrors.push(
            err instanceof Error ? err.message : 'Không xóa được bản ghi HĐN cũ trên Google Sheet.'
          );
        }
        if (hadRemoteSuccess) {
          notifyRemoteSync('orders');
        }
      }
    } else if (target) {
      const links: Array<{ id: string; rowNumber?: number; sheetUrl?: string }> = [];
      const addUniqueLink = (item: { id: string; rowNumber?: number; sheetUrl?: string }) => {
        const cleanItemId = item.id.startsWith('lookup-')
          ? item.id.slice('lookup-'.length)
          : item.id;
        if (
          !links.some((l) => {
            const lc = l.id.startsWith('lookup-') ? l.id.slice('lookup-'.length) : l.id;
            return lc === cleanItemId;
          })
        ) {
          links.push(item);
        }
      };
      if (target.sourceQuotes && target.sourceQuotes.length > 0) {
        for (const sq of target.sourceQuotes) {
          if (sq.sourceArchivedId) {
            addUniqueLink({
              id: sq.sourceArchivedId,
              ...(sq.sourceRowNumber !== undefined ? { rowNumber: sq.sourceRowNumber } : {}),
              ...(sq.sourceSheetUrl ? { sheetUrl: sq.sourceSheetUrl } : {}),
            });
          }
        }
      } else if (target.sourceArchivedId) {
        addUniqueLink({
          id: target.sourceArchivedId,
          ...(target.rowNumber !== undefined ? { rowNumber: target.rowNumber } : {}),
          ...(target.sourceSheetUrl ? { sheetUrl: target.sourceSheetUrl } : {}),
        });
      }
      if (links.length === 0 && target.primaryRowId) {
        addUniqueLink({
          id: target.primaryRowId,
          ...(target.rowNumber !== undefined ? { rowNumber: target.rowNumber } : {}),
          ...(target.sourceSheetUrl ? { sheetUrl: target.sourceSheetUrl } : {}),
        });
      }
      // Also clear any local quote rows whose hdnPrimaryRowId matches target.primaryRowId
      if (target.primaryRowId) {
        const cleanPrimary = target.primaryRowId.replace(/^lookup-/, '');
        for (const q of [...archivedQuotesRef.current, ...historyLookupQuotesRef.current]) {
          const qp = (q.hdnPrimaryRowId ?? '').replace(/^lookup-/, '');
          if (qp && qp === cleanPrimary) {
            addUniqueLink({
              id: q.id,
              ...(q.rowNumber !== undefined ? { rowNumber: q.rowNumber } : {}),
              ...(q.sourceSheetUrl ? { sheetUrl: q.sourceSheetUrl } : {}),
            });
          }
        }
      }
      for (const link of links) {
        removeHdnFromLocalQuote(link.id, targetHdnKey);
        const cleanLinkId = link.id.startsWith('lookup-')
          ? link.id.slice('lookup-'.length)
          : link.id;
        const isLookupLink =
          (link.id.startsWith('lookup-') ||
            historyLookupQuotesRef.current.some(
              (q) => q.id === link.id || q.id === cleanLinkId
            )) &&
          !archivedQuotesRef.current.some((q) => q.id === cleanLinkId);
        const url =
          link.sheetUrl ||
          (isLookupLink ? historyLookupSheetUrl.trim() : historyStoreSheetUrl.trim()) ||
          activeHdnSheetUrl;
        const matchedArchForTotal = isLookupLink
          ? historyLookupQuotesRef.current.find((q) => q.id === cleanLinkId)
          : archivedQuotesRef.current.find((q) => q.id === cleanLinkId);
        if (accessToken && url) {
          try {
            const cRes = await clearHdnFromQuoteStoreSheet({
              spreadsheetUrlOrId: url,
              accessToken,
              targetQuoteId: cleanLinkId,
              ...(link.rowNumber !== undefined ? { targetRowNumber: link.rowNumber } : {}),
              ...(targetHdnKey ? { targetHdnKey } : {}),
              ...(targetHdnIndex !== undefined ? { targetHdnIndex } : {}),
              ...(matchedArchForTotal && matchedArchForTotal.totalAmount > 0
                ? { quoteTotalAmount: matchedArchForTotal.totalAmount }
                : {}),
              storeSheetTitle: isLookupLink
                ? historyLookupTab.trim() || historyStoreTab
                : historyStoreTab,
            });
            if (cRes.updated) {
              hadRemoteSuccess = true;
              const syncRemaining = (q: ArchivedQuotation): ArchivedQuotation => {
                if (q.id !== cleanLinkId && q.id !== link.id) return q;
                if (cRes.remainingHdns.length > 0) {
                  const latest = cRes.remainingHdns[cRes.remainingHdns.length - 1]!;
                  return {
                    ...q,
                    hasHdn: true,
                    hdnSerial: latest.serial || '1C26TYY',
                    hdnNumber: latest.invoiceNumber || '',
                    hdnDate: latest.invoiceDate || '',
                    hdnDraft: latest,
                    hdnDrafts: cRes.remainingHdns,
                    hdnCount: cRes.remainingHdns.length,
                    hdnTotalAmount: cRes.hdnTotalAmount,
                    ...(cRes.hdnCompleted !== null ? { hdnCompleted: cRes.hdnCompleted } : {}),
                  };
                }
                return q;
              };
              const nextPrimary = archivedQuotesRef.current.map(syncRemaining);
              archivedQuotesRef.current = nextPrimary;
              setArchivedQuotes(nextPrimary);
              saveArchivedQuotesToStorage(
                nextPrimary,
                historyStoreSheetUrl.trim()
                  ? MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET
                  : MAX_LOCAL_ARCHIVED_QUOTES
              );
              const nextLookup = historyLookupQuotesRef.current.map(syncRemaining);
              historyLookupQuotesRef.current = nextLookup;
              setHistoryLookupQuotes(nextLookup);
            }
          } catch (err) {
            if (err instanceof SheetsAuthError) {
              clearCachedAccessToken();
              setAccessToken(null);
              setNeedsAuth(true);
            }
            remoteErrors.push(
              err instanceof Error
                ? err.message
                : 'Không gỡ được dữ liệu HĐN trên Google Sheet.'
            );
          }
        }
      }
      if (hadRemoteSuccess) {
        notifyRemoteSync('orders');
      }
    }

    if (remoteErrors.length > 0) {
      setHdnStatus({
        kind: 'error',
        text: `Đã xóa bản lưu HĐN trên máy nhưng chưa xóa được trên Google Sheet: ${remoteErrors[0]} Vui lòng kiểm tra đăng nhập/mạng và bấm Đồng bộ lại.`,
      });
    } else {
      setHdnStatus({ kind: 'success', text: 'Đã xóa hóa đơn nháp.' });
    }
  }

  function handleCreateHdnFromArchivedQuote(
    archived: ArchivedQuotation,
    sourceQuoteKey: string
  ) {
    const qDraft = archived.draft;
    if (!qDraft) {
      setHdnStatus({
        kind: 'error',
        text: 'Chưa tải được chi tiết báo giá này từ Google Sheet.',
      });
      return;
    }
    const stashed = queueCurrentHdnIfMeaningful(hdnDraft);
    const baseTime = Date.now();
    const rawMappedItems: QuotationItem[] = qDraft.items.map((it, idx) => ({
      ...it,
      id: `hdn-item-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    const rawReferenceItems: QuotationItem[] = qDraft.items.map((it, idx) => ({
      ...it,
      id: `hdn-ref-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    const { linkedItems: mappedItems, linkedRefs: referenceItems } = initializeHdnItemLinks(
      rawMappedItems,
      rawReferenceItems,
      1,
      qDraft.vatRate ?? 10
    );
    const sourceQuoteNumber = (qDraft.quoteNumber || archived.quoteNumber || '').trim();
    const isLookupSource = archived.id.startsWith('lookup-');
    const resolvedSheetUrl =
      archived.sourceSheetUrl ||
      (isLookupSource ? historyLookupSheetUrl.trim() : historyStoreSheetUrl.trim());
    const initialSource: HdnSourceQuoteLink = {
      sourceArchivedId: archived.id,
      sourceQuoteKey,
      sourceQuoteNumber,
      quoteDate: qDraft.quoteDate || archived.quoteDate || '',
      ...(archived.rowNumber !== undefined ? { sourceRowNumber: archived.rowNumber } : {}),
      ...(resolvedSheetUrl ? { sourceSheetUrl: resolvedSheetUrl } : {}),
      isPrimary: true,
      customerName: qDraft.customerName,
      customerTaxCode: qDraft.customerTaxCode,
      referenceItems,
    };
    const todayIso = formatIsoToday();
    activeHdnEditContextRef.current = null;
    setHdnDraft({
      serial: hdnDefaults.serial || '1C26TYY',
      invoiceNumber: '',
      invoiceDate: todayIso,
      vatRate: qDraft.vatRate ?? 10,
      buyerName: '',
      customerId: qDraft.customerId,
      customerName: qDraft.customerName,
      customerTaxCode: qDraft.customerTaxCode,
      customerAddress: qDraft.customerAddress,
      customerPhone: qDraft.customerPhone,
      customerEmail: qDraft.customerEmail,
      paymentMethod: hdnDefaults.paymentMethod || 'TM/CK',
      showSignatureBox: hdnDefaults.showSignatureBox,
      minRows: hdnDefaults.minRows || 8,
      sourceQuoteKey,
      sourceQuoteNumber,
      sourceArchivedId: archived.id,
      ...(archived.rowNumber !== undefined ? { sourceRowNumber: archived.rowNumber } : {}),
      ...(resolvedSheetUrl ? { sourceSheetUrl: resolvedSheetUrl } : {}),
      sourceQuotes: [initialSource],
      referenceItems,
      items: mappedItems.length > 0 ? mappedItems : createEmptyHdnDraft(hdnDefaults).items,
    });
    setPdfStatus(null);
    setHdnStatus({
      kind: 'success',
      text: `Đã tạo hóa đơn nháp từ báo giá "${sourceQuoteNumber}"${stashed ? ' (đã cất bản đang làm vào hàng chờ)' : ''}.`,
    });
  }

  async function handleCreateHdnFromBbgn(record: ArchivedBbgn) {
    const loadedDraft = await handleHydrateSavedBbgn(record);
    if (!loadedDraft) {
      setHdnStatus({
        kind: 'error',
        text: 'Không tải được chi tiết BBGN này để tạo HĐN.',
      });
      return;
    }

    const rawSrcArchivedId = (record.sourceArchivedId || loadedDraft.sourceArchivedId || '').trim();
    const rawSrcQuoteNumber = (record.sourceQuoteNumber || loadedDraft.sourceQuoteNumber || '').trim();
    const rawSrcQuoteKey = (record.sourceQuoteKey || loadedDraft.sourceQuoteKey || '').trim();
    const isLinkedToQuote = Boolean(
      (rawSrcQuoteNumber || rawSrcArchivedId) && !rawSrcArchivedId.startsWith('bbgn|')
    );

    const baseTime = Date.now();
    const rawMappedItems: QuotationItem[] = loadedDraft.items.map((it, idx) => ({
      ...it,
      id: `hdn-item-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    const rawReferenceItems: QuotationItem[] = loadedDraft.items.map((it, idx) => ({
      ...it,
      id: `hdn-ref-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    const { linkedItems: mappedItems, linkedRefs: referenceItems } = initializeHdnItemLinks(
      rawMappedItems,
      rawReferenceItems,
      1,
      loadedDraft.vatRate ?? 10
    );

    let initialSource: HdnSourceQuoteLink;
    let statusLabel: string;

    const sourceBbgnBatchId = (record.batchId || loadedDraft.bbgnBatchId || '').trim();
    const sourceBbgnNumber = (record.bbgnNumber || loadedDraft.bbgnNumber || '').trim();

    if (isLinkedToQuote) {
      const matchedQuote = findArchivedQuoteByLink(rawSrcQuoteNumber, rawSrcQuoteKey);
      const quoteArchivedId =
        rawSrcArchivedId ||
        (matchedQuote
          ? matchedQuote.isSecondary
            ? `lookup-${matchedQuote.archived.id}`
            : matchedQuote.archived.id
          : '');
      const quoteRowNumber =
        record.sourceRowNumber ?? loadedDraft.sourceRowNumber ?? matchedQuote?.archived.rowNumber;
      const quoteSheetUrl =
        record.sourceSheetUrl ||
        loadedDraft.sourceSheetUrl ||
        matchedQuote?.archived.sourceSheetUrl ||
        (matchedQuote?.isSecondary ? historyLookupSheetUrl.trim() : historyStoreSheetUrl.trim());
      const resolvedKey =
        rawSrcQuoteKey ||
        (rawSrcQuoteNumber
          ? `${matchedQuote?.archived.quoteDate || loadedDraft.bbgnDate}||${rawSrcQuoteNumber}`
          : quoteArchivedId);
      initialSource = {
        sourceType: 'quote',
        ...(quoteArchivedId ? { sourceArchivedId: quoteArchivedId } : {}),
        sourceQuoteKey: resolvedKey,
        sourceQuoteNumber: rawSrcQuoteNumber || record.bbgnNumber,
        ...(sourceBbgnBatchId ? { sourceBbgnBatchId } : {}),
        ...(sourceBbgnNumber ? { sourceBbgnNumber } : {}),
        quoteDate: matchedQuote?.archived.quoteDate || loadedDraft.bbgnDate || '',
        ...(quoteRowNumber !== undefined ? { sourceRowNumber: quoteRowNumber } : {}),
        ...(quoteSheetUrl ? { sourceSheetUrl: quoteSheetUrl } : {}),
        isPrimary: true,
        customerName: loadedDraft.customerName,
        customerTaxCode: loadedDraft.customerTaxCode,
        referenceItems,
      };
      statusLabel = `Đã tạo HĐN từ BBGN "${record.bbgnNumber}" (liên kết chung dòng BG "${rawSrcQuoteNumber || record.bbgnNumber}").`;
    } else {
      const bbgnRowId = (rawSrcArchivedId || record.id).trim();
      const bbgnRowNumber = record.sourceRowNumber ?? record.rowNumber ?? loadedDraft.sourceRowNumber;
      const bbgnSheetUrl = (record.sourceSheetUrl || loadedDraft.sourceSheetUrl || historyStoreSheetUrl).trim();
      const bbgnKey = `bbgn||${record.bbgnDate || loadedDraft.bbgnDate}||${record.bbgnNumber || loadedDraft.bbgnNumber}`;
      initialSource = {
        sourceType: 'bbgn',
        sourceArchivedId: bbgnRowId,
        sourceQuoteKey: bbgnKey,
        sourceQuoteNumber: record.bbgnNumber || loadedDraft.bbgnNumber,
        ...(sourceBbgnBatchId ? { sourceBbgnBatchId } : {}),
        ...(sourceBbgnNumber ? { sourceBbgnNumber } : {}),
        quoteDate: record.bbgnDate || loadedDraft.bbgnDate || '',
        ...(bbgnRowNumber !== undefined ? { sourceRowNumber: bbgnRowNumber } : {}),
        ...(bbgnSheetUrl ? { sourceSheetUrl: bbgnSheetUrl } : {}),
        isPrimary: true,
        customerName: loadedDraft.customerName,
        customerTaxCode: loadedDraft.customerTaxCode,
        referenceItems,
      };
      statusLabel = `Đã tạo HĐN từ BBGN "${record.bbgnNumber}" (lưu chung dòng BBGN trên Sheet).`;
    }

    const stashed = queueCurrentHdnIfMeaningful(hdnDraft);
    const todayIso = formatIsoToday();
    activeHdnEditContextRef.current = null;
    setHdnDraft({
      serial: hdnDefaults.serial || '1C26TYY',
      invoiceNumber: '',
      invoiceDate: todayIso,
      vatRate: loadedDraft.vatRate ?? 10,
      buyerName: '',
      customerId: loadedDraft.customerId,
      customerName: loadedDraft.customerName,
      customerTaxCode: loadedDraft.customerTaxCode,
      customerAddress: loadedDraft.customerAddress,
      customerPhone: loadedDraft.customerPhone,
      customerEmail: loadedDraft.customerEmail,
      paymentMethod: hdnDefaults.paymentMethod || 'TM/CK',
      showSignatureBox: hdnDefaults.showSignatureBox,
      minRows: hdnDefaults.minRows || 8,
      sourceQuoteKey: initialSource.sourceQuoteKey,
      sourceQuoteNumber: initialSource.sourceQuoteNumber,
      ...(sourceBbgnBatchId ? { sourceBbgnBatchId } : {}),
      ...(sourceBbgnNumber ? { sourceBbgnNumber } : {}),
      ...(initialSource.sourceArchivedId ? { sourceArchivedId: initialSource.sourceArchivedId } : {}),
      ...(initialSource.sourceRowNumber !== undefined
        ? { sourceRowNumber: initialSource.sourceRowNumber }
        : {}),
      ...(initialSource.sourceSheetUrl ? { sourceSheetUrl: initialSource.sourceSheetUrl } : {}),
      sourceQuotes: [initialSource],
      referenceItems,
      items: mappedItems.length > 0 ? mappedItems : createEmptyHdnDraft(hdnDefaults).items,
    });
    setPdfStatus(null);
    setHdnStatus({
      kind: 'success',
      text: `${statusLabel}${stashed ? ' (đã cất bản đang làm vào hàng chờ)' : ''}`,
    });
  }

  async function handleRequestCloseCurrentQuote() {
    if (!isDraftMeaningful(quoteDraft) && getValidDraftItems(quoteDraft).length === 0) {
      activeQuoteEditContextRef.current = null;
      setQuoteDraft(createEmptyQuotationDraft(quotationDefaults));
      setPdfStatus(null);
      return;
    }
    const status = await handleCheckQueuedQuoteSaveStatus({
      id: 'active-quote',
      queuedAt: '',
      draft: quoteDraft,
    });
    if (status === 'saved') {
      activeQuoteEditContextRef.current = null;
      setQuoteDraft(createEmptyQuotationDraft(quotationDefaults));
      setPdfStatus(null);
      setQuotationHistoryStatus({ kind: 'info', text: 'Đã đóng báo giá và mở trang trống mới.' });
      return;
    }
    setCloseConfirmState({
      tab: 'quotation',
      status,
      title: status === 'modified' ? 'Báo giá đã chỉnh sửa nhưng chưa lưu' : 'Báo giá mới chưa được lưu',
      description: `Báo giá "${quoteDraft.quoteNumber || 'Chưa đặt số'}" (${quoteDraft.customerName || 'Chưa nhập tên KH'}) ${status === 'modified' ? 'có thay đổi chưa lưu' : 'chưa được lưu'}. Bạn có muốn lưu lại trước khi đóng không?`,
      busy: false,
      errorText: null,
    });
  }

  async function handleRequestCloseCurrentBbgn() {
    if (!isBbgnDraftMeaningful(bbgnDraft)) {
      setBbgnDraft(createEmptyBbgnDraft(bbgnDefaults));
      setPdfStatus(null);
      return;
    }
    const status = await handleCheckQueuedBbgnSaveStatus({
      id: 'active-bbgn',
      queuedAt: '',
      draft: bbgnDraft,
    });
    if (status === 'saved') {
      setBbgnDraft(createEmptyBbgnDraft(bbgnDefaults));
      setPdfStatus(null);
      setBbgnStatus({ kind: 'info', text: 'Đã đóng BBGN và mở trang trống mới.' });
      return;
    }
    setCloseConfirmState({
      tab: 'bbgn',
      status,
      title: status === 'modified' ? 'BBGN đã chỉnh sửa nhưng chưa lưu' : 'BBGN mới chưa được lưu',
      description: `BBGN "${bbgnDraft.bbgnNumber || 'Chưa đặt số'}" (${bbgnDraft.customerName || 'Chưa nhập tên KH'}) ${status === 'modified' ? 'có thay đổi chưa lưu' : 'chưa được lưu'}. Bạn có muốn lưu lại trước khi đóng không?`,
      busy: false,
      errorText: null,
    });
  }

  async function handleRequestCloseCurrentHdn() {
    if (!isHdnDraftMeaningful(hdnDraft)) {
      setHdnDraft(createEmptyHdnDraft(hdnDefaults));
      setPdfStatus(null);
      return;
    }
    const status = await handleCheckQueuedHdnSaveStatus({
      id: 'active-hdn',
      queuedAt: '',
      draft: hdnDraft,
    });
    if (status === 'saved') {
      setHdnDraft(createEmptyHdnDraft(hdnDefaults));
      setPdfStatus(null);
      setHdnStatus({ kind: 'info', text: 'Đã đóng HĐN và mở trang trống mới.' });
      return;
    }
    setCloseConfirmState({
      tab: 'hdn',
      status,
      title: status === 'modified' ? 'HĐN đã chỉnh sửa nhưng chưa lưu' : 'HĐN mới chưa được lưu',
      description: `HĐN "${hdnDraft.invoiceNumber || hdnDraft.sourceQuoteNumber || hdnDraft.serial}" (${hdnDraft.customerName || 'Chưa nhập tên KH'}) ${status === 'modified' ? 'có thay đổi chưa lưu' : 'chưa được lưu'}. Bạn có muốn lưu lại trước khi đóng không?`,
      busy: false,
      errorText: null,
    });
  }

  function resetTabDraft(tab: 'quotation' | 'bbgn' | 'hdn') {
    setPdfStatus(null);
    if (tab === 'quotation') {
      activeQuoteEditContextRef.current = null;
      setQuoteDraft(createEmptyQuotationDraft(quotationDefaults));
      setQuotationHistoryStatus({ kind: 'info', text: 'Đã đóng báo giá và mở trang trống mới.' });
    } else if (tab === 'bbgn') {
      activeBbgnEditContextRef.current = null;
      setBbgnDraft(createEmptyBbgnDraft(bbgnDefaults));
      setBbgnStatus({ kind: 'info', text: 'Đã đóng BBGN và mở trang trống mới.' });
    } else {
      activeHdnEditContextRef.current = null;
      setHdnDraft(createEmptyHdnDraft(hdnDefaults));
      setHdnStatus({ kind: 'info', text: 'Đã đóng HĐN và mở trang trống mới.' });
    }
  }

  async function handleConfirmSaveThenClose() {
    const state = closeConfirmState;
    if (!state) return;
    setCloseConfirmState((prev) => (prev ? { ...prev, busy: true, errorText: null } : prev));
    let ok = false;
    if (state.tab === 'quotation') {
      const res = await saveQuotationDraft(quoteDraft, { confirmedOverwrite: true });
      ok = res.saved;
      if (!ok && res.error) {
        setCloseConfirmState((prev) => (prev ? { ...prev, busy: false, errorText: res.error ?? 'Chưa lưu được báo giá.' } : prev));
        return;
      }
    } else if (state.tab === 'bbgn') {
      ok = await handleSaveCurrentBbgn();
      if (!ok) {
        setCloseConfirmState((prev) => (prev ? { ...prev, busy: false, errorText: 'Chưa lưu được BBGN.' } : prev));
        return;
      }
    } else {
      ok = await handleSaveCurrentHdn();
      if (!ok) {
        setCloseConfirmState((prev) => (prev ? { ...prev, busy: false, errorText: 'Chưa lưu được HĐN.' } : prev));
        return;
      }
    }
    setCloseConfirmState(null);
    resetTabDraft(state.tab);
  }

  function handleCreateHdnFromHistoryGroup(
    group: GroupedQuotationHistory,
    sourceQuoteKey: string
  ) {
    const stashed = queueCurrentHdnIfMeaningful(hdnDraft);
    const matchedCustomer = group.customerTaxCode
      ? customers.find((c) => isSameTaxCode(c.taxCode, group.customerTaxCode))
      : undefined;
    const { phone } = parseCustomerContactAndPhone(matchedCustomer?.phone);
    const baseTime = Date.now();
    const rawMappedItems: QuotationItem[] = group.items.map((rec, idx) => {
      const { vatRate, vatIncluded } = parseVatLabel(rec.vatLabel);
      const rawQty = String(rec.quantity ?? '').trim();
      const parsedQty = rawQty ? parseDecimalInput(rawQty) : 1;
      const quantity = Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : 1;
      return {
        id: `hdn-item-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: rec.itemName,
        unit: rec.unit,
        quantity,
        quantityInput: rawQty || String(quantity),
        unitPrice: Number(rec.unitPrice) || 0,
        unitPriceInput: Number(rec.unitPrice) > 0 ? String(Number(rec.unitPrice)) : '',
        vatRate,
        vatIncluded,
        ...(rec.supplierName ? { supplierName: rec.supplierName } : {}),
        itemNote: '',
      };
    });
    const rawReferenceItems: QuotationItem[] = rawMappedItems.map((it, idx) => ({
      ...it,
      id: `hdn-ref-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    const { linkedItems: mappedItems, linkedRefs: referenceItems } = initializeHdnItemLinks(
      rawMappedItems,
      rawReferenceItems,
      1,
      10
    );
    const sourceQuoteNumber = (group.quoteNumber || '').trim();
    const matchedArch = findArchivedQuoteByLink(sourceQuoteNumber, sourceQuoteKey);
    const initialSource: HdnSourceQuoteLink = {
      ...(matchedArch
        ? {
            sourceArchivedId: matchedArch.isSecondary
              ? `lookup-${matchedArch.archived.id}`
              : matchedArch.archived.id,
            ...(matchedArch.archived.rowNumber !== undefined
              ? { sourceRowNumber: matchedArch.archived.rowNumber }
              : {}),
            sourceSheetUrl:
              matchedArch.archived.sourceSheetUrl ||
              (matchedArch.isSecondary
                ? historyLookupSheetUrl.trim()
                : historyStoreSheetUrl.trim()),
          }
        : {}),
      sourceQuoteKey,
      sourceQuoteNumber,
      quoteDate: parseViDateToIso(group.quoteDate) || group.quoteDate || '',
      isPrimary: true,
      customerName: group.customerName || matchedCustomer?.companyName || '',
      customerTaxCode: group.customerTaxCode || matchedCustomer?.taxCode || '',
      referenceItems,
    };
    const todayIso = formatIsoToday();
    activeHdnEditContextRef.current = null;
    setHdnDraft({
      serial: hdnDefaults.serial || '1C26TYY',
      invoiceNumber: '',
      invoiceDate: todayIso,
      vatRate: 10,
      buyerName: '',
      customerId: matchedCustomer?.id ?? null,
      customerName: group.customerName || matchedCustomer?.companyName || '',
      customerTaxCode: group.customerTaxCode || matchedCustomer?.taxCode || '',
      customerAddress: matchedCustomer?.address || '',
      customerPhone: phone || '',
      customerEmail: matchedCustomer?.email || '',
      paymentMethod: hdnDefaults.paymentMethod || 'TM/CK',
      showSignatureBox: hdnDefaults.showSignatureBox,
      minRows: hdnDefaults.minRows || 8,
      sourceQuoteKey,
      sourceQuoteNumber,
      ...(initialSource.sourceArchivedId ? { sourceArchivedId: initialSource.sourceArchivedId } : {}),
      ...(initialSource.sourceRowNumber !== undefined
        ? { sourceRowNumber: initialSource.sourceRowNumber }
        : {}),
      ...(initialSource.sourceSheetUrl ? { sourceSheetUrl: initialSource.sourceSheetUrl } : {}),
      sourceQuotes: [initialSource],
      referenceItems,
      items: mappedItems.length > 0 ? mappedItems : createEmptyHdnDraft(hdnDefaults).items,
    });
    setPdfStatus(null);
    setHdnStatus({
      kind: 'success',
      text: `Đã tạo hóa đơn nháp từ báo giá "${sourceQuoteNumber}"${stashed ? ' (đã cất bản đang làm vào hàng chờ)' : ''}.`,
    });
  }

  function handleAddArchivedQuoteToHdn(
    archived: ArchivedQuotation,
    sourceQuoteKey: string
  ) {
    const qDraft = archived.draft;
    if (!qDraft) {
      setHdnStatus({
        kind: 'error',
        text: 'Chưa tải được chi tiết báo giá này từ Google Sheet.',
      });
      return;
    }
    const existingLinks = normalizeHdnSourceQuotes(hdnDraft);
    if (existingLinks.some((sq) => sq.sourceQuoteKey === sourceQuoteKey)) {
      setHdnStatus({ kind: 'info', text: 'Báo giá này đã được gom trong HĐN hiện tại.' });
      return;
    }
    const baseTime = Date.now();
    const startGroupNo = getNextHdnGroupStart(hdnDraft);
    const rawMappedItems: QuotationItem[] = qDraft.items.map((it, idx) => ({
      ...it,
      id: `hdn-item-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    const rawRefItems: QuotationItem[] = qDraft.items.map((it, idx) => ({
      ...it,
      id: `hdn-ref-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    const { linkedItems: mappedItems, linkedRefs: refItems } = initializeHdnItemLinks(
      rawMappedItems,
      rawRefItems,
      startGroupNo,
      hdnDraft.vatRate
    );
    const sourceQuoteNumber = (qDraft.quoteNumber || archived.quoteNumber || '').trim();
    const isLookupSource = archived.id.startsWith('lookup-');
    const resolvedSheetUrl =
      archived.sourceSheetUrl ||
      (isLookupSource ? historyLookupSheetUrl.trim() : historyStoreSheetUrl.trim());
    const newLink: HdnSourceQuoteLink = {
      sourceArchivedId: archived.id,
      sourceQuoteKey,
      sourceQuoteNumber,
      quoteDate: qDraft.quoteDate || archived.quoteDate || '',
      ...(archived.rowNumber !== undefined ? { sourceRowNumber: archived.rowNumber } : {}),
      ...(resolvedSheetUrl ? { sourceSheetUrl: resolvedSheetUrl } : {}),
      isPrimary: existingLinks.length === 0,
      customerName: qDraft.customerName,
      customerTaxCode: qDraft.customerTaxCode,
      referenceItems: refItems,
    };
    const nextLinks = [...existingLinks, newLink];
    const nextRefItems = nextLinks.flatMap((sq) => sq.referenceItems ?? []);
    setHdnDraft((prev) => ({
      ...prev,
      sourceQuotes: nextLinks,
      sourceQuoteNumber: nextLinks.map((sq) => sq.sourceQuoteNumber).filter(Boolean).join(', '),
      referenceItems: nextRefItems,
      items: [...prev.items, ...mappedItems],
    }));
    setHdnStatus({
      kind: 'success',
      text: `Đã gom thêm báo giá "${sourceQuoteNumber}" vào HĐN hiện tại (tổng ${nextLinks.length} BG).`,
    });
  }

  function handleAddHistoryGroupToHdn(
    group: GroupedQuotationHistory,
    sourceQuoteKey: string
  ) {
    const existingLinks = normalizeHdnSourceQuotes(hdnDraft);
    if (existingLinks.some((sq) => sq.sourceQuoteKey === sourceQuoteKey)) {
      setHdnStatus({ kind: 'info', text: 'Báo giá này đã được gom trong HĐN hiện tại.' });
      return;
    }
    const baseTime = Date.now();
    const startGroupNo = getNextHdnGroupStart(hdnDraft);
    const rawMappedItems: QuotationItem[] = group.items.map((rec, idx) => {
      const { vatRate, vatIncluded } = parseVatLabel(rec.vatLabel);
      const rawQty = String(rec.quantity ?? '').trim();
      const parsedQty = rawQty ? parseDecimalInput(rawQty) : 1;
      const quantity = Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : 1;
      return {
        id: `hdn-item-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: rec.itemName,
        unit: rec.unit,
        quantity,
        quantityInput: rawQty || String(quantity),
        unitPrice: Number(rec.unitPrice) || 0,
        unitPriceInput: Number(rec.unitPrice) > 0 ? String(Number(rec.unitPrice)) : '',
        vatRate,
        vatIncluded,
        ...(rec.supplierName ? { supplierName: rec.supplierName } : {}),
        itemNote: '',
      };
    });
    const rawRefItems: QuotationItem[] = rawMappedItems.map((it, idx) => ({
      ...it,
      id: `hdn-ref-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    const { linkedItems: mappedItems, linkedRefs: refItems } = initializeHdnItemLinks(
      rawMappedItems,
      rawRefItems,
      startGroupNo,
      hdnDraft.vatRate
    );
    const sourceQuoteNumber = (group.quoteNumber || '').trim();
    const matchedArch = findArchivedQuoteByLink(sourceQuoteNumber, sourceQuoteKey);
    const newLink: HdnSourceQuoteLink = {
      ...(matchedArch
        ? {
            sourceArchivedId: matchedArch.isSecondary
              ? `lookup-${matchedArch.archived.id}`
              : matchedArch.archived.id,
            ...(matchedArch.archived.rowNumber !== undefined
              ? { sourceRowNumber: matchedArch.archived.rowNumber }
              : {}),
            sourceSheetUrl:
              matchedArch.archived.sourceSheetUrl ||
              (matchedArch.isSecondary
                ? historyLookupSheetUrl.trim()
                : historyStoreSheetUrl.trim()),
          }
        : {}),
      sourceQuoteKey,
      sourceQuoteNumber,
      quoteDate: parseViDateToIso(group.quoteDate) || group.quoteDate || '',
      isPrimary: existingLinks.length === 0,
      customerName: group.customerName,
      customerTaxCode: group.customerTaxCode,
      referenceItems: refItems,
    };
    const nextLinks = [...existingLinks, newLink];
    const nextRefItems = nextLinks.flatMap((sq) => sq.referenceItems ?? []);
    setHdnDraft((prev) => ({
      ...prev,
      sourceQuotes: nextLinks,
      sourceQuoteNumber: nextLinks.map((sq) => sq.sourceQuoteNumber).filter(Boolean).join(', '),
      referenceItems: nextRefItems,
      items: [...prev.items, ...mappedItems],
    }));
    setHdnStatus({
      kind: 'success',
      text: `Đã gom thêm báo giá "${sourceQuoteNumber}" vào HĐN hiện tại (tổng ${nextLinks.length} BG).`,
    });
  }

  function handleRemoveSourceQuoteFromHdn(sourceQuoteKey: string) {
    const normalized = normalizeHdnSourceQuotes(hdnDraft);
    const remaining = (
      !sourceQuoteKey && normalized.length <= 1
        ? []
        : normalized.filter((sq) => sq.sourceQuoteKey !== sourceQuoteKey)
    ).map((sq, idx) => ({ ...sq, isPrimary: idx === 0 }));
    if (remaining.length === 0) {
      setHdnDraft(createEmptyHdnDraft(hdnDefaults));
      setPdfStatus(null);
      setHdnStatus({
        kind: 'info',
        text: 'Đã gỡ hết liên kết Báo giá và mở bản HĐN trống mới.',
      });
      return;
    }
    setHdnDraft((prev) => reconcileHdnAfterSourceRemoval(prev, remaining));
  }

  function handleCreateBbgnFromHistoryGroup(
    group: GroupedQuotationHistory,
    sourceQuoteKey: string,
    existingBatches?: BbgnDraft[]
  ) {
    const stashed = queueCurrentBbgnIfMeaningful(bbgnDraft);
    const matchedCustomer = group.customerTaxCode
      ? customers.find((c) => isSameTaxCode(c.taxCode, group.customerTaxCode))
      : undefined;
    const { contact, phone } = parseCustomerContactAndPhone(matchedCustomer?.phone);
    const todayIso = formatIsoToday();
    const seq = getNextBbgnSeq(todayIso, group.customerName, group.customerTaxCode);
    const nextCode = buildQuotationCode(
      group.customerName,
      todayIso,
      seq,
      group.customerTaxCode,
      phone,
      matchedCustomer?.companyCode ?? ''
    );
    const baseTime = Date.now();
    const mappedItems: QuotationItem[] = group.items.map((rec, idx) => {
      const { vatRate, vatIncluded } = parseVatLabel(rec.vatLabel);
      const rawQty = String(rec.quantity ?? '').trim();
      const parsedQty = rawQty ? parseDecimalInput(rawQty) : 1;
      const quantity = Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : 1;
      const defaultDensity = getDefaultDensityForGrade(rec.materialGrade);
      const dimsMap = rec.dimsMap ? { ...rec.dimsMap } : {};
      const autoParts = buildAutoProductNameParts({
        shape: rec.materialShape,
        grade: rec.materialGrade,
        dims: dimsMap,
      });
      return {
        id: `bbgn-item-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: rec.itemName,
        bbgnTitle: autoParts.headerText || (rec.materialGrade ?? '').trim(),
        bbgnTitleManual: false,
        bbgnSize: autoParts.sizeText || (!rec.materialShape && rec.itemName ? rec.itemName : ''),
        bbgnSizeManual: false,
        unit: rec.unit,
        quantity,
        quantityInput: '',
        unitPrice: Number(rec.unitPrice) || 0,
        unitPriceInput: '',
        vatRate,
        vatIncluded,
        materialGrade: rec.materialGrade,
        materialShape: rec.materialShape,
        materialDims: dimsMap,
        materialDensity: defaultDensity !== null ? String(defaultDensity) : '',
        itemNote: '',
      };
    });
    const batchItems = applyRemainingBatchQuantities(mappedItems, existingBatches);
    const nextBatchNumber = (existingBatches?.length ?? 0) + 1;
    const sourceQuoteNumber = (group.quoteNumber || '').trim();
    const matchedArchived = findArchivedQuoteByLink(sourceQuoteNumber, sourceQuoteKey);
    const resolvedArchivedId = matchedArchived
      ? matchedArchived.isSecondary
        ? `lookup-${matchedArchived.archived.id}`
        : matchedArchived.archived.id
      : undefined;
    const resolvedSheetUrl = matchedArchived
      ? matchedArchived.archived.sourceSheetUrl ||
        (matchedArchived.isSecondary ? historyLookupSheetUrl.trim() : historyStoreSheetUrl.trim())
      : '';
    setBbgnDraft({
      documentTitle: bbgnDefaults.documentTitle,
      bbgnNumber: nextCode,
      bbgnDate: todayIso,
      vatRate: 10,
      customerId: matchedCustomer?.id ?? null,
      customerName: group.customerName || matchedCustomer?.companyName || '',
      customerTaxCode: group.customerTaxCode || matchedCustomer?.taxCode || '',
      customerAddress: matchedCustomer?.address ?? '',
      customerContact: contact,
      customerPhone: phone,
      customerEmail: matchedCustomer?.email ?? '',
      deliveryType: null,
      deliveryLocation: DEFAULT_BBGN_LOCATION,
      deliveryContact: '',
      hideUnitPrice: false,
      hideSpecs: false,
      bbgnBatchId: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      deliveryBatchNumber: nextBatchNumber,
      isDeliveryComplete: false,
      sourceQuoteKey,
      sourceQuoteNumber,
      ...(resolvedArchivedId ? { sourceArchivedId: resolvedArchivedId } : {}),
      ...(matchedArchived?.archived.rowNumber !== undefined
        ? { sourceRowNumber: matchedArchived.archived.rowNumber }
        : {}),
      ...(resolvedSheetUrl ? { sourceSheetUrl: resolvedSheetUrl } : {}),
      items: batchItems.length > 0 ? batchItems : createEmptyBbgnDraft(bbgnDefaults).items,
    });
    setPdfStatus(null);
    setBbgnStatus({
      kind: 'success',
      text: `Đã lập BBGN Đợt ${nextBatchNumber} "${nextCode}" từ báo giá cũ "${sourceQuoteNumber}"${stashed ? ' (đã cất đơn đang làm vào hàng chờ)' : ''}.`,
    });
  }

  const getNextQuoteSeq = useCallback(
    (isoDate: string, customerName: string, customerTaxCode = '') =>
      getDailyCompanyQuoteSequence(
        isoDate,
        customerName,
        customerTaxCode,
        mergedQuotationHistory,
        quotationQueue,
        mergedArchivedQuotesOnly
      ),
    [mergedQuotationHistory, quotationQueue, mergedArchivedQuotesOnly]
  );

  function handleNewQuoteNumber() {
    const prev = quoteDraft;
    const targetDate = prev.quoteDate || formatIsoToday();
    const targetYyMmDd = formatIsoToYyMmDd(targetDate);
    const displayedSeq = extractSequenceFromQuoteCode(prev.quoteNumber, targetYyMmDd) ?? 1;

    let nextQueue = quotationQueue;
    let stashedCurrent = false;
    let queueSavedOk = true;

    if (isDraftMeaningful(prev)) {
      const nowLabel = new Date().toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      const entry: QueuedQuotation = {
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        queuedAt: nowLabel,
        draft: JSON.parse(JSON.stringify(prev)) as QuotationDraft,
      };
      nextQueue = [entry, ...quotationQueue];
      setQuotationQueue(nextQueue);
      queueSavedOk = saveQuotationQueueToStorage(nextQueue);
      stashedCurrent = true;
    }

    const computedNext = getDailyCompanyQuoteSequence(
      targetDate,
      prev.customerName,
      prev.customerTaxCode,
      mergedQuotationHistory,
      nextQueue,
      mergedArchivedQuotes
    );
    const nextSeq = Math.max(displayedSeq + 1, computedNext);
    if (prev.customerName.trim()) {
      setCompanyQuoteNextSequence(targetDate, prev.customerName, nextSeq);
      void pushAppConfigToSheet();
    }

    const nextQuoteNumber = buildQuotationCode(
      prev.customerName,
      targetDate,
      nextSeq,
      prev.customerTaxCode,
      prev.customerPhone,
      findCustomerCompanyCode(prev.customerTaxCode, prev.customerId)
    );
    activeQuoteEditContextRef.current = null;
    setQuoteDraft({
      ...prev,
      quoteDate: targetDate,
      quoteNumber: nextQuoteNumber,
    });
    setPdfStatus(null);
    setQuotationHistoryStatus(
      !queueSavedOk
        ? { kind: 'warning', text: QUEUE_STORAGE_FULL_WARNING }
        : {
            kind: stashedCurrent ? 'success' : 'info',
            text: stashedCurrent
              ? `Đã đưa báo giá "${prev.quoteNumber || 'Chưa đặt số'}" vào hàng chờ và mở số báo giá mới "${nextQuoteNumber}".`
              : `Đã mở số báo giá mới "${nextQuoteNumber}".`,
          }
    );
  }

  function handleLoadHistoryQuote(group: GroupedQuotationHistory, mode: 'duplicate' | 'reopen') {
    const matchedCustomer = group.customerTaxCode
      ? customers.find((c) => isSameTaxCode(c.taxCode, group.customerTaxCode))
      : undefined;

    const todayIso = formatIsoToday();
    const historyIso = parseViDateToIso(group.quoteDate) ?? todayIso;
    const targetDate = mode === 'duplicate' ? todayIso : historyIso;
    const shouldQueueCurrent =
      isDraftMeaningful(quoteDraft) &&
      (mode === 'duplicate' ||
        !isSameDocumentCode(
          quoteDraft.quoteNumber,
          quoteDraft.quoteDate,
          group.quoteNumber,
          targetDate
        ));
    let activeQueueForSeq = quotationQueue;
    if (shouldQueueCurrent) {
      const nowLabel = new Date().toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      activeQueueForSeq = [
        {
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          queuedAt: nowLabel,
          draft: JSON.parse(JSON.stringify(quoteDraft)) as QuotationDraft,
        },
        ...quotationQueue,
      ];
      setQuotationQueue(activeQueueForSeq);
      saveQuotationQueueToStorage(activeQueueForSeq);
    }
    let quoteNumber: string;
    if (mode === 'duplicate') {
      const nextSeq = getDailyCompanyQuoteSequence(
        todayIso,
        group.customerName,
        group.customerTaxCode,
        mergedQuotationHistory,
        quotationQueue,
        mergedArchivedQuotes
      );
      quoteNumber = buildQuotationCode(
        group.customerName,
        todayIso,
        nextSeq,
        group.customerTaxCode,
        parseCustomerContactAndPhone(matchedCustomer?.phone).phone,
        matchedCustomer?.companyCode ?? ''
      );
      recordUsedCompanyQuoteSequence(todayIso, group.customerName, nextSeq);
      void pushAppConfigToSheet();
    } else {
      quoteNumber =
        group.quoteNumber ||
        buildQuotationCode(
          group.customerName,
          targetDate,
          1,
          group.customerTaxCode,
          parseCustomerContactAndPhone(matchedCustomer?.phone).phone,
          matchedCustomer?.companyCode ?? ''
        );
    }

    const baseTime = Date.now();
    const mappedItems: QuotationItem[] = group.items.map((rec, idx) => {
      const { vatRate, vatIncluded } = parseVatLabel(rec.vatLabel);
      const rawQty = String(rec.quantity ?? '').trim();
      const parsedQty = rawQty ? parseDecimalInput(rawQty) : 1;
      const quantity = Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : 1;
      const defaultDensity = getDefaultDensityForGrade(rec.materialGrade);
      return {
        id: `item-${baseTime}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: rec.itemName,
        unit: rec.unit,
        quantity,
        quantityInput: '',
        unitPrice: Number(rec.unitPrice) || 0,
        unitPriceInput: '',
        vatRate,
        vatIncluded,
        materialGrade: rec.materialGrade,
        materialShape: rec.materialShape,
        materialDims: rec.dimsMap ? { ...rec.dimsMap } : {},
        materialDensity: defaultDensity !== null ? String(defaultDensity) : '',
        supplierName: rec.supplierName ?? '',
        supplierPriceInput:
          rec.supplierUnitPrice && rec.supplierUnitPrice > 0
            ? String(rec.supplierUnitPrice).replace('.', ',')
            : '',
        supplierQty: rec.supplierQty ?? '',
        supplierWeight: rec.supplierWeight ?? '',
        supplierWeightManual: Boolean(rec.supplierWeight),
        supplierPriceMode: rec.supplierPriceMode ?? 'kg',
        supplierVatRate: vatRate,
        supplierVatIncluded: false,
        itemNote: '',
      };
    });

    const isDuplicate = mode === 'duplicate';
    // Always clear previous edit context so duplicating/reopening from history never overwrites an unrelated row
    activeQuoteEditContextRef.current = null;
    setQuoteDraft({
      documentTitle: isDuplicate ? quotationDefaults.documentTitle : 'BẢNG BÁO GIÁ',
      quoteNumber,
      quoteDate: targetDate,
      validDays: isDuplicate ? 3 : 0,
      vatRate: 10,
      highlightNotes: isDuplicate ? (quotationDefaults.highlightNotes ?? '') : '',
      notes: isDuplicate ? quotationDefaults.notes : '',
      customerId: matchedCustomer?.id ?? null,
      customerName: group.customerName || (isDuplicate ? (matchedCustomer?.companyName || '') : ''),
      customerTaxCode: group.customerTaxCode || (isDuplicate ? (matchedCustomer?.taxCode || '') : ''),
      customerAddress: isDuplicate ? (matchedCustomer?.address ?? '') : '',
      ...(() => {
        if (!isDuplicate) {
          return { customerContact: '', customerPhone: '' };
        }
        const parsed = parseCustomerContactAndPhone(matchedCustomer?.phone);
        return {
          customerContact: parsed.contact,
          customerPhone: parsed.phone,
        };
      })(),
      customerEmail: isDuplicate ? (matchedCustomer?.email ?? '') : '',
      deliveryTime: isDuplicate ? quotationDefaults.deliveryTime : '',
      deliveryLocation: isDuplicate ? quotationDefaults.deliveryLocation : '',
      origin: isDuplicate ? quotationDefaults.origin : '',
      paymentMethod: isDuplicate ? quotationDefaults.paymentMethod : '',
      paymentTerm: isDuplicate ? quotationDefaults.paymentTerm : '',
      showStamp: isDuplicate ? Boolean(seller.showStamp) : false,
      signerTitle: isDuplicate ? (seller.signerTitle || '') : '',
      signerName: isDuplicate ? (seller.signerName || '') : '',
      signerTopGap: seller.signerTopGap ?? 48,
      items:
        mappedItems.length > 0
          ? mappedItems
          : createEmptyQuotationDraft(quotationDefaults).items,
    });
    setPdfStatus(null);
    setQuotationHistoryStatus({
      kind: 'success',
      text:
        mode === 'duplicate'
          ? `Đã nhân bản báo giá cũ "${group.quoteNumber}" thành báo giá mới "${quoteNumber}"${shouldQueueCurrent ? ' (đã cất đơn đang làm vào hàng chờ)' : ''}.`
          : `Đã mở lại báo giá "${quoteNumber}"${shouldQueueCurrent ? ' (đã cất đơn đang làm vào hàng chờ)' : ''}.`,
    });
  }

  function handleLoadArchivedQuote(archived: ArchivedQuotation, mode: 'duplicate' | 'reopen') {
    if (!archived.draft) {
      setQuotationHistoryStatus({
        kind: 'error',
        text: 'Chưa tải được chi tiết báo giá này từ Google Sheet. Vui lòng thử lại.',
      });
      return;
    }
    const todayIso = formatIsoToday();
    const clonedDraft = JSON.parse(JSON.stringify(archived.draft)) as QuotationDraft;
    const shouldQueueCurrent =
      isDraftMeaningful(quoteDraft) &&
      (mode === 'duplicate' ||
        !isSameDocumentCode(
          quoteDraft.quoteNumber,
          quoteDraft.quoteDate,
          clonedDraft.quoteNumber || archived.quoteNumber,
          clonedDraft.quoteDate || archived.quoteDate
        ));
    if (shouldQueueCurrent) {
      const nowLabel = new Date().toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      const nextQueue: QueuedQuotation[] = [
        {
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          queuedAt: nowLabel,
          draft: JSON.parse(JSON.stringify(quoteDraft)) as QuotationDraft,
        },
        ...quotationQueue,
      ];
      setQuotationQueue(nextQueue);
      saveQuotationQueueToStorage(nextQueue);
    }
    if (mode === 'duplicate') {
      const nextSeq = getDailyCompanyQuoteSequence(
        todayIso,
        clonedDraft.customerName,
        clonedDraft.customerTaxCode,
        mergedQuotationHistory,
        quotationQueue,
        mergedArchivedQuotes
      );
      const quoteNumber = buildQuotationCode(
        clonedDraft.customerName,
        todayIso,
        nextSeq,
        clonedDraft.customerTaxCode,
        clonedDraft.customerPhone,
        findCustomerCompanyCode(clonedDraft.customerTaxCode, clonedDraft.customerId)
      );
      recordUsedCompanyQuoteSequence(todayIso, clonedDraft.customerName, nextSeq);
      void pushAppConfigToSheet();
      clonedDraft.quoteDate = todayIso;
      clonedDraft.quoteNumber = quoteNumber;
      clonedDraft.items = clonedDraft.items.map((it, idx) => ({
        ...it,
        id: `item-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      }));
    }
    if (mode === 'duplicate') {
      activeQuoteEditContextRef.current = null;
    } else {
      const isLookupSource =
        archived.id.startsWith('lookup-') ||
        Boolean(
          archived.sourceSheetUrl &&
            historyLookupSheetUrl.trim() &&
            archived.sourceSheetUrl.trim() === historyLookupSheetUrl.trim() &&
            archived.sourceSheetUrl.trim() !== historyStoreSheetUrl.trim()
        );
      const resolvedSourceUrl = (
        archived.sourceSheetUrl ||
        (isLookupSource ? historyLookupSheetUrl.trim() : historyStoreSheetUrl.trim())
      ).trim();
      activeQuoteEditContextRef.current = {
        id: buildArchivedQuoteId(clonedDraft),
        ...(archived.updatedAt ? { updatedAt: archived.updatedAt } : {}),
        ...(resolvedSourceUrl ? { sourceSheetUrl: resolvedSourceUrl } : {}),
        ...(isLookupSource ? { isSecondary: true } : {}),
      };
    }
    setQuoteDraft(clonedDraft);
    setPdfStatus(null);
    setQuotationHistoryStatus({
      kind: 'success',
      text:
        mode === 'duplicate'
          ? `Đã nhân bản đầy đủ báo giá "${archived.quoteNumber}" thành "${clonedDraft.quoteNumber}"${shouldQueueCurrent ? ' (đã cất đơn đang làm vào hàng chờ)' : ''}.`
          : `Đã mở lại đầy đủ báo giá "${clonedDraft.quoteNumber}"${shouldQueueCurrent ? ' (đã cất đơn đang làm vào hàng chờ)' : ''}.`,
    });
  }

  function handleQueueCurrentQuote() {
    if (!isDraftMeaningful(quoteDraft)) {
      setQuotationHistoryStatus({
        kind: 'info',
        text: 'Báo giá hiện tại chưa có thông tin khách hàng (đang là mã KHACHHANG-...) nên không được đưa vào hàng chờ.',
      });
      return;
    }

    const nowLabel = new Date().toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

    const entry: QueuedQuotation = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      queuedAt: nowLabel,
      draft: JSON.parse(JSON.stringify(quoteDraft)) as QuotationDraft,
    };

    const nextQueue = [entry, ...quotationQueue];
    setQuotationQueue(nextQueue);
    const queueSavedOk = saveQuotationQueueToStorage(nextQueue);

    if (quoteDraft.customerName.trim()) {
      const usedYyMmDd = formatIsoToYyMmDd(quoteDraft.quoteDate || formatIsoToday());
      const usedSeq = extractSequenceFromQuoteCode(quoteDraft.quoteNumber, usedYyMmDd) ?? 1;
      recordUsedCompanyQuoteSequence(
        quoteDraft.quoteDate || formatIsoToday(),
        quoteDraft.customerName,
        usedSeq
      );
      void pushAppConfigToSheet();
    }
    activeQuoteEditContextRef.current = null;
    setQuoteDraft(createEmptyQuotationDraft(quotationDefaults));
    setPdfStatus(null);
    setQuotationHistoryStatus(
      !queueSavedOk
        ? { kind: 'warning', text: QUEUE_STORAGE_FULL_WARNING }
        : {
            kind: 'success',
            text: `Đã đưa báo giá "${entry.draft.quoteNumber || 'Chưa đặt số'}" vào hàng chờ và mở một báo giá trống mới.`,
          }
    );
  }

  function handleResumeQueuedQuote(queueId: string) {
    const target = quotationQueue.find((q) => q.id === queueId);
    if (!target) return;

    const remaining = quotationQueue.filter((q) => q.id !== queueId);
    let nextQueue = remaining;
    let stashedCurrent = false;

    const isSame = isSameDocumentCode(
      quoteDraft.quoteNumber,
      quoteDraft.quoteDate,
      target.draft.quoteNumber,
      target.draft.quoteDate
    );
    if (isDraftMeaningful(quoteDraft) && !isSame) {
      const nowLabel = new Date().toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      const currentEntry: QueuedQuotation = {
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        queuedAt: nowLabel,
        draft: JSON.parse(JSON.stringify(quoteDraft)) as QuotationDraft,
      };
      nextQueue = [currentEntry, ...remaining];
      stashedCurrent = true;
    }

    setQuotationQueue(nextQueue);
    const queueSavedOk = saveQuotationQueueToStorage(nextQueue);
    setQuoteDraft(JSON.parse(JSON.stringify(target.draft)) as QuotationDraft);
    setPdfStatus(null);
    setQuotationHistoryStatus(
      !queueSavedOk
        ? { kind: 'warning', text: QUEUE_STORAGE_FULL_WARNING }
        : {
            kind: 'info',
            text: stashedCurrent
              ? `Đã mở lại báo giá "${target.draft.quoteNumber}" và tạm cất báo giá đang làm dở vào hàng chờ.`
              : `Đã mở lại báo giá "${target.draft.quoteNumber}" từ hàng chờ.`,
          }
    );
  }

  function handleDeleteQueuedQuote(queueId: string) {
    const nextQueue = quotationQueue.filter((q) => q.id !== queueId);
    setQuotationQueue(nextQueue);
    if (!saveQuotationQueueToStorage(nextQueue)) {
      setQuotationHistoryStatus({ kind: 'warning', text: QUEUE_STORAGE_FULL_WARNING });
    }
  }

  async function handleCheckQueuedQuoteSaveStatus(
    entry: QueuedQuotation
  ): Promise<QueuedQuoteSaveStatus> {
    const targetDraft = entry.draft;
    const parts = targetDraft.quoteDate.split('-');
    const quoteDateVi =
      parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : targetDraft.quoteDate;

    const validItems = getValidDraftItems(targetDraft);
    if (validItems.length === 0 && !isDraftMeaningful(targetDraft)) {
      return 'saved';
    }

    const hasStructuredLink = Boolean(quotationSheetUrl.trim());
    const hasStructuredLookupLink = Boolean(quotationLookupSheetUrl.trim());
    const shouldTrackStructuredRows = hasStructuredLink || hasStructuredLookupLink;

    const targetId = buildArchivedQuoteId(targetDraft);
    const quoteKey = normQuoteIdentityKey(quoteDateVi, targetDraft.quoteNumber);
    const incomingRows = buildHistoryRowsForDraft(targetDraft, validItems, quoteDateVi);
    const matchingHistoryRows = quoteKey
      ? mergedQuotationHistory.filter(
          (r) => normQuoteIdentityKey(r.quoteDate, r.quoteNumber) === quoteKey
        )
      : [];

    const existingArchiveMeta =
      archivedQuotesRef.current.find((a) => a.id === targetId) ??
      historyLookupQuotesRef.current.find((a) => a.id === targetId) ??
      mergedArchivedQuotes.find(
        (a) =>
          a.id === targetId ||
          (a.id.startsWith('lookup-') ? a.id.slice('lookup-'.length) : a.id) === targetId
      );
    let existingArchiveDraft: QuotationDraft | undefined = existingArchiveMeta?.draft;

    if (existingArchiveMeta && !existingArchiveDraft) {
      try {
        const lookupMeta =
          existingArchiveMeta.id.startsWith('lookup-') ||
          historyLookupQuotesRef.current.some((a) => a.id === existingArchiveMeta.id)
            ? {
                ...existingArchiveMeta,
                id: existingArchiveMeta.id.startsWith('lookup-')
                  ? existingArchiveMeta.id
                  : `lookup-${existingArchiveMeta.id}`,
              }
            : existingArchiveMeta;
        const loaded = await ensureArchivedQuoteLoaded(lookupMeta);
        existingArchiveDraft = loaded?.draft;
      } catch {
        // Ignore network error during check; fall back to metadata/history comparison
      }
    }

    // Align unset signature/stamp fields with seller defaults (same as saveQuotationDraft)
    // and use canonical, key-order-independent comparison so already-saved quotes never trigger a false prompt.
    const targetForCompare: QuotationDraft = {
      ...targetDraft,
      showStamp:
        targetDraft.showStamp !== undefined ? targetDraft.showStamp : Boolean(seller.showStamp),
      signerTitle:
        targetDraft.signerTitle !== undefined
          ? targetDraft.signerTitle
          : (seller.signerTitle || ''),
      signerName:
        targetDraft.signerName !== undefined
          ? targetDraft.signerName
          : (seller.signerName || ''),
      signerTopGap:
        targetDraft.signerTopGap !== undefined
          ? targetDraft.signerTopGap
          : (seller.signerTopGap ?? 48),
    };
    const archiveMatches = Boolean(
      existingArchiveDraft &&
        areQuotesEquivalent(targetForCompare, existingArchiveDraft, hasStructuredLink)
    );
    const rowsMatch =
      incomingRows.length > 0 && doHistoryRowsMatchExact(incomingRows, matchingHistoryRows);

    if (existingArchiveMeta && existingArchiveDraft) {
      // If the full archived quote matches the queued draft identically, treat as saved immediately!
      if (archiveMatches) {
        return 'saved';
      }
      return 'modified';
    }

    if (shouldTrackStructuredRows && matchingHistoryRows.length > 0) {
      return rowsMatch ? 'saved' : 'modified';
    }

    if (existingArchiveMeta) {
      return rowsMatch ? 'saved' : 'modified';
    }
    if (matchingHistoryRows.length > 0) {
      return rowsMatch ? 'saved' : 'modified';
    }
    return 'unsaved';
  }

  async function saveQuotationDraft(
    targetDraft: QuotationDraft,
    saveOptions?: { confirmedOverwrite?: boolean; allowOverwriteNewer?: boolean }
  ): Promise<{
    modalShouldClose: boolean;
    saved: boolean;
    unchanged?: boolean;
    error?: string;
  }> {
    if (missingLinksMessage) {
      setQuotationHistoryStatus({ kind: 'error', text: missingLinksMessage });
      return { modalShouldClose: false, saved: false, error: missingLinksMessage };
    }
    const parts = targetDraft.quoteDate.split('-');
    const quoteDateVi =
      parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : targetDraft.quoteDate;

    const validItems = getValidDraftItems(targetDraft);

    if (validItems.length === 0) {
      const msg =
        'Chưa có hạng mục nào để lưu. Vui lòng nhập tên hạng mục hoặc chọn Mác vật liệu / Dạng vật liệu trước.';
      setQuotationHistoryStatus({ kind: 'error', text: msg });
      return { modalShouldClose: false, saved: false, error: msg };
    }

    if (accessToken && quotationSheetUrl) {
      const missingShape = validItems.some((item) => !(item.materialShape ?? '').trim());
      if (missingShape) {
        const msg = 'Vui lòng chọn "Dạng vật liệu" cho từng hạng mục trước khi lưu vào Google Sheet.';
        setQuotationHistoryStatus({ kind: 'error', text: msg });
        return { modalShouldClose: false, saved: false, error: msg };
      }
    }

    const rows = buildHistoryRowsForDraft(targetDraft, validItems, quoteDateVi);

    const hasStructuredLink = Boolean(quotationSheetUrl.trim());
    const hasStructuredLookupLink = Boolean(quotationLookupSheetUrl.trim());
    const hasHistoryStoreLink = Boolean(historyStoreSheetUrl.trim());
    const hasHistoryLookupLink = Boolean(historyLookupSheetUrl.trim());
    const standaloneId = (targetDraft.linkedStandaloneBbgnId || '').trim();
    const standaloneSheetUrl = (targetDraft.linkedStandaloneBbgnSheetUrl || '').trim();
    const incomingQuoteId = buildArchivedQuoteId(targetDraft);
    const editCtx = activeQuoteEditContextRef.current;
    const isLinkingToSecondary = Boolean(
      standaloneId &&
        standaloneSheetUrl &&
        historyLookupSheetUrl.trim() &&
        standaloneSheetUrl === historyLookupSheetUrl.trim()
    );
    const isEditingSecondaryQuote = Boolean(
      !standaloneId &&
        editCtx?.id === incomingQuoteId &&
        editCtx.isSecondary &&
        editCtx.sourceSheetUrl?.trim()
    );
    const writeToSecondary = isLinkingToSecondary || isEditingSecondaryQuote;
    const canSaveStructured = Boolean(accessToken && hasStructuredLink && !isEditingSecondaryQuote);
    const archiveSheetUrlToUse = isLinkingToSecondary
      ? standaloneSheetUrl
      : isEditingSecondaryQuote
        ? editCtx!.sourceSheetUrl!.trim()
        : standaloneSheetUrl || historyStoreSheetUrl.trim();
    const canSaveArchive = Boolean(accessToken && archiveSheetUrlToUse);

    // Warn before silently overwriting an existing quote with the same quoteNumber + quoteDate
    // when creating/editing a different draft session.
    const hasExistingSameId =
      archivedQuotesRef.current.some((a) => a.recordType !== 'bbgn' && a.id === incomingQuoteId) ||
      historyLookupQuotes.some(
        (a) =>
          a.recordType !== 'bbgn' &&
          (a.id === incomingQuoteId || a.id === `lookup-${incomingQuoteId}`)
      );
    if (
      targetDraft === quoteDraft &&
      !standaloneId &&
      !saveOptions?.confirmedOverwrite &&
      hasExistingSameId &&
      activeQuoteEditContextRef.current?.id !== incomingQuoteId
    ) {
      const targetDate = targetDraft.quoteDate || formatIsoToday();
      const targetYyMmDd = formatIsoToYyMmDd(targetDate);
      const currentSeq = extractSequenceFromQuoteCode(targetDraft.quoteNumber, targetYyMmDd) ?? 1;
      const computedNext = getDailyCompanyQuoteSequence(
        targetDate,
        targetDraft.customerName,
        targetDraft.customerTaxCode,
        mergedQuotationHistory,
        quotationQueue,
        mergedArchivedQuotes
      );
      const nextSeq = Math.max(currentSeq + 1, computedNext);
      const nextQuoteNumber = buildQuotationCode(
        targetDraft.customerName,
        targetDate,
        nextSeq,
        targetDraft.customerTaxCode,
        targetDraft.customerPhone
      );
      setDuplicateQuoteConfirm({
        draft: targetDraft,
        existingQuoteNumber: targetDraft.quoteNumber.trim() || 'Chưa đặt số',
        quoteDateVi,
        nextQuoteNumber,
      });
      return { modalShouldClose: false, saved: false };
    }

    // Keep a full-fidelity archived copy ready for localStorage & cloud archive;
    // when the structured sheet link is disconnected, wipe Mác/Dạng/NCC fields in the saved copy.
    let draftGrandTotal = 0;
    for (const item of targetDraft.items) {
      draftGrandTotal += computeLineAmounts(item, targetDraft.vatRate).lineTotal;
    }
    const stampedSignatureFields = {
      showStamp:
        targetDraft.showStamp !== undefined ? targetDraft.showStamp : Boolean(seller.showStamp),
      signerTitle:
        targetDraft.signerTitle !== undefined
          ? targetDraft.signerTitle
          : (seller.signerTitle || ''),
      signerName:
        targetDraft.signerName !== undefined
          ? targetDraft.signerName
          : (seller.signerName || ''),
      signerTopGap:
        targetDraft.signerTopGap !== undefined
          ? targetDraft.signerTopGap
          : (seller.signerTopGap ?? 48),
    };
    const baseArchivedDraft: QuotationDraft = {
      ...buildDraftForArchive(targetDraft, hasStructuredLink),
      ...stampedSignatureFields,
    };
    // Strip temporary standalone-BBGN link helper fields before persisting the quote record
    const {
      linkedStandaloneBbgnId: _dropBbgnId,
      linkedStandaloneBbgnSheetUrl: _dropBbgnUrl,
      ...archivedDraft
    } = baseArchivedDraft;

    const archivedRecord: ArchivedQuotation = {
      id: buildArchivedQuoteId(targetDraft),
      ...(archiveSheetUrlToUse ? { sourceSheetUrl: archiveSheetUrlToUse } : {}),
      updatedAt: new Date().toISOString(),
      quoteNumber: targetDraft.quoteNumber.trim(),
      quoteDate: targetDraft.quoteDate.trim(),
      customerName: targetDraft.customerName.trim(),
      customerTaxCode: targetDraft.customerTaxCode.trim(),
      itemCount: targetDraft.items.length,
      totalAmount: Math.round(draftGrandTotal),
      draft: archivedDraft,
    };

    const removeOldStandaloneFromLocalBbgns = (oldStandaloneId: string) => {
      if (!oldStandaloneId) return;
      const nextBbgns = savedBbgns.filter((r) => {
        const rid = r.id.startsWith('lookup-') ? r.id.slice('lookup-'.length) : r.id;
        const rSrc = (r.sourceArchivedId || '').startsWith('lookup-')
          ? (r.sourceArchivedId || '').slice('lookup-'.length)
          : (r.sourceArchivedId || '');
        return rid !== oldStandaloneId && rSrc !== oldStandaloneId;
      });
      if (nextBbgns.length !== savedBbgns.length) {
        setSavedBbgns(nextBbgns);
        saveArchivedBbgnsToStorage(nextBbgns, MAX_LOCAL_ARCHIVED_BBGNS);
      }
    };

    const attachLocalStandaloneBbgn = (baseRec: ArchivedQuotation): ArchivedQuotation => {
      if (!standaloneId) return baseRec;
      const oldPrimary = archivedQuotesRef.current.find((a) => a.id === standaloneId);
      const oldLocal = savedBbgns.find(
        (r) => r.id === standaloneId || r.sourceArchivedId === standaloneId
      );
      const rawDrafts: BbgnDraft[] =
        oldPrimary?.bbgnDrafts && oldPrimary.bbgnDrafts.length > 0
          ? oldPrimary.bbgnDrafts
          : oldPrimary?.bbgnDraft
            ? [oldPrimary.bbgnDraft]
            : oldLocal?.draft
              ? [oldLocal.draft]
              : [];
      if (rawDrafts.length === 0) return baseRec;
      const quoteKeyForLink = `${baseRec.quoteDate}||${baseRec.quoteNumber.trim().toLocaleUpperCase('vi')}`;
      const linkedDrafts = rawDrafts.map((b, idx) => ({
        ...b,
        bbgnBatchId: b.bbgnBatchId || `batch-${Date.now()}-${idx + 1}`,
        deliveryBatchNumber: b.deliveryBatchNumber ?? idx + 1,
        sourceArchivedId: baseRec.id,
        sourceQuoteKey: quoteKeyForLink,
        sourceQuoteNumber: baseRec.quoteNumber.trim(),
      }));
      const latest = linkedDrafts[linkedDrafts.length - 1]!;
      const totalAmt = latest.items.reduce(
        (sum, it) => sum + computeLineAmounts(it, latest.vatRate).lineTotal,
        0
      );
      return {
        ...baseRec,
        recordType: 'quote',
        hasBbgn: true,
        bbgnNumber: latest.bbgnNumber,
        bbgnDate: latest.bbgnDate,
        bbgnHideUnitPrice: latest.hideUnitPrice,
        bbgnItemCount: latest.items.length,
        bbgnTotalAmount: Math.round(totalAmt),
        bbgnUpdatedAt: baseRec.updatedAt,
        bbgnCount: linkedDrafts.length,
        bbgnCompleted: Boolean(oldPrimary?.bbgnCompleted ?? oldLocal?.isDeliveryComplete ?? false),
        bbgnDraft: latest,
        bbgnDrafts: linkedDrafts,
      };
    };

    const persistLocalArchive = (recordToSave: ArchivedQuotation = archivedRecord): boolean => {
      if (writeToSecondary) {
        const lookupList = historyLookupQuotesRef.current;
        const nextLookup = [
          recordToSave,
          ...lookupList.filter((a) => a.id !== recordToSave.id && (!standaloneId || a.id !== standaloneId)),
        ].sort((a, b) => {
          const cmpDate = (b.quoteDate || '').localeCompare(a.quoteDate || '');
          if (cmpDate !== 0) return cmpDate;
          return (b.updatedAt || '').localeCompare(a.updatedAt || '');
        });
        const cappedLookup = applyDraftLru(
          nextLookup,
          lookupDraftLruRef,
          recordToSave.id,
          MAX_CACHED_LOOKUP_DRAFTS
        );
        historyLookupQuotesRef.current = cappedLookup;
        setHistoryLookupQuotes(cappedLookup);
        removeOldStandaloneFromLocalBbgns(standaloneId);
        return true;
      }
      const currentList = archivedQuotesRef.current;
      const merged = [
        recordToSave,
        ...currentList.filter((a) => a.id !== recordToSave.id && (!standaloneId || a.id !== standaloneId)),
      ].sort(
        (a, b) => {
          const cmpDate = (b.quoteDate || '').localeCompare(a.quoteDate || '');
          if (cmpDate !== 0) return cmpDate;
          return (b.updatedAt || '').localeCompare(a.updatedAt || '');
        }
      );
      const localDraftLimit = canSaveArchive
        ? MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET
        : MAX_LOCAL_ARCHIVED_QUOTES;
      const nextArchivedLocal = canSaveArchive
        ? applyDraftLru(merged, primaryDraftLruRef, recordToSave.id, localDraftLimit)
        : merged.slice(0, localDraftLimit);
      archivedQuotesRef.current = nextArchivedLocal;
      setArchivedQuotes(nextArchivedLocal);
      if (standaloneId) {
        removeOldStandaloneFromLocalBbgns(standaloneId);
      }
      return saveArchivedQuotesToStorage(nextArchivedLocal, localDraftLimit);
    };

    if (!canSaveStructured && !canSaveArchive) {
      const existingArchive = archivedQuotesRef.current.find((a) => a.id === archivedRecord.id);
      const archiveSame =
        Boolean(existingArchive?.draft) &&
        JSON.stringify(stripUiOnlyDraftFields(existingArchive!.draft!)) ===
          JSON.stringify(stripUiOnlyDraftFields(archivedRecord.draft!));

      const shouldTrackLocalRows = hasStructuredLink || hasStructuredLookupLink;
      if (!shouldTrackLocalRows) {
        if (archiveSame) {
          setQuotationHistoryStatus({
            kind: 'warning',
            text: `Không có thay đổi nào để lưu — báo giá "${targetDraft.quoteNumber || 'Chưa đặt số'}" ngày ${quoteDateVi} trùng khớp hoàn toàn với dữ liệu đã lưu trên trình duyệt.`,
          });
          return { modalShouldClose: false, saved: false, unchanged: true };
        }
        const localRecordToSave = attachLocalStandaloneBbgn(archivedRecord);
        const savedLocalOk = persistLocalArchive(localRecordToSave);
        if (standaloneId && targetDraft === quoteDraft) {
          setQuoteDraft((prev) => {
            const { linkedStandaloneBbgnId: _a, linkedStandaloneBbgnSheetUrl: _b, ...rest } = prev;
            return rest;
          });
        }
        if (targetDraft.customerName.trim()) {
          const usedYyMmDd = formatIsoToYyMmDd(targetDraft.quoteDate || formatIsoToday());
          const usedSeq = extractSequenceFromQuoteCode(targetDraft.quoteNumber, usedYyMmDd) ?? 1;
          recordUsedCompanyQuoteSequence(
            targetDraft.quoteDate || formatIsoToday(),
            targetDraft.customerName,
            usedSeq
          );
        }
        const totalLocal = Math.min(
          archivedQuotesRef.current.length,
          MAX_LOCAL_ARCHIVED_QUOTES
        );
        if (!savedLocalOk) {
          const msg =
            'Không lưu được vào bộ nhớ trình duyệt (localStorage có thể đã đầy). Hãy kết nối Google Sheet hoặc giảm dung lượng ảnh logo / đơn cũ.';
          setQuotationHistoryStatus({ kind: 'warning', text: msg });
          return { modalShouldClose: false, saved: false, error: msg };
        }
        if (targetDraft === quoteDraft) {
          setQuoteDraft((prev) =>
            prev.quoteNumber === targetDraft.quoteNumber && prev.quoteDate === targetDraft.quoteDate
              ? {
                  ...prev,
                  ...stampedSignatureFields,
                }
              : prev
          );
          activeQuoteEditContextRef.current = {
            id: localRecordToSave.id,
            updatedAt: localRecordToSave.updatedAt,
          };
        }
        setQuotationHistoryStatus({
          kind: 'success',
          text: `Đã lưu đơn báo giá "${targetDraft.quoteNumber || 'Chưa đặt số'}" trên trình duyệt (${totalLocal}/${MAX_LOCAL_ARCHIVED_QUOTES} đơn gần nhất).`,
        });
        return { modalShouldClose: false, saved: true };
      }

      const existingSigs = new Set(quotationHistory.map((r) => buildHistoryRowSignature(r)));
      const allExactMatch = rows.every((r) => existingSigs.has(buildHistoryRowSignature(r)));

      if (allExactMatch && archiveSame) {
        setQuotationHistoryStatus({
          kind: 'warning',
          text: `Không có thay đổi nào để lưu — báo giá "${targetDraft.quoteNumber || 'Chưa đặt số'}" ngày ${quoteDateVi} trùng khớp hoàn toàn với dữ liệu đã lưu.`,
        });
        return { modalShouldClose: false, saved: false, unchanged: true };
      }

      persistLocalArchive();
      const nextLocal = [...quotationHistory];
      const consumedLocal = new Set<number>();
      let localAdded = 0;
      let localUpdated = 0;
      const now = Date.now();
      for (let i = 0; i < rows.length; i++) {
        const incoming = rows[i]!;
        const key = normQuoteIdentityKey(incoming.quoteDate, incoming.quoteNumber);
        const exactIdx = nextLocal.findIndex(
          (r, idx) =>
            !consumedLocal.has(idx) &&
            buildHistoryRowSignature(r) === buildHistoryRowSignature(incoming)
        );
        if (exactIdx >= 0) {
          consumedLocal.add(exactIdx);
          continue;
        }
        const sameQuoteIdx = key
          ? nextLocal.findIndex(
              (r, idx) =>
                !consumedLocal.has(idx) &&
                normQuoteIdentityKey(r.quoteDate, r.quoteNumber) === key
            )
          : -1;
        if (sameQuoteIdx >= 0) {
          const prevLocal = nextLocal[sameQuoteIdx]!;
          nextLocal[sameQuoteIdx] = {
            ...incoming,
            id: prevLocal.id,
            rowNumber: prevLocal.rowNumber,
          };
          consumedLocal.add(sameQuoteIdx);
          localUpdated += 1;
        } else {
          nextLocal.push({
            ...incoming,
            id: `qhl-${now}-${i}`,
            rowNumber: nextLocal.length + 1,
          });
          consumedLocal.add(nextLocal.length - 1);
          localAdded += 1;
        }
      }
      setQuotationHistory(nextLocal);
      if (targetDraft.customerName.trim()) {
        const usedYyMmDd = formatIsoToYyMmDd(targetDraft.quoteDate || formatIsoToday());
        const usedSeq = extractSequenceFromQuoteCode(targetDraft.quoteNumber, usedYyMmDd) ?? 1;
        recordUsedCompanyQuoteSequence(
          targetDraft.quoteDate || formatIsoToday(),
          targetDraft.customerName,
          usedSeq
        );
      }
      setQuotationHistoryStatus({
        kind: 'info',
        text: `Đã lưu tạm trong phiên làm việc hiện tại (${localAdded} thêm mới, ${localUpdated} cập nhật). Hãy đăng nhập Google và kết nối Google Sheet để đồng bộ.`,
      });
      return { modalShouldClose: false, saved: true };
    }

    setIsSavingQuotationHistory(true);
    setQuotationHistoryStatus(null);
    const messages: string[] = [];
    const errors: string[] = [];
    let authFailed = false;
    let structuredChanged = false;
    let archiveChanged = false;

    try {
      if (canSaveStructured && accessToken) {
        try {
          const appended = await appendQuotationHistoryToSheet({
            spreadsheetUrlOrId: quotationSheetUrl,
            accessToken,
            ...(quotationSheetTab ? { preferredSheetTitle: quotationSheetTab } : {}),
            rows,
          });
          if (appended.addedCount > 0 || appended.updatedCount > 0) {
            structuredChanged = true;
            const refreshed = await fetchQuotationHistoryFromSheet(
              quotationSheetUrl,
              accessToken,
              appended.metadata.sheetTitle,
              { singleTabOnly: true }
            );
            setQuotationSheetMeta(refreshed.metadata);
            setQuotationSheetTab(refreshed.metadata.sheetTitle);
            saveQuotationSheetTab(refreshed.metadata.sheetTitle);
            setQuotationHistory(refreshed.records);
            if (targetDraft.customerName.trim()) {
              const usedYyMmDd = formatIsoToYyMmDd(targetDraft.quoteDate || formatIsoToday());
              const usedSeq =
                extractSequenceFromQuoteCode(targetDraft.quoteNumber, usedYyMmDd) ?? 1;
              recordUsedCompanyQuoteSequence(
                targetDraft.quoteDate || formatIsoToday(),
                targetDraft.customerName,
                usedSeq
              );
            }
            void pushAppConfigToSheet();

            const parts: string[] = [];
            if (appended.addedCount > 0) {
              parts.push(`thêm mới ${appended.addedCount} hạng mục`);
            }
            if (appended.updatedCount > 0) {
              parts.push(`cập nhật tại chỗ ${appended.updatedCount} hạng mục`);
            }
            if (appended.unchangedCount > 0) {
              parts.push(`giữ nguyên ${appended.unchangedCount} hạng mục không đổi`);
            }
            const summaryText = appended.tabSummaries
              .filter((s) => s.added > 0 || s.updated > 0)
              .map((s) => {
                const detail = [
                  s.added > 0 ? `+${s.added}` : '',
                  s.updated > 0 ? `sửa ${s.updated}` : '',
                ]
                  .filter(Boolean)
                  .join(', ');
                return `${s.title} (${detail})`;
              })
              .join(', ');
            messages.push(
              `Đã ${parts.join(', ')} vào các sheet${summaryText ? `: ${summaryText}` : ''}`
            );
          }
        } catch (err) {
          if (err instanceof SheetsAuthError) authFailed = true;
          errors.push(
            err instanceof Error ? err.message : 'Không lưu được vào Sheet Thông tin báo giá.'
          );
        }
      }

      let savedArchivedRecord: ArchivedQuotation = archivedRecord;
      if (canSaveArchive && accessToken && !authFailed) {
        try {
          const expectedUpdatedAt =
            activeQuoteEditContextRef.current?.id === archivedRecord.id
              ? activeQuoteEditContextRef.current.updatedAt
              : undefined;
          const res = await upsertArchivedQuoteToSheet(
            archiveSheetUrlToUse,
            accessToken,
            archivedRecord,
            {
              ...(standaloneId ? { replaceStandaloneRowId: standaloneId } : {}),
              ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
              ...(saveOptions?.allowOverwriteNewer ? { allowOverwriteNewer: true } : {}),
              ...(activeQuoteEditContextRef.current?.id !== archivedRecord.id &&
              !saveOptions?.confirmedOverwrite &&
              !saveOptions?.allowOverwriteNewer
                ? { rejectIfRowExists: true }
                : {}),
              storeSheetTitle: writeToSecondary
                ? historyLookupTab.trim() || historyStoreTab
                : historyStoreTab,
            }
          );
          const linkedDrafts = res.linkedBbgnDrafts;
          const latestLinked =
            linkedDrafts && linkedDrafts.length > 0
              ? linkedDrafts[linkedDrafts.length - 1]
              : undefined;
          savedArchivedRecord = {
            ...archivedRecord,
            recordType: 'quote',
            rowNumber: res.rowNumber,
            sourceSheetUrl: archiveSheetUrlToUse,
            ...(latestLinked
              ? {
                  hasBbgn: true,
                  bbgnNumber: latestLinked.bbgnNumber,
                  bbgnDate: latestLinked.bbgnDate,
                  bbgnHideUnitPrice: latestLinked.hideUnitPrice,
                  bbgnItemCount: latestLinked.items.length,
                  bbgnTotalAmount: Math.round(
                    latestLinked.items.reduce(
                      (sum, it) => sum + computeLineAmounts(it, latestLinked.vatRate).lineTotal,
                      0
                    )
                  ),
                  bbgnUpdatedAt: archivedRecord.updatedAt,
                  bbgnCount: linkedDrafts!.length,
                  bbgnCompleted: Boolean(res.linkedBbgnCompleted),
                  bbgnDraft: latestLinked,
                  bbgnDrafts: linkedDrafts!,
                }
              : {}),
          };
          if (!writeToSecondary) {
            setHistoryStoreMeta(res.metadata);
          } else {
            setHistoryLookupMeta(res.metadata);
          }
          if (standaloneId && (res.mode === 'updated' || res.mode === 'created')) {
            archiveChanged = true;
            if (targetDraft === quoteDraft) {
              setQuoteDraft((prev) => {
                const {
                  linkedStandaloneBbgnId: _a,
                  linkedStandaloneBbgnSheetUrl: _b,
                  ...rest
                } = prev;
                return rest;
              });
            }
            messages.push(
              isLinkingToSecondary
                ? 'Đã cập nhật & liên kết Báo giá vào đúng dòng BBGN trên link phụ'
                : 'Đã cập nhật & liên kết Báo giá vào đúng dòng BBGN trên Google Sheet'
            );
          } else if (res.mode === 'created') {
            archiveChanged = true;
            if (isEditingSecondaryQuote) {
              messages.push('Đã lưu bản đầy đủ vào link phụ');
            } else if (!hasStructuredLink && !hasStructuredLookupLink) {
              const totalLocal = Math.min(
                archivedQuotesRef.current.filter((a) => a.id !== archivedRecord.id).length + 1,
                MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET
              );
              messages.push(
                `Đã lưu đơn báo giá vào Sheet Lưu và Tra cứu Đơn hàng (trình duyệt giữ đệm ${totalLocal}/${MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET} đơn đầy đủ gần nhất)`
              );
            } else {
              messages.push('Đã lưu bản đầy đủ vào Sheet Lịch sử Báo giá');
            }
          } else if (res.mode === 'updated') {
            archiveChanged = true;
            if (isEditingSecondaryQuote) {
              messages.push('Đã cập nhật đè báo giá trực tiếp trên link phụ');
            } else if (!hasStructuredLink && !hasStructuredLookupLink) {
              const totalLocal = Math.min(
                archivedQuotesRef.current.filter((a) => a.id !== archivedRecord.id).length + 1,
                MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET
              );
              messages.push(
                `Đã cập nhật đơn báo giá trong Sheet Lưu và Tra cứu Đơn hàng (trình duyệt giữ đệm ${totalLocal}/${MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET} đơn đầy đủ gần nhất)`
              );
            } else {
              messages.push('Đã cập nhật bản đầy đủ trong Sheet Lịch sử Báo giá');
            }
          }
          if (res.mode === 'created' || res.mode === 'updated') {
            notifyRemoteSync('orders');
          }
        } catch (err) {
          if (err instanceof SheetConflictError) {
            setSheetConflictConfirm({
              tab: 'quotation',
              draft: targetDraft,
              message: err.message,
              onReloadLatest: () => {
                void (async () => {
                  if (!accessToken || !archiveSheetUrlToUse) return;
                  try {
                    const fresh = await fetchArchivedQuoteDraftFromSheet(
                      archiveSheetUrlToUse,
                      accessToken,
                      { id: archivedRecord.id },
                      writeToSecondary
                        ? historyLookupTab.trim() || historyStoreTab
                        : historyStoreTab
                    );
                    if (fresh.draft) {
                      setQuoteDraft(fresh.draft);
                      activeQuoteEditContextRef.current = {
                        id: archivedRecord.id,
                        ...(fresh.updatedAt ? { updatedAt: fresh.updatedAt } : {}),
                        sourceSheetUrl: archiveSheetUrlToUse,
                        ...(writeToSecondary ? { isSecondary: true } : {}),
                      };
                      setQuotationHistoryStatus({
                        kind: 'info',
                        text: 'Đã tải lại bản báo giá mới nhất từ Google Sheet.',
                      });
                    }
                  } catch (reloadErr) {
                    setQuotationHistoryStatus({
                      kind: 'error',
                      text:
                        reloadErr instanceof Error
                          ? `Không tải lại được bản báo giá mới nhất: ${reloadErr.message}`
                          : 'Không tải lại được bản báo giá mới nhất từ Google Sheet.',
                    });
                  }
                })();
              },
            });
            setQuotationHistoryStatus({ kind: 'warning', text: err.message });
            return { modalShouldClose: false, saved: false, error: err.message };
          }
          if (err instanceof SheetsAuthError) authFailed = true;
          const errMsg = err instanceof Error ? err.message : 'Không lưu được vào Sheet Lịch sử Báo giá.';
          errors.push(
            isEditingSecondaryQuote && /403|permission/i.test(errMsg)
              ? 'Tài khoản Google chưa có quyền chỉnh sửa file link phụ — không thể lưu đè trực tiếp.'
              : errMsg
          );
        }
      } else if (!hasHistoryStoreLink && !hasHistoryLookupLink && structuredChanged) {
        const totalLocal = Math.min(
          archivedQuotesRef.current.filter((a) => a.id !== archivedRecord.id).length + 1,
          MAX_LOCAL_ARCHIVED_QUOTES
        );
        messages.push(
          `Lưu lịch sử đơn hàng tạm trên trình duyệt (${totalLocal}/${MAX_LOCAL_ARCHIVED_QUOTES} đơn gần nhất)`
        );
      }

      if (authFailed) {
        clearCachedAccessToken();
        setAccessToken(null);
        setNeedsAuth(true);
      }

      if (errors.length > 0 && messages.length === 0) {
        const msg = errors.join(' | ');
        setQuotationHistoryStatus({ kind: 'error', text: msg });
        return { modalShouldClose: false, saved: false, error: msg };
      } else if (errors.length > 0) {
        const savedLocalOk = persistLocalArchive(savedArchivedRecord);
        const quotaNote = !savedLocalOk
          ? ' Lưu ý: bộ nhớ trình duyệt đã đầy nên chưa lưu bản đệm trên máy.'
          : '';
        const msg = `${messages.join('. ')}. Lưu ý lỗi: ${errors.join(' | ')}.${quotaNote}`;
        setQuotationHistoryStatus({ kind: 'info', text: msg });
        return { modalShouldClose: false, saved: false, error: msg };
      } else if (!structuredChanged && !archiveChanged) {
        if (targetDraft === quoteDraft) {
          setQuoteDraft((prev) =>
            prev.quoteNumber === targetDraft.quoteNumber && prev.quoteDate === targetDraft.quoteDate
              ? {
                  ...prev,
                  ...stampedSignatureFields,
                }
              : prev
          );
        }
        setQuotationHistoryStatus({
          kind: 'warning',
          text: `Không có thay đổi nào để lưu — báo giá "${targetDraft.quoteNumber || 'Chưa đặt số'}" ngày ${quoteDateVi} đã tồn tại giống hệt trên Google Sheet.`,
        });
        return { modalShouldClose: false, saved: false, unchanged: true };
      } else {
        const savedLocalOk = persistLocalArchive(savedArchivedRecord);
        if (targetDraft.customerName.trim() && archiveChanged && !structuredChanged) {
          const usedYyMmDd = formatIsoToYyMmDd(targetDraft.quoteDate || formatIsoToday());
          const usedSeq = extractSequenceFromQuoteCode(targetDraft.quoteNumber, usedYyMmDd) ?? 1;
          recordUsedCompanyQuoteSequence(
            targetDraft.quoteDate || formatIsoToday(),
            targetDraft.customerName,
            usedSeq
          );
          void pushAppConfigToSheet();
        }
        if (targetDraft === quoteDraft) {
          setQuoteDraft((prev) =>
            prev.quoteNumber === targetDraft.quoteNumber && prev.quoteDate === targetDraft.quoteDate
              ? {
                  ...prev,
                  ...stampedSignatureFields,
                }
              : prev
          );
          activeQuoteEditContextRef.current = {
            id: savedArchivedRecord.id,
            updatedAt: savedArchivedRecord.updatedAt,
            ...(writeToSecondary && archiveSheetUrlToUse
              ? { sourceSheetUrl: archiveSheetUrlToUse, isSecondary: true }
              : archiveSheetUrlToUse
                ? { sourceSheetUrl: archiveSheetUrlToUse }
                : {}),
          };
        }
        setQuotationHistoryStatus({
          kind: savedLocalOk ? 'success' : 'warning',
          text: savedLocalOk
            ? `${messages.join('. ')}.`
            : `${messages.join('. ')}. Lưu ý: bộ nhớ trình duyệt (localStorage) đã đầy nên không lưu được bản đệm trên máy.`,
        });
        return { modalShouldClose: !authFailed, saved: !authFailed };
      }
    } finally {
      setIsSavingQuotationHistory(false);
    }
  }

  async function handleSaveQuotationHistory(): Promise<boolean> {
    const res = await saveQuotationDraft(quoteDraft);
    return res.modalShouldClose;
  }

  async function handleSaveQueuedQuote(entry: QueuedQuotation): Promise<SaveQueuedQuoteResult> {
    const res = await saveQuotationDraft(entry.draft);
    if (res.saved || res.unchanged) {
      return { ok: true };
    }
    return { ok: false, ...(res.error ? { error: res.error } : {}) };
  }

  return (
    <div className="min-h-screen bg-[#F6FAFB] text-[#16232E]">
      <div className="no-print sticky top-0 z-30">
        <TopBar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          onJumpToCustomers={handleJumpToCustomers}
          onPrimaryAction={handleTopBarAction}
          onPrintPage={handlePrintQuotationPage}
          onExportImage={() => void handleExportHdnImage()}
          onPreviewHdn={() => void handlePreviewHdn()}
          customerCount={customers.length}
          isExportingPdf={isExportingPdf}
          isExportingImage={isExportingImage}
          isPreviewingHdn={isPreviewingHdn}
        />

        {missingGoogleSheetLinks.length > 0 && (
          <div
            role="alert"
            className="relative z-10 border-b border-[#E7A9A1] bg-[#FDF2F0] px-4 py-2.5 text-xs text-[#8E2216] shadow-sm sm:px-7"
          >
            <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2 font-medium">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#C93B2B]" aria-hidden="true" />
                <span>
                  Chưa liên kết đủ Google Sheet — đang thiếu:{' '}
                  <strong>{missingGoogleSheetLinks.join(', ')}</strong>. Các thao tác lưu/xóa dữ
                  liệu tạm thời bị khóa cho đến khi liên kết đủ.
                </span>
              </div>
              {activeTab !== 'settings' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="inline-flex h-7 shrink-0 items-center rounded-md border border-[#C93B2B]/40 bg-white px-2.5 text-[11px] font-bold text-[#A22B1E] transition-colors hover:bg-[#FCE8E6] whitespace-nowrap"
                >
                  Mở Cài đặt liên kết
                </button>
              )}
            </div>
          </div>
        )}

        {activeLockConflicts.length > 0 && (
          <div
            role="alert"
            className="relative z-10 border-b border-[#E5B85C] bg-[#FFF4D6] px-4 py-2.5 text-xs text-[#6E4200] shadow-sm sm:px-7"
          >
            <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2 font-medium">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
                <span>
                  Cảnh báo mở trùng đơn:{' '}
                  {activeLockConflicts.map((c, idx) => {
                    const prefix =
                      c.tabKind === 'bbgn' ? 'BBGN_' : c.tabKind === 'hdn' ? 'HĐN_' : 'BG_';
                    const rawDoc = (c.docLabel || '').trim();
                    const displayDoc =
                      rawDoc && /^(BG_|BBGN_|H[ĐD]N_)/i.test(rawDoc)
                        ? rawDoc
                        : rawDoc
                          ? `${prefix}${rawDoc}`
                          : prefix.slice(0, -1);
                    const timeStr = c.updatedAt
                      ? new Date(c.updatedAt).toLocaleTimeString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })
                      : '';
                    return (
                      <span key={`${c.deviceId}-${idx}`}>
                        {idx > 0 ? '; ' : ''}
                        <strong>{c.userEmail || 'Máy khác'}</strong> ({c.deviceLabel || c.deviceId})
                        {' '}đang mở <strong>{displayDoc}</strong>
                        {timeStr ? ` (cập nhật lúc ${timeStr})` : ''}
                      </span>
                    );
                  })}
                  . Chỉ nên 1 máy bấm Lưu — nếu lưu trùng, hệ thống vẫn chặn ghi đè để bảo vệ dữ liệu.
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {storageQuotaWarning && (
        <div
          role="alert"
          className={`no-print border-b px-4 py-2.5 text-xs sm:px-7 ${
            storageQuotaWarning.kind === 'failed'
              ? 'border-[#F2C7C1] bg-[#FDF2F0] text-[#C93B2B]'
              : 'border-[#E8CFA0] bg-[#FEF7E6] text-[#6E4200]'
          }`}
        >
          <div className="mx-auto flex max-w-screen-2xl items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{storageQuotaWarning.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setStorageQuotaWarning(null)}
              aria-label="Đóng cảnh báo bộ nhớ trình duyệt"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {tokenExpiryNotice ? (
        <div
          role="alert"
          className={`no-print border-b px-4 py-2.5 text-xs sm:px-7 ${
            tokenExpiryNotice.kind === 'expired'
              ? 'border-[#F2C7C1] bg-[#FDF2F0] text-[#C93B2B]'
              : 'border-[#E8CFA0] bg-[#FEF7E6] text-[#6E4200]'
          }`}
        >
          <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{tokenExpiryNotice.text}</span>
            </div>
            <button
              type="button"
              disabled={isLoggingIn}
              onClick={() => void handleGoogleLogin(googleUser?.email ?? undefined)}
              className="inline-flex h-7 items-center rounded-md bg-[#0F8C7D] px-3 text-xs font-semibold text-white hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap"
            >
              {tokenExpiryNotice.kind === 'expired' ? 'Đăng nhập lại' : 'Gia hạn'}
            </button>
          </div>
        </div>
      ) : authResolved && needsAuth ? (
        <div
          role="alert"
          className="no-print border-b border-[#F2C7C1] bg-[#FDF2F0] px-4 py-2.5 text-xs text-[#C93B2B] sm:px-7"
        >
          <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Phiên đăng nhập Google đã hết hạn hoặc bạn chưa đăng nhập. Dữ liệu trên Google Sheet
                vẫn an toàn — vui lòng đăng nhập lại để tiếp tục đồng bộ và lưu dữ liệu.
              </span>
            </div>
            <button
              type="button"
              disabled={isLoggingIn}
              onClick={() => void handleGoogleLogin(googleUser?.email ?? undefined)}
              className="inline-flex h-7 items-center rounded-md bg-[#0F8C7D] px-3 text-xs font-semibold text-white hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap"
            >
              {isLoggingIn ? 'Đang đăng nhập…' : 'Đăng nhập Google'}
            </button>
          </div>
        </div>
      ) : null}

      <main>
        {activeTab === 'settings' ? (
          <SettingsTab
            googleUserEmail={googleUser?.email || null}
            needsAuth={needsAuth}
            isLoggingIn={isLoggingIn}
            sheetUrl={sheetUrl}
            sheetMeta={sheetMeta}
            isSyncingSheet={isSyncingSheet}
            sheetSyncError={sheetSyncError}
            onGoogleLogin={() => handleGoogleLogin(googleUser?.email ?? undefined)}
            onGoogleLogout={handleGoogleLogout}
            onSaveSheetUrl={handleSaveSheetUrlConfig}
            onCreateNewSheet={handleCreateNewGoogleSheet}
            onSelectSheetTab={(tab) => {
              setSelectedSheetTab(tab);
              saveGoogleSheetTab(tab);
              if (accessToken && sheetUrl) {
                void syncFromGoogleSheet(sheetUrl, accessToken, tab);
              }
            }}
            systemConfigSheetUrl={systemConfigSheetUrl}
            systemConfigMeta={systemConfigMeta}
            isSyncingSystemConfig={isSyncingSystemConfig}
            systemConfigError={systemConfigError}
            systemConfigLastSyncedAt={systemConfigLastSyncedAt}
            onSaveSystemConfigSheetUrl={handleSaveSystemConfigSheetUrlConfig}
            onCreateNewSystemConfigSheet={() => void handleCreateNewSystemConfigSheet()}
            onSyncSystemConfigNow={() => {
              if (accessToken && systemConfigSheetUrl) {
                void syncSystemConfigFromSheet(systemConfigSheetUrl, accessToken);
              }
            }}
            unifiedDataSheetUrl={unifiedDataSheetUrl}
            unifiedDataSheetMeta={unifiedDataSheetMeta}
            isSyncingUnifiedData={isSyncingUnifiedData}
            unifiedDataError={unifiedDataError}
            quotationMainTab={quotationSheetTab}
            quotationSecondaryTab={quotationLookupTab}
            historyMainTab={historyStoreTab}
            historySecondaryTab={historyLookupTab}
            onSaveUnifiedDataSheetUrl={handleSaveUnifiedDataSheetUrlConfig}
            onSyncUnifiedDataNow={() => {
              if (!accessToken || !unifiedDataSheetUrl) return;
              invalidateSpreadsheetMetadataCache(unifiedDataSheetUrl);
              void syncUnifiedDataMetadata(unifiedDataSheetUrl, accessToken);
            }}
            isSyncingQuotationData={isSyncingQuotationSheet || isSyncingQuotationLookup}
            isSyncingHistoryData={isSyncingHistoryStore || isSyncingHistoryLookup}
            isBackfillingItems={isBackfillingItems}
            backfillItemsStatus={backfillItemsStatus}
            onSyncQuotationDataNow={() => {
              if (!accessToken) return;
              if (quotationSheetUrl && quotationSheetTab) {
                invalidateSpreadsheetMetadataCache(quotationSheetUrl);
                syncedPrimaryQuotationKeyRef.current = `${accessToken}::${quotationSheetUrl}::${quotationSheetTab}`;
                void syncQuotationSheetMeta(quotationSheetUrl, accessToken, quotationSheetTab);
              }
              if (quotationLookupSheetUrl && quotationLookupTab) {
                invalidateSpreadsheetMetadataCache(quotationLookupSheetUrl);
                syncedQuotationLookupKeyRef.current = `${accessToken}::${quotationLookupSheetUrl}::${quotationLookupTab}`;
                void syncQuotationLookupFromSheet(
                  quotationLookupSheetUrl,
                  accessToken,
                  quotationLookupTab
                );
              }
            }}
            onSyncHistoryDataNow={() => {
              if (!accessToken) return;
              if (historyStoreSheetUrl && historyStoreTab) {
                invalidateSpreadsheetMetadataCache(historyStoreSheetUrl);
                syncedHistoryStoreKeyRef.current = `${accessToken}::${historyStoreSheetUrl}::${historyStoreTab}`;
                void syncHistoryStoreFromSheet(historyStoreSheetUrl, accessToken, historyStoreTab);
              }
              if (historyLookupSheetUrl && historyLookupTab) {
                invalidateSpreadsheetMetadataCache(historyLookupSheetUrl);
                syncedHistoryLookupKeyRef.current = `${accessToken}::${historyLookupSheetUrl}::${historyLookupTab}`;
                void syncHistoryLookupFromSheet(
                  historyLookupSheetUrl,
                  accessToken,
                  historyLookupTab
                );
              }
            }}
            onBackfillQuotesToItems={handleBackfillQuotesToItems}
            onSelectQuotationMainTab={handleSelectQuotationMainTab}
            onSelectQuotationSecondaryTab={handleSelectQuotationSecondaryTab}
            onSelectHistoryMainTab={handleSelectHistoryMainTab}
            onSelectHistorySecondaryTab={handleSelectHistorySecondaryTab}
            onCreateUnifiedTab={handleCreateUnifiedTab}
            unifiedDataSectionRef={unifiedDataSectionRef}
            autoExpandUnifiedTrigger={autoExpandUnifiedTrigger}
            seller={seller}
            onUpdateSeller={handleUpdateSeller}
            exportRootFolderName={exportRootHandle?.name ?? null}
            onPickExportRootFolder={async () => {
              try {
                const picked = await pickExportDirectory();
                if (!picked) {
                  return {
                    ok: false,
                    message: 'Trình duyệt hiện tại chưa hỗ trợ chọn thư mục lưu trực tiếp.',
                  };
                }
                setExportRootHandle(picked);
                return { ok: true, name: picked.name };
              } catch (err) {
                if (err instanceof DOMException && err.name === 'AbortError') {
                  return { ok: false, message: 'Bạn đã hủy chọn thư mục.' };
                }
                throw err;
              }
            }}
            onClearExportRootFolder={async () => {
              await clearExportDirectory();
              setExportRootHandle(null);
            }}
            returningToTabLabel={null}
          />
        ) : activeTab === 'lookup' ? (
          <TaxLookupTab
            customers={customers}
            googleUserEmail={googleUser?.email || null}
            needsAuth={needsAuth}
            isLoggingIn={isLoggingIn}
            sheetUrl={sheetUrl}
            sheetMeta={sheetMeta}
            isSyncingSheet={isSyncingSheet}
            sheetSyncError={sheetSyncError}
            onGoogleLogin={() => handleGoogleLogin(googleUser?.email ?? undefined)}
            onCreateNewSheet={handleCreateNewGoogleSheet}
            onOpenSettings={() => setActiveTab('settings')}
            onCheckExistingTaxCode={checkTaxCodeInSheet}
            onSaveCustomer={handleSaveCustomer}
            onDeleteCustomer={handleDeleteCustomer}
            onRefreshCustomers={handleRefreshCustomers}
            onUseCustomerForQuote={handleUseCustomerForQuote}
            customersSectionRef={customersSectionRef}
          />
        ) : activeTab === 'bbgn' ? (
          <BbgnTab
            customers={customers}
            seller={seller}
            googleUserEmail={googleUser?.email || null}
            quotationDefaults={quotationDefaults}
            onUpdateSeller={handleUpdateSeller}
            onSaveCustomer={(payload, options) => handleSaveCustomer(payload, options)}
            catalogVersion={catalogVersion}
            onCatalogUpdated={handleCatalogUpdated}
            missingLinksWarning={missingLinksMessage || null}
            bbgnDefaults={bbgnDefaults}
            onSaveBbgnDefaults={(nextDefaults, applyToCurrent) => {
              setBbgnDefaults(nextDefaults);
              saveBbgnDefaults(nextDefaults);
              if (applyToCurrent) {
                setBbgnDraft((prev) => ({
                  ...prev,
                  documentTitle: nextDefaults.documentTitle,
                  ...(prev.deliveryType === 'kho_hcm'
                    ? { deliveryLocation: nextDefaults.khoHcm }
                    : prev.deliveryType === 'kho_hn'
                      ? { deliveryLocation: nextDefaults.khoHn }
                      : prev.deliveryType === 'cpn'
                        ? { deliveryLocation: nextDefaults.cpn }
                        : prev.deliveryType === 'chanh_xe'
                          ? { deliveryLocation: nextDefaults.chanhXe }
                          : {}),
                }));
              }
              setBbgnStatus({
                kind: 'success',
                text: applyToCurrent
                  ? 'Đã lưu Thiết lập file BBGN và áp dụng cho BBGN đang mở.'
                  : 'Đã lưu Thiết lập file BBGN.',
              });
            }}
            draft={bbgnDraft}
            onUpdateDraft={setBbgnDraft}
            printSheetRef={bbgnPrintSheetRef}
            pdfStatus={pdfStatus}
            bbgnStatus={bbgnStatus}
            onPageBreaksChange={(breaksPx, sourceHeightPx) => {
              bbgnPageBreakConfigRef.current = { breaksPx, sourceHeightPx };
            }}
            onNewBbgnNumber={handleNewBbgnNumber}
            getNextBbgnSeq={getNextBbgnSeq}
            bbgnQueue={bbgnQueue}
            onQueueCurrentBbgn={handleQueueCurrentBbgn}
            onCloseCurrentBbgn={() => void handleRequestCloseCurrentBbgn()}
            onEnsureCompanyCode={ensureCustomerCompanyCode}
            onResumeQueuedBbgn={handleResumeQueuedBbgn}
            onDeleteQueuedBbgn={handleDeleteQueuedBbgn}
            onCheckQueuedBbgnSaveStatus={handleCheckQueuedBbgnSaveStatus}
            onSaveQueuedBbgn={handleSaveQueuedBbgn}
            savedBbgns={mergedSavedBbgns}
            onSaveCurrentBbgn={handleSaveCurrentBbgn}
            onOpenSavedBbgn={handleOpenSavedBbgn}
            onDeleteSavedBbgn={handleDeleteSavedBbgn}
            onDeleteBbgnBatch={handleDeleteBbgnBatch}
            onStartEmptyBbgnForCustomer={handleStartEmptyBbgnForCustomer}
            isSavingBbgn={isSavingBbgn}
            storeSummaryText={bbgnStoreSummaryText}
            archivedQuotes={mergedArchivedQuotesOnly}
            quotationHistory={mergedQuotationHistory}
            hasLinkedQuoteSheet={Boolean(
              historyStoreSheetUrl.trim() ||
                historyLookupSheetUrl.trim() ||
                quotationSheetUrl.trim() ||
                quotationLookupSheetUrl.trim()
            )}
            isSyncingQuotes={
              isSyncingHistoryStore ||
              isSyncingHistoryLookup ||
              isSyncingQuotationSheet ||
              isSyncingQuotationLookup
            }
            onRefreshQuotes={() => {
              if (!accessToken) return;
              if (historyStoreSheetUrl) {
                invalidateSpreadsheetMetadataCache(historyStoreSheetUrl);
                syncedHistoryStoreKeyRef.current = `${accessToken}::${historyStoreSheetUrl}::${historyStoreTab}`;
                void syncHistoryStoreFromSheet(historyStoreSheetUrl, accessToken, historyStoreTab);
              }
              if (historyLookupSheetUrl) {
                invalidateSpreadsheetMetadataCache(historyLookupSheetUrl);
                syncedHistoryLookupKeyRef.current = `${accessToken}::${historyLookupSheetUrl}::${historyLookupTab}`;
                void syncHistoryLookupFromSheet(
                  historyLookupSheetUrl,
                  accessToken,
                  historyLookupTab
                );
              }
              if (quotationSheetUrl) {
                invalidateSpreadsheetMetadataCache(quotationSheetUrl);
                syncedPrimaryQuotationKeyRef.current = `${accessToken}::${quotationSheetUrl}::${quotationSheetTab}`;
                void syncQuotationSheetMeta(quotationSheetUrl, accessToken, quotationSheetTab);
              }
              if (quotationLookupSheetUrl) {
                invalidateSpreadsheetMetadataCache(quotationLookupSheetUrl);
                syncedQuotationLookupKeyRef.current = `${accessToken}::${quotationLookupSheetUrl}::${quotationLookupTab}`;
                void syncQuotationLookupFromSheet(
                  quotationLookupSheetUrl,
                  accessToken,
                  quotationLookupTab
                );
              }
            }}
            onEnsureHistoryLookupSynced={ensureHistoryLookupSynced}
            onCreateFromArchivedQuote={handleCreateBbgnFromArchivedQuote}
            onCreateFromHistoryGroup={handleCreateBbgnFromHistoryGroup}
            onToggleQuoteBbgnCompleted={handleToggleQuoteBbgnCompleted}
            onEnsureArchivedLoaded={ensureArchivedQuoteLoaded}
            onHydrateSavedBbgn={handleHydrateSavedBbgn}
            onCreateQuoteFromBbgn={handleCreateQuoteFromBbgn}
            onUnlinkResetBbgn={handleUnlinkResetBbgn}
            savedHdns={mergedSavedHdns}
            onOpenLinkedHdn={handleOpenLinkedHdn}
            onCreateHdnFromArchived={(archived, sourceQuoteKey) => {
              handleCreateHdnFromArchivedQuote(archived, sourceQuoteKey);
              setActiveTab('hdn');
            }}
            onCreateHdnFromHistoryGroup={(group, sourceQuoteKey) => {
              handleCreateHdnFromHistoryGroup(group, sourceQuoteKey);
              setActiveTab('hdn');
            }}
            onCreateHdnFromBbgn={handleCreateHdnFromBbgn}
            onDeleteSavedHdn={handleDeleteSavedHdn}
            onToggleQuoteHdnCompleted={handleToggleQuoteHdnCompleted}
            onOpenSyncSettings={() => {
              setActiveTab('settings');
              setAutoExpandUnifiedTrigger((n) => n + 1);
            }}
          />
        ) : activeTab === 'hdn' ? (
          <HdnTab
            customers={customers}
            seller={seller}
            googleUserEmail={googleUser?.email || null}
            catalogVersion={catalogVersion}
            onCatalogUpdated={handleCatalogUpdated}
            onSaveCustomer={(payload, options) => handleSaveCustomer(payload, options)}
            hdnDefaults={hdnDefaults}
            onUpdateHdnDefaults={(nextDefaults) => {
              setHdnDefaults(nextDefaults);
              saveHdnDefaults(nextDefaults);
            }}
            draft={hdnDraft}
            onUpdateDraft={setHdnDraft}
            printSheetRef={hdnPrintSheetRef}
            pdfStatus={pdfStatus}
            hdnStatus={hdnStatus}
            getNextHdnSeq={getNextHdnSeq}
            hdnQueue={hdnQueue}
            onQueueCurrentHdn={handleQueueCurrentHdn}
            onCloseCurrentHdn={() => void handleRequestCloseCurrentHdn()}
            onEnsureCompanyCode={ensureCustomerCompanyCode}
            onResumeQueuedHdn={handleResumeQueuedHdn}
            onDeleteQueuedHdn={handleDeleteQueuedHdn}
            onCheckQueuedHdnSaveStatus={handleCheckQueuedHdnSaveStatus}
            onSaveQueuedHdn={handleSaveQueuedHdn}
            savedHdns={mergedSavedHdns}
            savedBbgns={mergedSavedBbgns}
            onHydrateSavedBbgn={handleHydrateSavedBbgn}
            onCreateFromBbgn={handleCreateHdnFromBbgn}
            onCreateBbgnFromArchived={(archived, sourceQuoteKey, existingBatches) => {
              handleCreateBbgnFromArchivedQuote(archived, sourceQuoteKey, existingBatches);
              setActiveTab('bbgn');
            }}
            onCreateBbgnFromHistoryGroup={(group, sourceQuoteKey, existingBatches) => {
              handleCreateBbgnFromHistoryGroup(group, sourceQuoteKey, existingBatches);
              setActiveTab('bbgn');
            }}
            onOpenSavedBbgn={async (record, mode) => {
              await handleOpenSavedBbgn(record, mode);
              setActiveTab('bbgn');
            }}
            onDeleteBbgnBatch={handleDeleteBbgnBatch}
            onToggleQuoteBbgnCompleted={handleToggleQuoteBbgnCompleted}
            onSaveCurrentHdn={async () => {
              await handleSaveCurrentHdn();
            }}
            onOpenSavedHdn={handleOpenSavedHdn}
            onDeleteSavedHdn={handleDeleteSavedHdn}
            onToggleQuoteHdnCompleted={handleToggleQuoteHdnCompleted}
            isSavingHdn={isSavingHdn}
            archivedQuotes={mergedArchivedQuotesOnly}
            quotationHistory={mergedQuotationHistory}
            hasLinkedQuoteSheet={Boolean(
              historyStoreSheetUrl.trim() ||
                historyLookupSheetUrl.trim() ||
                quotationSheetUrl.trim() ||
                quotationLookupSheetUrl.trim()
            )}
            isSyncingQuotes={
              isSyncingHistoryStore ||
              isSyncingHistoryLookup ||
              isSyncingQuotationSheet ||
              isSyncingQuotationLookup
            }
            onRefreshQuotes={() => {
              if (!accessToken) return;
              if (activeHdnSheetUrl) {
                void syncHdnsFromSheet(activeHdnSheetUrl, accessToken);
              }
              if (historyStoreSheetUrl) {
                invalidateSpreadsheetMetadataCache(historyStoreSheetUrl);
                void syncHistoryStoreFromSheet(historyStoreSheetUrl, accessToken, historyStoreTab);
              }
              if (historyLookupSheetUrl) {
                invalidateSpreadsheetMetadataCache(historyLookupSheetUrl);
                void syncHistoryLookupFromSheet(
                  historyLookupSheetUrl,
                  accessToken,
                  historyLookupTab
                );
              }
              if (quotationSheetUrl) {
                invalidateSpreadsheetMetadataCache(quotationSheetUrl);
                void syncQuotationSheetMeta(quotationSheetUrl, accessToken, quotationSheetTab);
              }
              if (quotationLookupSheetUrl) {
                invalidateSpreadsheetMetadataCache(quotationLookupSheetUrl);
                void syncQuotationLookupFromSheet(
                  quotationLookupSheetUrl,
                  accessToken,
                  quotationLookupTab
                );
              }
            }}
            onCreateFromArchivedQuote={handleCreateHdnFromArchivedQuote}
            onCreateFromHistoryGroup={handleCreateHdnFromHistoryGroup}
            onAddArchivedQuoteToHdn={handleAddArchivedQuoteToHdn}
            onAddHistoryGroupToHdn={handleAddHistoryGroupToHdn}
            onRemoveSourceQuoteFromHdn={handleRemoveSourceQuoteFromHdn}
            onOpenLinkedHdn={handleOpenLinkedHdn}
            onReopenSourceQuote={handleReopenSourceQuoteFromHdn}
            onEnsureArchivedLoaded={ensureArchivedQuoteLoaded}
            onPageBreaksChange={(breaksPx, sourceHeightPx) => {
              hdnPageBreakConfigRef.current = { breaksPx, sourceHeightPx };
            }}
            onOpenSyncSettings={() => {
              setActiveTab('settings');
              setAutoExpandUnifiedTrigger((n) => n + 1);
            }}
          />
        ) : activeTab === 'dntt' ? (
          <DnttTab
            customers={customers}
            seller={seller}
            draft={dnttDraft}
            onUpdateDraft={setDnttDraft}
            onResetDraft={() => {
              setDnttDraft(createEmptyDnttDraft(seller));
              setPdfStatus(null);
            }}
            printSheetRef={dnttPrintSheetRef}
            pdfStatus={pdfStatus}
            archivedQuotes={mergedArchivedQuotesOnly}
            quotationHistory={mergedQuotationHistory}
            onPageBreaksChange={(breaksPx, sourceHeightPx) => {
              dnttPageBreakConfigRef.current = { breaksPx, sourceHeightPx };
            }}
          />
        ) : (
          <QuotationTab
            customers={customers}
            seller={seller}
            googleUserEmail={googleUser?.email || null}
            needsAuth={needsAuth}
            isLoggingIn={isLoggingIn}
            onGoogleLogin={() => handleGoogleLogin(googleUser?.email ?? undefined)}
            catalogVersion={catalogVersion}
            onCatalogUpdated={handleCatalogUpdated}
            missingLinksWarning={missingLinksMessage || null}
            onSaveCustomer={(payload, options) => handleSaveCustomer(payload, options)}
            onUpdateSeller={handleUpdateSeller}
            quotationDefaults={quotationDefaults}
            onSaveQuotationDefaults={(nextDefaults, applyToCurrent) => {
              setQuotationDefaults(nextDefaults);
              saveQuotationDefaults(nextDefaults);
              if (applyToCurrent) {
                setQuoteDraft((prev) => ({
                  ...prev,
                  documentTitle: nextDefaults.documentTitle,
                  deliveryTime: nextDefaults.deliveryTime,
                  deliveryLocation: nextDefaults.deliveryLocation,
                  origin: nextDefaults.origin,
                  paymentMethod: nextDefaults.paymentMethod,
                  paymentTerm: nextDefaults.paymentTerm,
                  highlightNotes: nextDefaults.highlightNotes ?? '',
                  notes: nextDefaults.notes,
                }));
              }
              setQuotationHistoryStatus({
                kind: 'success',
                text: applyToCurrent
                  ? 'Đã lưu Thiết lập file Báo giá (tự đồng bộ vào Cấu hình hệ thống) và áp dụng cho báo giá đang mở.'
                  : 'Đã lưu Thiết lập file Báo giá (tự đồng bộ vào Cấu hình hệ thống) cho các báo giá mới.',
              });
            }}
            draft={quoteDraft}
            onUpdateDraft={setQuoteDraft}
            onSelectCustomerForQuote={(customer) =>
              handleUseCustomerForQuote(customer, { stayOnQuotation: true })
            }
            printSheetRef={printSheetRef}
            pdfStatus={pdfStatus}
            onPageBreaksChange={(breaksPx, sourceHeightPx) => {
              pageBreakConfigRef.current = { breaksPx, sourceHeightPx };
            }}
            onNewQuoteNumber={handleNewQuoteNumber}
            getNextQuoteSeq={getNextQuoteSeq}
            quotationSheetUrl={quotationSheetUrl}
            quotationSheetMeta={quotationSheetMeta}
            isSyncingQuotationSheet={isSyncingQuotationSheet}
            quotationSheetError={quotationSheetError}
            onSaveQuotationSheetUrl={handleSaveQuotationSheetUrlConfig}
            onSelectQuotationSheetTab={(tab) => {
              setQuotationSheetTab(tab);
              saveQuotationSheetTab(tab);
              if (accessToken && quotationSheetUrl) {
                void syncQuotationSheetMeta(quotationSheetUrl, accessToken, tab);
              }
            }}
            quotationLookupSheetUrl={quotationLookupSheetUrl}
            quotationLookupMeta={quotationLookupMeta}
            isSyncingQuotationLookup={isSyncingQuotationLookup}
            quotationLookupError={quotationLookupError}
            onSaveQuotationLookupSheetUrl={handleSaveQuotationLookupSheetUrlConfig}
            historyStoreSheetUrl={historyStoreSheetUrl}
            historyStoreMeta={historyStoreMeta}
            isSyncingHistoryStore={isSyncingHistoryStore}
            historyStoreError={historyStoreError}
            onSaveHistoryStoreSheetUrl={handleSaveHistoryStoreSheetUrlConfig}
            historyLookupSheetUrl={historyLookupSheetUrl}
            historyLookupMeta={historyLookupMeta}
            isSyncingHistoryLookup={isSyncingHistoryLookup}
            historyLookupError={historyLookupError}
            onSaveHistoryLookupSheetUrl={handleSaveHistoryLookupSheetUrlConfig}
            onRefreshHistoryStore={() => {
              if (!accessToken) return;
              if (historyStoreSheetUrl) {
                invalidateSpreadsheetMetadataCache(historyStoreSheetUrl);
                syncedHistoryStoreKeyRef.current = `${accessToken}::${historyStoreSheetUrl}::${historyStoreTab}`;
                void syncHistoryStoreFromSheet(historyStoreSheetUrl, accessToken, historyStoreTab);
              }
              if (historyLookupSheetUrl && historyLookupTab) {
                invalidateSpreadsheetMetadataCache(historyLookupSheetUrl);
                syncedHistoryLookupKeyRef.current = `${accessToken}::${historyLookupSheetUrl}::${historyLookupTab}`;
                void syncHistoryLookupFromSheet(historyLookupSheetUrl, accessToken, historyLookupTab);
              }
              if (quotationSheetUrl) {
                invalidateSpreadsheetMetadataCache(quotationSheetUrl);
                syncedPrimaryQuotationKeyRef.current = `${accessToken}::${quotationSheetUrl}::${quotationSheetTab}`;
                void syncQuotationSheetMeta(quotationSheetUrl, accessToken, quotationSheetTab);
              }
              if (quotationLookupSheetUrl && quotationLookupTab) {
                invalidateSpreadsheetMetadataCache(quotationLookupSheetUrl);
                syncedQuotationLookupKeyRef.current = `${accessToken}::${quotationLookupSheetUrl}::${quotationLookupTab}`;
                void syncQuotationLookupFromSheet(quotationLookupSheetUrl, accessToken, quotationLookupTab);
              }
            }}
            quotationMainTab={quotationSheetTab}
            quotationSecondaryTab={quotationLookupTab}
            historyMainTab={historyStoreTab}
            historySecondaryTab={historyLookupTab}
            onOpenSyncSettings={() => {
              setActiveTab('settings');
              setAutoExpandUnifiedTrigger((n) => n + 1);
            }}
            onEnsureHistoryLookupSynced={ensureHistoryLookupSynced}
            archivedQuotes={mergedArchivedQuotesOnly}
            quotationHistory={mergedQuotationHistory}
            isSavingQuotationHistory={isSavingQuotationHistory}
            quotationHistoryStatus={quotationHistoryStatus}
            onSaveQuotationHistory={() => handleSaveQuotationHistory()}
            onLoadHistoryQuote={handleLoadHistoryQuote}
            onLoadArchivedQuote={handleLoadArchivedQuote}
            onEnsureArchivedLoaded={ensureArchivedQuoteLoaded}
            quotationQueue={quotationQueue}
            onQueueCurrentQuote={handleQueueCurrentQuote}
            onCloseCurrentQuote={() => void handleRequestCloseCurrentQuote()}
            onResumeQueuedQuote={handleResumeQueuedQuote}
            onDeleteQueuedQuote={handleDeleteQueuedQuote}
            onCheckQueuedQuoteSaveStatus={handleCheckQueuedQuoteSaveStatus}
            onSaveQueuedQuote={handleSaveQueuedQuote}
            savedBbgns={mergedSavedBbgns}
            onCreateBbgnFromArchived={(archived, sourceQuoteKey, existingBatches) => {
              handleCreateBbgnFromArchivedQuote(archived, sourceQuoteKey, existingBatches);
              setActiveTab('bbgn');
            }}
            onCreateBbgnFromHistoryGroup={(group, sourceQuoteKey, existingBatches) => {
              handleCreateBbgnFromHistoryGroup(group, sourceQuoteKey, existingBatches);
              setActiveTab('bbgn');
            }}
            onOpenSavedBbgn={async (record, mode) => {
              await handleOpenSavedBbgn(record, mode);
              setActiveTab('bbgn');
            }}
            onDeleteBbgnBatch={handleDeleteBbgnBatch}
            onToggleQuoteBbgnCompleted={handleToggleQuoteBbgnCompleted}
            onCreateHdnFromArchived={(archived, sourceQuoteKey) => {
              handleCreateHdnFromArchivedQuote(archived, sourceQuoteKey);
              setActiveTab('hdn');
            }}
            onCreateHdnFromHistoryGroup={(group, sourceQuoteKey) => {
              handleCreateHdnFromHistoryGroup(group, sourceQuoteKey);
              setActiveTab('hdn');
            }}
            savedHdns={mergedSavedHdns}
            onOpenLinkedHdn={handleOpenLinkedHdn}
            onDeleteSavedHdn={handleDeleteSavedHdn}
            onToggleQuoteHdnCompleted={handleToggleQuoteHdnCompleted}
            onDeleteArchivedQuote={handleDeleteArchivedQuote}
          />
        )}
      </main>

      {isPdfPageModalOpen &&
        (() => {
          const isSinglePage = pdfModalTotalPages <= 1;
          const customParse =
            !isSinglePage && pdfPageMode === 'custom'
              ? parsePageRangeInput(pdfPageRangeInput, pdfModalTotalPages)
              : null;
          const canExport =
            isSinglePage || pdfPageMode === 'all' || (customParse !== null && !customParse.error);

          return (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="pdf-page-select-title"
              className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 p-4"
              onClick={() => {
                if (!pdfModalFolderBusy) setIsPdfPageModalOpen(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && !pdfModalFolderBusy) setIsPdfPageModalOpen(false);
              }}
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!canExport || pdfModalFolderBusy) return;
                  void (async () => {
                    const rawInput = pdfModalCustomerFolder.trim();
                    let cleanedFolder = '';
                    if (rawInput) {
                      if (isAbsoluteOsPath(rawInput)) {
                        setPdfModalFolderError(
                          'Vui lòng chỉ nhập tên thư mục con nằm trong thư mục lưu trữ gốc (không dán đường dẫn ổ đĩa đầy đủ).'
                        );
                        return;
                      }
                      cleanedFolder = splitRelativeFolderSegments(rawInput).join('\\');
                      if (!cleanedFolder) {
                        setPdfModalFolderError('Tên thư mục không hợp lệ.');
                        return;
                      }
                    }
                    const originalNorm = pdfModalCustomerInfo.isAbsolutePath
                      ? ''
                      : splitRelativeFolderSegments(pdfModalCustomerInfo.rawFolder).join('\\');
                    if (
                      cleanedFolder &&
                      cleanedFolder !== originalNorm &&
                      pdfModalCustomerInfo.customer
                    ) {
                      setPdfModalFolderBusy(true);
                      setPdfModalFolderError(null);
                      const persistRes = await persistCustomerFolderForCustomer(
                        pdfModalCustomerInfo.customer,
                        cleanedFolder
                      );
                      setPdfModalFolderBusy(false);
                      if (!persistRes.ok) {
                        setPdfModalFolderError(persistRes.error);
                        return;
                      }
                    }
                    const pagesArg =
                      !isSinglePage && pdfPageMode === 'custom' && customParse && !customParse.error
                        ? customParse.pages
                        : undefined;
                    await handleExportQuotationPdf(pagesArg, cleanedFolder || undefined);
                  })();
                }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-xl border border-[#DCE6EA] bg-white p-5 shadow-xl"
              >
                <h2 id="pdf-page-select-title" className="text-base font-semibold text-[#16232E]">
                  {isSinglePage ? 'Xuất file PDF' : 'Chọn trang xuất PDF'}
                </h2>
                <p className="mt-1 text-xs text-[#556877]">
                  Hiện có{' '}
                  <span className="font-mono font-semibold text-[#16232E] tabular-nums">
                    {pdfModalTotalPages}
                  </span>{' '}
                  {isSinglePage
                    ? 'trang sẵn sàng để xuất.'
                    : 'trang theo các thanh ngắt trang trên bản xem trước.'}
                </p>

                {!isSinglePage && (
                  <div className="mt-4 space-y-3 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] p-3.5">
                    <div className="space-y-2">
                      <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#16232E]">
                        <input
                          type="radio"
                          name="pdf-page-mode"
                          checked={pdfPageMode === 'custom'}
                          onChange={() => setPdfPageMode('custom')}
                          className="h-4 w-4 accent-[#0F8C7D]"
                        />
                        <span className="font-medium">Tùy chọn trang</span>
                      </label>
                      <div className="pl-6">
                        <input
                          type="text"
                          aria-label="Nhập số trang cần xuất"
                          disabled={pdfPageMode !== 'custom'}
                          autoFocus={pdfPageMode === 'custom'}
                          placeholder={`VD: 1, ${pdfModalTotalPages} hoặc 1-${Math.min(2, pdfModalTotalPages)}`}
                          value={pdfPageRangeInput}
                          onChange={(e) => {
                            if (pdfPageMode !== 'custom') setPdfPageMode('custom');
                            setPdfPageRangeInput(e.target.value);
                          }}
                          className={`h-9 w-full rounded-md border px-3 font-mono text-sm text-[#16232E] placeholder:font-sans placeholder:text-[#8496A4] focus:outline-none disabled:bg-[#EFF5F7] disabled:text-[#8496A4] ${
                            pdfPageMode === 'custom' && customParse?.error
                              ? 'border-[#C93B2B] bg-[#FDF2F0]'
                              : 'border-[#DCE6EA] bg-white focus:border-[#0F8C7D]'
                          }`}
                        />
                        {pdfPageMode === 'custom' && customParse?.error ? (
                          <p className="mt-1 text-[11px] text-[#C93B2B]">{customParse.error}</p>
                        ) : pdfPageMode === 'custom' &&
                          customParse &&
                          customParse.pages.length > 0 ? (
                          <p className="mt-1 text-[11px] text-[#0F8C7D]">
                            Sẽ xuất: Trang {customParse.pages.join(', ')} ({customParse.pages.length}{' '}
                            trang)
                          </p>
                        ) : (
                          <p className="mt-1 text-[11px] text-[#556877]">
                            Nhập số trang cách nhau bằng dấu phẩy hoặc khoảng (VD: 1, 3 hoặc 1-2).
                          </p>
                        )}
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#16232E]">
                      <input
                        type="radio"
                        name="pdf-page-mode"
                        checked={pdfPageMode === 'all'}
                        onChange={() => setPdfPageMode('all')}
                        className="h-4 w-4 accent-[#0F8C7D]"
                      />
                      <span className="font-medium">
                        Tất cả các trang{' '}
                        <span className="font-mono text-xs text-[#556877] tabular-nums">
                          (1–{pdfModalTotalPages})
                        </span>
                      </span>
                    </label>
                  </div>
                )}

                <div className="mt-4 space-y-2 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] p-3.5">
                  <label
                    htmlFor="pdf-modal-customer-folder"
                    className="block text-xs font-semibold text-[#16232E]"
                  >
                    Thư mục Khách hàng
                  </label>
                  {pdfModalCustomerInfo.companyName && (
                    <p className="truncate text-[11px] text-[#556877]">
                      {pdfModalCustomerInfo.companyName}
                      {pdfModalCustomerInfo.taxCode ? ` · MST ${pdfModalCustomerInfo.taxCode}` : ''}
                    </p>
                  )}
                  <input
                    id="pdf-modal-customer-folder"
                    type="text"
                    autoFocus={isSinglePage}
                    value={pdfModalCustomerFolder}
                    onChange={(e) => {
                      setPdfModalCustomerFolder(e.target.value);
                      if (pdfModalFolderError) setPdfModalFolderError(null);
                    }}
                    disabled={pdfModalFolderBusy}
                    className={`h-9 w-full rounded-md border px-3 text-sm text-[#16232E] focus:outline-none disabled:bg-[#EFF5F7] ${
                      pdfModalFolderError
                        ? 'border-[#C93B2B] bg-[#FDF2F0]'
                        : 'border-[#DCE6EA] bg-white focus:border-[#0F8C7D]'
                    }`}
                  />
                  {exportRootHandle?.name ? (
                    <p className="truncate text-[11px] text-[#556877]">
                      Nơi lưu:{' '}
                      <span className="font-mono font-medium text-[#16232E]">
                        {exportRootHandle.name}
                        {pdfModalCustomerFolder.trim() && !isAbsoluteOsPath(pdfModalCustomerFolder)
                          ? `\\${splitRelativeFolderSegments(pdfModalCustomerFolder).join('\\')}`
                          : ''}
                      </span>
                    </p>
                  ) : (
                    <p className="text-[11px] text-[#556877]">
                      Chưa chọn Đường dẫn lưu trữ gốc ở Cài đặt (file sẽ tải xuống thư mục mặc định
                      của trình duyệt).
                    </p>
                  )}
                  {pdfModalFolderError && (
                    <p className="text-[11px] font-medium text-[#C93B2B]">{pdfModalFolderError}</p>
                  )}
                </div>

                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={pdfModalFolderBusy}
                    onClick={() => setIsPdfPageModalOpen(false)}
                    className="h-9 rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-55"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={!canExport || isExportingPdf || pdfModalFolderBusy}
                    className="h-9 rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-55"
                  >
                    {pdfModalFolderBusy ? 'Đang lưu...' : 'Xuất PDF'}
                  </button>
                </div>
              </form>
            </div>
          );
        })()}
      {tokenExpiryNotice && dismissedExpiryKind !== tokenExpiryNotice.kind && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="session-expiry-modal-title"
          aria-describedby="session-expiry-modal-desc"
          className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-[#16232E]/55 p-4 backdrop-blur-[1px]"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDismissedExpiryKind(tokenExpiryNotice.kind);
          }}
        >
          <div
            className={`w-full max-w-md rounded-2xl border bg-white p-6 shadow-2xl ${
              tokenExpiryNotice.kind === 'expired'
                ? 'border-[#F2C7C1]'
                : 'border-[#E8CFA0]'
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                  tokenExpiryNotice.kind === 'expired'
                    ? 'bg-[#FDF2F0] text-[#C93B2B]'
                    : 'bg-[#FEF7E6] text-[#B45309]'
                }`}
              >
                <AlertTriangle className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id="session-expiry-modal-title"
                  className="text-base font-bold text-[#16232E]"
                >
                  {tokenExpiryNotice.kind === 'expired'
                    ? 'Phiên đăng nhập Google đã hết hạn'
                    : 'Phiên đăng nhập Google sắp hết hạn'}
                </h2>
                <p
                  id="session-expiry-modal-desc"
                  className="mt-1.5 text-sm leading-relaxed text-[#556877]"
                >
                  {tokenExpiryNotice.text}
                </p>
                <p className="mt-2 text-xs text-[#556877]">
                  Vui lòng đăng nhập lại ngay để tránh bị gián đoạn khi lưu báo giá và đồng bộ dữ
                  liệu Google Sheet.
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDismissedExpiryKind(tokenExpiryNotice.kind)}
                className="h-10 rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#556877] transition-colors hover:bg-[#EFF5F7] hover:text-[#16232E]"
              >
                Để sau
              </button>
              <button
                type="button"
                disabled={isLoggingIn}
                autoFocus
                onClick={() => void handleGoogleLogin(googleUser?.email ?? undefined)}
                className="h-10 rounded-lg bg-[#0F8C7D] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60"
              >
                {isLoggingIn
                  ? 'Đang đăng nhập…'
                  : tokenExpiryNotice.kind === 'expired'
                    ? 'Đăng nhập lại ngay'
                    : 'Gia hạn đăng nhập'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(duplicateQuoteConfirm)}
        wide
        title="Trùng số Báo giá trong cùng ngày"
        description={
          duplicateQuoteConfirm
            ? `Số Báo giá "${duplicateQuoteConfirm.existingQuoteNumber}" ngày ${duplicateQuoteConfirm.quoteDateVi} đã tồn tại. Bạn muốn ghi đè đơn cũ hay tự đổi sang số tiếp theo "${duplicateQuoteConfirm.nextQuoteNumber}"?`
            : ''
        }
        confirmLabel="Ghi đè đơn cũ"
        {...(duplicateQuoteConfirm
          ? { secondaryActionLabel: `Đổi sang ${duplicateQuoteConfirm.nextQuoteNumber}` }
          : {})}
        variant="danger"
        onCancel={() => setDuplicateQuoteConfirm(null)}
        onConfirm={() => {
          const pending = duplicateQuoteConfirm;
          setDuplicateQuoteConfirm(null);
          if (!pending) return;
          void saveQuotationDraft(pending.draft, { confirmedOverwrite: true });
        }}
        onSecondaryAction={() => {
          const pending = duplicateQuoteConfirm;
          setDuplicateQuoteConfirm(null);
          if (!pending) return;
          const renamedDraft: QuotationDraft = {
            ...pending.draft,
            quoteNumber: pending.nextQuoteNumber,
          };
          activeQuoteEditContextRef.current = null;
          setQuoteDraft(renamedDraft);
          void saveQuotationDraft(renamedDraft, { confirmedOverwrite: true });
        }}
      />

      <ConfirmModal
        open={Boolean(sheetConflictConfirm)}
        wide
        title="Phát hiện bản lưu mới hơn trên Google Sheet"
        description={
          sheetConflictConfirm
            ? `${sheetConflictConfirm.message} Nếu bấm "Vẫn ghi đè", thay đổi từ tab/thiết bị kia có thể bị thay thế bằng bản đang mở trên máy này.`
            : ''
        }
        {...(sheetConflictConfirm?.onReloadLatest
          ? {
              secondaryActionLabel: 'Tải lại bản mới',
              onSecondaryAction: () => {
                const fn = sheetConflictConfirm.onReloadLatest;
                setSheetConflictConfirm(null);
                fn?.();
              },
            }
          : {})}
        confirmLabel="Vẫn ghi đè"
        variant="danger"
        onCancel={() => setSheetConflictConfirm(null)}
        onConfirm={() => {
          const pending = sheetConflictConfirm;
          setSheetConflictConfirm(null);
          if (!pending) return;
          if (pending.tab === 'bbgn') {
            void handleSaveCurrentBbgn(pending.bbgnCompletedOverride, pending.bbgnDraft, {
              allowOverwriteNewer: true,
            });
          } else if (pending.tab === 'hdn') {
            void handleSaveCurrentHdn(pending.hdnDraft, { allowOverwriteNewer: true });
          } else if (pending.draft) {
            void saveQuotationDraft(pending.draft, {
              confirmedOverwrite: true,
              allowOverwriteNewer: true,
            });
          }
        }}
      />
      <ExportedFilePreviewModal
        preview={exportedPreview}
        savedFolderPath={lastExportSavedPath}
        customerFolderName={lastExportCustomerFolder}
        {...(activeExportDocRef.current
          ? {
              onChangeCustomerFolder: () => {
                if (activeExportDocRef.current) {
                  openChangeCustomerFolderPrompt(activeExportDocRef.current);
                }
              },
            }
          : {})}
        onClose={() => {
          setExportedPreview((prev) => {
            if (prev?.fileUrl.startsWith('blob:')) {
              URL.revokeObjectURL(prev.fileUrl);
            }
            return null;
          });
        }}
      />
      <CompanyCodeModal
        open={Boolean(companyCodePrompt)}
        companyName={companyCodePrompt?.customer.companyName ?? ''}
        taxCode={companyCodePrompt?.customer.taxCode ?? ''}
        busy={companyCodePrompt?.busy ?? false}
        errorText={companyCodePrompt?.error ?? null}
        onConfirm={(code) => void handleConfirmCompanyCodePrompt(code)}
        onCancel={() => setCompanyCodePrompt(null)}
      />
      <CustomerFolderModal
        open={Boolean(customerFolderPrompt)}
        title={customerFolderPrompt?.title ?? 'Cấp Thư mục Khách hàng'}
        description={customerFolderPrompt?.description ?? ''}
        companyName={customerFolderPrompt?.companyName ?? ''}
        taxCode={customerFolderPrompt?.taxCode ?? ''}
        rootFolderName={exportRootHandle?.name ?? ''}
        initialValue={customerFolderPrompt?.initialValue ?? ''}
        busy={customerFolderPrompt?.busy ?? false}
        errorText={customerFolderPrompt?.error ?? null}
        confirmLabel={customerFolderPrompt?.confirmLabel ?? 'Lưu & Xuất file'}
        {...(customerFolderPrompt?.secondaryActionLabel
          ? { secondaryActionLabel: customerFolderPrompt.secondaryActionLabel }
          : {})}
        {...(customerFolderPrompt?.onSecondaryAction
          ? { onSecondaryAction: customerFolderPrompt.onSecondaryAction }
          : {})}
        onConfirm={(folderName) => {
          if (customerFolderPrompt) {
            void customerFolderPrompt.onConfirm(folderName);
          }
        }}
        onCancel={() => {
          const cancelCb = customerFolderPrompt?.onCancel;
          setCustomerFolderPrompt(null);
          if (cancelCb) cancelCb();
        }}
      />
      <ConfirmModal
        open={Boolean(closeConfirmState)}
        wide
        busy={closeConfirmState?.busy ?? false}
        title={closeConfirmState?.title ?? ''}
        description={closeConfirmState?.description ?? ''}
        errorText={closeConfirmState?.errorText ?? null}
        confirmLabel={
          closeConfirmState?.tab === 'quotation'
            ? 'Lưu BG rồi đóng'
            : closeConfirmState?.tab === 'bbgn'
              ? 'Lưu BBGN rồi đóng'
              : 'Lưu HĐN rồi đóng'
        }
        secondaryActionLabel="Đóng không cần lưu"
        onCancel={() => setCloseConfirmState(null)}
        onSecondaryAction={() => {
          const target = closeConfirmState;
          setCloseConfirmState(null);
          if (target) resetTabDraft(target.tab);
        }}
        onConfirm={() => void handleConfirmSaveThenClose()}
      />
      <ConfirmModal
        open={Boolean(missingFolderConfirm)}
        wide
        title="Không tìm thấy thư mục khách hàng"
        description={
          missingFolderConfirm
            ? `Không tìm thấy thư mục "${missingFolderConfirm.folderName}" trong "${missingFolderConfirm.rootName}". Bạn có muốn tạo thư mục mới và lưu file "${missingFolderConfirm.fileName}" vào đó không?`
            : ''
        }
        confirmLabel="Tạo & lưu vào thư mục"
        secondaryActionLabel="Lưu vào thư mục gốc"
        onCancel={() => {
          const pending = missingFolderConfirm;
          setMissingFolderConfirm(null);
          pending?.resolve(false);
        }}
        onSecondaryAction={() => {
          const pending = missingFolderConfirm;
          setMissingFolderConfirm(null);
          if (!pending) return;
          void writeBlobToDirectory(pending.rootHandle, pending.fileName, pending.blob)
            .then((savedName) => {
              lastExportActualFileNameRef.current = savedName;
              setSavedExportPath(pending.rootName);
              pending.resolve(true);
            })
            .catch(() => {
              triggerBrowserDownload(pending.blob, pending.fileName);
              lastExportActualFileNameRef.current = pending.fileName;
              setSavedExportPath('Downloads (lỗi ghi thư mục)');
              pending.resolve(true);
            });
        }}
        onConfirm={() => {
          const pending = missingFolderConfirm;
          setMissingFolderConfirm(null);
          if (!pending) return;
          void createCustomerSubfolder(pending.rootHandle, pending.folderName)
            .then((subDir) => writeBlobToDirectory(subDir, pending.fileName, pending.blob))
            .then((savedName) => {
              lastExportActualFileNameRef.current = savedName;
              setSavedExportPath(`${pending.rootName}\\${pending.folderName}`);
              setLastExportCustomerFolder(pending.folderName);
              pending.resolve(true);
            })
            .catch(() => {
              triggerBrowserDownload(pending.blob, pending.fileName);
              lastExportActualFileNameRef.current = pending.fileName;
              setSavedExportPath('Downloads (không tạo được thư mục)');
              pending.resolve(true);
            });
        }}
      />
    </div>
  );
}
