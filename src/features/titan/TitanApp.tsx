import type { User } from 'firebase/auth';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { QuotationTab } from './components/QuotationTab';
import { TaxLookupTab, type SaveCustomerResult } from './components/TaxLookupTab';
import { TopBar, type ActiveTab } from './components/TopBar';
import {
  computeLineAmounts,
  computeSupplierAmounts,
  parseCustomerContactAndPhone,
  parseVatLabel,
  parseViDateToIso,
  type GroupedQuotationHistory,
} from './components/quotation/quotationHelpers';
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
  appendCustomerToSheet,
  appendQuotationHistoryToSheet,
  buildArchivedQuoteId,
  createCustomerSpreadsheet,
  createSystemConfigSpreadsheet,
  deleteCustomerRowFromSheet,
  fetchArchivedQuoteDraftFromSheet,
  fetchArchivedQuoteIndexFromSheet,
  fetchCustomersFromSheet,
  fetchQuotationHistoryFromSheet,
  fetchSystemConfigFromSheet,
  invalidateSpreadsheetMetadataCache,
  saveSystemConfigToSheet,
  SheetsAuthError,
  updateCustomerRowInSheet,
  upsertArchivedQuoteToSheet,
  type SheetMetadata,
} from './services/googleSheets';
import {
  clearLegacyQuotationHistoryStorage,
  DEFAULT_QUOTATION_DEFAULTS,
  DEFAULT_SELLER_PROFILE,
  extractSequenceFromQuoteCode,
  getDailyCompanyQuoteSequence,
  loadActiveQuoteDraft,
  loadArchivedQuotesFromStorage,
  loadGoogleSheetTab,
  loadGoogleSheetUrl,
  loadHistoryLookupSheetUrl,
  loadHistoryStoreSheetUrl,
  loadPdfExportPrefs,
  loadQuotationDefaults,
  loadQuotationLookupSheetUrl,
  loadQuotationQueueFromStorage,
  loadQuotationSheetTab,
  loadQuotationSheetUrl,
  loadSavedCustomers,
  loadSellerProfile,
  loadSystemConfigSheetUrl,
  MAX_LOCAL_ARCHIVED_QUOTES,
  mergeDailyQuoteSeqMap,
  readDailySeqMap,
  recordUsedCompanyQuoteSequence,
  saveActiveQuoteDraft,
  saveArchivedQuotesToStorage,
  saveCustomersToStorage,
  saveGoogleSheetTab,
  saveGoogleSheetUrl,
  saveHistoryLookupSheetUrl,
  saveHistoryStoreSheetUrl,
  savePdfExportPrefs,
  saveQuotationDefaults,
  saveQuotationLookupSheetUrl,
  saveQuotationQueueToStorage,
  saveQuotationSheetTab,
  saveQuotationSheetUrl,
  saveSellerProfile,
  saveSystemConfigSheetUrl,
  setCompanyQuoteNextSequence,
} from './services/taxLookup';
import type {
  ArchivedQuotation,
  QueuedQuotation,
  QuotationDefaults,
  QuotationDraft,
  QuotationHistoryRecord,
  QuotationItem,
  SavedCustomer,
  SellerProfile,
} from './types/business';
import {
  formatDimensionsSummary,
  getDefaultDensityForGrade,
  getFullCatalogSnapshot,
  mergeCustomCatalogSnapshot,
} from './utils/materialCatalog';
import { evaluatePriceFormula } from './utils/priceFormula';
import {
  buildQuotationCode,
  downloadCustomersCsv,
  formatIsoToday,
  formatIsoToYyMmDd,
  isSameTaxCode,
} from './utils/vietnameseMoney';
import { exportElementToA4Pdf, parsePageRangeInput } from './utils/exportQuotationPdf';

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
        itemNote: '',
      },
    ],
  };
}

function isDraftMeaningful(draft: QuotationDraft): boolean {
  if (draft.customerName.trim() || draft.customerTaxCode.trim() || draft.customerAddress.trim()) {
    return true;
  }
  return draft.items.some(
    (item) =>
      item.name.trim().length > 0 ||
      (item.materialGrade ?? '').trim().length > 0 ||
      (item.materialShape ?? '').trim().length > 0 ||
      Number(item.unitPrice) > 0 ||
      (item.unitPriceInput ?? '').trim().length > 0 ||
      (item.supplierName ?? '').trim().length > 0 ||
      (item.supplierPriceInput ?? '').trim().length > 0
  );
}

