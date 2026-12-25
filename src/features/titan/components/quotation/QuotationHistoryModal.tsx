import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FolderOpen,
  History,
  Info,
  Loader2,
  RefreshCw,
  Save,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { SheetMetadata } from '../../services/googleSheets';
import { MAX_LOCAL_ARCHIVED_QUOTES, normalizeSearchText } from '../../services/taxLookup';
import type {
  ArchivedQuotation,
  QuotationDefaults,
  QuotationDraft,
  QuotationHistoryRecord,
  QuotationItem,
  SavedCustomer,
  SellerProfile,
} from '../../types/business';
import { getDefaultDensityForGrade } from '../../utils/materialCatalog';
import { formatIsoToday, formatVnd, isSameTaxCode } from '../../utils/vietnameseMoney';
import { GoogleSignInButton } from '../GoogleSignInButton';
import { HistoryQuotePreviewModal } from './HistoryQuotePreviewModal';
import {
  computeLineAmounts,
  groupQuotationHistory,
  parseCustomerContactAndPhone,
  parseVatLabel,
  parseViDateToIso,
  type GroupedQuotationHistory,
} from './quotationHelpers';

export type QuoteStorageModalTab = 'save' | 'history';

interface QuotationHistoryModalProps {
  open: boolean;
  initialTab?: QuoteStorageModalTab;
  needsAuth: boolean;
  isLoggingIn: boolean;
  onGoogleLogin: () => Promise<unknown>;
  draft: QuotationDraft;
  seller: SellerProfile;
  quotationDefaults: QuotationDefaults;
  customers: SavedCustomer[];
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
  isSavingQuotationHistory: boolean;
  quotationHistoryStatus: { kind: 'success' | 'error' | 'warning' | 'info'; text: string } | null;
  onSaveQuotationHistory: () => Promise<boolean> | void;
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
  archivedQuotes: ArchivedQuotation[];
  history: QuotationHistoryRecord[];
  onClose: () => void;
  onDuplicateHistory: (group: GroupedQuotationHistory) => void;
  onReopenHistory: (group: GroupedQuotationHistory) => void;
  onDuplicateArchived: (archived: ArchivedQuotation) => void;
  onReopenArchived: (archived: ArchivedQuotation) => void;
  onEnsureArchivedLoaded: (archived: ArchivedQuotation) => Promise<ArchivedQuotation | null>;
}

type MergedEntry =
  | {
      kind: 'archived';
      key: string;
      quoteNumber: string;
      quoteDateSort: string;
      quoteDateLabel: string;
      customerName: string;
      customerTaxCode: string;
      itemCount: number;
      totalAmount: number;
      previewItems: Array<{ id: string; label: string; price: number }>;
      searchText: string;
      archived: ArchivedQuotation;
    }
  | {
      kind: 'sheet';
      key: string;
      quoteNumber: string;
      quoteDateSort: string;
      quoteDateLabel: string;
      customerName: string;
      customerTaxCode: string;
      itemCount: number;
      totalAmount: number;
      previewItems: Array<{ id: string; label: string; price: number }>;
      searchText: string;
      group: GroupedQuotationHistory;
    };

const HISTORY_PAGE_SIZE = 50;

function formatIsoToViDate(isoOrVi: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoOrVi.trim());
  if (m?.[1] && m[2] && m[3]) return `${m[3]}/${m[2]}/${m[1]}`;
  return isoOrVi;
}

function normalizeDateToSort(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const vi = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (vi?.[1] && vi[2] && vi[3]) {
    return `${vi[3]}-${vi[2].padStart(2, '0')}-${vi[1].padStart(2, '0')}`;
  }
  return '';
}

