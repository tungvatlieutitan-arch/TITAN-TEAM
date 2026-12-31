import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  FilePlus2,
  FolderOpen,
  History,
  Info,
  Loader2,
  ReceiptText,
  RefreshCw,
  Save,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SheetMetadata } from '../../services/googleSheets';
import {
  type BrowserStorageUsage,
  getBrowserStorageUsage,
  MAX_LOCAL_ARCHIVED_QUOTES,
  normalizeSearchText,
} from '../../services/taxLookup';
import type {
  ArchivedBbgn,
  ArchivedHdn,
  ArchivedQuotation,
  BbgnDraft,
  HdnDraft,
  QuotationDefaults,
  QuotationDraft,
  QuotationHistoryRecord,
  QuotationItem,
  SavedCustomer,
  SellerProfile,
} from '../../types/business';
import { getDefaultDensityForGrade, parseDecimalInput } from '../../utils/materialCatalog';
import { formatIsoToday, formatVnd, isSameTaxCode } from '../../utils/vietnameseMoney';
import { BbgnQuoteBatchesModal } from '../bbgn/BbgnQuoteBatchesModal';
import { GoogleSignInButton } from '../GoogleSignInButton';
import { HistoryHdnPreviewModal } from '../hdn/HistoryHdnPreviewModal';
import { HistoryQuotePreviewModal } from './HistoryQuotePreviewModal';
import {
  computeLineAmounts,
  groupQuotationHistory,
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
  quotationMainTab?: string;
  quotationSecondaryTab?: string;
  historyMainTab?: string;
  historySecondaryTab?: string;
  onOpenSyncSettings?: () => void;
  archivedQuotes: ArchivedQuotation[];
  history: QuotationHistoryRecord[];
  onClose: () => void;
  onDuplicateHistory: (group: GroupedQuotationHistory) => void;
  onReopenHistory: (group: GroupedQuotationHistory) => void;
  onDuplicateArchived: (archived: ArchivedQuotation) => void;
  onReopenArchived: (archived: ArchivedQuotation) => void;
  onEnsureArchivedLoaded: (archived: ArchivedQuotation) => Promise<ArchivedQuotation | null>;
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

function formatStorageSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(0, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

export function QuotationHistoryModal({
  open,
  initialTab = 'save',
  needsAuth,
  isLoggingIn,
  onGoogleLogin,
  draft,
  seller,
  quotationDefaults: _quotationDefaults,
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
  quotationMainTab = '',
  quotationSecondaryTab = '',
  historyMainTab = '',
  historySecondaryTab = '',
  onOpenSyncSettings,
  archivedQuotes,
  history,
  onClose,
  onDuplicateHistory,
  onReopenHistory,
  onDuplicateArchived,
  onReopenArchived,
  onEnsureArchivedLoaded,
  savedBbgns = [],
  onCreateBbgnFromArchived,
  onCreateBbgnFromHistoryGroup,
  onOpenSavedBbgn,
  onDeleteBbgnBatch,
  onToggleQuoteBbgnCompleted,
  onCreateHdnFromArchived,
  onCreateHdnFromHistoryGroup,
  savedHdns = [],
  onOpenLinkedHdn,
  onDeleteSavedHdn,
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
  const [saveLinksExpanded, setSaveLinksExpanded] = useState(false);
  const [historyLinksExpanded, setHistoryLinksExpanded] = useState(false);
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
  const [batchesEntry, setBatchesEntry] = useState<MergedEntry | null>(null);
  const [previewHdnState, setPreviewHdnState] = useState<{
    entry: MergedEntry;
    linkedHdn: ArchivedHdn | null;
    sourceQuoteKey: string;
    draft: HdnDraft;
  } | null>(null);
  const [loadingEntryKey, setLoadingEntryKey] = useState<string | null>(null);
  const [loadEntryError, setLoadEntryError] = useState<string | null>(null);

  const savedBbgnsByQuote = useMemo(() => {
    const byArchivedId = new Map<string, ArchivedBbgn[]>();
    const byKey = new Map<string, ArchivedBbgn[]>();
    const byNumber = new Map<string, ArchivedBbgn[]>();
    const push = (map: Map<string, ArchivedBbgn[]>, key: string, rec: ArchivedBbgn) => {
      if (!key) return;
      const list = map.get(key) ?? [];
      if (!list.some((x) => x.id === rec.id)) list.push(rec);
      map.set(key, list);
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
    return { byArchivedId, byKey, byNumber };
  }, [savedBbgns]);

  function getEntrySourceQuoteKey(entry: MergedEntry): string {
    return `${entry.quoteDateSort}||${entry.quoteNumber.trim().toLocaleUpperCase('vi')}`;
  }

  function getBbgnStateForEntry(entry: MergedEntry): {
    batches: ArchivedBbgn[];
    count: number;
    status: 'none' | 'partial' | 'completed';
  } {
    const collect = new Map<string, ArchivedBbgn>();
    if (entry.kind === 'archived') {
      const rawId = entry.archived.id.startsWith('lookup-')
        ? entry.archived.id.slice('lookup-'.length)
        : entry.archived.id;
      for (const r of savedBbgnsByQuote.byArchivedId.get(entry.archived.id) ?? []) {
        collect.set(r.id, r);
      }
      for (const r of savedBbgnsByQuote.byArchivedId.get(rawId) ?? []) {
        collect.set(r.id, r);
      }
    }
    const sourceKey = getEntrySourceQuoteKey(entry);
    for (const r of savedBbgnsByQuote.byKey.get(sourceKey) ?? []) {
      collect.set(r.id, r);
    }
    const normCode = entry.quoteNumber.trim().toLocaleUpperCase('vi');
    if (normCode) {
      for (const r of savedBbgnsByQuote.byNumber.get(normCode) ?? []) {
        collect.set(r.id, r);
      }
    }
    const batches = [...collect.values()].sort(
      (a, b) => (a.batchNumber ?? 0) - (b.batchNumber ?? 0)
    );
    const hasArchiveMeta = entry.kind === 'archived' && Boolean(entry.archived.hasBbgn);
    const count = hasArchiveMeta
      ? Math.max(entry.archived.bbgnCount ?? 1, batches.length)
      : batches.length;
    if (count === 0) {
      return { batches: [], count: 0, status: 'none' };
    }
    const isCompleted = hasArchiveMeta
      ? entry.archived.bbgnCompleted !== false
      : batches.some((b) => Boolean(b.isDeliveryComplete));
    return { batches, count, status: isCompleted ? 'completed' : 'partial' };
  }

  async function handleBbgnAction(entry: MergedEntry) {
    const state = getBbgnStateForEntry(entry);
    if (state.status !== 'none') {
      setBatchesEntry(entry);
      return;
    }
    const sourceKey = getEntrySourceQuoteKey(entry);
    if (entry.kind === 'archived') {
      if (!onCreateBbgnFromArchived) return;
      if (entry.archived.draft) {
        onCreateBbgnFromArchived(entry.archived, sourceKey);
        onClose();
        return;
      }
      setLoadEntryError(null);
      setLoadingEntryKey(entry.key);
      try {
        const loaded = await onEnsureArchivedLoaded(entry.archived);
        if (loaded?.draft) {
          onCreateBbgnFromArchived(loaded, sourceKey);
          onClose();
        }
      } catch (err) {
        setLoadEntryError(
          err instanceof Error
            ? err.message
            : 'Không tải được chi tiết báo giá để lập BBGN.'
        );
      } finally {
        setLoadingEntryKey(null);
      }
    } else if (onCreateBbgnFromHistoryGroup) {
      onCreateBbgnFromHistoryGroup(entry.group, sourceKey);
      onClose();
    }
  }

  const savedHdnsByQuote = useMemo(() => {
    const byArchivedId = new Map<string, ArchivedHdn>();
    const byKey = new Map<string, ArchivedHdn>();
    const byNumber = new Map<string, ArchivedHdn>();
    const sorted = [...savedHdns].sort((a, b) =>
      (b.updatedAt || '').localeCompare(a.updatedAt || '')
    );
    for (const rec of sorted) {
      const registerLink = (archIdRaw?: string, keyRaw?: string, numRaw?: string) => {
        const archId = (archIdRaw ?? '').trim();
        if (archId && !byArchivedId.has(archId)) {
          byArchivedId.set(archId, rec);
          if (archId.startsWith('lookup-')) {
            const raw = archId.slice('lookup-'.length);
            if (!byArchivedId.has(raw)) byArchivedId.set(raw, rec);
          }
        }
        const key = (keyRaw ?? '').trim();
        if (key && !byKey.has(key)) byKey.set(key, rec);
        const num = (numRaw ?? '').trim().toLocaleUpperCase('vi');
        if (num && !byNumber.has(num)) byNumber.set(num, rec);
      };
      registerLink(
        rec.sourceArchivedId ?? rec.draft?.sourceArchivedId,
        rec.sourceQuoteKey ?? rec.draft?.sourceQuoteKey,
        rec.sourceQuoteNumber ?? rec.draft?.sourceQuoteNumber
      );
      const multiLinks = rec.sourceQuotes ?? rec.draft?.sourceQuotes ?? [];
      for (const link of multiLinks) {
        registerLink(link.sourceArchivedId, link.sourceQuoteKey, link.sourceQuoteNumber);
      }
    }
    return { byArchivedId, byKey, byNumber };
  }, [savedHdns]);

  function getHdnStateForEntry(entry: MergedEntry): {
    linked: boolean;
    record: ArchivedHdn | null;
  } {
    let matched: ArchivedHdn | null = null;
    if (entry.kind === 'archived') {
      const rawId = entry.archived.id.startsWith('lookup-')
        ? entry.archived.id.slice('lookup-'.length)
        : entry.archived.id;
      matched =
        savedHdnsByQuote.byArchivedId.get(entry.archived.id) ??
        savedHdnsByQuote.byArchivedId.get(rawId) ??
        null;
    }
    const sourceKey = getEntrySourceQuoteKey(entry);
    if (!matched && sourceKey) {
      matched = savedHdnsByQuote.byKey.get(sourceKey) ?? null;
    }
    const normCode = entry.quoteNumber.trim().toLocaleUpperCase('vi');
    if (!matched && normCode) {
      matched = savedHdnsByQuote.byNumber.get(normCode) ?? null;
    }
    const hasArchiveMeta = entry.kind === 'archived' && Boolean(entry.archived.hasHdn);
    return { linked: Boolean(matched || hasArchiveMeta), record: matched };
  }

  async function handleHdnAction(entry: MergedEntry) {
    const sourceKey = getEntrySourceQuoteKey(entry);
    const hdnState = getHdnStateForEntry(entry);
    if (hdnState.linked && onOpenLinkedHdn) {
      setLoadEntryError(null);
      setLoadingEntryKey(entry.key);
      try {
        let resolvedDraft: HdnDraft | null = hdnState.record?.draft ?? null;
        if (!resolvedDraft && entry.kind === 'archived') {
          resolvedDraft = entry.archived.hdnDraft ?? null;
        }
        if (!resolvedDraft && entry.kind === 'archived') {
          const primaryRowId = (
            entry.archived.hdnPrimaryRowId ||
            entry.archived.hdnPointer?.primaryRowId ||
            hdnState.record?.primaryRowId ||
            ''
          ).trim();
          const targetArch = primaryRowId
            ? archivedQuotes.find(
                (q) => q.id === primaryRowId || q.id === `lookup-${primaryRowId}`
              ) ?? entry.archived
            : entry.archived;
          const loaded = await onEnsureArchivedLoaded(targetArch);
          resolvedDraft = loaded?.hdnDraft ?? null;
        }
        if (resolvedDraft) {
          setPreviewHdnState({
            entry,
            linkedHdn: hdnState.record,
            sourceQuoteKey: sourceKey,
            draft: resolvedDraft,
          });
        } else {
          await onOpenLinkedHdn(
            entry.kind === 'archived' ? entry.archived : null,
            hdnState.record,
            sourceKey
          );
          onClose();
        }
      } catch (err) {
        setLoadEntryError(
          err instanceof Error ? err.message : 'Không tải được hóa đơn nháp đã liên kết.'
        );
      } finally {
        setLoadingEntryKey(null);
      }
      return;
    }
    if (entry.kind === 'archived') {
      if (!onCreateHdnFromArchived) return;
      if (entry.archived.draft) {
        onCreateHdnFromArchived(entry.archived, sourceKey);
        onClose();
        return;
      }
      setLoadEntryError(null);
      setLoadingEntryKey(entry.key);
      try {
        const loaded = await onEnsureArchivedLoaded(entry.archived);
        if (loaded?.draft) {
          onCreateHdnFromArchived(loaded, sourceKey);
          onClose();
        }
      } catch (err) {
        setLoadEntryError(
          err instanceof Error
            ? err.message
            : 'Không tải được chi tiết báo giá để tạo HĐN.'
        );
      } finally {
        setLoadingEntryKey(null);
      }
    } else if (onCreateHdnFromHistoryGroup) {
      onCreateHdnFromHistoryGroup(entry.group, sourceKey);
      onClose();
    }
  }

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

  const isSaveBothConnected = isSaveLinkConnected && isSaveLookupConnected;
  const isSaveMissingSecondary = isSaveLinkConnected && !isSaveLookupConnected;
  const showSaveLinksContent = !isSaveLinkConnected || saveLinksExpanded;

  const isHistoryBothConnected = isHistoryLinkConnected && isHistoryLookupConnected;
  const isHistoryMissingSecondary = isHistoryLinkConnected && !isHistoryLookupConnected;
  const showHistoryLinksContent = !isHistoryLinkConnected || historyLinksExpanded;

  const hasAnyHistorySourceUrl = Boolean(
    historyStoreSheetUrl || historyLookupSheetUrl || quotationSheetUrl || quotationLookupSheetUrl
  );
  const isSyncingAnyHistory =
    isSyncingHistoryStore ||
    isSyncingHistoryLookup ||
    isSyncingQuotationSheet ||
    isSyncingQuotationLookup;

  const prevSaveBothConnectedRef = useRef(isSaveBothConnected);
  const prevHistoryBothConnectedRef = useRef(isHistoryBothConnected);

  useEffect(() => {
    if (!prevSaveBothConnectedRef.current && isSaveBothConnected) {
      setSaveLinksExpanded(false);
    }
    prevSaveBothConnectedRef.current = isSaveBothConnected;
  }, [isSaveBothConnected]);

  useEffect(() => {
    if (!prevHistoryBothConnectedRef.current && isHistoryBothConnected) {
      setHistoryLinksExpanded(false);
    }
    prevHistoryBothConnectedRef.current = isHistoryBothConnected;
  }, [isHistoryBothConnected]);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setLinkFeedback(null);
      setIsEditingSaveLink(false);
      setIsEditingSaveLookupLink(false);
      setIsEditingHistoryLink(false);
      setIsEditingHistoryLookupLink(false);
      setSaveLinksExpanded(false);
      setHistoryLinksExpanded(false);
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

    out.sort((a, b) => {
      const cmpDate = b.quoteDateSort.localeCompare(a.quoteDateSort);
      if (cmpDate !== 0) return cmpDate;
      const aUpdated = a.kind === 'archived' ? a.archived.updatedAt || '' : '';
      const bUpdated = b.kind === 'archived' ? b.archived.updatedAt || '' : '';
      const cmpUpdated = bUpdated.localeCompare(aUpdated);
      if (cmpUpdated !== 0) return cmpUpdated;
      return b.quoteNumber.localeCompare(a.quoteNumber);
    });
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

  const [storageUsage, setStorageUsage] = useState<BrowserStorageUsage | null>(null);
  useEffect(() => {
    if (!open) return;
    setStorageUsage(getBrowserStorageUsage());
  }, [open, archivedQuotes, history, seller.logoDataUrl, seller.stampDataUrl]);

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
    const mappedItems: QuotationItem[] = group.items.map((rec, idx) => {
      const { vatRate, vatIncluded } = parseVatLabel(rec.vatLabel);
      const rawQty = String(rec.quantity ?? '').trim();
      const parsedQty = rawQty ? parseDecimalInput(rawQty) : 1;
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
    return {
      documentTitle: 'BẢNG BÁO GIÁ',
      quoteNumber: group.quoteNumber,
      quoteDate: parseViDateToIso(group.quoteDate) ?? formatIsoToday(),
      validDays: 0,
      vatRate: 10,
      highlightNotes: '',
      notes: '',
      customerId: matchedCustomer?.id ?? null,
      customerName: group.customerName || '',
      customerTaxCode: group.customerTaxCode || '',
      customerAddress: '',
      customerContact: '',
      customerPhone: '',
      customerEmail: '',
      deliveryTime: '',
      deliveryLocation: '',
      origin: '',
      paymentMethod: '',
      paymentTerm: '',
      showStamp: false,
      signerTitle: '',
      signerName: '',
      items: mappedItems,
    };
  }, [previewEntry, customers]);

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
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 p-2 sm:p-3 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[95vh] w-full max-w-[98vw] flex-col rounded-xl border border-[#DCE6EA] bg-white shadow-xl">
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

            {(!isSaveLinkConnected || Boolean(quotationSheetError)) && (
              <div className="rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#16232E]">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
                      <span>Chưa kết nối file Dữ liệu Báo giá Hạng mục &amp; Đơn hàng</span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#556877]">
                      Vui lòng kết nối link Google Sheet tại mục CÀI ĐẶT → Đồng bộ Google Sheet.
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {onOpenSyncSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenSyncSettings();
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[#0F8C7D]/35 bg-[#EBF7F5] px-2.5 text-xs font-semibold text-[#0C7568] transition-colors hover:bg-[#D9EFEA] whitespace-nowrap"
                      >
                        <span>Nhập link tại CÀI ĐẶT</span>
                      </button>
                    )}
                  </div>
                </div>
                {quotationSheetError && (
                  <div
                    role="alert"
                    className="mt-2 flex items-start gap-2 rounded-md border border-[#F2C7C1] bg-[#FDF2F0] px-3 py-2 text-xs text-[#C93B2B]"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="break-words">{quotationSheetError}</span>
                  </div>
                )}
              </div>
            )}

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

              {(!isHistoryLinkConnected || Boolean(historyStoreError) || Boolean(historyLookupError)) && (
                <div className="rounded-lg border border-[#DCE6EA] bg-white px-3.5 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#16232E]">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
                        <span>Chưa kết nối file Tra cứu &amp; Lưu Đơn hàng</span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#556877]">
                        Đang lưu tạm trên trình duyệt ({Math.min(archivedQuotes.length, MAX_LOCAL_ARCHIVED_QUOTES)}/{MAX_LOCAL_ARCHIVED_QUOTES} đơn). Kết nối tại CÀI ĐẶT → Đồng bộ Google Sheet.
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {onOpenSyncSettings && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenSyncSettings();
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-[#0F8C7D]/35 bg-[#EBF7F5] px-2.5 text-xs font-semibold text-[#0C7568] transition-colors hover:bg-[#D9EFEA] whitespace-nowrap"
                        >
                          <span>Nhập link tại CÀI ĐẶT</span>
                        </button>
                      )}
                    </div>
                  </div>
                  {(historyStoreError || historyLookupError) && (
                    <div
                      role="alert"
                      className="mt-2 flex items-start gap-2 rounded-md border border-[#F2C7C1] bg-[#FDF2F0] px-3 py-2 text-xs text-[#C93B2B]"
                    >
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="break-words">{historyStoreError || historyLookupError}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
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
                  {hasAnyHistorySourceUrl && !needsAuth && (
                    <button
                      type="button"
                      disabled={isSyncingAnyHistory}
                      onClick={onRefreshHistoryStore}
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#556877] hover:bg-[#EFF5F7] hover:text-[#16232E] disabled:opacity-60 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${isSyncingAnyHistory ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Đồng bộ</span>
                    </button>
                  )}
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
                <div className="space-y-2">
                  {filteredEntries.map((entry) => {
                    const isEntryLoading = loadingEntryKey === entry.key;
                    const isIndexOnly =
                      entry.kind === 'archived' && !entry.archived.draft;
                    const bbgnState = getBbgnStateForEntry(entry);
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
                        className="cursor-pointer rounded-lg border border-[#DCE6EA] bg-white px-3.5 py-2.5 transition-colors hover:border-[#0F8C7D]/60 hover:bg-[#F9FCFB] focus:border-[#0F8C7D] focus:outline-none focus:ring-2 focus:ring-[#0F8C7D]/20"
                      >
                        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="font-mono text-sm font-semibold text-[#0F8C7D] whitespace-nowrap">
                                {entry.quoteNumber || 'Chưa đặt số BG'}
                              </span>
                              {entry.quoteDateLabel && (
                                <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 font-mono text-[11px] text-[#556877] whitespace-nowrap">
                                  {entry.quoteDateLabel}
                                </span>
                              )}
                              <span className="text-xs text-[#556877] whitespace-nowrap">
                                {isIndexOnly
                                  ? 'Chưa tải chi tiết'
                                  : `${entry.itemCount} hạng mục`}
                              </span>
                              {entry.kind === 'archived' &&
                                (isIndexOnly ? (
                                  <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 text-[10px] font-semibold text-[#556877] whitespace-nowrap">
                                    Chỉ mục
                                  </span>
                                ) : (
                                  <span className="rounded bg-[#EBF7F5] px-1.5 py-0.5 text-[10px] font-semibold text-[#0C7568] whitespace-nowrap">
                                    Đầy đủ
                                  </span>
                                ))}
                              {entry.kind === 'archived' && entry.archived.isCorrupted && (
                                <span className="rounded border border-[#F2C7C1] bg-[#FDF2F0] px-1.5 py-0.5 text-[10px] font-semibold text-[#C93B2B] whitespace-nowrap">
                                  {entry.archived.corruptReason || 'Dữ liệu dòng này bị lỗi định dạng'}
                                </span>
                              )}
                              {bbgnState.status === 'completed' && (
                                <span className="rounded bg-[#EBF7F5] px-1.5 py-0.5 text-[10px] font-semibold text-[#0C7568] whitespace-nowrap">
                                  Đã giao xong ({bbgnState.count})
                                </span>
                              )}
                              {bbgnState.status === 'partial' && (
                                <span className="rounded border border-[#E5C97B] bg-[#FFF8DC] px-1.5 py-0.5 text-[10px] font-semibold text-[#7A5400] whitespace-nowrap">
                                  Đã giao đợt ({bbgnState.count})
                                </span>
                              )}
                              {isEntryLoading && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F8C7D] whitespace-nowrap">
                                  <Loader2
                                    className="h-3 w-3 animate-spin"
                                    aria-hidden="true"
                                  />
                                  <span>Đang tải chi tiết...</span>
                                </span>
                              )}
                              <span className="hidden text-[#DCE6EA] lg:inline" aria-hidden="true">
                                |
                              </span>
                              <span className="min-w-0 text-sm font-medium text-[#16232E]">
                                {entry.customerName || 'Chưa rõ tên khách hàng'}
                              </span>
                              {entry.customerTaxCode ? (
                                <span className="font-mono text-xs font-normal text-[#556877] whitespace-nowrap">
                                  MST: {entry.customerTaxCode}
                                </span>
                              ) : null}
                            </div>
                            {isIndexOnly ? (
                              <p className="text-xs italic text-[#8496A4]">
                                Nhấn vào dòng / Mở lại / Nhân bản để tải chi tiết dòng này từ Google Sheet.
                              </p>
                            ) : (
                              <ul className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-[#556877]">
                                {entry.previewItems.map((it) => (
                                  <li key={it.id} className="max-w-full truncate">
                                    • {it.label}
                                    {' — '}
                                    <span className="font-mono text-[#16232E]">
                                      {formatVnd(it.price)} đ
                                    </span>
                                  </li>
                                ))}
                                {entry.itemCount > 3 && (
                                  <li className="italic text-[#8496A4] whitespace-nowrap">
                                    … +{entry.itemCount - 3} hạng mục
                                  </li>
                                )}
                              </ul>
                            )}
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 lg:flex-nowrap lg:justify-end lg:gap-3">
                            <span className="font-mono text-sm font-bold text-[#16232E] tabular-nums whitespace-nowrap">
                              {formatVnd(entry.totalAmount)} đ
                            </span>
                            <div className="flex flex-wrap items-center justify-end gap-1.5 lg:flex-nowrap">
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
                              {onCreateBbgnFromArchived && onCreateBbgnFromHistoryGroup && (
                                <button
                                  type="button"
                                  disabled={isEntryLoading}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleBbgnAction(entry);
                                  }}
                                  className={
                                    bbgnState.status === 'completed'
                                      ? 'inline-flex h-8 items-center gap-1 rounded-md bg-[#0C7568] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#095E53] disabled:cursor-wait disabled:opacity-60 whitespace-nowrap'
                                      : bbgnState.status === 'partial'
                                        ? 'inline-flex h-8 items-center gap-1 rounded-md border border-[#E5C97B] bg-[#FFF8DC] px-2.5 text-xs font-semibold text-[#7A5400] transition-colors hover:bg-[#FEF0B8] disabled:cursor-wait disabled:opacity-60 whitespace-nowrap'
                                        : 'inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-semibold text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:cursor-wait disabled:opacity-60 whitespace-nowrap'
                                  }
                                >
                                  {bbgnState.status === 'completed' ? (
                                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                                  ) : bbgnState.status === 'partial' ? (
                                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                  ) : (
                                    <FilePlus2
                                      className="h-3.5 w-3.5 text-[#0F8C7D]"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span>
                                    {bbgnState.status === 'completed'
                                      ? `Đã giao xong (${bbgnState.count})`
                                      : bbgnState.status === 'partial'
                                        ? `Đã giao đợt (${bbgnState.count})`
                                        : 'Lập BBGN từ BG này'}
                                  </span>
                                </button>
                              )}
                              {onCreateHdnFromArchived && onCreateHdnFromHistoryGroup && (() => {
                                const hdnState = getHdnStateForEntry(entry);
                                return (
                                  <button
                                    type="button"
                                    disabled={isEntryLoading}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleHdnAction(entry);
                                    }}
                                    className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs font-semibold transition-colors disabled:cursor-wait disabled:opacity-60 whitespace-nowrap ${
                                      hdnState.linked
                                        ? 'border-[#E6A29B] bg-[#FDF2F0] text-[#CC0000] hover:bg-[#FBE4E0]'
                                        : 'border-[#F2C7C1] bg-white text-[#CC0000] hover:bg-[#FDF2F0]'
                                    }`}
                                  >
                                    {hdnState.linked ? (
                                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    ) : (
                                      <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
                                    )}
                                    <span>{hdnState.linked ? 'Đã xuất HĐ' : 'Lập HĐN từ BG này'}</span>
                                  </button>
                                );
                              })()}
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

      {batchesEntry &&
        onOpenSavedBbgn &&
        onDeleteBbgnBatch &&
        onToggleQuoteBbgnCompleted &&
        onCreateBbgnFromArchived &&
        onCreateBbgnFromHistoryGroup && (() => {
          const state = getBbgnStateForEntry(batchesEntry);
          const sourceKey = getEntrySourceQuoteKey(batchesEntry);
          const liveArch =
            batchesEntry.kind === 'archived'
              ? archivedQuotes.find((q) => q.id === batchesEntry.archived.id) ??
                batchesEntry.archived
              : null;
          return (
            <BbgnQuoteBatchesModal
              open
              quoteNumber={batchesEntry.quoteNumber}
              quoteDateLabel={batchesEntry.quoteDateLabel}
              customerName={batchesEntry.customerName}
              customerTaxCode={batchesEntry.customerTaxCode}
              sourceQuoteKey={sourceKey}
              archived={liveArch}
              batches={state.batches}
              quoteTotal={batchesEntry.totalAmount}
              isSecondaryLink={Boolean(
                batchesEntry.kind === 'archived' && batchesEntry.archived.id.startsWith('lookup-')
              )}
              isCompleted={state.status === 'completed'}
              onEnsureArchivedLoaded={onEnsureArchivedLoaded}
              onOpenBatch={async (rec, mode) => {
                await onOpenSavedBbgn(rec, mode);
                setBatchesEntry(null);
                onClose();
              }}
              onDeleteBatch={async (rec) => {
                await onDeleteBbgnBatch(rec);
              }}
              onCreateNewBatch={async (existingBatches) => {
                if (batchesEntry.kind === 'archived') {
                  const loaded = liveArch?.draft
                    ? liveArch
                    : await onEnsureArchivedLoaded(batchesEntry.archived);
                  if (loaded) {
                    onCreateBbgnFromArchived(loaded, sourceKey, existingBatches);
                  }
                } else {
                  onCreateBbgnFromHistoryGroup(batchesEntry.group, sourceKey, existingBatches);
                }
                setBatchesEntry(null);
                onClose();
              }}
              onToggleCompleted={async (completed) => {
                if (liveArch) {
                  await onToggleQuoteBbgnCompleted(liveArch, completed);
                }
              }}
              seller={seller}
              onClose={() => setBatchesEntry(null)}
            />
          );
        })()}

      {previewHdnState && onOpenLinkedHdn && (
        <HistoryHdnPreviewModal
          open
          invoiceLabel={
            previewHdnState.draft.invoiceNumber?.trim()
              ? `${previewHdnState.draft.serial || '1C26TYY'} - Số ${previewHdnState.draft.invoiceNumber.trim()}`
              : `${previewHdnState.draft.serial || '1C26TYY'} - <Chưa cấp số>`
          }
          invoiceDateLabel={formatIsoToViDate(previewHdnState.draft.invoiceDate || '')}
          customerName={
            previewHdnState.draft.customerName || previewHdnState.entry.customerName
          }
          {...(previewHdnState.entry.quoteNumber
            ? { sourceQuoteNumber: previewHdnState.entry.quoteNumber }
            : {})}
          draft={previewHdnState.draft}
          seller={seller}
          reopenLabel="Mở lại HĐN"
          onClose={() => setPreviewHdnState(null)}
          onReopen={() => {
            const target = previewHdnState;
            setPreviewHdnState(null);
            void Promise.resolve(
              onOpenLinkedHdn(
                target.entry.kind === 'archived' ? target.entry.archived : null,
                target.linkedHdn,
                target.sourceQuoteKey
              )
            ).finally(() => onClose());
          }}
          {...(onDeleteSavedHdn &&
          (previewHdnState.linkedHdn?.id ||
            (previewHdnState.entry.kind === 'archived' && previewHdnState.entry.archived.id))
            ? {
                onDelete: async () => {
                  const targetId =
                    previewHdnState.linkedHdn?.id ||
                    (previewHdnState.entry.kind === 'archived'
                      ? previewHdnState.entry.archived.id
                      : '');
                  if (!targetId) return;
                  await onDeleteSavedHdn(targetId);
                  setPreviewHdnState(null);
                },
              }
            : {})}
        />
      )}
    </div>
  );
}
