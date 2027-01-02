import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FilePlus2,
  FolderOpen,
  History,
  Loader2,
  ReceiptText,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { normalizeSearchText } from '../../services/taxLookup';
import type {
  ArchivedBbgn,
  ArchivedHdn,
  ArchivedQuotation,
  BbgnDraft,
  HdnDraft,
  QuotationDraft,
  QuotationHistoryRecord,
  QuotationItem,
  SellerProfile,
} from '../../types/business';
import { getDefaultDensityForGrade, parseDecimalInput } from '../../utils/materialCatalog';
import { formatIsoToday, formatVnd } from '../../utils/vietnameseMoney';
import { BbgnQuoteBatchesModal } from '../bbgn/BbgnQuoteBatchesModal';
import { HistoryBbgnPreviewModal } from '../bbgn/HistoryBbgnPreviewModal';
import { ConfirmModal } from '../ConfirmModal';
import { HistoryQuotePreviewModal } from '../quotation/HistoryQuotePreviewModal';
import {
  formatViDateFromIso,
  groupQuotationHistory,
  parseVatLabel,
  parseViDateToIso,
  type GroupedQuotationHistory,
} from '../quotation/quotationHelpers';
import { computeQuoteHdnSummaryState, type QuoteHdnSummaryState } from '../../utils/hdnStatus';
import { HistoryHdnPreviewModal } from './HistoryHdnPreviewModal';
import { QuoteHdnsModal } from './QuoteHdnsModal';

interface HdnHistoryModalProps {
  open: boolean;
  initialTab?: 'saved' | 'quotes' | 'bbgn';
  seller: SellerProfile;
  savedHdns: ArchivedHdn[];
  savedBbgns?: ArchivedBbgn[];
  archivedQuotes: ArchivedQuotation[];
  quotationHistory: QuotationHistoryRecord[];
  hasLinkedQuoteSheet: boolean;
  isSyncingQuotes: boolean;
  onRefreshQuotes: () => void;
  onOpenSyncSettings?: () => void;
  onSaveCurrentHdn: () => Promise<void> | void;
  isSavingHdn?: boolean;
  onOpenSavedHdn: (record: ArchivedHdn, mode: 'reopen' | 'duplicate') => Promise<void> | void;
  onDeleteSavedHdn: (id: string) => Promise<void> | void;
  onToggleQuoteHdnCompleted?: (
    archived: ArchivedQuotation,
    completed: boolean
  ) => Promise<void> | void;
  onHydrateSavedHdn?: (record: ArchivedHdn) => Promise<HdnDraft | null>;
  onCreateFromArchivedQuote: (archived: ArchivedQuotation, sourceQuoteKey: string) => void;
  onCreateFromHistoryGroup: (group: GroupedQuotationHistory, sourceQuoteKey: string) => void;
  onAddArchivedQuoteToHdn?: (archived: ArchivedQuotation, sourceQuoteKey: string) => void;
  onAddHistoryGroupToHdn?: (group: GroupedQuotationHistory, sourceQuoteKey: string) => void;
  linkedSourceQuoteKeys?: string[];
  linkedCustomerTaxCode?: string;
  onOpenLinkedHdn?: (
    archived: ArchivedQuotation | null,
    linkedHdn: ArchivedHdn | null,
    sourceQuoteKey: string
  ) => Promise<void> | void;
  onEnsureArchivedLoaded: (archived: ArchivedQuotation) => Promise<ArchivedQuotation | null>;
  onHydrateSavedBbgn?: (record: ArchivedBbgn) => Promise<BbgnDraft | null>;
  onCreateFromBbgn?: (record: ArchivedBbgn) => Promise<void> | void;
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
  onClose: () => void;
}

type MergedQuoteEntry =
  | {
      kind: 'archived';
      key: string;
      sourceQuoteKey: string;
      quoteNumber: string;
      dateSort: string;
      dateLabel: string;
      customerName: string;
      customerTaxCode: string;
      itemCount: number;
      totalAmount: number;
      searchText: string;
      archived: ArchivedQuotation;
    }
  | {
      kind: 'sheet';
      key: string;
      sourceQuoteKey: string;
      quoteNumber: string;
      dateSort: string;
      dateLabel: string;
      customerName: string;
      customerTaxCode: string;
      itemCount: number;
      totalAmount: number;
      searchText: string;
      group: GroupedQuotationHistory;
    };

function normalizeDateSort(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const vi = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (vi?.[1] && vi[2] && vi[3]) {
    return `${vi[3]}-${vi[2].padStart(2, '0')}-${vi[1].padStart(2, '0')}`;
  }
  return trimmed;
}