export default function App() {
  const customersSectionRef = useRef<HTMLElement | null>(null);
  const printSheetRef = useRef<HTMLElement | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('lookup');
  const [customers, setCustomers] = useState<SavedCustomer[]>(() => loadSavedCustomers());
  const [seller, setSeller] = useState<SellerProfile>(() => loadSellerProfile());
  const [quotationDefaults, setQuotationDefaults] = useState<QuotationDefaults>(() =>
    loadQuotationDefaults()
  );

  // Google Auth & Google Sheets state (token kept strictly in memory)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);

  const [sheetUrl, setSheetUrl] = useState<string>(() => loadGoogleSheetUrl());
  const [selectedSheetTab, setSelectedSheetTab] = useState<string>(() => loadGoogleSheetTab());
  const [sheetMeta, setSheetMeta] = useState<SheetMetadata | null>(null);
  const [isSyncingSheet, setIsSyncingSheet] = useState<boolean>(false);
  const [sheetSyncError, setSheetSyncError] = useState<string | null>(null);

  const [quotationSheetUrl, setQuotationSheetUrl] = useState<string>(() => loadQuotationSheetUrl());
  const [quotationSheetTab, setQuotationSheetTab] = useState<string>(() => loadQuotationSheetTab());
  const [quotationSheetMeta, setQuotationSheetMeta] = useState<SheetMetadata | null>(null);
  const [isSyncingQuotationSheet, setIsSyncingQuotationSheet] = useState<boolean>(false);
  const [quotationSheetError, setQuotationSheetError] = useState<string | null>(null);
  const [quotationLookupSheetUrl, setQuotationLookupSheetUrl] = useState<string>(() =>
    loadQuotationLookupSheetUrl()
  );
  const [quotationLookupMeta, setQuotationLookupMeta] = useState<SheetMetadata | null>(null);
  const [isSyncingQuotationLookup, setIsSyncingQuotationLookup] = useState<boolean>(false);
  const [quotationLookupError, setQuotationLookupError] = useState<string | null>(null);
  const [quotationLookupHistory, setQuotationLookupHistory] = useState<QuotationHistoryRecord[]>(
    []
  );
  const [historyStoreSheetUrl, setHistoryStoreSheetUrl] = useState<string>(() =>
    loadHistoryStoreSheetUrl()
  );
  const [historyStoreMeta, setHistoryStoreMeta] = useState<SheetMetadata | null>(null);
  const [isSyncingHistoryStore, setIsSyncingHistoryStore] = useState<boolean>(false);
  const [historyStoreError, setHistoryStoreError] = useState<string | null>(null);
  const [historyLookupSheetUrl, setHistoryLookupSheetUrl] = useState<string>(() =>
    loadHistoryLookupSheetUrl()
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
  }, []);
  const [isSavingQuotationHistory, setIsSavingQuotationHistory] = useState<boolean>(false);
  const [quotationHistoryStatus, setQuotationHistoryStatus] = useState<{
    kind: 'success' | 'error' | 'warning' | 'info';
    text: string;
  } | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [isPdfPageModalOpen, setIsPdfPageModalOpen] = useState<boolean>(false);
  const [pdfPageMode, setPdfPageMode] = useState<'all' | 'custom'>('custom');
  const [pdfPageRangeInput, setPdfPageRangeInput] = useState<string>('1');
  const [pdfModalTotalPages, setPdfModalTotalPages] = useState<number>(1);
  const pageBreakConfigRef = useRef<{ breaksPx: number[]; sourceHeightPx: number }>({
    breaksPx: [],
    sourceHeightPx: 0,
  });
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
    quotationSheetUrl,
    quotationSheetTab,
    quotationLookupSheetUrl,
    historyStoreSheetUrl,
    historyLookupSheetUrl,
    fitPdfToPages,
    targetPdfPages,
    quotationDefaults,
  });

  useEffect(() => {
    latestSystemConfigRef.current = {
      seller,
      sheetUrl,
      selectedSheetTab,
      quotationSheetUrl,
      quotationSheetTab,
      quotationLookupSheetUrl,
      historyStoreSheetUrl,
      historyLookupSheetUrl,
      fitPdfToPages,
      targetPdfPages,
      quotationDefaults,
    };
  }, [
    seller,
    sheetUrl,
    selectedSheetTab,
    quotationSheetUrl,
    quotationSheetTab,
    quotationLookupSheetUrl,
    historyStoreSheetUrl,
    historyLookupSheetUrl,
    fitPdfToPages,
    targetPdfPages,
    quotationDefaults,
  ]);

  useEffect(() => {
    savePdfExportPrefs({ fitToPages: fitPdfToPages, targetPages: targetPdfPages });
  }, [fitPdfToPages, targetPdfPages]);

  const [quotationQueue, setQuotationQueue] = useState<QueuedQuotation[]>(() =>
    loadQuotationQueueFromStorage()
  );
  const [quoteDraft, setQuoteDraft] = useState<QuotationDraft>(
    () => loadActiveQuoteDraft() ?? createEmptyQuotationDraft(loadQuotationDefaults())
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
    }, 250);
    return () => window.clearTimeout(timer);
  }, [quoteDraft]);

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

  const pushSystemConfigToSheet = useCallback(
    async (urlOverride?: string, tokenOverride?: string): Promise<boolean> => {
      const targetUrl = urlOverride ?? systemConfigSheetUrl;
      const targetToken = tokenOverride ?? accessToken;
      if (!targetUrl || !targetToken) return false;
      const snap = latestSystemConfigRef.current;
      try {
        const res = await saveSystemConfigToSheet(targetUrl, targetToken, {
          seller: snap.seller,
          catalog: getFullCatalogSnapshot(),
          dailySeq: readDailySeqMap(),
          sheetLinks: {
            customersUrl: snap.sheetUrl,
            customersTab: snap.selectedSheetTab,
            quotationUrl: snap.quotationSheetUrl,
            quotationTab: snap.quotationSheetTab,
            quotationLookupUrl: snap.quotationLookupSheetUrl,
            historyStoreUrl: snap.historyStoreSheetUrl,
            historyLookupUrl: snap.historyLookupSheetUrl,
          },
          pdfPrefs: {
            fitToPages: snap.fitPdfToPages,
            targetPages: snap.targetPdfPages,
          },
          quotationDefaults: snap.quotationDefaults,
        });
        setSystemConfigMeta(res.metadata);
        setSystemConfigLastSyncedAt(res.updatedAt);
        setSystemConfigError(null);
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
    [accessToken, systemConfigSheetUrl]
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

          if (cfg.seller) {
            const nextSeller: SellerProfile = { ...DEFAULT_SELLER_PROFILE, ...cfg.seller };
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
            setFitPdfToPages(cfg.pdfPrefs.fitToPages);
            setTargetPdfPages(cfg.pdfPrefs.targetPages);
            savePdfExportPrefs(cfg.pdfPrefs);
          }
          if (cfg.quotationDefaults) {
            const nextDefaults: QuotationDefaults = {
              ...DEFAULT_QUOTATION_DEFAULTS,
              ...cfg.quotationDefaults,
            };
            setQuotationDefaults(nextDefaults);
            saveQuotationDefaults(nextDefaults);
          }
          if (cfg.sheetLinks) {
            const links = cfg.sheetLinks;
            if (links.customersUrl?.trim()) {
              saveGoogleSheetUrl(links.customersUrl);
              setSheetUrl(links.customersUrl);
            }
            if (links.customersTab?.trim()) {
              saveGoogleSheetTab(links.customersTab);
              setSelectedSheetTab(links.customersTab);
            }
            if (links.quotationUrl?.trim()) {
              saveQuotationSheetUrl(links.quotationUrl);
              setQuotationSheetUrl(links.quotationUrl);
            }
            if (links.quotationTab?.trim()) {
              saveQuotationSheetTab(links.quotationTab);
              setQuotationSheetTab(links.quotationTab);
            }
            if (links.quotationLookupUrl?.trim()) {
              saveQuotationLookupSheetUrl(links.quotationLookupUrl);
              setQuotationLookupSheetUrl(links.quotationLookupUrl);
            }
            if (links.historyStoreUrl?.trim()) {
              saveHistoryStoreSheetUrl(links.historyStoreUrl);
              setHistoryStoreSheetUrl(links.historyStoreUrl);
            }
            if (links.historyLookupUrl?.trim()) {
              saveHistoryLookupSheetUrl(links.historyLookupUrl);
              setHistoryLookupSheetUrl(links.historyLookupUrl);
            }
          }

          setSystemConfigLastSyncedAt(cfg.updatedAt);
          hasLoadedSystemConfigForUrlRef.current = targetUrl;
          window.setTimeout(() => {
            isHydratingSystemConfigRef.current = false;
          }, 100);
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
          targetTab || undefined
        );
        setQuotationSheetMeta(res.metadata);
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
    async (urlOverride?: string, tokenOverride?: string): Promise<boolean> => {
      const targetUrl = urlOverride ?? quotationLookupSheetUrl;
      const targetToken = tokenOverride ?? accessToken;
      if (!targetUrl || !targetToken) return false;

      setIsSyncingQuotationLookup(true);
      setQuotationLookupError(null);
      try {
        // Read-only fetch for duplicate detection; never writes or alters config on this sheet
        const res = await fetchQuotationHistoryFromSheet(targetUrl, targetToken);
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
    [accessToken, quotationLookupSheetUrl]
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
      if (c.draft) cachedById.set(c.id, c);
    }
    return indexQuotes.map((item) => {
      const prev = cachedById.get(item.id);
      if (prev?.draft && prev.updatedAt === item.updatedAt) {
        return {
          ...item,
          itemCount: prev.draft.items.length,
          draft: prev.draft,
        };
      }
      return item;
    });
  };

  const MAX_CACHED_LOOKUP_DRAFTS = 25;
  const primaryDraftLruRef = useRef<string[]>([]);
  const lookupDraftLruRef = useRef<string[]>([]);
  const syncedPrimaryQuotationKeyRef = useRef<string>('');
  const syncedQuotationLookupKeyRef = useRef<string>('');
  const syncedHistoryStoreKeyRef = useRef<string>('');
  const syncedHistoryLookupKeyRef = useRef<string>('');

  const applyDraftLru = useCallback(
    (
      quotes: ArchivedQuotation[],
      lruRef: React.MutableRefObject<string[]>,
      touchId: string | null,
      limit: number
    ): ArchivedQuotation[] => {
      const hydratedById = new Map<string, ArchivedQuotation>();
      for (const q of quotes) {
        if (q.draft) hydratedById.set(q.id, q);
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
        .sort((a, b) =>
          (a.updatedAt || a.quoteDate || '').localeCompare(b.updatedAt || b.quoteDate || '')
        );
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
      return quotes.map((q) => {
        if (evictedIds.has(q.id) && q.draft) {
          const { draft: _removed, ...indexOnly } = q;
          return { ...indexOnly, itemCount: 0 };
        }
        return q;
      });
    },
    []
  );

  const syncHistoryStoreFromSheet = useCallback(
    async (urlOverride?: string, tokenOverride?: string): Promise<boolean> => {
      const targetUrl = urlOverride ?? historyStoreSheetUrl;
      const targetToken = tokenOverride ?? accessToken;
      if (!targetUrl || !targetToken) return false;

      setIsSyncingHistoryStore(true);
      setHistoryStoreError(null);
      try {
        // Lightweight sync: fetch only columns A–C (id, updatedAt, compactIndex)
        const res = await fetchArchivedQuoteIndexFromSheet(targetUrl, targetToken);
        const merged = mergeIndexWithCachedDrafts(res.quotes, archivedQuotesRef.current);
        const capped = applyDraftLru(
          merged,
          primaryDraftLruRef,
          null,
          MAX_LOCAL_ARCHIVED_QUOTES
        );
        archivedQuotesRef.current = capped;
        setHistoryStoreMeta(res.metadata);
        setArchivedQuotes(capped);
        if (!saveArchivedQuotesToStorage(capped)) {
          setQuotationHistoryStatus({
            kind: 'warning',
            text: 'Bộ nhớ trình duyệt (localStorage) đã đầy nên không thể lưu bản đệm các đơn gần nhất trên máy. Dữ liệu trên Google Sheet vẫn an toàn.',
          });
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
    [accessToken, applyDraftLru, historyStoreSheetUrl]
  );

  const syncHistoryLookupFromSheet = useCallback(
    async (urlOverride?: string, tokenOverride?: string): Promise<boolean> => {
      const targetUrl = urlOverride ?? historyLookupSheetUrl;
      const targetToken = tokenOverride ?? accessToken;
      if (!targetUrl || !targetToken) return false;

      setIsSyncingHistoryLookup(true);
      setHistoryLookupError(null);
      try {
        // Read-only lightweight fetch (columns A–C only) for searching old orders
        const res = await fetchArchivedQuoteIndexFromSheet(targetUrl, targetToken);
        const merged = mergeIndexWithCachedDrafts(res.quotes, historyLookupQuotesRef.current);
        const capped = applyDraftLru(
          merged,
          lookupDraftLruRef,
          null,
          MAX_CACHED_LOOKUP_DRAFTS
        );
        syncedHistoryLookupKeyRef.current = `${targetToken}::${targetUrl}`;
        historyLookupQuotesRef.current = capped;
        setHistoryLookupMeta(res.metadata);
        setHistoryLookupQuotes(capped);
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
    [accessToken, applyDraftLru, historyLookupSheetUrl]
  );

  const ensureArchivedQuoteLoaded = useCallback(
    async (archived: ArchivedQuotation): Promise<ArchivedQuotation | null> => {
      const isLookup =
        archived.id.startsWith('lookup-') &&
        !archivedQuotesRef.current.some((q) => q.id === archived.id);
      const sheetId = isLookup ? archived.id.slice('lookup-'.length) : archived.id;

      if (archived.draft) {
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
        const loaded = await fetchArchivedQuoteDraftFromSheet(targetUrl, accessToken, {
          id: sheetId,
          ...(archived.rowNumber !== undefined ? { rowNumber: archived.rowNumber } : {}),
        });
        const hydrated: ArchivedQuotation = {
          ...archived,
          rowNumber: loaded.rowNumber,
          itemCount: loaded.draft.items.length,
          draft: loaded.draft,
        };
        if (isLookup) {
          const updatedLookup = historyLookupQuotesRef.current.map((q) =>
            q.id === sheetId
              ? {
                  ...q,
                  rowNumber: loaded.rowNumber,
                  itemCount: loaded.draft.items.length,
                  draft: loaded.draft,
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
          const cappedPrimary = applyDraftLru(
            updatedPrimary,
            primaryDraftLruRef,
            sheetId,
            MAX_LOCAL_ARCHIVED_QUOTES
          );
          archivedQuotesRef.current = cappedPrimary;
          setArchivedQuotes(cappedPrimary);
          saveArchivedQuotesToStorage(cappedPrimary);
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
    [accessToken, applyDraftLru, historyLookupSheetUrl, historyStoreSheetUrl]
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

  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
        setNeedsAuth(false);
      },
      (user) => {
        setGoogleUser(user);
        setAccessToken(null);
        setNeedsAuth(true);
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
    if (activeTab !== 'quotation' || !accessToken || !quotationSheetUrl) return;
    const key = `${accessToken}::${quotationSheetUrl}::${quotationSheetTab}`;
    if (syncedPrimaryQuotationKeyRef.current === key) return;
    syncedPrimaryQuotationKeyRef.current = key;
    void syncQuotationSheetMeta(quotationSheetUrl, accessToken, quotationSheetTab);
  }, [activeTab, accessToken, quotationSheetUrl, quotationSheetTab, syncQuotationSheetMeta]);

  useEffect(() => {
    if (activeTab !== 'quotation' || !accessToken || !historyStoreSheetUrl) return;
    const key = `${accessToken}::${historyStoreSheetUrl}`;
    if (syncedHistoryStoreKeyRef.current === key) return;
    syncedHistoryStoreKeyRef.current = key;
    void syncHistoryStoreFromSheet(historyStoreSheetUrl, accessToken);
  }, [activeTab, accessToken, historyStoreSheetUrl, syncHistoryStoreFromSheet]);

  // Defer read-only quotation lookup sheet slightly so primary sheets finish first
  useEffect(() => {
    if (activeTab !== 'quotation' || !accessToken || !quotationLookupSheetUrl) return;
    const key = `${accessToken}::${quotationLookupSheetUrl}`;
    if (syncedQuotationLookupKeyRef.current === key) return;
    const timer = window.setTimeout(() => {
      syncedQuotationLookupKeyRef.current = key;
      void syncQuotationLookupFromSheet(quotationLookupSheetUrl, accessToken);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [activeTab, accessToken, quotationLookupSheetUrl, syncQuotationLookupFromSheet]);

  const ensureHistoryLookupSynced = useCallback(() => {
    if (!accessToken || !historyLookupSheetUrl) return;
    const key = `${accessToken}::${historyLookupSheetUrl}`;
    if (syncedHistoryLookupKeyRef.current === key) return;
    syncedHistoryLookupKeyRef.current = key;
    void syncHistoryLookupFromSheet(historyLookupSheetUrl, accessToken);
  }, [accessToken, historyLookupSheetUrl, syncHistoryLookupFromSheet]);

  useEffect(() => {
    if (
      accessToken &&
      systemConfigSheetUrl &&
      hasLoadedSystemConfigForUrlRef.current !== systemConfigSheetUrl
    ) {
      void syncSystemConfigFromSheet(systemConfigSheetUrl, accessToken);
    }
  }, [accessToken, systemConfigSheetUrl, syncSystemConfigFromSheet]);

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
    quotationSheetUrl,
    quotationSheetTab,
    quotationLookupSheetUrl,
    historyStoreSheetUrl,
    historyLookupSheetUrl,
    fitPdfToPages,
    targetPdfPages,
    quotationDefaults,
    pushSystemConfigToSheet,
  ]);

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

    saveGoogleSheetUrl('');
    saveGoogleSheetTab('');
    setSheetUrl('');
    setSelectedSheetTab('');
    setSheetMeta(null);
    setSheetSyncError(null);

    saveQuotationSheetUrl('');
    saveQuotationSheetTab('');
    setQuotationSheetUrl('');
    setQuotationSheetTab('');
    setQuotationSheetMeta(null);
    setQuotationSheetError(null);
    setQuotationHistoryStatus(null);

    saveQuotationLookupSheetUrl('');
    setQuotationLookupSheetUrl('');
    setQuotationLookupMeta(null);
    setQuotationLookupError(null);
    setQuotationLookupHistory([]);

    saveHistoryStoreSheetUrl('');
    setHistoryStoreSheetUrl('');
    setHistoryStoreMeta(null);
    setHistoryStoreError(null);

    saveHistoryLookupSheetUrl('');
    setHistoryLookupSheetUrl('');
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

    saveSystemConfigSheetUrl('');
    setSystemConfigSheetUrl('');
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
      setCustomers(loadSavedCustomers());
      return;
    }
    const tabToUse = nextTab ?? '';
    setSelectedSheetTab(tabToUse);
    saveGoogleSheetTab(tabToUse);
    if (accessToken) {
      void syncFromGoogleSheet(nextUrl, accessToken, tabToUse);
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
      syncedHistoryLookupKeyRef.current = `${accessToken}::${nextUrl}`;
      void syncHistoryLookupFromSheet(nextUrl, accessToken);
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
    saveCustomersToStorage(nextList);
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
        await updateCustomerRowInSheet({
          spreadsheetId: liveSheet.metadata.spreadsheetId,
          sheetId: liveSheet.metadata.sheetId,
          sheetTitle: liveSheet.metadata.sheetTitle,
          rowNumber: options.overwriteRowNumber,
          accessToken,
          row: {
            dateAdded: input.dateAdded,
            addedBy: input.addedBy,
            taxCode: input.taxCode,
            companyName: input.companyName,
            address: input.address,
            phone: input.phone,
            email: input.email,
          },
        });
        await syncFromGoogleSheet(sheetUrl, accessToken, liveSheet.metadata.sheetTitle);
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
        },
      });
      await syncFromGoogleSheet(sheetUrl, accessToken, appended.metadata.sheetTitle);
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
    if (accessToken && sheetMeta && customer.id.startsWith('gs-')) {
      setIsSyncingSheet(true);
      setSheetSyncError(null);
      try {
        await deleteCustomerRowFromSheet({
          spreadsheetId: sheetMeta.spreadsheetId,
          sheetId: sheetMeta.sheetId,
          rowNumber: customer.rowNumber,
          accessToken,
        });
        await syncFromGoogleSheet(sheetUrl, accessToken, sheetMeta.sheetTitle);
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
      saveCustomersToStorage(next);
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
    setSeller(next);
    saveSellerProfile(next);
  }

  function handleUseCustomerForQuote(customer: {
    id?: string;
    taxCode: string;
    companyName: string;
    address: string;
    phone: string;
    email: string;
  }) {
    const { contact, phone } = parseCustomerContactAndPhone(customer.phone);
    const prev = quoteDraft;
    let nextQueue = quotationQueue;
    let stashedCurrent = false;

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
      saveQuotationQueueToStorage(nextQueue);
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
      quotationHistory,
      nextQueue
    );
    const nextQuoteNumber = buildQuotationCode(customer.companyName, freshDraft.quoteDate, seq);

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
      stashedCurrent
        ? {
            kind: 'success',
            text: `Đã đưa báo giá "${prev.quoteNumber || 'Chưa đặt số'}" đang làm dở vào hàng chờ và mở báo giá mới "${nextQuoteNumber}" cho ${customer.companyName || 'khách hàng mới'}.`,
          }
        : null
    );
    setActiveTab('quotation');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleJumpToCustomers() {
    setActiveTab('lookup');
    window.setTimeout(() => {
      customersSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  }

  function openPdfPageSelectModal() {
    const targetEl = printSheetRef.current;
    if (!targetEl) {
      setPdfStatus({
        kind: 'error',
        text: 'Không tìm thấy khung xem trước báo giá để xuất PDF.',
      });
      return;
    }
    const { breaksPx, sourceHeightPx } = pageBreakConfigRef.current;
    const effectiveHeight =
      sourceHeightPx > 0 ? sourceHeightPx : targetEl.clientHeight || targetEl.scrollHeight;
    const validBreaks = breaksPx.filter((b) => b > 10 && b < effectiveHeight - 8);
    const totalPages = validBreaks.length + 1;

    if (totalPages <= 1) {
      void handleExportQuotationPdf();
      return;
    }

    setPdfModalTotalPages(totalPages);
    setPdfPageMode('custom');
    setPdfPageRangeInput('1');
    setIsPdfPageModalOpen(true);
  }

  async function handleExportQuotationPdf(selectedPages?: number[]) {
    const targetEl = printSheetRef.current;
    if (!targetEl) {
      setPdfStatus({
        kind: 'error',
        text: 'Không tìm thấy khung xem trước báo giá để xuất PDF.',
      });
      return;
    }

    const { breaksPx, sourceHeightPx } = pageBreakConfigRef.current;
    const effectiveHeight =
      sourceHeightPx > 0 ? sourceHeightPx : targetEl.clientHeight || targetEl.scrollHeight;

    setIsPdfPageModalOpen(false);
    setIsExportingPdf(true);
    setPdfStatus(null);
    try {
      const fileName = await exportElementToA4Pdf(targetEl, quoteDraft.quoteNumber, {
        pageBreakPositionsPx: breaksPx,
        sourceHeightPx: effectiveHeight,
        ...(selectedPages && selectedPages.length > 0 ? { selectedPages } : {}),
      });
      const validBreaks = breaksPx.filter((b) => b > 10 && b < effectiveHeight - 8);
      const totalPages = validBreaks.length + 1;
      const exportedLabel =
        selectedPages && selectedPages.length > 0 && selectedPages.length < totalPages
          ? `trang ${selectedPages.join(', ')}`
          : totalPages > 1
            ? `${totalPages} trang`
            : '1 trang';
      setPdfStatus({
        kind: 'success',
        text: `Đã xuất file "${fileName}" (${exportedLabel}).`,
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
    } else {
      openPdfPageSelectModal();
    }
  }

  const getNextQuoteSeq = useCallback(
    (isoDate: string, customerName: string, customerTaxCode = '') =>
      getDailyCompanyQuoteSequence(
        isoDate,
        customerName,
        customerTaxCode,
        quotationHistory,
        quotationQueue
      ),
    [quotationHistory, quotationQueue]
  );

  function handleNewQuoteNumber() {
    const prev = quoteDraft;
    const targetDate = prev.quoteDate || formatIsoToday();
    const targetYyMmDd = formatIsoToYyMmDd(targetDate);
    const displayedSeq = extractSequenceFromQuoteCode(prev.quoteNumber, targetYyMmDd) ?? 1;

    let nextQueue = quotationQueue;
    let stashedCurrent = false;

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
      saveQuotationQueueToStorage(nextQueue);
      stashedCurrent = true;
    }

    const computedNext = getDailyCompanyQuoteSequence(
      targetDate,
      prev.customerName,
      prev.customerTaxCode,
      quotationHistory,
      nextQueue
    );
    const nextSeq = Math.max(displayedSeq + 1, computedNext);
    if (prev.customerName.trim()) {
      setCompanyQuoteNextSequence(targetDate, prev.customerName, nextSeq);
      void pushAppConfigToSheet();
    }

    const nextQuoteNumber = buildQuotationCode(prev.customerName, targetDate, nextSeq);
    setQuoteDraft({
      ...prev,
      quoteDate: targetDate,
      quoteNumber: nextQuoteNumber,
    });
    setPdfStatus(null);
    setQuotationHistoryStatus({
      kind: stashedCurrent ? 'success' : 'info',
      text: stashedCurrent
        ? `Đã đưa báo giá "${prev.quoteNumber || 'Chưa đặt số'}" vào hàng chờ và mở số báo giá mới "${nextQuoteNumber}".`
        : `Đã mở số báo giá mới "${nextQuoteNumber}".`,
    });
  }

  function handleLoadHistoryQuote(group: GroupedQuotationHistory, mode: 'duplicate' | 'reopen') {
    const matchedCustomer = group.customerTaxCode
      ? customers.find((c) => isSameTaxCode(c.taxCode, group.customerTaxCode))
      : undefined;

    const todayIso = formatIsoToday();
    const historyIso = parseViDateToIso(group.quoteDate) ?? todayIso;
    const targetDate = mode === 'duplicate' ? todayIso : historyIso;
    let quoteNumber: string;
    if (mode === 'duplicate') {
      const nextSeq = getDailyCompanyQuoteSequence(
        todayIso,
        group.customerName,
        group.customerTaxCode,
        quotationHistory,
        quotationQueue
      );
      quoteNumber = buildQuotationCode(group.customerName, todayIso, nextSeq);
      recordUsedCompanyQuoteSequence(todayIso, group.customerName, nextSeq);
      void pushAppConfigToSheet();
    } else {
      quoteNumber = group.quoteNumber || buildQuotationCode(group.customerName, targetDate, 1);
    }

    const baseTime = Date.now();
    const mappedItems: QuotationItem[] = group.items.map((rec, idx) => {
      const { vatRate, vatIncluded } = parseVatLabel(rec.vatLabel);
      const parsedQty = Number.parseFloat(String(rec.quantity).replace(',', '.'));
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
          rec.supplierUnitPrice && rec.supplierUnitPrice > 0 ? String(rec.supplierUnitPrice) : '',
        supplierQty: rec.supplierQty ?? '',
        supplierWeight: rec.supplierWeight ?? '',
        supplierWeightManual: Boolean(rec.supplierWeight),
        supplierPriceMode: rec.supplierPriceMode ?? 'pcs',
        supplierVatRate: vatRate,
        supplierVatIncluded: false,
        itemNote: '',
      };
    });

    setQuoteDraft({
      documentTitle: quotationDefaults.documentTitle,
      quoteNumber,
      quoteDate: targetDate,
      validDays: 3,
      vatRate: 10,
      notes: quotationDefaults.notes,
      customerId: matchedCustomer?.id ?? null,
      customerName: group.customerName || matchedCustomer?.companyName || '',
      customerTaxCode: group.customerTaxCode || matchedCustomer?.taxCode || '',
      customerAddress: matchedCustomer?.address ?? '',
      ...(() => {
        const parsed = parseCustomerContactAndPhone(matchedCustomer?.phone);
        return {
          customerContact: parsed.contact,
          customerPhone: parsed.phone,
        };
      })(),
      customerEmail: matchedCustomer?.email ?? '',
      deliveryTime: quotationDefaults.deliveryTime,
      deliveryLocation: quotationDefaults.deliveryLocation,
      origin: quotationDefaults.origin,
      paymentMethod: quotationDefaults.paymentMethod,
      paymentTerm: quotationDefaults.paymentTerm,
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
          ? `Đã nhân bản báo giá cũ "${group.quoteNumber}" thành báo giá mới "${quoteNumber}".`
          : `Đã mở lại báo giá "${quoteNumber}".`,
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
    if (mode === 'duplicate') {
      const nextSeq = getDailyCompanyQuoteSequence(
        todayIso,
        clonedDraft.customerName,
        clonedDraft.customerTaxCode,
        quotationHistory,
        quotationQueue
      );
      const quoteNumber = buildQuotationCode(clonedDraft.customerName, todayIso, nextSeq);
      recordUsedCompanyQuoteSequence(todayIso, clonedDraft.customerName, nextSeq);
      void pushAppConfigToSheet();
      clonedDraft.quoteDate = todayIso;
      clonedDraft.quoteNumber = quoteNumber;
      clonedDraft.items = clonedDraft.items.map((it, idx) => ({
        ...it,
        id: `item-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      }));
    }
    setQuoteDraft(clonedDraft);
    setPdfStatus(null);
    setQuotationHistoryStatus({
      kind: 'success',
      text:
        mode === 'duplicate'
          ? `Đã nhân bản đầy đủ báo giá "${archived.quoteNumber}" thành "${clonedDraft.quoteNumber}".`
          : `Đã mở lại đầy đủ báo giá "${clonedDraft.quoteNumber}".`,
    });
  }

  function handleQueueCurrentQuote() {
    if (!isDraftMeaningful(quoteDraft)) {
      setQuotationHistoryStatus({
        kind: 'info',
        text: 'Báo giá hiện tại đang trống, chưa có thông tin khách hàng hay hạng mục để đưa vào hàng chờ.',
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
    saveQuotationQueueToStorage(nextQueue);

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
    setQuoteDraft(createEmptyQuotationDraft(quotationDefaults));
    setPdfStatus(null);
    setQuotationHistoryStatus({
      kind: 'success',
      text: `Đã đưa báo giá "${entry.draft.quoteNumber || 'Chưa đặt số'}" vào hàng chờ và mở một báo giá trống mới.`,
    });
  }

  function handleResumeQueuedQuote(queueId: string) {
    const target = quotationQueue.find((q) => q.id === queueId);
    if (!target) return;

    const remaining = quotationQueue.filter((q) => q.id !== queueId);
    let nextQueue = remaining;
    let stashedCurrent = false;

    if (isDraftMeaningful(quoteDraft)) {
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
    saveQuotationQueueToStorage(nextQueue);
    setQuoteDraft(JSON.parse(JSON.stringify(target.draft)) as QuotationDraft);
    setPdfStatus(null);
    setQuotationHistoryStatus({
      kind: 'info',
      text: stashedCurrent
        ? `Đã mở lại báo giá "${target.draft.quoteNumber}" và tạm cất báo giá đang làm dở vào hàng chờ.`
        : `Đã mở lại báo giá "${target.draft.quoteNumber}" từ hàng chờ.`,
    });
  }

  function handleDeleteQueuedQuote(queueId: string) {
    const nextQueue = quotationQueue.filter((q) => q.id !== queueId);
    setQuotationQueue(nextQueue);
    saveQuotationQueueToStorage(nextQueue);
  }

  async function handleSaveQuotationHistory(): Promise<boolean> {
    const parts = quoteDraft.quoteDate.split('-');
    const quoteDateVi =
      parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : quoteDraft.quoteDate;

    const validItems = quoteDraft.items.filter(
      (item) =>
        item.name.trim().length > 0 ||
        (item.materialGrade ?? '').trim().length > 0 ||
        (item.materialShape ?? '').trim().length > 0 ||
        Number(item.unitPrice) > 0 ||
        (item.unitPriceInput ?? '').trim().length > 0
    );

    if (validItems.length === 0) {
      setQuotationHistoryStatus({
        kind: 'error',
        text: 'Chưa có hạng mục nào để lưu. Vui lòng nhập tên hạng mục hoặc chọn Mác vật liệu / Dạng vật liệu trước.',
      });
      return false;
    }

    if (accessToken && quotationSheetUrl) {
      const missingShape = validItems.some((item) => !(item.materialShape ?? '').trim());
      if (missingShape) {
        setQuotationHistoryStatus({
          kind: 'error',
          text: 'Vui lòng chọn "Dạng vật liệu" cho từng hạng mục trước khi lưu vào Google Sheet.',
        });
        return false;
      }
    }

    const rows: Array<Omit<QuotationHistoryRecord, 'id' | 'rowNumber'>> = validItems.map(
      (item) => {
        const qtyEval = item.quantityInput?.trim()
          ? evaluatePriceFormula(item.quantityInput)
          : null;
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
        const vatRate = item.vatRate ?? quoteDraft.vatRate ?? 10;
        const vatIncluded = Boolean(item.vatIncluded);
        const unitVatAmount = vatIncluded ? 0 : Math.round((price * vatRate) / 100);
        const lineTotal = qty * (price + unitVatAmount);
        const supplierCalc = computeSupplierAmounts(item, quoteDraft.vatRate);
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
          quoteNumber: quoteDraft.quoteNumber.trim(),
          customerTaxCode: quoteDraft.customerTaxCode.trim(),
          customerName: quoteDraft.customerName.trim(),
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
      }
    );

    const hasStructuredLink = Boolean(quotationSheetUrl.trim());
    const hasStructuredLookupLink = Boolean(quotationLookupSheetUrl.trim());
    const hasHistoryStoreLink = Boolean(historyStoreSheetUrl.trim());
    const hasHistoryLookupLink = Boolean(historyLookupSheetUrl.trim());
    const canSaveStructured = Boolean(accessToken && hasStructuredLink);
    const canSaveArchive = Boolean(accessToken && hasHistoryStoreLink);

    // Keep a full-fidelity archived copy ready for localStorage & cloud archive;
    // when the structured sheet link is disconnected, wipe Mác/Dạng/NCC fields in the saved copy.
    let draftGrandTotal = 0;
    for (const item of quoteDraft.items) {
      draftGrandTotal += computeLineAmounts(item, quoteDraft.vatRate).lineTotal;
    }
    const archivedDraft = JSON.parse(JSON.stringify(quoteDraft)) as QuotationDraft;
    if (!hasStructuredLink) {
      archivedDraft.items = archivedDraft.items.map((item) => ({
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
        supplierCollapsed: false,
        supplierPriceMode: 'pcs',
      }));
    }
    const archivedRecord: ArchivedQuotation = {
      id: buildArchivedQuoteId(quoteDraft),
      ...(hasHistoryStoreLink ? { sourceSheetUrl: historyStoreSheetUrl } : {}),
      updatedAt: new Date().toISOString(),
      quoteNumber: quoteDraft.quoteNumber.trim(),
      quoteDate: quoteDraft.quoteDate.trim(),
      customerName: quoteDraft.customerName.trim(),
      customerTaxCode: quoteDraft.customerTaxCode.trim(),
      itemCount: quoteDraft.items.length,
      totalAmount: Math.round(draftGrandTotal),
      draft: archivedDraft,
    };

    const persistLocalArchive = (recordToSave: ArchivedQuotation = archivedRecord): boolean => {
      const merged = [
        recordToSave,
        ...archivedQuotes.filter((a) => a.id !== recordToSave.id),
      ];
      const nextArchivedLocal = canSaveArchive
        ? applyDraftLru(
            merged,
            primaryDraftLruRef,
            recordToSave.id,
            MAX_LOCAL_ARCHIVED_QUOTES
          )
        : merged.slice(0, MAX_LOCAL_ARCHIVED_QUOTES);
      archivedQuotesRef.current = nextArchivedLocal;
      setArchivedQuotes(nextArchivedLocal);
      return saveArchivedQuotesToStorage(nextArchivedLocal);
    };

    if (!canSaveStructured && !canSaveArchive) {
      const existingArchive = archivedQuotes.find((a) => a.id === archivedRecord.id);
      const archiveSame =
        Boolean(existingArchive?.draft) &&
        JSON.stringify(existingArchive?.draft) === JSON.stringify(archivedRecord.draft);

      const shouldTrackLocalRows = hasStructuredLink || hasStructuredLookupLink;
      if (!shouldTrackLocalRows) {
        if (archiveSame) {
          setQuotationHistoryStatus({
            kind: 'warning',
            text: `Không có thay đổi nào để lưu — báo giá "${quoteDraft.quoteNumber || 'Chưa đặt số'}" ngày ${quoteDateVi} trùng khớp hoàn toàn với dữ liệu đã lưu trên trình duyệt.`,
          });
          return false;
        }
        const savedLocalOk = persistLocalArchive();
        if (quoteDraft.customerName.trim()) {
          const usedYyMmDd = formatIsoToYyMmDd(quoteDraft.quoteDate || formatIsoToday());
          const usedSeq = extractSequenceFromQuoteCode(quoteDraft.quoteNumber, usedYyMmDd) ?? 1;
          recordUsedCompanyQuoteSequence(
            quoteDraft.quoteDate || formatIsoToday(),
            quoteDraft.customerName,
            usedSeq
          );
        }
        const totalLocal = Math.min(
          archivedQuotes.filter((a) => a.id !== archivedRecord.id).length + 1,
          MAX_LOCAL_ARCHIVED_QUOTES
        );
        if (!savedLocalOk) {
          setQuotationHistoryStatus({
            kind: 'warning',
            text: 'Không lưu được vào bộ nhớ trình duyệt (localStorage có thể đã đầy). Hãy kết nối Google Sheet hoặc giảm dung lượng ảnh logo / đơn cũ.',
          });
          return false;
        }
        setQuotationHistoryStatus({
          kind: 'success',
          text: `Đã lưu đơn báo giá "${quoteDraft.quoteNumber || 'Chưa đặt số'}" trên trình duyệt (${totalLocal}/${MAX_LOCAL_ARCHIVED_QUOTES} đơn gần nhất).`,
        });
        return false;
      }

      const normKey = (qDate: string, qNo: string) => {
        const num = qNo.trim().normalize('NFC').toLocaleUpperCase('vi');
        return num ? `${qDate.trim()}||${num}` : '';
      };
      const rowSig = (r: Omit<QuotationHistoryRecord, 'id' | 'rowNumber'>) =>
        [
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

      const existingSigs = new Set(quotationHistory.map((r) => rowSig(r)));
      const allExactMatch = rows.every((r) => existingSigs.has(rowSig(r)));

      if (allExactMatch && archiveSame) {
        setQuotationHistoryStatus({
          kind: 'warning',
          text: `Không có thay đổi nào để lưu — báo giá "${quoteDraft.quoteNumber || 'Chưa đặt số'}" ngày ${quoteDateVi} trùng khớp hoàn toàn với dữ liệu đã lưu.`,
        });
        return false;
      }

      persistLocalArchive();
      const nextLocal = [...quotationHistory];
      const consumedLocal = new Set<number>();
      let localAdded = 0;
      let localUpdated = 0;
      const now = Date.now();
      for (let i = 0; i < rows.length; i++) {
        const incoming = rows[i]!;
        const key = normKey(incoming.quoteDate, incoming.quoteNumber);
        const exactIdx = nextLocal.findIndex(
          (r, idx) => !consumedLocal.has(idx) && rowSig(r) === rowSig(incoming)
        );
        if (exactIdx >= 0) {
          consumedLocal.add(exactIdx);
          continue;
        }
        const sameQuoteIdx = key
          ? nextLocal.findIndex(
              (r, idx) => !consumedLocal.has(idx) && normKey(r.quoteDate, r.quoteNumber) === key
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
      if (quoteDraft.customerName.trim()) {
        const usedYyMmDd = formatIsoToYyMmDd(quoteDraft.quoteDate || formatIsoToday());
        const usedSeq = extractSequenceFromQuoteCode(quoteDraft.quoteNumber, usedYyMmDd) ?? 1;
        recordUsedCompanyQuoteSequence(
          quoteDraft.quoteDate || formatIsoToday(),
          quoteDraft.customerName,
          usedSeq
        );
      }
      setQuotationHistoryStatus({
        kind: 'info',
        text: `Đã lưu tạm trong phiên làm việc hiện tại (${localAdded} thêm mới, ${localUpdated} cập nhật). Hãy đăng nhập Google và kết nối Google Sheet để đồng bộ.`,
      });
      return false;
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
              appended.metadata.sheetTitle
            );
            setQuotationSheetMeta(refreshed.metadata);
            setQuotationSheetTab(refreshed.metadata.sheetTitle);
            saveQuotationSheetTab(refreshed.metadata.sheetTitle);
            setQuotationHistory(refreshed.records);
            if (quoteDraft.customerName.trim()) {
              const usedYyMmDd = formatIsoToYyMmDd(quoteDraft.quoteDate || formatIsoToday());
              const usedSeq = extractSequenceFromQuoteCode(quoteDraft.quoteNumber, usedYyMmDd) ?? 1;
              recordUsedCompanyQuoteSequence(
                quoteDraft.quoteDate || formatIsoToday(),
                quoteDraft.customerName,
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
          const res = await upsertArchivedQuoteToSheet(
            historyStoreSheetUrl,
            accessToken,
            archivedRecord
          );
          savedArchivedRecord = {
            ...archivedRecord,
            rowNumber: res.rowNumber,
            sourceSheetUrl: historyStoreSheetUrl,
          };
          setHistoryStoreMeta(res.metadata);
          if (res.mode === 'created') {
            archiveChanged = true;
            if (!hasStructuredLink && !hasStructuredLookupLink) {
              const totalLocal = Math.min(
                archivedQuotes.filter((a) => a.id !== archivedRecord.id).length + 1,
                MAX_LOCAL_ARCHIVED_QUOTES
              );
              messages.push(
                `Đã lưu đơn báo giá vào Sheet Lưu và Tra cứu Đơn hàng (trình duyệt lưu ${totalLocal}/${MAX_LOCAL_ARCHIVED_QUOTES} đơn gần nhất)`
              );
            } else {
              messages.push('Đã lưu bản đầy đủ vào Sheet Lịch sử Báo giá');
            }
          } else if (res.mode === 'updated') {
            archiveChanged = true;
            if (!hasStructuredLink && !hasStructuredLookupLink) {
              const totalLocal = Math.min(
                archivedQuotes.filter((a) => a.id !== archivedRecord.id).length + 1,
                MAX_LOCAL_ARCHIVED_QUOTES
              );
              messages.push(
                `Đã cập nhật đơn báo giá trong Sheet Lưu và Tra cứu Đơn hàng (trình duyệt lưu ${totalLocal}/${MAX_LOCAL_ARCHIVED_QUOTES} đơn gần nhất)`
              );
            } else {
              messages.push('Đã cập nhật bản đầy đủ trong Sheet Lịch sử Báo giá');
            }
          }
        } catch (err) {
          if (err instanceof SheetsAuthError) authFailed = true;
          errors.push(
            err instanceof Error ? err.message : 'Không lưu được vào Sheet Lịch sử Báo giá.'
          );
        }
      } else if (!hasHistoryStoreLink && !hasHistoryLookupLink && structuredChanged) {
        const totalLocal = Math.min(
          archivedQuotes.filter((a) => a.id !== archivedRecord.id).length + 1,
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
        setQuotationHistoryStatus({ kind: 'error', text: errors.join(' | ') });
        return false;
      } else if (errors.length > 0) {
        const savedLocalOk = persistLocalArchive(savedArchivedRecord);
        const quotaNote = !savedLocalOk
          ? ' Lưu ý: bộ nhớ trình duyệt đã đầy nên chưa lưu bản đệm trên máy.'
          : '';
        setQuotationHistoryStatus({
          kind: 'info',
          text: `${messages.join('. ')}. Lưu ý lỗi: ${errors.join(' | ')}.${quotaNote}`,
        });
        return false;
      } else if (!structuredChanged && !archiveChanged) {
        setQuotationHistoryStatus({
          kind: 'warning',
          text: `Không có thay đổi nào để lưu — báo giá "${quoteDraft.quoteNumber || 'Chưa đặt số'}" ngày ${quoteDateVi} đã tồn tại giống hệt trên Google Sheet.`,
        });
        return false;
      } else {
        const savedLocalOk = persistLocalArchive(savedArchivedRecord);
        if (quoteDraft.customerName.trim() && archiveChanged && !structuredChanged) {
          const usedYyMmDd = formatIsoToYyMmDd(quoteDraft.quoteDate || formatIsoToday());
          const usedSeq = extractSequenceFromQuoteCode(quoteDraft.quoteNumber, usedYyMmDd) ?? 1;
          recordUsedCompanyQuoteSequence(
            quoteDraft.quoteDate || formatIsoToday(),
            quoteDraft.customerName,
            usedSeq
          );
          void pushAppConfigToSheet();
        }
        setQuotationHistoryStatus({
          kind: savedLocalOk ? 'success' : 'warning',
          text: savedLocalOk
            ? `${messages.join('. ')}.`
            : `${messages.join('. ')}. Lưu ý: bộ nhớ trình duyệt (localStorage) đã đầy nên không lưu được bản đệm trên máy.`,
        });
        return !authFailed;
      }
    } finally {
      setIsSavingQuotationHistory(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F6FAFB] text-[#16232E]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onJumpToCustomers={handleJumpToCustomers}
        onPrimaryAction={handleTopBarAction}
        customerCount={customers.length}
        isExportingPdf={isExportingPdf}
      />

      {tokenExpiryNotice && (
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
      )}

      <main>
        {activeTab === 'lookup' ? (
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
            onCheckExistingTaxCode={checkTaxCodeInSheet}
            onSaveCustomer={handleSaveCustomer}
            onDeleteCustomer={handleDeleteCustomer}
            onRefreshCustomers={handleRefreshCustomers}
            onUseCustomerForQuote={handleUseCustomerForQuote}
            customersSectionRef={customersSectionRef}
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
            onSaveCustomer={(payload) => handleSaveCustomer(payload)}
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
            printSheetRef={printSheetRef}
            isExportingPdf={isExportingPdf}
            pdfStatus={pdfStatus}
            onExportPdf={openPdfPageSelectModal}
            onPageBreaksChange={(breaksPx, sourceHeightPx) => {
              pageBreakConfigRef.current = { breaksPx, sourceHeightPx };
            }}
            onPrintPage={handlePrintQuotationPage}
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
                syncedHistoryStoreKeyRef.current = `${accessToken}::${historyStoreSheetUrl}`;
                void syncHistoryStoreFromSheet(historyStoreSheetUrl, accessToken);
              }
              if (historyLookupSheetUrl) {
                invalidateSpreadsheetMetadataCache(historyLookupSheetUrl);
                syncedHistoryLookupKeyRef.current = `${accessToken}::${historyLookupSheetUrl}`;
                void syncHistoryLookupFromSheet(historyLookupSheetUrl, accessToken);
              }
            }}
            onEnsureHistoryLookupSynced={ensureHistoryLookupSynced}
            archivedQuotes={mergedArchivedQuotes}
            quotationHistory={mergedQuotationHistory}
            isSavingQuotationHistory={isSavingQuotationHistory}
            quotationHistoryStatus={quotationHistoryStatus}
            onSaveQuotationHistory={() => handleSaveQuotationHistory()}
            onLoadHistoryQuote={handleLoadHistoryQuote}
            onLoadArchivedQuote={handleLoadArchivedQuote}
            onEnsureArchivedLoaded={ensureArchivedQuoteLoaded}
            quotationQueue={quotationQueue}
            onQueueCurrentQuote={handleQueueCurrentQuote}
            onResumeQueuedQuote={handleResumeQueuedQuote}
            onDeleteQueuedQuote={handleDeleteQueuedQuote}
          />
        )}
      </main>

      {isPdfPageModalOpen &&
        (() => {
          const customParse =
            pdfPageMode === 'custom'
              ? parsePageRangeInput(pdfPageRangeInput, pdfModalTotalPages)
              : null;
          const canExport = pdfPageMode === 'all' || (customParse !== null && !customParse.error);

          return (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="pdf-page-select-title"
              className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 p-4"
              onClick={() => setIsPdfPageModalOpen(false)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setIsPdfPageModalOpen(false);
              }}
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (pdfPageMode === 'all') {
                    void handleExportQuotationPdf();
                  } else if (customParse && !customParse.error) {
                    void handleExportQuotationPdf(customParse.pages);
                  }
                }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-xl border border-[#DCE6EA] bg-white p-5 shadow-xl"
              >
                <h2 id="pdf-page-select-title" className="text-base font-semibold text-[#16232E]">
                  Chọn trang xuất PDF
                </h2>
                <p className="mt-1 text-xs text-[#556877]">
                  Hiện có{' '}
                  <span className="font-mono font-semibold text-[#16232E] tabular-nums">
                    {pdfModalTotalPages}
                  </span>{' '}
                  trang theo các thanh ngắt trang trên bản xem trước.
                </p>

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
                      ) : pdfPageMode === 'custom' && customParse && customParse.pages.length > 0 ? (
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

                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPdfPageModalOpen(false)}
                    className="h-9 rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7]"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={!canExport || isExportingPdf}
                    className="h-9 rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-55"
                  >
                    Xuất PDF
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
    </div>
  );
}