export function QuotationHistoryModal({
  open,
  initialTab = 'save',
  needsAuth,
  isLoggingIn,
  onGoogleLogin,
  draft,
  seller,
  quotationDefaults,
  customers,
  quotationSheetUrl,
  quotationSheetMeta,
  isSyncingQuotationSheet,
  quotationSheetError,
  onSaveQuotationSheetUrl,
  quotationLookupSheetUrl,
  quotationLookupMeta,
  isSyncingQuotationLookup,
  quotationLookupError,
  onSaveQuotationLookupSheetUrl,
  isSavingQuotationHistory,
  quotationHistoryStatus,
  onSaveQuotationHistory,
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
  archivedQuotes,
  history,
  onClose,
  onDuplicateHistory,
  onReopenHistory,
  onDuplicateArchived,
  onReopenArchived,
  onEnsureArchivedLoaded,
}: QuotationHistoryModalProps) {
  const [activeTab, setActiveTab] = useState<QuoteStorageModalTab>(initialTab);
  const [saveLinkInput, setSaveLinkInput] = useState(quotationSheetUrl);
  const [saveLookupLinkInput, setSaveLookupLinkInput] = useState(quotationLookupSheetUrl);
  const [historyLinkInput, setHistoryLinkInput] = useState(historyStoreSheetUrl);
  const [historyLookupLinkInput, setHistoryLookupLinkInput] = useState(historyLookupSheetUrl);
  const [isEditingSaveLink, setIsEditingSaveLink] = useState(false);
  const [isEditingSaveLookupLink, setIsEditingSaveLookupLink] = useState(false);
  const [isEditingHistoryLink, setIsEditingHistoryLink] = useState(false);
  const [isEditingHistoryLookupLink, setIsEditingHistoryLookupLink] = useState(false);
  const [linkFeedback, setLinkFeedback] = useState<{
    tab: QuoteStorageModalTab;
    slot: 'primary' | 'lookup';
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE_SIZE);
  const [previewEntry, setPreviewEntry] = useState<MergedEntry | null>(null);
  const [loadingEntryKey, setLoadingEntryKey] = useState<string | null>(null);
  const [loadEntryError, setLoadEntryError] = useState<string | null>(null);

  const isSaveLinkConnected =
    !needsAuth && Boolean(quotationSheetUrl) && Boolean(quotationSheetMeta) && !quotationSheetError;
  const isSaveLookupConnected =
    !needsAuth &&
    Boolean(quotationLookupSheetUrl) &&
    Boolean(quotationLookupMeta) &&
    !quotationLookupError;
  const isHistoryLinkConnected =
    !needsAuth && Boolean(historyStoreSheetUrl) && Boolean(historyStoreMeta) && !historyStoreError;
  const isHistoryLookupConnected =
    !needsAuth &&
    Boolean(historyLookupSheetUrl) &&
    Boolean(historyLookupMeta) &&
    !historyLookupError;

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setLinkFeedback(null);
      setIsEditingSaveLink(false);
      setIsEditingSaveLookupLink(false);
      setIsEditingHistoryLink(false);
      setIsEditingHistoryLookupLink(false);
      setPreviewEntry(null);
      setLoadingEntryKey(null);
      setLoadEntryError(null);
      setVisibleCount(HISTORY_PAGE_SIZE);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!query.trim()) {
      setDebouncedQuery('');
      setVisibleCount(HISTORY_PAGE_SIZE);
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
      setVisibleCount(HISTORY_PAGE_SIZE);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setSaveLinkInput(quotationSheetUrl);
  }, [quotationSheetUrl]);

  useEffect(() => {
    setSaveLookupLinkInput(quotationLookupSheetUrl);
  }, [quotationLookupSheetUrl]);

  useEffect(() => {
    setHistoryLinkInput(historyStoreSheetUrl);
  }, [historyStoreSheetUrl]);

  useEffect(() => {
    setHistoryLookupLinkInput(historyLookupSheetUrl);
  }, [historyLookupSheetUrl]);

  useEffect(() => {
    if (!open || previewEntry) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, previewEntry, onClose]);

  const draftSummary = useMemo(() => {
    let validItems = 0;
    let total = 0;
    for (const item of draft.items) {
      if (
        item.name.trim() ||
        item.unitPrice > 0 ||
        (item.materialGrade ?? '').trim() ||
        (item.materialShape ?? '').trim()
      ) {
        validItems += 1;
      }
      total += computeLineAmounts(item, draft.vatRate).lineTotal;
    }
    return { validItems, total };
  }, [draft.items, draft.vatRate]);

  const mergedEntries = useMemo<MergedEntry[]>(() => {
    if (!open) return [];
    const out: MergedEntry[] = [];
    const seenQuoteNumbers = new Set<string>();

    for (const arc of archivedQuotes) {
      const qKey = arc.quoteNumber.trim().toUpperCase();
      if (qKey) seenQuoteNumbers.add(qKey);
      const loadedDraft = arc.draft;
      const quoteDateLabel = formatIsoToViDate(arc.quoteDate);
      const itemSearchParts = loadedDraft
        ? loadedDraft.items.flatMap((it) => [it.name, it.materialGrade ?? '', it.materialShape ?? ''])
        : [];
      out.push({
        kind: 'archived',
        key: `arc-${arc.id}`,
        quoteNumber: arc.quoteNumber,
        quoteDateSort: normalizeDateToSort(arc.quoteDate),
        quoteDateLabel,
        customerName: arc.customerName,
        customerTaxCode: arc.customerTaxCode,
        itemCount: loadedDraft ? loadedDraft.items.length : arc.itemCount,
        totalAmount: arc.totalAmount,
        previewItems: loadedDraft
          ? loadedDraft.items.slice(0, 3).map((it) => ({
              id: it.id,
              label: [
                it.name || '(Không tên)',
                [it.materialGrade, it.materialShape].filter(Boolean).join(' · '),
              ]
                .filter(Boolean)
                .join(' — '),
              price: Number(it.unitPrice) || 0,
            }))
          : [],
        searchText: normalizeSearchText(
          [
            arc.quoteNumber,
            arc.customerName,
            arc.customerTaxCode,
            quoteDateLabel,
            ...itemSearchParts,
          ].join(' ')
        ),
        archived: arc,
      });
    }

    const includeStructuredSheetHistory = Boolean(
      quotationSheetUrl.trim() || quotationLookupSheetUrl.trim()
    );
    if (includeStructuredSheetHistory) {
      const sheetGroups = groupQuotationHistory(history);
      for (const group of sheetGroups) {
        const qKey = group.quoteNumber.trim().toUpperCase();
        if (qKey && seenQuoteNumbers.has(qKey)) continue;
        const itemSearchParts = group.items.flatMap((it) => [
          it.itemName,
          it.materialGrade,
          it.materialShape,
        ]);
        out.push({
          kind: 'sheet',
          key: `grp-${group.key}`,
          quoteNumber: group.quoteNumber,
          quoteDateSort: normalizeDateToSort(group.quoteDate),
          quoteDateLabel: group.quoteDate,
          customerName: group.customerName,
          customerTaxCode: group.customerTaxCode,
          itemCount: group.items.length,
          totalAmount: group.totalAmount,
          previewItems: group.items.slice(0, 3).map((it) => ({
            id: it.id,
            label: [
              it.itemName || '(Không tên)',
              [it.materialGrade, it.materialShape, it.dimensions].filter(Boolean).join(' · '),
            ]
              .filter(Boolean)
              .join(' — '),
            price: it.unitPrice,
          })),
          searchText: normalizeSearchText(
            [
              group.quoteNumber,
              group.customerName,
              group.customerTaxCode,
              group.quoteDate,
              ...itemSearchParts,
            ].join(' ')
          ),
          group,
        });
      }
    }

    out.sort((a, b) => b.quoteDateSort.localeCompare(a.quoteDateSort));
    return out;
  }, [open, archivedQuotes, history, quotationSheetUrl, quotationLookupSheetUrl]);

  const matchedEntries = useMemo(() => {
    const q = normalizeSearchText(debouncedQuery);
    if (!q) return mergedEntries;
    return mergedEntries.filter((entry) => entry.searchText.includes(q));
  }, [mergedEntries, debouncedQuery]);

  const filteredEntries = useMemo(
    () => matchedEntries.slice(0, visibleCount),
    [matchedEntries, visibleCount]
  );

  async function resolveArchivedForAction(
    entry: Extract<MergedEntry, { kind: 'archived' }>
  ): Promise<ArchivedQuotation | null> {
    if (entry.archived.draft) return entry.archived;
    if (loadingEntryKey !== null) return null;
    setLoadingEntryKey(entry.key);
    setLoadEntryError(null);
    try {
      const loaded = await onEnsureArchivedLoaded(entry.archived);
      if (!loaded?.draft) {
        setLoadEntryError('Không tải được chi tiết báo giá từ Google Sheet.');
        return null;
      }
      return loaded;
    } catch (err) {
      setLoadEntryError(
        err instanceof Error
          ? err.message
          : 'Không tải được chi tiết báo giá từ Google Sheet.'
      );
      return null;
    } finally {
      setLoadingEntryKey(null);
    }
  }

  async function handlePreviewEntry(entry: MergedEntry) {
    if (entry.kind === 'archived' && !entry.archived.draft) {
      const loaded = await resolveArchivedForAction(entry);
      if (!loaded?.draft) return;
      setPreviewEntry({
        ...entry,
        itemCount: loaded.draft.items.length,
        archived: loaded,
      });
      return;
    }
    setPreviewEntry(entry);
  }

  async function handleReopenEntry(entry: MergedEntry) {
    if (entry.kind === 'archived') {
      const loaded = await resolveArchivedForAction(entry);
      if (!loaded?.draft) return;
      onReopenArchived(loaded);
      return;
    }
    onReopenHistory(entry.group);
  }

  async function handleDuplicateEntry(entry: MergedEntry) {
    if (entry.kind === 'archived') {
      const loaded = await resolveArchivedForAction(entry);
      if (!loaded?.draft) return;
      onDuplicateArchived(loaded);
      return;
    }
    onDuplicateHistory(entry.group);
  }

  const previewDraft = useMemo<QuotationDraft | null>(() => {
    if (!previewEntry) return null;
    if (previewEntry.kind === 'archived') {
      return previewEntry.archived.draft ?? null;
    }
    const group = previewEntry.group;
    const matchedCustomer = group.customerTaxCode
      ? customers.find((c) => isSameTaxCode(c.taxCode, group.customerTaxCode))
      : undefined;
    const parsedContact = parseCustomerContactAndPhone(matchedCustomer?.phone);
    const mappedItems: QuotationItem[] = group.items.map((rec, idx) => {
      const { vatRate, vatIncluded } = parseVatLabel(rec.vatLabel);
      const parsedQty = Number.parseFloat(String(rec.quantity).replace(',', '.'));
      const quantity = Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : 1;
      const defaultDensity = getDefaultDensityForGrade(rec.materialGrade);
      return {
        id: rec.id || `preview-item-${idx}`,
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
    return {
      documentTitle: quotationDefaults.documentTitle,
      quoteNumber: group.quoteNumber,
      quoteDate: parseViDateToIso(group.quoteDate) ?? formatIsoToday(),
      validDays: 3,
      vatRate: 10,
      notes: quotationDefaults.notes,
      customerId: matchedCustomer?.id ?? null,
      customerName: group.customerName || matchedCustomer?.companyName || '',
      customerTaxCode: group.customerTaxCode || matchedCustomer?.taxCode || '',
      customerAddress: matchedCustomer?.address ?? '',
      customerContact: parsedContact.contact,
      customerPhone: parsedContact.phone,
      customerEmail: matchedCustomer?.email ?? '',
      deliveryTime: quotationDefaults.deliveryTime,
      deliveryLocation: quotationDefaults.deliveryLocation,
      origin: quotationDefaults.origin,
      paymentMethod: quotationDefaults.paymentMethod,
      paymentTerm: quotationDefaults.paymentTerm,
      items: mappedItems,
    };
  }, [previewEntry, customers, quotationDefaults]);

  if (!open) return null;

  function handleSubmitSaveLink(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = saveLinkInput.trim();
    if (!trimmed) {
      onSaveQuotationSheetUrl('');
      setLinkFeedback({
        tab: 'save',
        slot: 'primary',
        kind: 'info',
        text: 'Đã gỡ liên kết Google Sheet Lưu và Cảnh báo trùng hạng mục.',
      });
      return;
    }
    if (!/^https:\/\/.+/.test(trimmed)) {
      setLinkFeedback({
        tab: 'save',
        slot: 'primary',
        kind: 'error',
        text: 'Link Google Sheet cần bắt đầu bằng https:// (ví dụ: https://docs.google.com/spreadsheets/d/...).',
      });
      return;
    }
    onSaveQuotationSheetUrl(trimmed);
    setIsEditingSaveLink(false);
    setLinkFeedback({
      tab: 'save',
      slot: 'primary',
      kind: 'success',
      text: 'Đã lưu và ghi nhớ link Google Sheet Lưu và Cảnh báo trùng hạng mục.',
    });
  }

  function handleSubmitSaveLookupLink(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = saveLookupLinkInput.trim();
    if (!trimmed) {
      onSaveQuotationLookupSheetUrl('');
      setLinkFeedback({
        tab: 'save',
        slot: 'lookup',
        kind: 'info',
        text: 'Đã gỡ liên kết Google Sheet Cảnh báo trùng hạng mục.',
      });
      return;
    }
    if (!/^https:\/\/.+/.test(trimmed)) {
      setLinkFeedback({
        tab: 'save',
        slot: 'lookup',
        kind: 'error',
        text: 'Link Google Sheet cần bắt đầu bằng https:// (ví dụ: https://docs.google.com/spreadsheets/d/...).',
      });
      return;
    }
    onSaveQuotationLookupSheetUrl(trimmed);
    setIsEditingSaveLookupLink(false);
    setLinkFeedback({
      tab: 'save',
      slot: 'lookup',
      kind: 'success',
      text: 'Đã lưu và ghi nhớ link Google Sheet Cảnh báo trùng hạng mục (chỉ đọc kiểm tra trùng đơn).',
    });
  }

  function handleSubmitHistoryLink(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = historyLinkInput.trim();
    if (!trimmed) {
      onSaveHistoryStoreSheetUrl('');
      setLinkFeedback({
        tab: 'history',
        slot: 'primary',
        kind: 'info',
        text: 'Đã gỡ liên kết Google Sheet Lưu và Tra cứu Đơn hàng.',
      });
      return;
    }
    if (!/^https:\/\/.+/.test(trimmed)) {
      setLinkFeedback({
        tab: 'history',
        slot: 'primary',
        kind: 'error',
        text: 'Link Google Sheet cần bắt đầu bằng https:// (ví dụ: https://docs.google.com/spreadsheets/d/...).',
      });
      return;
    }
    onSaveHistoryStoreSheetUrl(trimmed);
    setIsEditingHistoryLink(false);
    setLinkFeedback({
      tab: 'history',
      slot: 'primary',
      kind: 'success',
      text: 'Đã lưu và ghi nhớ link Google Sheet Lưu và Tra cứu Đơn hàng.',
    });
  }

  function handleSubmitHistoryLookupLink(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = historyLookupLinkInput.trim();
    if (!trimmed) {
      onSaveHistoryLookupSheetUrl('');
      setLinkFeedback({
        tab: 'history',
        slot: 'lookup',
        kind: 'info',
        text: 'Đã gỡ liên kết Google Sheet Tra cứu Đơn hàng.',
      });
      return;
    }
    if (!/^https:\/\/.+/.test(trimmed)) {
      setLinkFeedback({
        tab: 'history',
        slot: 'lookup',
        kind: 'error',
        text: 'Link Google Sheet cần bắt đầu bằng https:// (ví dụ: https://docs.google.com/spreadsheets/d/...).',
      });
      return;
    }
    onSaveHistoryLookupSheetUrl(trimmed);
    setIsEditingHistoryLookupLink(false);
    setLinkFeedback({
      tab: 'history',
      slot: 'lookup',
      kind: 'success',
      text: 'Đã lưu và ghi nhớ link Google Sheet Tra cứu Đơn hàng (chỉ đọc).',
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quotation-storage-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 p-4 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-[#DCE6EA] bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#DCE6EA] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Save className="h-4 w-4 text-[#0F8C7D]" aria-hidden="true" />
            <h2
              id="quotation-storage-modal-title"
              className="text-base font-semibold text-[#16232E]"
            >
              Lưu &amp; Tra cứu lịch sử Báo giá
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ Lưu & Tra cứu lịch sử Báo giá"
            className="rounded-md p-1 text-[#556877] hover:bg-[#F6FAFB] hover:text-[#16232E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 2-Tab Switcher */}
        <div
          role="tablist"
          aria-label="Chọn thao tác báo giá"
          className="flex border-b border-[#DCE6EA] bg-[#F6FAFB] px-5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'save'}
            onClick={() => {
              setActiveTab('save');
              setLinkFeedback(null);
            }}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === 'save'
                ? 'border-[#0F8C7D] text-[#0F8C7D]'
                : 'border-transparent text-[#556877] hover:text-[#16232E]'
            }`}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>Lưu Báo giá các hạng mục</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            onClick={() => {
              setActiveTab('history');
              setLinkFeedback(null);
            }}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === 'history'
                ? 'border-[#0F8C7D] text-[#0F8C7D]'
                : 'border-transparent text-[#556877] hover:text-[#16232E]'
            }`}
          >
            <History className="h-4 w-4" aria-hidden="true" />
            <span>Tra cứu lịch sử đơn hàng ({mergedEntries.length})</span>
          </button>
        </div>

        {/* Body */}
        {activeTab === 'save' ? (
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
            {needsAuth && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E8CFA0] bg-[#FEF7E6] px-4 py-3 text-xs text-[#6E4200]">
                <span>Đăng nhập Google để lưu và đồng bộ báo giá trực tiếp lên Google Sheet.</span>
                <GoogleSignInButton onClick={() => void onGoogleLogin()} disabled={isLoggingIn} />
              </div>
            )}

            <div className="space-y-3">
              {/* Primary: Save & Lookup */}
              <form
                onSubmit={handleSubmitSaveLink}
                className="flex flex-col gap-2.5 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="modal-quotation-sheet-url"
                    className="text-xs font-semibold text-[#16232E]"
                  >
                    Link Google Sheet Lưu và Cảnh báo trùng hạng mục:
                    {isSaveLinkConnected && quotationSheetMeta && (
                      <span className="ml-1.5 font-semibold text-[#0C7568]">
                        {quotationSheetMeta.spreadsheetTitle}
                      </span>
                    )}
                  </label>
                  <div className="flex items-center gap-3">
                    {isSaveLinkConnected && !isEditingSaveLink && (
                      <button
                        type="button"
                        onClick={() => setIsEditingSaveLink(true)}
                        className="inline-flex h-8 items-center rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap"
                      >
                        Đổi link
                      </button>
                    )}
                    {quotationSheetUrl && (
                      <a
                        href={quotationSheetUrl}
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

                {(!isSaveLinkConnected || isEditingSaveLink) && (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="modal-quotation-sheet-url"
                      type="url"
                      placeholder="Dán link Google Sheet dùng để lưu và kiểm tra trùng đơn..."
                      value={saveLinkInput}
                      onChange={(e) => setSaveLinkInput(e.target.value)}
                      className="h-10 flex-1 rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="submit"
                        disabled={isSyncingQuotationSheet}
                        className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0F8C7D] px-4 text-sm font-medium text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        {isSyncingQuotationSheet ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          'Lưu link'
                        )}
                      </button>
                      {isSaveLinkConnected && isEditingSaveLink && (
                        <button
                          type="button"
                          onClick={() => {
                            setSaveLinkInput(quotationSheetUrl);
                            setIsEditingSaveLink(false);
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
                  {isSaveLinkConnected && quotationSheetMeta
                    ? `Đã kết nối: ${quotationSheetMeta.spreadsheetTitle} — dùng để lưu mới & kiểm tra trùng đơn.`
                    : quotationSheetUrl
                      ? 'Đã ghi nhớ link — đăng nhập Google để kiểm tra kết nối.'
                      : 'Chưa liên kết bảng tính Lưu và Cảnh báo trùng hạng mục.'}
                </p>

                {quotationSheetError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-[#F2C7C1] bg-[#FDF2F0] px-3 py-2 text-xs text-[#C93B2B]"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="break-words">{quotationSheetError}</span>
                  </div>
                )}

                {linkFeedback?.tab === 'save' && linkFeedback.slot === 'primary' && (
                  <div
                    role="status"
                    className={`flex items-start gap-2 rounded-md px-3 py-2 text-xs ${
                      linkFeedback.kind === 'error'
                        ? 'border border-[#F2C7C1] bg-[#FDF2F0] text-[#C93B2B]'
                        : linkFeedback.kind === 'success'
                          ? 'border border-[#0F8C7D]/25 bg-[#EBF7F5] text-[#0C7568]'
                          : 'border border-[#DCE6EA] bg-white text-[#556877]'
                    }`}
                  >
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{linkFeedback.text}</span>
                  </div>
                )}
              </form>

              {/* Secondary: Lookup only */}
              <form
                onSubmit={handleSubmitSaveLookupLink}
                className="flex flex-col gap-2.5 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="modal-quotation-lookup-url"
                    className="text-xs font-semibold text-[#16232E]"
                  >
                    Link Google Sheet Cảnh báo trùng hạng mục:
                    {isSaveLookupConnected && quotationLookupMeta && (
                      <span className="ml-1.5 font-semibold text-[#0C7568]">
                        {quotationLookupMeta.spreadsheetTitle}
                      </span>
                    )}
                  </label>
                  <div className="flex items-center gap-3">
                    {isSaveLookupConnected && !isEditingSaveLookupLink && (
                      <button
                        type="button"
                        onClick={() => setIsEditingSaveLookupLink(true)}
                        className="inline-flex h-8 items-center rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap"
                      >
                        Đổi link
                      </button>
                    )}
                    {quotationLookupSheetUrl && (
                      <a
                        href={quotationLookupSheetUrl}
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

                {(!isSaveLookupConnected || isEditingSaveLookupLink) && (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="modal-quotation-lookup-url"
                      type="url"
                      placeholder="Dán link Google Sheet chỉ dùng để tra cứu / kiểm tra trùng đơn..."
                      value={saveLookupLinkInput}
                      onChange={(e) => setSaveLookupLinkInput(e.target.value)}
                      className="h-10 flex-1 rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="submit"
                        disabled={isSyncingQuotationLookup}
                        className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0F8C7D] px-4 text-sm font-medium text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        {isSyncingQuotationLookup ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          'Lưu link'
                        )}
                      </button>
                      {isSaveLookupConnected && isEditingSaveLookupLink && (
                        <button
                          type="button"
                          onClick={() => {
                            setSaveLookupLinkInput(quotationLookupSheetUrl);
                            setIsEditingSaveLookupLink(false);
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
                  {isSaveLookupConnected && quotationLookupMeta
                    ? `Đã kết nối: ${quotationLookupMeta.spreadsheetTitle} — chỉ đọc để kết hợp kiểm tra trùng đơn.`
                    : quotationLookupSheetUrl
                      ? 'Đã ghi nhớ link — đăng nhập Google để kiểm tra kết nối.'
                      : 'Không bắt buộc. Kết nối thêm 1 bảng tính cũ để kiểm tra trùng đơn rộng hơn.'}
                </p>

                {quotationLookupError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-[#F2C7C1] bg-[#FDF2F0] px-3 py-2 text-xs text-[#C93B2B]"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="break-words">{quotationLookupError}</span>
                  </div>
                )}

                {linkFeedback?.tab === 'save' && linkFeedback.slot === 'lookup' && (
                  <div
                    role="status"
                    className={`flex items-start gap-2 rounded-md px-3 py-2 text-xs ${
                      linkFeedback.kind === 'error'
                        ? 'border border-[#F2C7C1] bg-[#FDF2F0] text-[#C93B2B]'
                        : linkFeedback.kind === 'success'
                          ? 'border border-[#0F8C7D]/25 bg-[#EBF7F5] text-[#0C7568]'
                          : 'border border-[#DCE6EA] bg-white text-[#556877]'
                    }`}
                  >
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{linkFeedback.text}</span>
                  </div>
                )}
              </form>
            </div>

            {/* Current Quotation Summary */}
            <div className="rounded-lg border border-[#DCE6EA] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFF5F7] pb-2.5">
                <span className="text-xs font-semibold tracking-wide text-[#556877]">
                  Báo giá hiện tại
                </span>
                <span className="font-mono text-sm font-semibold text-[#0F8C7D]">
                  {draft.quoteNumber || 'Chưa đặt số BG'}
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-[#556877]">Khách hàng</dt>
                  <dd className="mt-0.5 font-medium text-[#16232E]">
                    {draft.customerName || 'Chưa nhập tên công ty'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#556877]">Ngày báo giá</dt>
                  <dd className="mt-0.5 font-mono text-[#16232E]">
                    {formatIsoToViDate(draft.quoteDate)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#556877]">Số hạng mục</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-[#16232E]">
                    {draftSummary.validItems}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#556877]">Tổng cộng (gồm VAT)</dt>
                  <dd className="mt-0.5 font-mono font-bold text-[#16232E] tabular-nums">
                    {formatVnd(draftSummary.total)} đ
                  </dd>
                </div>
              </dl>

              {quotationHistoryStatus && (
                <div
                  role={
                    quotationHistoryStatus.kind === 'error' ||
                    quotationHistoryStatus.kind === 'warning'
                      ? 'alert'
                      : 'status'
                  }
                  className={`mt-3 flex items-start gap-2 rounded-md px-3 py-2 text-xs ${
                    quotationHistoryStatus.kind === 'success'
                      ? 'border border-[#0F8C7D]/25 bg-[#EBF7F5] text-[#0C7568]'
                      : quotationHistoryStatus.kind === 'error'
                        ? 'border border-[#F2C7C1] bg-[#FDF2F0] text-[#C93B2B]'
                        : quotationHistoryStatus.kind === 'warning'
                          ? 'border border-[#E8CFA0] bg-[#FEF7E6] text-[#7A5000]'
                          : 'border border-[#DCE6EA] bg-[#F6FAFB] text-[#16232E]'
                  }`}
                >
                  {quotationHistoryStatus.kind === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : quotationHistoryStatus.kind === 'error' ? (
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : quotationHistoryStatus.kind === 'warning' ? (
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B45309]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F8C7D]" aria-hidden="true" />
                  )}
                  <span>{quotationHistoryStatus.text}</span>
                </div>
              )}

              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  disabled={isSavingQuotationHistory}
                  onClick={() => void onSaveQuotationHistory()}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F8C7D] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-65 whitespace-nowrap"
                >
                  {isSavingQuotationHistory ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {isSavingQuotationHistory
                      ? 'Đang lưu…'
                      : 'Lưu Báo giá các hạng mục & Đơn hàng'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {/* History Store Sheet Link + Search */}
            <div className="space-y-3 border-b border-[#EFF5F7] bg-[#F6FAFB] px-5 py-3.5">
              {needsAuth && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E8CFA0] bg-[#FEF7E6] px-3 py-2 text-xs text-[#6E4200]">
                  <span>Đăng nhập Google để đọc/ghi Sheet Lịch sử Báo giá.</span>
                  <GoogleSignInButton onClick={() => void onGoogleLogin()} disabled={isLoggingIn} />
                </div>
              )}

              {/* Primary: Save & Lookup Orders */}
              <form onSubmit={handleSubmitHistoryLink} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="modal-history-store-url"
                    className="text-xs font-semibold text-[#16232E]"
                  >
                    Link Google Sheet Lưu và Tra cứu Đơn hàng:
                    {isHistoryLinkConnected && historyStoreMeta && (
                      <span className="ml-1.5 font-semibold text-[#0C7568]">
                        {historyStoreMeta.spreadsheetTitle}
                      </span>
                    )}
                  </label>
                  <div className="flex items-center gap-3">
                    {isHistoryLinkConnected && !isEditingHistoryLink && (
                      <button
                        type="button"
                        onClick={() => setIsEditingHistoryLink(true)}
                        className="inline-flex h-7 items-center rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap"
                      >
                        Đổi link
                      </button>
                    )}
                    {(historyStoreSheetUrl || historyLookupSheetUrl) && !needsAuth && (
                      <button
                        type="button"
                        disabled={isSyncingHistoryStore || isSyncingHistoryLookup}
                        onClick={onRefreshHistoryStore}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#556877] hover:text-[#16232E] disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${
                            isSyncingHistoryStore || isSyncingHistoryLookup ? 'animate-spin' : ''
                          }`}
                          aria-hidden="true"
                        />
                        <span>Đồng bộ</span>
                      </button>
                    )}
                    {historyStoreSheetUrl && (
                      <a
                        href={historyStoreSheetUrl}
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

                {(!isHistoryLinkConnected || isEditingHistoryLink) && (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="modal-history-store-url"
                      type="url"
                      placeholder="Dán link Google Sheet lưu & tra cứu đơn hàng..."
                      value={historyLinkInput}
                      onChange={(e) => setHistoryLinkInput(e.target.value)}
                      className="h-9 flex-1 rounded-md border border-[#DCE6EA] bg-white px-3 text-xs text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="submit"
                        disabled={isSyncingHistoryStore}
                        className="inline-flex h-9 items-center justify-center rounded-lg bg-[#0F8C7D] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        {isSyncingHistoryStore ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          'Lưu link'
                        )}
                      </button>
                      {isHistoryLinkConnected && isEditingHistoryLink && (
                        <button
                          type="button"
                          onClick={() => {
                            setHistoryLinkInput(historyStoreSheetUrl);
                            setIsEditingHistoryLink(false);
                          }}
                          className="inline-flex h-9 items-center justify-center rounded-lg border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#556877] hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
                        >
                          Hủy
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-[#556877]">
                  {isHistoryLinkConnected && historyStoreMeta
                    ? `Đã kết nối: ${historyStoreMeta.spreadsheetTitle} — (${archivedQuotes.length} Đơn) — Lưu trữ để đồng bộ & tìm đơn cũ.`
                    : `Chưa kết nối Sheet — đang lưu trên trình duyệt (${Math.min(archivedQuotes.length, MAX_LOCAL_ARCHIVED_QUOTES)}/${MAX_LOCAL_ARCHIVED_QUOTES} đơn gần nhất). Nhập từ khóa để tìm đơn cũ.`}
                </p>

                {historyStoreError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-[#F2C7C1] bg-[#FDF2F0] px-3 py-2 text-xs text-[#C93B2B]"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="break-words">{historyStoreError}</span>
                  </div>
                )}

                {linkFeedback?.tab === 'history' && linkFeedback.slot === 'primary' && (
                  <div
                    role="status"
                    className={`flex items-start gap-2 rounded-md px-3 py-2 text-xs ${
                      linkFeedback.kind === 'error'
                        ? 'border border-[#F2C7C1] bg-[#FDF2F0] text-[#C93B2B]'
                        : linkFeedback.kind === 'success'
                          ? 'border border-[#0F8C7D]/25 bg-[#EBF7F5] text-[#0C7568]'
                          : 'border border-[#DCE6EA] bg-white text-[#556877]'
                    }`}
                  >
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{linkFeedback.text}</span>
                  </div>
                )}
              </form>

              {/* Secondary: Lookup-only Orders */}
              <form
                onSubmit={handleSubmitHistoryLookupLink}
                className="space-y-2 border-t border-dashed border-[#DCE6EA] pt-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="modal-history-lookup-url"
                    className="text-xs font-semibold text-[#16232E]"
                  >
                    Link Google Sheet Tra cứu Đơn hàng:
                    {isHistoryLookupConnected && historyLookupMeta && (
                      <span className="ml-1.5 font-semibold text-[#0C7568]">
                        {historyLookupMeta.spreadsheetTitle}
                      </span>
                    )}
                  </label>
                  <div className="flex items-center gap-3">
                    {isHistoryLookupConnected && !isEditingHistoryLookupLink && (
                      <button
                        type="button"
                        onClick={() => setIsEditingHistoryLookupLink(true)}
                        className="inline-flex h-7 items-center rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap"
                      >
                        Đổi link
                      </button>
                    )}
                    {historyLookupSheetUrl && (
                      <a
                        href={historyLookupSheetUrl}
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

                {(!isHistoryLookupConnected || isEditingHistoryLookupLink) && (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="modal-history-lookup-url"
                      type="url"
                      placeholder="Dán link Google Sheet chỉ dùng để tra cứu đơn hàng cũ..."
                      value={historyLookupLinkInput}
                      onChange={(e) => setHistoryLookupLinkInput(e.target.value)}
                      className="h-9 flex-1 rounded-md border border-[#DCE6EA] bg-white px-3 text-xs text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="submit"
                        disabled={isSyncingHistoryLookup}
                        className="inline-flex h-9 items-center justify-center rounded-lg bg-[#0F8C7D] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        {isSyncingHistoryLookup ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          'Lưu link'
                        )}
                      </button>
                      {isHistoryLookupConnected && isEditingHistoryLookupLink && (
                        <button
                          type="button"
                          onClick={() => {
                            setHistoryLookupLinkInput(historyLookupSheetUrl);
                            setIsEditingHistoryLookupLink(false);
                          }}
                          className="inline-flex h-9 items-center justify-center rounded-lg border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#556877] hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
                        >
                          Hủy
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-[#556877]">
                  {isHistoryLookupConnected && historyLookupMeta
                    ? `Đã kết nối: ${historyLookupMeta.spreadsheetTitle} — chỉ đọc để đồng bộ & tìm đơn cũ.`
                    : 'Không bắt buộc. Kết nối thêm 1 file lưu trữ cũ để đồng bộ và tìm kiếm chung.'}
                </p>

                {historyLookupError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-[#F2C7C1] bg-[#FDF2F0] px-3 py-2 text-xs text-[#C93B2B]"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="break-words">{historyLookupError}</span>
                  </div>
                )}

                {linkFeedback?.tab === 'history' && linkFeedback.slot === 'lookup' && (
                  <div
                    role="status"
                    className={`flex items-start gap-2 rounded-md px-3 py-2 text-xs ${
                      linkFeedback.kind === 'error'
                        ? 'border border-[#F2C7C1] bg-[#FDF2F0] text-[#C93B2B]'
                        : linkFeedback.kind === 'success'
                          ? 'border border-[#0F8C7D]/25 bg-[#EBF7F5] text-[#0C7568]'
                          : 'border border-[#DCE6EA] bg-white text-[#556877]'
                    }`}
                  >
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{linkFeedback.text}</span>
                  </div>
                )}
              </form>

              <div className="space-y-1.5">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8496A4]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    placeholder="Tìm số báo giá, công ty, MST… (nhập từ khóa để lọc đơn cũ)"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#DCE6EA] bg-white pl-9 pr-3 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>
                {mergedEntries.length > 0 && (
                  <p className="text-[11px] text-[#556877]">
                    {debouncedQuery.trim()
                      ? `Tìm thấy ${matchedEntries.length} đơn (đang hiện ${filteredEntries.length}).`
                      : matchedEntries.length > filteredEntries.length
                        ? `Đang hiện ${filteredEntries.length} đơn gần nhất trong ${matchedEntries.length} đơn — nhập từ khóa để tìm nhanh hoặc bấm Xem thêm bên dưới.`
                        : !isHistoryLinkConnected
                          ? `Đang hiện ${filteredEntries.length}/${MAX_LOCAL_ARCHIVED_QUOTES} đơn gần nhất lưu trên trình duyệt — nhập từ khóa để tìm nhanh.`
                          : `Đang hiện ${filteredEntries.length} đơn gần nhất.`}
                  </p>
                )}
              </div>
            </div>

            {/* History List */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {loadEntryError && (
                <div
                  role="alert"
                  className="mb-3 flex items-start gap-2 rounded-lg border border-[#F2C7C1] bg-[#FDF2F0] px-3 py-2 text-xs text-[#C93B2B]"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{loadEntryError}</span>
                </div>
              )}
              {filteredEntries.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#556877]">
                  {mergedEntries.length === 0
                    ? 'Chưa có lịch sử báo giá nào được lưu.'
                    : 'Không tìm thấy báo giá phù hợp với từ khóa.'}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredEntries.map((entry) => {
                    const isEntryLoading = loadingEntryKey === entry.key;
                    const isIndexOnly =
                      entry.kind === 'archived' && !entry.archived.draft;
                    return (
                      <div
                        key={entry.key}
                        role="button"
                        tabIndex={0}
                        onClick={() => void handlePreviewEntry(entry)}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            void handlePreviewEntry(entry);
                          }
                        }}
                        title={
                          isIndexOnly
                            ? 'Nhấn để tải chi tiết dòng này từ Google Sheet và xem trước PDF'
                            : 'Nhấn để xem trước báo giá dạng PDF'
                        }
                        className="cursor-pointer rounded-lg border border-[#DCE6EA] bg-white p-3.5 transition-colors hover:border-[#0F8C7D]/60 hover:bg-[#F9FCFB] focus:border-[#0F8C7D] focus:outline-none focus:ring-2 focus:ring-[#0F8C7D]/20"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-sm font-semibold text-[#0F8C7D]">
                                {entry.quoteNumber || 'Chưa đặt số BG'}
                              </span>
                              {entry.quoteDateLabel && (
                                <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 font-mono text-[11px] text-[#556877]">
                                  {entry.quoteDateLabel}
                                </span>
                              )}
                              <span className="text-xs text-[#556877]">
                                {isIndexOnly
                                  ? 'Chưa tải chi tiết'
                                  : `${entry.itemCount} hạng mục`}
                              </span>
                              {entry.kind === 'archived' &&
                                (isIndexOnly ? (
                                  <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 text-[10px] font-semibold text-[#556877]">
                                    Chỉ mục
                                  </span>
                                ) : (
                                  <span className="rounded bg-[#EBF7F5] px-1.5 py-0.5 text-[10px] font-semibold text-[#0C7568]">
                                    Đầy đủ
                                  </span>
                                ))}
                              {isEntryLoading && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F8C7D]">
                                  <Loader2
                                    className="h-3 w-3 animate-spin"
                                    aria-hidden="true"
                                  />
                                  <span>Đang tải chi tiết...</span>
                                </span>
                              )}
                            </div>
                            <div className="mt-1 text-sm font-medium text-[#16232E]">
                              {entry.customerName || 'Chưa rõ tên khách hàng'}
                              {entry.customerTaxCode ? (
                                <span className="ml-2 font-mono text-xs font-normal text-[#556877]">
                                  MST: {entry.customerTaxCode}
                                </span>
                              ) : null}
                            </div>
                            {isIndexOnly ? (
                              <p className="mt-2 text-xs italic text-[#8496A4]">
                                Nhấn Xem / Mở lại / Nhân bản để tải chi tiết dòng này từ Google Sheet.
                              </p>
                            ) : (
                              <ul className="mt-2 space-y-0.5 text-xs text-[#556877]">
                                {entry.previewItems.map((it) => (
                                  <li key={it.id} className="truncate">
                                    • {it.label}
                                    {' — '}
                                    <span className="font-mono text-[#16232E]">
                                      {formatVnd(it.price)} đ
                                    </span>
                                  </li>
                                ))}
                                {entry.itemCount > 3 && (
                                  <li className="italic text-[#8496A4]">
                                    … và {entry.itemCount - 3} hạng mục khác
                                  </li>
                                )}
                              </ul>
                            )}
                          </div>

                          <div className="flex shrink-0 flex-col items-end gap-2">
                            <span className="font-mono text-sm font-bold text-[#16232E] tabular-nums">
                              {formatVnd(entry.totalAmount)} đ
                            </span>
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={isEntryLoading}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handlePreviewEntry(entry);
                                }}
                                className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#0F8C7D] transition-colors hover:border-[#0F8C7D]/50 hover:bg-[#EBF7F5] disabled:cursor-wait disabled:opacity-60 whitespace-nowrap"
                              >
                                {isEntryLoading ? (
                                  <Loader2
                                    className="h-3.5 w-3.5 animate-spin"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                <span>Xem</span>
                              </button>
                              <button
                                type="button"
                                disabled={isEntryLoading}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleReopenEntry(entry);
                                }}
                                className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:cursor-wait disabled:opacity-60 whitespace-nowrap"
                              >
                                <FolderOpen
                                  className="h-3.5 w-3.5 text-[#556877]"
                                  aria-hidden="true"
                                />
                                <span>Mở lại</span>
                              </button>
                              <button
                                type="button"
                                disabled={isEntryLoading}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDuplicateEntry(entry);
                                }}
                                className="inline-flex h-8 items-center gap-1 rounded-md bg-[#0F8C7D] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:cursor-wait disabled:opacity-60 whitespace-nowrap"
                              >
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Nhân bản</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {matchedEntries.length > filteredEntries.length && (
                    <div className="pt-1 text-center">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((prev) => prev + HISTORY_PAGE_SIZE)}
                        className="inline-flex h-9 items-center justify-center rounded-lg border border-[#DCE6EA] bg-white px-4 text-xs font-semibold text-[#0F8C7D] transition-colors hover:border-[#0F8C7D]/50 hover:bg-[#EBF7F5]"
                      >
                        Xem thêm ({Math.min(HISTORY_PAGE_SIZE, matchedEntries.length - filteredEntries.length)} / còn {matchedEntries.length - filteredEntries.length} đơn)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {previewEntry && previewDraft && (
        <HistoryQuotePreviewModal
          open={Boolean(previewEntry)}
          sourceKind={previewEntry.kind}
          quoteNumber={previewEntry.quoteNumber}
          quoteDateLabel={previewEntry.quoteDateLabel}
          customerName={previewEntry.customerName}
          draft={previewDraft}
          seller={seller}
          onClose={() => setPreviewEntry(null)}
          onReopen={() => {
            const target = previewEntry;
            setPreviewEntry(null);
            if (target.kind === 'archived') {
              onReopenArchived(target.archived);
            } else {
              onReopenHistory(target.group);
            }
          }}
          onDuplicate={() => {
            const target = previewEntry;
            setPreviewEntry(null);
            if (target.kind === 'archived') {
              onDuplicateArchived(target.archived);
            } else {
              onDuplicateHistory(target.group);
            }
          }}
        />
      )}
    </div>
  );
}