export function HdnHistoryModal({
  open,
  initialTab = 'quotes',
  seller,
  savedHdns,
  savedBbgns = [],
  archivedQuotes,
  quotationHistory,
  hasLinkedQuoteSheet,
  isSyncingQuotes,
  onRefreshQuotes,
  onOpenSyncSettings,
  onSaveCurrentHdn,
  isSavingHdn = false,
  onOpenSavedHdn,
  onDeleteSavedHdn,
  onToggleQuoteHdnCompleted,
  onHydrateSavedHdn,
  onCreateFromArchivedQuote,
  onCreateFromHistoryGroup,
  onAddArchivedQuoteToHdn,
  onAddHistoryGroupToHdn,
  linkedSourceQuoteKeys = [],
  linkedCustomerTaxCode = '',
  onOpenLinkedHdn,
  onEnsureArchivedLoaded,
  onHydrateSavedBbgn,
  onCreateFromBbgn,
  onCreateBbgnFromArchived,
  onCreateBbgnFromHistoryGroup,
  onOpenSavedBbgn,
  onDeleteBbgnBatch,
  onToggleQuoteBbgnCompleted,
  onClose,
}: HdnHistoryModalProps) {
  const [activeTab, setActiveTab] = useState<'saved' | 'quotes' | 'bbgn'>(initialTab);
  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setErrorText(null);
    }
  }, [open, initialTab]);
  const [query, setQuery] = useState('');
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<{
    record: ArchivedHdn | null;
    linkedArchived?: ArchivedQuotation | null;
    sourceQuoteKey?: string;
    sourceQuoteNumber?: string;
    draft: HdnDraft;
  } | null>(null);
  const [quotePreviewState, setQuotePreviewState] = useState<{
    entry: MergedQuoteEntry;
    draft: QuotationDraft;
  } | null>(null);
  const [bbgnPreviewState, setBbgnPreviewState] = useState<{
    record: ArchivedBbgn;
    draft: BbgnDraft;
  } | null>(null);
  const [batchesEntry, setBatchesEntry] = useState<MergedQuoteEntry | null>(null);
  const [hdnsEntry, setHdnsEntry] = useState<MergedQuoteEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ArchivedHdn | null>(null);

  const mergedQuotes = useMemo<MergedQuoteEntry[]>(() => {
    const out: MergedQuoteEntry[] = [];
    const seenKeys = new Set<string>();

    for (const arch of archivedQuotes) {
      if (arch.recordType === 'bbgn') continue;
      const code = (arch.quoteNumber || '').trim();
      const dateSort = normalizeDateSort(arch.quoteDate || '');
      const key = `${dateSort}||${code.toLocaleUpperCase('vi')}`;
      seenKeys.add(key);
      out.push({
        kind: 'archived',
        key: `arch:${arch.id}`,
        sourceQuoteKey: key,
        quoteNumber: code,
        dateSort,
        dateLabel: formatViDateFromIso(dateSort) || arch.quoteDate || '',
        customerName: arch.customerName || '',
        customerTaxCode: arch.customerTaxCode || '',
        itemCount: arch.itemCount || arch.draft?.items.length || 0,
        totalAmount: arch.totalAmount || 0,
        searchText: normalizeSearchText(
          `${code} ${arch.customerName} ${arch.customerTaxCode} ${dateSort}`
        ),
        archived: arch,
      });
    }

    const groups = groupQuotationHistory(quotationHistory);
    for (const group of groups) {
      const code = (group.quoteNumber || '').trim();
      const dateSort = parseViDateToIso(group.quoteDate) || normalizeDateSort(group.quoteDate || '');
      const key = `${dateSort}||${code.toLocaleUpperCase('vi')}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      out.push({
        kind: 'sheet',
        key: `sheet:${group.key}`,
        sourceQuoteKey: key,
        quoteNumber: code,
        dateSort,
        dateLabel: group.quoteDate || formatViDateFromIso(dateSort),
        customerName: group.customerName || '',
        customerTaxCode: group.customerTaxCode || '',
        itemCount: group.items.length,
        totalAmount: group.totalAmount || 0,
        searchText: normalizeSearchText(
          `${code} ${group.customerName} ${group.customerTaxCode} ${group.quoteDate}`
        ),
        group,
      });
    }

    return out.sort((a, b) => b.dateSort.localeCompare(a.dateSort));
  }, [archivedQuotes, quotationHistory]);

  const filteredSaved = useMemo(() => {
    const sorted = [...savedHdns].sort((a, b) => {
      const cmp = (b.invoiceDate || '').localeCompare(a.invoiceDate || '');
      if (cmp !== 0) return cmp;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
    const norm = normalizeSearchText(query);
    if (!norm) return sorted;
    return sorted.filter((rec) =>
      normalizeSearchText(
        `${rec.serial} ${rec.invoiceNumber} ${rec.customerName} ${rec.customerTaxCode} ${rec.sourceQuoteNumber ?? ''} ${rec.invoiceDate}`
      ).includes(norm)
    );
  }, [savedHdns, query]);

  const filteredQuotes = useMemo(() => {
    const norm = normalizeSearchText(query);
    if (!norm) return mergedQuotes;
    return mergedQuotes.filter((q) => q.searchText.includes(norm));
  }, [mergedQuotes, query]);

  const filteredBbgns = useMemo(() => {
    const q = normalizeSearchText(query);
    const sorted = [...savedBbgns].sort((a, b) =>
      (b.bbgnDate || b.updatedAt || '').localeCompare(a.bbgnDate || a.updatedAt || '')
    );
    if (!q) return sorted;
    return sorted.filter((rec) =>
      normalizeSearchText(
        `${rec.bbgnNumber} ${rec.customerName} ${rec.customerTaxCode} ${rec.sourceQuoteNumber || ''}`
      ).includes(q)
    );
  }, [savedBbgns, query]);

  const savedHdnLookup = useMemo(() => {
    const byArchivedId = new Map<string, ArchivedHdn[]>();
    const byKey = new Map<string, ArchivedHdn[]>();
    const byNumber = new Map<string, ArchivedHdn[]>();
    const pushUnique = (map: Map<string, ArchivedHdn[]>, key: string, rec: ArchivedHdn) => {
      if (!key) return;
      const list = map.get(key) ?? [];
      if (!list.some((x) => x.id === rec.id)) list.push(rec);
      map.set(key, list);
    };
    const sorted = [...savedHdns].sort((a, b) =>
      (b.updatedAt || '').localeCompare(a.updatedAt || '')
    );
    for (const rec of sorted) {
      const registerLink = (archIdRaw?: string, keyRaw?: string, numRaw?: string) => {
        const archId = (archIdRaw ?? '').trim();
        if (archId) {
          pushUnique(byArchivedId, archId, rec);
          if (archId.startsWith('lookup-')) {
            pushUnique(byArchivedId, archId.slice('lookup-'.length), rec);
          }
        }
        const key = (keyRaw ?? '').trim();
        if (key) pushUnique(byKey, key, rec);
        const num = (numRaw ?? '').trim().toLocaleUpperCase('vi');
        if (num) pushUnique(byNumber, num, rec);
      };
      registerLink(
        rec.sourceArchivedId ?? rec.draft?.sourceArchivedId,
        rec.sourceQuoteKey ?? rec.draft?.sourceQuoteKey,
        rec.sourceQuoteNumber ?? rec.draft?.sourceQuoteNumber
      );
      const multi = rec.sourceQuotes ?? rec.draft?.sourceQuotes ?? [];
      for (const link of multi) {
        registerLink(link.sourceArchivedId, link.sourceQuoteKey, link.sourceQuoteNumber);
      }
    }
    return { byArchivedId, byKey, byNumber };
  }, [savedHdns]);

  const activeLinkedKeySet = useMemo(() => new Set(linkedSourceQuoteKeys), [linkedSourceQuoteKeys]);

  function findLinkedHdnForQuote(entry: MergedQuoteEntry): QuoteHdnSummaryState {
    const collected: ArchivedHdn[] = [];
    const seen = new Set<string>();
    const addAll = (list?: ArchivedHdn[]) => {
      if (!list) return;
      for (const r of list) {
        if (seen.has(r.id)) continue;
        seen.add(r.id);
        collected.push(r);
      }
    };
    if (entry.kind === 'archived') {
      const rawId = entry.archived.id.startsWith('lookup-')
        ? entry.archived.id.slice('lookup-'.length)
        : entry.archived.id;
      addAll(savedHdnLookup.byArchivedId.get(entry.archived.id));
      addAll(savedHdnLookup.byArchivedId.get(rawId));
    }
    if (entry.sourceQuoteKey) addAll(savedHdnLookup.byKey.get(entry.sourceQuoteKey));
    if (entry.quoteNumber.trim()) {
      addAll(savedHdnLookup.byNumber.get(entry.quoteNumber.trim().toLocaleUpperCase('vi')));
    }
    return computeQuoteHdnSummaryState({
      archived: entry.kind === 'archived' ? entry.archived : null,
      linkedRecords: collected,
      quoteTotalAmount: entry.totalAmount,
    });
  }

  const savedBbgnLookup = useMemo(() => {
    const byArchivedId = new Map<string, ArchivedBbgn[]>();
    const byKey = new Map<string, ArchivedBbgn[]>();
    const byNumber = new Map<string, ArchivedBbgn[]>();
    const byBbgnId = new Map<string, ArchivedBbgn>();
    const byBbgnNum = new Map<string, ArchivedBbgn>();
    const push = (map: Map<string, ArchivedBbgn[]>, key: string, rec: ArchivedBbgn) => {
      if (!key) return;
      const list = map.get(key) ?? [];
      if (!list.some((x) => x.id === rec.id)) list.push(rec);
      map.set(key, list);
    };
    for (const rec of savedBbgns) {
      byBbgnId.set(rec.id, rec);
      if (rec.bbgnNumber?.trim()) {
        byBbgnNum.set(rec.bbgnNumber.trim().toLocaleUpperCase('vi'), rec);
      }
      push(byArchivedId, (rec.sourceArchivedId ?? rec.draft?.sourceArchivedId ?? '').trim(), rec);
      push(byKey, (rec.sourceQuoteKey ?? rec.draft?.sourceQuoteKey ?? '').trim(), rec);
      push(
        byNumber,
        (rec.sourceQuoteNumber ?? rec.draft?.sourceQuoteNumber ?? '')
          .trim()
          .toLocaleUpperCase('vi'),
        rec
      );
    }
    return { byArchivedId, byKey, byNumber, byBbgnId, byBbgnNum };
  }, [savedBbgns]);

  function findBbgnsForQuote(entry: MergedQuoteEntry): ArchivedBbgn[] {
    const map = new Map<string, ArchivedBbgn>();
    if (entry.kind === 'archived') {
      const rawId = entry.archived.id.startsWith('lookup-')
        ? entry.archived.id.slice('lookup-'.length)
        : entry.archived.id;
      for (const r of savedBbgnLookup.byArchivedId.get(entry.archived.id) ?? []) map.set(r.id, r);
      for (const r of savedBbgnLookup.byArchivedId.get(rawId) ?? []) map.set(r.id, r);
    }
    for (const r of savedBbgnLookup.byKey.get(entry.sourceQuoteKey) ?? []) map.set(r.id, r);
    const normCode = entry.quoteNumber.trim().toLocaleUpperCase('vi');
    if (normCode) {
      for (const r of savedBbgnLookup.byNumber.get(normCode) ?? []) map.set(r.id, r);
    }
    return [...map.values()].sort((a, b) => (a.batchNumber ?? 0) - (b.batchNumber ?? 0));
  }

  function getBbgnStateForQuote(entry: MergedQuoteEntry): {
    batches: ArchivedBbgn[];
    count: number;
    status: 'none' | 'partial' | 'completed';
  } {
    const batches = findBbgnsForQuote(entry);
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

  function findQuoteEntryByLink(params: {
    archivedId?: string;
    quoteKey?: string;
    quoteNumber?: string;
  }): MergedQuoteEntry | null {
    const rawArchId = (params.archivedId ?? '').trim();
    const cleanArchId = rawArchId.startsWith('lookup-')
      ? rawArchId.slice('lookup-'.length)
      : rawArchId;
    if (cleanArchId && !cleanArchId.startsWith('bbgn|')) {
      const byId = mergedQuotes.find(
        (e) =>
          e.kind === 'archived' &&
          (e.archived.id === rawArchId ||
            e.archived.id === cleanArchId ||
            e.archived.id === `lookup-${cleanArchId}`)
      );
      if (byId) return byId;
    }
    const key = (params.quoteKey ?? '').trim();
    if (key) {
      const byKey = mergedQuotes.find((e) => e.sourceQuoteKey === key);
      if (byKey) return byKey;
    }
    const normNum = (params.quoteNumber ?? '').trim().toLocaleUpperCase('vi');
    if (normNum) {
      const byNum = mergedQuotes.find(
        (e) => e.quoteNumber.trim().toLocaleUpperCase('vi') === normNum
      );
      if (byNum) return byNum;
    }
    return null;
  }

  function findLinkedHdnForBbgn(rec: ArchivedBbgn): {
    linked: boolean;
    record: ArchivedHdn | null;
    quoteEntry: MergedQuoteEntry | null;
    summary: QuoteHdnSummaryState | null;
  } {
    const directByIdList = savedHdnLookup.byArchivedId.get(rec.id) ?? [];
    const directByNumList = rec.bbgnNumber?.trim()
      ? savedHdnLookup.byNumber.get(rec.bbgnNumber.trim().toLocaleUpperCase('vi')) ?? []
      : [];
    const directCombined: ArchivedHdn[] = [];
    const seenDirect = new Set<string>();
    for (const h of [...directByIdList, ...directByNumList]) {
      if (seenDirect.has(h.id)) continue;
      seenDirect.add(h.id);
      directCombined.push(h);
    }
    const quoteEntry = findQuoteEntryByLink({
      ...(rec.sourceArchivedId ? { archivedId: rec.sourceArchivedId } : {}),
      ...(rec.sourceQuoteKey ? { quoteKey: rec.sourceQuoteKey } : {}),
      ...(rec.sourceQuoteNumber ? { quoteNumber: rec.sourceQuoteNumber } : {}),
    });
    const quoteHdn = quoteEntry ? findLinkedHdnForQuote(quoteEntry) : null;
    const doesHdnMatchBbgn = (hdn: ArchivedHdn | null): boolean => {
      if (!hdn) return true;
      const targetBatchIds = new Set<string>();
      const targetBbgnNums = new Set<string>();
      const collect = (batchId?: string, bbgnNum?: string) => {
        const b = (batchId ?? '').trim();
        const n = (bbgnNum ?? '').trim().toLocaleUpperCase('vi');
        if (b) targetBatchIds.add(b);
        if (n) targetBbgnNums.add(n);
      };
      collect(hdn.sourceBbgnBatchId, hdn.sourceBbgnNumber);
      collect(hdn.draft?.sourceBbgnBatchId, hdn.draft?.sourceBbgnNumber);
      for (const sq of hdn.sourceQuotes ?? hdn.draft?.sourceQuotes ?? []) {
        collect(sq.sourceBbgnBatchId, sq.sourceBbgnNumber);
      }
      // Legacy HĐNs created without a specific BBGN reference stay linked at quote level
      if (targetBatchIds.size === 0 && targetBbgnNums.size === 0) return true;
      const recBatchId = (rec.batchId ?? '').trim();
      const recBbgnNum = (rec.bbgnNumber ?? '').trim().toLocaleUpperCase('vi');
      return (
        (Boolean(recBatchId) && targetBatchIds.has(recBatchId)) ||
        (Boolean(recBbgnNum) && targetBbgnNums.has(recBbgnNum))
      );
    };
    const quoteHdnRecordMatch = quoteHdn
      ? quoteHdn.records.find((h) => doesHdnMatchBbgn(h)) ?? null
      : null;
    const matched = directCombined[0] ?? quoteHdnRecordMatch;
    const hasQuoteLevelFallback = Boolean(
      quoteHdn && quoteHdn.count > 0 && quoteHdn.records.length === 0
    );
    const linked = Boolean(matched || hasQuoteLevelFallback);
    const summary = linked
      ? quoteHdn && quoteHdn.count >= 1
        ? quoteHdn
        : computeQuoteHdnSummaryState({
            archived: null,
            linkedRecords: directCombined,
            quoteTotalAmount: rec.hideUnitPrice ? 0 : rec.totalAmount || 0,
          })
      : null;
    return {
      linked,
      record: matched,
      quoteEntry,
      summary,
    };
  }

  function findLinkedBbgnsForHdn(rec: ArchivedHdn): ArchivedBbgn[] {
    const map = new Map<string, ArchivedBbgn>();
    const addByParams = (
      archId?: string,
      key?: string,
      num?: string,
      specificBbgnBatchId?: string,
      specificBbgnNumber?: string
    ) => {
      // When the HĐN explicitly recorded which BBGN batch it came from, match ONLY that BBGN
      const cleanBatchId = (specificBbgnBatchId ?? '').trim();
      const cleanBbgnNum = (specificBbgnNumber ?? '').trim().toLocaleUpperCase('vi');
      if (cleanBatchId || cleanBbgnNum) {
        const matched = savedBbgns.find(
          (b) =>
            (cleanBatchId && (b.batchId === cleanBatchId || b.id.endsWith(`::${cleanBatchId}`))) ||
            (cleanBbgnNum && b.bbgnNumber.trim().toLocaleUpperCase('vi') === cleanBbgnNum)
        );
        if (matched) {
          map.set(matched.id, matched);
          return;
        }
      }
      if (archId && savedBbgnLookup.byBbgnId.has(archId)) {
        const b = savedBbgnLookup.byBbgnId.get(archId)!;
        map.set(b.id, b);
        return;
      }
      if (num && savedBbgnLookup.byBbgnNum.has(num.trim().toLocaleUpperCase('vi'))) {
        const b = savedBbgnLookup.byBbgnNum.get(num.trim().toLocaleUpperCase('vi'))!;
        map.set(b.id, b);
        return;
      }
      const qEntry = findQuoteEntryByLink({
        ...(archId ? { archivedId: archId } : {}),
        ...(key ? { quoteKey: key } : {}),
        ...(num ? { quoteNumber: num } : {}),
      });
      if (qEntry) {
        for (const b of findBbgnsForQuote(qEntry)) map.set(b.id, b);
      }
    };
    const multi = rec.sourceQuotes ?? rec.draft?.sourceQuotes ?? [];
    if (multi.length > 0) {
      for (const sq of multi) {
        addByParams(
          sq.sourceArchivedId,
          sq.sourceQuoteKey,
          sq.sourceQuoteNumber,
          sq.sourceBbgnBatchId ?? rec.sourceBbgnBatchId ?? rec.draft?.sourceBbgnBatchId,
          sq.sourceBbgnNumber ?? rec.sourceBbgnNumber ?? rec.draft?.sourceBbgnNumber
        );
      }
    } else {
      addByParams(
        rec.sourceArchivedId ?? rec.draft?.sourceArchivedId,
        rec.sourceQuoteKey ?? rec.draft?.sourceQuoteKey,
        rec.sourceQuoteNumber ?? rec.draft?.sourceQuoteNumber,
        rec.sourceBbgnBatchId ?? rec.draft?.sourceBbgnBatchId,
        rec.sourceBbgnNumber ?? rec.draft?.sourceBbgnNumber
      );
    }
    return [...map.values()].sort((a, b) => (a.batchNumber ?? 0) - (b.batchNumber ?? 0));
  }

  if (!open) return null;

  async function handleOpenOrCreateFromQuote(entry: MergedQuoteEntry) {
    setErrorText(null);
    const hdnState = findLinkedHdnForQuote(entry);
    if (hdnState.count >= 1) {
      setHdnsEntry(entry);
      return;
    }
    await handleCreateFromQuote(entry);
  }

  async function handleCreateFromQuote(entry: MergedQuoteEntry) {
    setErrorText(null);
    if (entry.kind === 'archived') {
      if (entry.archived.draft) {
        onCreateFromArchivedQuote(entry.archived, entry.sourceQuoteKey);
        onClose();
        return;
      }
      setLoadingKey(entry.key);
      try {
        const loaded = await onEnsureArchivedLoaded(entry.archived);
        if (loaded?.draft) {
          onCreateFromArchivedQuote(loaded, entry.sourceQuoteKey);
          onClose();
        } else {
          setErrorText('Chưa tải được chi tiết báo giá này từ Google Sheet.');
        }
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : 'Không tải được chi tiết báo giá.');
      } finally {
        setLoadingKey(null);
      }
    } else {
      onCreateFromHistoryGroup(entry.group, entry.sourceQuoteKey);
      onClose();
    }
  }

  async function handleAddQuoteToCurrentHdn(entry: MergedQuoteEntry) {
    setErrorText(null);
    if (entry.kind === 'archived') {
      if (!onAddArchivedQuoteToHdn) return;
      if (entry.archived.draft) {
        onAddArchivedQuoteToHdn(entry.archived, entry.sourceQuoteKey);
        onClose();
        return;
      }
      setLoadingKey(`add:${entry.key}`);
      try {
        const loaded = await onEnsureArchivedLoaded(entry.archived);
        if (loaded?.draft) {
          onAddArchivedQuoteToHdn(loaded, entry.sourceQuoteKey);
          onClose();
        } else {
          setErrorText('Chưa tải được chi tiết báo giá này từ Google Sheet.');
        }
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : 'Không tải được chi tiết báo giá.');
      } finally {
        setLoadingKey(null);
      }
    } else if (onAddHistoryGroupToHdn) {
      onAddHistoryGroupToHdn(entry.group, entry.sourceQuoteKey);
      onClose();
    }
  }

  function buildQuoteDraftFromGroup(group: GroupedQuotationHistory): QuotationDraft {
    const mappedItems: QuotationItem[] = group.items.map((rec, idx) => {
      const { vatRate, vatIncluded } = parseVatLabel(rec.vatLabel);
      const rawQty = String(rec.quantity ?? '').trim();
      const parsedQty = rawQty ? parseDecimalInput(rawQty) : 1;
      const quantity = Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : 1;
      const defaultDensity = getDefaultDensityForGrade(rec.materialGrade);
      return {
        id: rec.id || `hdn-quote-preview-item-${idx}`,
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
      customerId: null,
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
  }

  async function handlePreviewQuote(entry: MergedQuoteEntry) {
    setErrorText(null);
    if (entry.kind === 'sheet') {
      setQuotePreviewState({ entry, draft: buildQuoteDraftFromGroup(entry.group) });
      return;
    }
    if (entry.archived.draft) {
      setQuotePreviewState({ entry, draft: entry.archived.draft });
      return;
    }
    setLoadingKey(`preview-quote:${entry.key}`);
    try {
      const loaded = await onEnsureArchivedLoaded(entry.archived);
      if (loaded?.draft) {
        setQuotePreviewState({ entry, draft: loaded.draft });
      } else {
        setErrorText('Chưa tải được chi tiết báo giá này từ Google Sheet.');
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Không tải được chi tiết báo giá.');
    } finally {
      setLoadingKey(null);
    }
  }

  async function handlePreviewSaved(rec: ArchivedHdn) {
    setErrorText(null);
    if (rec.draft) {
      setPreviewState({ record: rec, draft: rec.draft });
      return;
    }
    if (!onHydrateSavedHdn) {
      setErrorText('Không tìm thấy dữ liệu chi tiết hóa đơn nháp này.');
      return;
    }
    setLoadingKey(`preview:${rec.id}`);
    try {
      const loaded = await onHydrateSavedHdn(rec);
      if (loaded) {
        setPreviewState({ record: rec, draft: loaded });
      } else {
        setErrorText('Chưa tải được chi tiết hóa đơn nháp từ Google Sheet.');
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Không tải được chi tiết HĐN.');
    } finally {
      setLoadingKey(null);
    }
  }

  async function handlePreviewLinkedHdn(params: {
    linkedHdn: ArchivedHdn | null;
    linkedArchived: ArchivedQuotation | null;
    sourceQuoteKey: string;
    sourceQuoteNumber?: string;
    loadingKey: string;
  }) {
    setErrorText(null);
    if (params.linkedHdn?.draft) {
      setPreviewState({
        record: params.linkedHdn,
        linkedArchived: params.linkedArchived,
        sourceQuoteKey: params.sourceQuoteKey,
        ...(params.sourceQuoteNumber ? { sourceQuoteNumber: params.sourceQuoteNumber } : {}),
        draft: params.linkedHdn.draft,
      });
      return;
    }
    setLoadingKey(params.loadingKey);
    try {
      let resolvedDraft: HdnDraft | null = null;
      if (params.linkedHdn && onHydrateSavedHdn) {
        resolvedDraft = await onHydrateSavedHdn(params.linkedHdn);
      }
      if (!resolvedDraft && params.linkedArchived?.hdnDraft) {
        resolvedDraft = params.linkedArchived.hdnDraft;
      }
      if (!resolvedDraft && params.linkedArchived) {
        const primaryRowId = (
          params.linkedArchived.hdnPrimaryRowId ||
          params.linkedArchived.hdnPointer?.primaryRowId ||
          params.linkedHdn?.primaryRowId ||
          ''
        ).trim();
        const targetArch = primaryRowId
          ? archivedQuotes.find(
              (q) => q.id === primaryRowId || q.id === `lookup-${primaryRowId}`
            ) ?? params.linkedArchived
          : params.linkedArchived;
        const loaded = await onEnsureArchivedLoaded(targetArch);
        resolvedDraft = loaded?.hdnDraft ?? null;
      }
      if (resolvedDraft) {
        setPreviewState({
          record: params.linkedHdn,
          linkedArchived: params.linkedArchived,
          sourceQuoteKey: params.sourceQuoteKey,
          ...(params.sourceQuoteNumber ? { sourceQuoteNumber: params.sourceQuoteNumber } : {}),
          draft: resolvedDraft,
        });
      } else if (onOpenLinkedHdn) {
        await onOpenLinkedHdn(params.linkedArchived, params.linkedHdn, params.sourceQuoteKey);
        onClose();
      } else {
        setErrorText('Chưa tải được chi tiết hóa đơn nháp đã liên kết.');
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Không tải được chi tiết HĐN.');
    } finally {
      setLoadingKey(null);
    }
  }

  async function handlePreviewBbgn(rec: ArchivedBbgn) {
    setErrorText(null);
    if (rec.draft) {
      setBbgnPreviewState({ record: rec, draft: rec.draft });
      return;
    }
    if (!onHydrateSavedBbgn) return;
    setLoadingKey(`preview-bbgn:${rec.id}`);
    try {
      const hydrated = await onHydrateSavedBbgn(rec);
      if (hydrated) {
        setBbgnPreviewState({ record: rec, draft: hydrated });
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Không tải được chi tiết BBGN.');
    } finally {
      setLoadingKey(null);
    }
  }

  async function handleCreateHdnFromBbgn(rec: ArchivedBbgn) {
    if (!onCreateFromBbgn) return;
    setErrorText(null);
    setLoadingKey(`create-bbgn:${rec.id}`);
    try {
      await onCreateFromBbgn(rec);
      onClose();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Không tạo được HĐN từ BBGN này.');
    } finally {
      setLoadingKey(null);
    }
  }

  const savedLabelFor = (rec: ArchivedHdn) =>
    rec.invoiceNumber?.trim() || rec.draft?.invoiceNumber?.trim() || '<Chưa cấp số>';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hdn-history-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 p-2 sm:p-3 backdrop-blur-[1px]"
    >
      <div className="flex h-[95vh] max-h-[95vh] w-full max-w-[98vw] flex-col overflow-hidden rounded-xl border border-[#DCE6EA] bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#DCE6EA] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <ReceiptText className="h-5 w-5 text-[#0F8C7D]" aria-hidden="true" />
            <h2 id="hdn-history-title" className="text-base font-bold text-[#16232E]">
              Tra cứu lịch sử Báo giá &amp; Lưu HĐN
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#556877] hover:bg-[#EFF5F7] hover:text-[#16232E]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE6EA] bg-[#F6FAFB] px-5">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('quotes')}
              className={`inline-flex items-center gap-1.5 border-b-2 py-2.5 text-sm font-semibold transition-colors ${
                activeTab === 'quotes'
                  ? 'border-[#0F8C7D] text-[#0F8C7D]'
                  : 'border-transparent text-[#556877] hover:text-[#16232E]'
              }`}
            >
              <History className="h-4 w-4" aria-hidden="true" />
              <span>Lịch sử Báo giá ({mergedQuotes.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bbgn')}
              className={`inline-flex items-center gap-1.5 border-b-2 py-2.5 text-sm font-semibold transition-colors ${
                activeTab === 'bbgn'
                  ? 'border-[#0F8C7D] text-[#0F8C7D]'
                  : 'border-transparent text-[#556877] hover:text-[#16232E]'
              }`}
            >
              <Truck className="h-4 w-4" aria-hidden="true" />
              <span>Lịch sử Giao nhận ({savedBbgns.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('saved')}
              className={`inline-flex items-center gap-1.5 border-b-2 py-2.5 text-sm font-semibold transition-colors ${
                activeTab === 'saved'
                  ? 'border-[#0F8C7D] text-[#0F8C7D]'
                  : 'border-transparent text-[#556877] hover:text-[#16232E]'
              }`}
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>Lưu HĐN &amp; Đã lưu ({savedHdns.length})</span>
            </button>
          </div>
          <div className="my-2 flex items-center gap-2">
            {hasLinkedQuoteSheet && (
              <button
                type="button"
                disabled={isSyncingQuotes}
                onClick={onRefreshQuotes}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSyncingQuotes ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Đồng bộ</span>
              </button>
            )}
            <button
              type="button"
              disabled={isSavingHdn}
              onClick={async () => {
                setErrorText(null);
                await onSaveCurrentHdn();
                setActiveTab('saved');
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#0F8C7D] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap"
            >
              {isSavingHdn ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isSavingHdn ? 'Đang lưu…' : 'Lưu HĐN hiện tại'}</span>
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="space-y-2 border-b border-[#EFF5F7] bg-white px-5 py-3">
          {!hasLinkedQuoteSheet && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E8CFA0] bg-[#FEF7E6] px-3 py-2 text-[11px] text-[#7A5000]">
              <span>
                Chưa kết nối Google Sheet. Dữ liệu HĐN đang lưu tạm trên trình duyệt.
              </span>
              {onOpenSyncSettings && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSyncSettings();
                  }}
                  className="inline-flex h-7 items-center rounded-md border border-[#0F8C7D]/35 bg-white px-2.5 text-[11px] font-semibold text-[#0C7568] hover:bg-[#EBF7F5] whitespace-nowrap"
                >
                  Nhập link tại CÀI ĐẶT
                </button>
              )}
            </div>
          )}
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#556877]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                activeTab === 'saved'
                  ? 'Tìm theo số HĐN, ký hiệu, khách hàng, MST hoặc số BG liên kết...'
                  : 'Tìm báo giá theo số BG, khách hàng, MST...'
              }
              className="h-9 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] pr-3 pl-9 text-sm text-[#16232E] placeholder:text-[#7D909E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
            />
          </div>
          {errorText && (
            <p className="mt-2 rounded-md border border-[#F2C7C1] bg-[#FDF2F0] px-3 py-1.5 text-xs text-[#C93B2B]">
              {errorText}
            </p>
          )}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {activeTab === 'saved' ? (
            filteredSaved.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center text-sm text-[#556877]">
                <ReceiptText className="mb-2 h-8 w-8 text-[#B5C6CE]" aria-hidden="true" />
                <p>Chưa có hóa đơn nháp nào được lưu.</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredSaved.map((rec) => {
                  const isPreviewLoading = loadingKey === `preview:${rec.id}`;
                  return (
                    <div
                      key={rec.id}
                      onClick={() => void handlePreviewSaved(rec)}
                      title="Nhấn để xem nhanh hóa đơn nháp"
                      className={`cursor-pointer rounded-lg border p-3.5 transition-colors ${
                        rec.isCorrupted
                          ? 'border-[#F2C7C1] bg-[#FDF2F0] hover:bg-[#FCE8E6]'
                          : 'border-[#DCE6EA] bg-white hover:border-[#0F8C7D]/60 hover:bg-[#F6FAFB]/70'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              void handlePreviewSaved(rec);
                            }
                          }}
                          className="min-w-0 flex-1 space-y-1 focus:outline-none"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[#CC0000]">
                              {savedLabelFor(rec)}
                            </span>
                            {rec.invoiceDate && (
                              <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 font-mono text-[11px] text-[#556877]">
                                {formatViDateFromIso(rec.invoiceDate) || rec.invoiceDate}
                              </span>
                            )}
                            {(() => {
                              const multi = rec.sourceQuotes ?? rec.draft?.sourceQuotes ?? [];
                              const primaryLink = multi[0];
                              const isLinkedBbgn =
                                primaryLink?.sourceType === 'bbgn' ||
                                Boolean(rec.sourceArchivedId?.startsWith('bbgn|'));
                              const isLinkedQuote =
                                !isLinkedBbgn &&
                                (multi.length > 0 || Boolean(rec.sourceQuoteNumber));
                              const onSheet = Boolean(rec.rowNumber || rec.sourceSheetUrl);
                              return (
                                <>
                                  {onSheet ? (
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                                        isLinkedQuote || isLinkedBbgn
                                          ? 'bg-[#EBF7F5] text-[#0C7568]'
                                          : 'bg-[#EFF5F7] text-[#556877]'
                                      }`}
                                    >
                                      {isLinkedBbgn
                                        ? 'Sheet (cùng dòng BBGN)'
                                        : isLinkedQuote
                                          ? 'Sheet (cùng dòng BG)'
                                          : 'Sheet (dòng riêng)'}
                                    </span>
                                  ) : (
                                    <span className="rounded bg-[#F6FAFB] px-1.5 py-0.5 text-[10px] font-medium text-[#8496A4] whitespace-nowrap">
                                      Lưu trên máy
                                    </span>
                                  )}
                                  {multi.length > 0
                                    ? multi.map((sq) => {
                                        const isBbgn = sq.sourceType === 'bbgn';
                                        const targetBbgn = isBbgn
                                          ? savedBbgnLookup.byBbgnId.get(
                                              sq.sourceArchivedId ?? ''
                                            ) ??
                                            savedBbgnLookup.byBbgnNum.get(
                                              (sq.sourceQuoteNumber ?? '').trim().toLocaleUpperCase('vi')
                                            ) ??
                                            null
                                          : null;
                                        const targetQuote = !isBbgn
                                          ? findQuoteEntryByLink({
                                              ...(sq.sourceArchivedId
                                                ? { archivedId: sq.sourceArchivedId }
                                                : {}),
                                              ...(sq.sourceQuoteKey
                                                ? { quoteKey: sq.sourceQuoteKey }
                                                : {}),
                                              ...(sq.sourceQuoteNumber
                                                ? { quoteNumber: sq.sourceQuoteNumber }
                                                : {}),
                                            })
                                          : null;
                                        if (targetBbgn || targetQuote) {
                                          return (
                                            <button
                                              key={sq.sourceQuoteKey || sq.sourceQuoteNumber}
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                if (targetBbgn) {
                                                  void handlePreviewBbgn(targetBbgn);
                                                } else if (targetQuote) {
                                                  void handlePreviewQuote(targetQuote);
                                                }
                                              }}
                                              title={`Nhấn để xem nhanh ${isBbgn ? 'BBGN' : 'Báo giá'} đã liên kết`}
                                              className="inline-flex items-center gap-1 rounded border border-[#0F8C7D]/30 bg-[#EBF7F5] px-1.5 py-0.5 text-[11px] font-semibold text-[#0C7568] transition-colors hover:bg-[#D9EFEA]"
                                            >
                                              <Eye className="h-3 w-3" aria-hidden="true" />
                                              <span>
                                                {isBbgn ? 'BBGN' : 'BG'}: {sq.sourceQuoteNumber}
                                              </span>
                                            </button>
                                          );
                                        }
                                        return (
                                          <span
                                            key={sq.sourceQuoteKey || sq.sourceQuoteNumber}
                                            className="rounded bg-[#EBF7F5] px-1.5 py-0.5 text-[11px] font-semibold text-[#0C7568]"
                                          >
                                            {isBbgn ? 'BBGN' : 'BG'}: {sq.sourceQuoteNumber}
                                          </span>
                                        );
                                      })
                                    : rec.sourceQuoteNumber
                                      ? (() => {
                                          const targetQuote = findQuoteEntryByLink({
                                            ...(rec.sourceArchivedId
                                              ? { archivedId: rec.sourceArchivedId }
                                              : {}),
                                            ...(rec.sourceQuoteKey
                                              ? { quoteKey: rec.sourceQuoteKey }
                                              : {}),
                                            quoteNumber: rec.sourceQuoteNumber,
                                          });
                                          return targetQuote ? (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                void handlePreviewQuote(targetQuote);
                                              }}
                                              title="Nhấn để xem nhanh Báo giá đã liên kết"
                                              className="inline-flex items-center gap-1 rounded border border-[#0F8C7D]/30 bg-[#EBF7F5] px-1.5 py-0.5 text-[11px] font-semibold text-[#0C7568] transition-colors hover:bg-[#D9EFEA]"
                                            >
                                              <Eye className="h-3 w-3" aria-hidden="true" />
                                              <span>BG: {rec.sourceQuoteNumber}</span>
                                            </button>
                                          ) : (
                                            <span className="rounded bg-[#EBF7F5] px-1.5 py-0.5 text-[11px] font-semibold text-[#0C7568]">
                                              BG: {rec.sourceQuoteNumber}
                                            </span>
                                          );
                                        })()
                                      : null}
                                  {(() => {
                                    const extraBbgns = findLinkedBbgnsForHdn(rec).filter(
                                      (b) =>
                                        !multi.some(
                                          (sq) =>
                                            sq.sourceType === 'bbgn' &&
                                            (sq.sourceArchivedId === b.id ||
                                              sq.sourceQuoteNumber.trim().toLocaleUpperCase('vi') ===
                                                b.bbgnNumber.trim().toLocaleUpperCase('vi'))
                                        )
                                    );
                                    return extraBbgns.map((b) => (
                                      <button
                                        key={`linked-bbgn-${b.id}`}
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handlePreviewBbgn(b);
                                        }}
                                        title="Nhấn để xem nhanh BBGN đã liên kết"
                                        className="inline-flex items-center gap-1 rounded border border-[#E5C97B] bg-[#FFF8DC] px-1.5 py-0.5 text-[11px] font-semibold text-[#7A5400] transition-colors hover:bg-[#FEF0B8]"
                                      >
                                        <Truck className="h-3 w-3" aria-hidden="true" />
                                        <span>
                                          BBGN: {b.bbgnNumber || `Đợt ${b.batchNumber ?? 1}`}
                                        </span>
                                      </button>
                                    ));
                                  })()}
                                </>
                              );
                            })()}
                            {rec.isCorrupted && (
                              <span className="inline-flex items-center gap-1 rounded bg-[#FDE8E6] px-1.5 py-0.5 text-[10px] font-semibold text-[#B42318]">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                Dữ liệu hỏng
                              </span>
                            )}
                          </div>
                          <p className="truncate text-sm font-medium text-[#16232E]">
                            {rec.customerName || 'Chưa nhập tên đơn vị'}
                            {rec.customerTaxCode ? ` · MST: ${rec.customerTaxCode}` : ''}
                          </p>
                          <p className="text-xs text-[#556877] tabular-nums">
                            {rec.itemCount} dòng hàng · Tổng thanh toán:{' '}
                            <span className="font-semibold text-[#16232E]">
                              {formatVnd(rec.totalAmount)} đ
                            </span>
                          </p>
                        </div>

                        <div
                          className="flex flex-wrap items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {isPreviewLoading && (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin text-[#0F8C7D]"
                              aria-hidden="true"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              void onOpenSavedHdn(rec, 'reopen');
                              onClose();
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7]"
                          >
                            <FolderOpen className="h-3.5 w-3.5 text-[#556877]" aria-hidden="true" />
                            <span>Mở lại</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void onOpenSavedHdn(rec, 'duplicate');
                              onClose();
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-md bg-[#0F8C7D] px-2.5 text-xs font-semibold text-white hover:bg-[#0C7568]"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Nhân bản</span>
                          </button>
                          <button
                            type="button"
                            aria-label="Xóa hóa đơn nháp"
                            onClick={() => setDeleteTarget(rec)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#F2C7C1] bg-white text-[#C93B2B] hover:bg-[#FDF2F0]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : activeTab === 'bbgn' ? (
            filteredBbgns.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center text-sm text-[#556877]">
                <Truck className="mb-2 h-8 w-8 text-[#B5C6CE]" aria-hidden="true" />
                <p>Chưa tìm thấy biên bản giao nhận nào phù hợp.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredBbgns.map((rec) => {
                  const isPreviewLoading = loadingKey === `preview-bbgn:${rec.id}`;
                  const isCreating = loadingKey === `create-bbgn:${rec.id}`;
                  const isHdnPreviewLoading = loadingKey === `bbgn-hdn:${rec.id}`;
                  const isLinkedToQuote = Boolean(rec.sourceQuoteNumber?.trim());
                  const hdnInfo = findLinkedHdnForBbgn(rec);
                  return (
                    <div
                      key={rec.id}
                      onClick={() => void handlePreviewBbgn(rec)}
                      title="Nhấn để xem nhanh BBGN"
                      className="flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DCE6EA] bg-white p-3 transition-colors hover:border-[#0F8C7D]/60 hover:bg-[#F6FAFB]/70"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-[#16232E]">
                            {rec.bbgnNumber || 'Chưa đặt số BBGN'}
                          </span>
                          {rec.bbgnDate && (
                            <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 font-mono text-[11px] text-[#556877]">
                              {formatViDateFromIso(rec.bbgnDate) || rec.bbgnDate}
                            </span>
                          )}
                          {isPreviewLoading && (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin text-[#0F8C7D]"
                              aria-hidden="true"
                            />
                          )}
                          {isLinkedToQuote ? (
                            (() => {
                              const qEntry = findQuoteEntryByLink({
                                ...(rec.sourceArchivedId ? { archivedId: rec.sourceArchivedId } : {}),
                                ...(rec.sourceQuoteKey ? { quoteKey: rec.sourceQuoteKey } : {}),
                                ...(rec.sourceQuoteNumber
                                  ? { quoteNumber: rec.sourceQuoteNumber }
                                  : {}),
                              });
                              return qEntry ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handlePreviewQuote(qEntry);
                                  }}
                                  title="Nhấn để xem nhanh Báo giá đã liên kết"
                                  className="inline-flex items-center gap-1 rounded border border-[#0F8C7D]/30 bg-[#EBF7F5] px-1.5 py-0.5 text-[10px] font-semibold text-[#0C7568] transition-colors hover:bg-[#D9EFEA] whitespace-nowrap"
                                >
                                  <Eye className="h-3 w-3" aria-hidden="true" />
                                  <span>BG: {rec.sourceQuoteNumber}</span>
                                </button>
                              ) : (
                                <span className="rounded bg-[#EBF7F5] px-1.5 py-0.5 text-[10px] font-semibold text-[#0C7568] whitespace-nowrap">
                                  BG: {rec.sourceQuoteNumber} (3 chung dòng)
                                </span>
                              );
                            })()
                          ) : (
                            <span className="rounded bg-[#F6FAFB] px-1.5 py-0.5 text-[10px] font-semibold text-[#556877] whitespace-nowrap">
                              BBGN lẻ (chung dòng HĐN)
                            </span>
                          )}
                          {hdnInfo.summary?.status === 'completed' && (
                            <span className="rounded bg-[#EBF7F5] px-1.5 py-0.5 text-[10px] font-semibold text-[#0C7568] whitespace-nowrap">
                              {hdnInfo.summary.label}
                            </span>
                          )}
                          {hdnInfo.summary?.status === 'partial' && (
                            <span className="rounded border border-[#E5C97B] bg-[#FFF8DC] px-1.5 py-0.5 text-[10px] font-semibold text-[#7A5400] whitespace-nowrap">
                              {hdnInfo.summary.label}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs font-medium text-[#334857]">
                          {rec.customerName || 'Chưa rõ tên khách hàng'}
                          {rec.customerTaxCode ? ` · MST: ${rec.customerTaxCode}` : ''}
                        </p>
                        <p className="text-[11px] text-[#556877] tabular-nums">
                          {rec.itemCount} hạng mục
                          {!rec.hideUnitPrice && rec.totalAmount > 0 ? (
                            <>
                              {' '}
                              · Tổng tiền:{' '}
                              <span className="font-semibold text-[#16232E]">
                                {formatVnd(rec.totalAmount)} đ
                              </span>
                            </>
                          ) : null}
                        </p>
                      </div>

                      <div
                        className="flex flex-wrap items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {(hdnInfo.linked || onCreateFromBbgn) && (
                          <button
                            type="button"
                            disabled={isCreating || isHdnPreviewLoading}
                            onClick={() => {
                              if (hdnInfo.linked) {
                                if (hdnInfo.quoteEntry && hdnInfo.summary && hdnInfo.summary.count >= 1) {
                                  setHdnsEntry(hdnInfo.quoteEntry);
                                  return;
                                }
                                void handlePreviewLinkedHdn({
                                  linkedHdn: hdnInfo.record,
                                  linkedArchived:
                                    hdnInfo.quoteEntry?.kind === 'archived'
                                      ? hdnInfo.quoteEntry.archived
                                      : null,
                                  sourceQuoteKey:
                                    rec.sourceQuoteKey ??
                                    hdnInfo.quoteEntry?.sourceQuoteKey ??
                                    '',
                                  ...(rec.sourceQuoteNumber
                                    ? { sourceQuoteNumber: rec.sourceQuoteNumber }
                                    : {}),
                                  loadingKey: `bbgn-hdn:${rec.id}`,
                                });
                              } else {
                                void handleCreateHdnFromBbgn(rec);
                              }
                            }}
                            className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${
                              hdnInfo.summary?.status === 'completed'
                                ? 'border-[#0C7568] bg-[#0C7568] text-white hover:bg-[#095E53]'
                                : hdnInfo.summary?.status === 'partial'
                                  ? 'border-[#E5C97B] bg-[#FFF8DC] text-[#7A5400] hover:bg-[#FEF0B8]'
                                  : 'border-[#F2C7C1] bg-white text-[#CC0000] hover:bg-[#FDF2F0]'
                            }`}
                          >
                            {isCreating || isHdnPreviewLoading ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : hdnInfo.summary?.status === 'completed' ? (
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : hdnInfo.summary?.status === 'partial' ? (
                              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {hdnInfo.summary ? hdnInfo.summary.label : 'Lập HĐN từ BBGN này'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : filteredQuotes.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center text-sm text-[#556877]">
              <FilePlus2 className="mb-2 h-8 w-8 text-[#B5C6CE]" aria-hidden="true" />
              <p>Chưa tìm thấy báo giá đã lưu nào phù hợp.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredQuotes.map((entry) => {
                const isBusy = loadingKey === entry.key;
                const isPreviewQuoteLoading = loadingKey === `preview-quote:${entry.key}`;
                const hdnState = findLinkedHdnForQuote(entry);
                const linked = hdnState.count >= 1;
                const bbgnState = getBbgnStateForQuote(entry);
                return (
                  <div
                    key={entry.key}
                    onClick={() => void handlePreviewQuote(entry)}
                    title="Nhấn để xem nhanh báo giá"
                    className="flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DCE6EA] bg-white p-3 transition-colors hover:border-[#0F8C7D]/60 hover:bg-[#F6FAFB]/70"
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void handlePreviewQuote(entry);
                        }
                      }}
                      className="min-w-0 flex-1 space-y-0.5 focus:outline-none"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[#0F8C7D]">
                          {entry.quoteNumber || 'Chưa đặt số BG'}
                        </span>
                        {entry.dateLabel && (
                          <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 font-mono text-[11px] text-[#556877]">
                            {entry.dateLabel}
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
                        {hdnState.status === 'completed' && (
                          <span className="rounded bg-[#EBF7F5] px-1.5 py-0.5 text-[10px] font-semibold text-[#0C7568] whitespace-nowrap">
                            {hdnState.label}
                          </span>
                        )}
                        {hdnState.status === 'partial' && (
                          <span className="rounded border border-[#E5C97B] bg-[#FFF8DC] px-1.5 py-0.5 text-[10px] font-semibold text-[#7A5400] whitespace-nowrap">
                            {hdnState.label}
                          </span>
                        )}
                        {isPreviewQuoteLoading && (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin text-[#0F8C7D]"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="truncate text-sm font-medium text-[#16232E]">
                        {entry.customerName || 'Chưa nhập khách hàng'}
                        {entry.customerTaxCode ? ` · MST: ${entry.customerTaxCode}` : ''}
                      </p>
                      <p className="text-xs text-[#556877] tabular-nums">
                        {entry.itemCount} hạng mục ·{' '}
                        <span className="font-semibold text-[#16232E]">
                          {formatVnd(entry.totalAmount)} đ
                        </span>
                      </p>
                    </div>
                    <div
                      className="flex flex-wrap items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!activeLinkedKeySet.has(entry.sourceQuoteKey) &&
                        !linked &&
                        linkedSourceQuoteKeys.length > 0 &&
                        (entry.kind === 'archived'
                          ? Boolean(onAddArchivedQuoteToHdn)
                          : Boolean(onAddHistoryGroupToHdn)) && (
                          <button
                            type="button"
                            disabled={loadingKey === `add:${entry.key}` || isBusy}
                            onClick={() => void handleAddQuoteToCurrentHdn(entry)}
                            title={
                              linkedCustomerTaxCode &&
                              entry.customerTaxCode &&
                              linkedCustomerTaxCode.replace(/\s+/g, '') !==
                                entry.customerTaxCode.replace(/\s+/g, '')
                                ? 'Lưu ý: khác MST với khách hàng hiện tại trên HĐN'
                                : 'Gom thêm báo giá này vào HĐN đang mở'
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-[#0F8C7D]/45 bg-[#EBF7F5] px-2.5 text-xs font-semibold text-[#0C7568] transition-colors hover:bg-[#DCF1ED] disabled:opacity-60 whitespace-nowrap"
                          >
                            {loadingKey === `add:${entry.key}` ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>+ Gom vào HĐN</span>
                          </button>
                        )}
                      {activeLinkedKeySet.has(entry.sourceQuoteKey) && (
                        <span className="inline-flex h-8 items-center rounded-md bg-[#EBF7F5] px-2.5 text-xs font-semibold text-[#0C7568]">
                          Đang gom
                        </span>
                      )}
                      {(bbgnState.status !== 'none' ||
                        (onCreateBbgnFromArchived && onCreateBbgnFromHistoryGroup)) && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            if (bbgnState.status !== 'none') {
                              setBatchesEntry(entry);
                              return;
                            }
                            if (entry.kind === 'archived') {
                              const loaded = entry.archived.draft
                                ? entry.archived
                                : await onEnsureArchivedLoaded(entry.archived);
                              if (loaded?.draft) {
                                onCreateBbgnFromArchived?.(loaded, entry.sourceQuoteKey);
                                onClose();
                              }
                            } else {
                              onCreateBbgnFromHistoryGroup?.(entry.group, entry.sourceQuoteKey);
                              onClose();
                            }
                          }}
                          className={
                            bbgnState.status === 'completed'
                              ? 'inline-flex h-8 items-center gap-1 rounded-md bg-[#0C7568] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#095E53] disabled:opacity-60 whitespace-nowrap'
                              : bbgnState.status === 'partial'
                                ? 'inline-flex h-8 items-center gap-1 rounded-md border border-[#E5C97B] bg-[#FFF8DC] px-2.5 text-xs font-semibold text-[#7A5400] transition-colors hover:bg-[#FEF0B8] disabled:opacity-60 whitespace-nowrap'
                                : 'inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-semibold text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap'
                          }
                        >
                          {bbgnState.status === 'completed' ? (
                            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : bbgnState.status === 'partial' ? (
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <FilePlus2 className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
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
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          if (linked) {
                            setHdnsEntry(entry);
                          } else {
                            void handleCreateFromQuote(entry);
                          }
                        }}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${
                          hdnState.status === 'completed'
                            ? 'border-[#0C7568] bg-[#0C7568] text-white hover:bg-[#095E53]'
                            : hdnState.status === 'partial'
                              ? 'border-[#E5C97B] bg-[#FFF8DC] text-[#7A5400] hover:bg-[#FEF0B8]'
                              : 'border-[#F2C7C1] bg-white text-[#CC0000] hover:bg-[#FDF2F0]'
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : hdnState.status === 'completed' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : hdnState.status === 'partial' ? (
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{hdnState.label}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {previewState && (
        <HistoryHdnPreviewModal
          open={Boolean(previewState)}
          invoiceLabel={
            previewState.record
              ? savedLabelFor(previewState.record)
              : previewState.draft.invoiceNumber?.trim()
                ? `${previewState.draft.serial || '1C26TYY'} - Số ${previewState.draft.invoiceNumber.trim()}`
                : `${previewState.draft.serial || '1C26TYY'} - <Chưa cấp số>`
          }
          invoiceDateLabel={
            previewState.record
              ? formatViDateFromIso(previewState.record.invoiceDate) || previewState.record.invoiceDate
              : formatViDateFromIso(previewState.draft.invoiceDate || '')
          }
          customerName={
            previewState.record?.customerName || previewState.draft.customerName || ''
          }
          {...(previewState.record?.sourceQuoteNumber || previewState.sourceQuoteNumber
            ? {
                sourceQuoteNumber:
                  previewState.record?.sourceQuoteNumber || previewState.sourceQuoteNumber || '',
              }
            : {})}
          draft={previewState.draft}
          seller={seller}
          onClose={() => setPreviewState(null)}
          onReopen={() => {
            const target = previewState;
            setPreviewState(null);
            if (target.record) {
              void onOpenSavedHdn(target.record, 'reopen');
              onClose();
            } else if (onOpenLinkedHdn) {
              void Promise.resolve(
                onOpenLinkedHdn(
                  target.linkedArchived ?? null,
                  null,
                  target.sourceQuoteKey ?? ''
                )
              ).finally(() => onClose());
            }
          }}
        />
      )}

      {quotePreviewState && (() => {
        const entry = quotePreviewState.entry;
        const hdnSummary = findLinkedHdnForQuote(entry);
        return (
          <HistoryQuotePreviewModal
            open={Boolean(quotePreviewState)}
            sourceKind={entry.kind}
            quoteNumber={entry.quoteNumber}
            quoteDateLabel={entry.dateLabel}
            customerName={entry.customerName}
            draft={quotePreviewState.draft}
            seller={seller}
            onClose={() => setQuotePreviewState(null)}
            onDuplicate={() => {
              setQuotePreviewState(null);
              void handleOpenOrCreateFromQuote(entry);
            }}
            duplicateLabel={hdnSummary.label}
            duplicateIcon={hdnSummary.count >= 1 ? 'reopen' : 'create'}
          />
        );
      })()}

      {deleteTarget && (
        <ConfirmModal
          open={Boolean(deleteTarget)}
          title="Xóa hóa đơn nháp"
          description={`Bạn có chắc muốn xóa hóa đơn nháp "${savedLabelFor(deleteTarget)}"?`}
          confirmLabel="Xóa HĐN"
          variant="danger"
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => {
            const targetId = deleteTarget.id;
            setDeleteTarget(null);
            void onDeleteSavedHdn(targetId);
          }}
        />
      )}

      {bbgnPreviewState && (
        <HistoryBbgnPreviewModal
          open
          bbgnNumber={bbgnPreviewState.record.bbgnNumber}
          bbgnDateLabel={
            formatViDateFromIso(bbgnPreviewState.record.bbgnDate) ||
            bbgnPreviewState.record.bbgnDate
          }
          customerName={bbgnPreviewState.record.customerName}
          isUnlinked={!bbgnPreviewState.record.sourceQuoteNumber}
          draft={bbgnPreviewState.draft}
          seller={seller}
          onClose={() => setBbgnPreviewState(null)}
        />
      )}

      {batchesEntry &&
        onOpenSavedBbgn &&
        onDeleteBbgnBatch &&
        onToggleQuoteBbgnCompleted &&
        onCreateBbgnFromArchived &&
        onCreateBbgnFromHistoryGroup && (() => {
          const state = getBbgnStateForQuote(batchesEntry);
          const liveArch =
            batchesEntry.kind === 'archived'
              ? archivedQuotes.find((q) => q.id === batchesEntry.archived.id) ??
                batchesEntry.archived
              : null;
          return (
            <BbgnQuoteBatchesModal
              open
              quoteNumber={batchesEntry.quoteNumber}
              quoteDateLabel={batchesEntry.dateLabel}
              customerName={batchesEntry.customerName}
              customerTaxCode={batchesEntry.customerTaxCode}
              sourceQuoteKey={batchesEntry.sourceQuoteKey}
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
                    onCreateBbgnFromArchived(loaded, batchesEntry.sourceQuoteKey, existingBatches);
                  }
                } else {
                  onCreateBbgnFromHistoryGroup(
                    batchesEntry.group,
                    batchesEntry.sourceQuoteKey,
                    existingBatches
                  );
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

      {hdnsEntry &&
        (() => {
          const liveArch =
            hdnsEntry.kind === 'archived'
              ? archivedQuotes.find((q) => q.id === hdnsEntry.archived.id) ?? hdnsEntry.archived
              : null;
          const hdnSummary = findLinkedHdnForQuote(
            liveArch && hdnsEntry.kind === 'archived' ? { ...hdnsEntry, archived: liveArch } : hdnsEntry
          );
          return (
            <QuoteHdnsModal
              open
              quoteNumber={hdnsEntry.quoteNumber}
              quoteDateLabel={hdnsEntry.dateLabel}
              customerName={hdnsEntry.customerName}
              customerTaxCode={hdnsEntry.customerTaxCode}
              sourceQuoteKey={hdnsEntry.sourceQuoteKey}
              archived={liveArch}
              hdnRecords={hdnSummary.records}
              quoteTotal={hdnsEntry.totalAmount}
              isCompleted={hdnSummary.completed}
              onEnsureArchivedLoaded={onEnsureArchivedLoaded}
              onOpenHdn={async (arch, rec, key) => {
                if (onOpenLinkedHdn) {
                  await onOpenLinkedHdn(arch, rec, key ?? hdnsEntry.sourceQuoteKey);
                } else if (rec) {
                  await onOpenSavedHdn(rec, 'reopen');
                }
                onClose();
              }}
              onCreateAnotherHdn={async () => {
                await handleCreateFromQuote(hdnsEntry);
              }}
              onDeleteHdn={onDeleteSavedHdn}
              {...(onToggleQuoteHdnCompleted && liveArch
                ? {
                    onToggleCompleted: async (completed) => {
                      await onToggleQuoteHdnCompleted(liveArch, completed);
                    },
                  }
                : {})}
              seller={seller}
              onClose={() => setHdnsEntry(null)}
            />
          );
        })()}
    </div>
  );
}
