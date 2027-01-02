import {
  CheckCircle2,
  ClipboardCheck,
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
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { normalizeSearchText } from '../../services/taxLookup';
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
import { computeQuoteHdnSummaryState, type QuoteHdnSummaryState } from '../../utils/hdnStatus';
import { ConfirmModal } from '../ConfirmModal';
import { HistoryHdnPreviewModal } from '../hdn/HistoryHdnPreviewModal';
import { QuoteHdnsModal } from '../hdn/QuoteHdnsModal';
import { HistoryQuotePreviewModal } from '../quotation/HistoryQuotePreviewModal';
import { BbgnQuoteBatchesModal } from './BbgnQuoteBatchesModal';
import { BbgnSaveConfirmModal } from './BbgnSaveConfirmModal';
import { HistoryBbgnPreviewModal } from './HistoryBbgnPreviewModal';
import {
  computeLineAmounts,
  formatViDateFromIso,
  groupQuotationHistory,
  parseVatLabel,
  parseViDateToIso,
  type GroupedQuotationHistory,
} from '../quotation/quotationHelpers';

interface BbgnHistoryModalProps {
  open: boolean;
  draft: BbgnDraft;
  seller: SellerProfile;
  customers: SavedCustomer[];
  quotationDefaults: QuotationDefaults;
  savedBbgns: ArchivedBbgn[];
  archivedQuotes: ArchivedQuotation[];
  quotationHistory: QuotationHistoryRecord[];
  hasLinkedQuoteSheet: boolean;
  isSyncingQuotes: boolean;
  onRefreshQuotes: () => void;
  onOpenSyncSettings?: () => void;
  onSaveCurrentBbgn: (
    completedOverride?: boolean
  ) => Promise<boolean> | boolean | Promise<void> | void;
  onOpenSavedBbgn: (record: ArchivedBbgn, mode: 'reopen' | 'duplicate') => Promise<void> | void;
  onDeleteSavedBbgn: (id: string) => Promise<void> | void;
  onDeleteBbgnBatch: (record: ArchivedBbgn) => Promise<void> | void;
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
  isSavingBbgn?: boolean;
  storeSummaryText?: string;
  onClose: () => void;
}

type ModalTab = 'quotes' | 'saved';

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

export function BbgnHistoryModal({
  open,
  draft,
  seller,
  customers,
  quotationDefaults: _quotationDefaults,
  savedBbgns,
  archivedQuotes,
  quotationHistory,
  hasLinkedQuoteSheet,
  isSyncingQuotes,
  onRefreshQuotes,
  onOpenSyncSettings,
  onSaveCurrentBbgn,
  onOpenSavedBbgn,
  onDeleteSavedBbgn,
  onDeleteBbgnBatch,
  onCreateFromArchivedQuote,
  onCreateFromHistoryGroup,
  onToggleQuoteBbgnCompleted,
  onEnsureArchivedLoaded,
  onHydrateSavedBbgn,
  onCreateQuoteFromBbgn,
  savedHdns = [],
  onOpenLinkedHdn,
  onCreateHdnFromArchived,
  onCreateHdnFromHistoryGroup,
  onCreateHdnFromBbgn,
  onDeleteSavedHdn,
  onToggleQuoteHdnCompleted,
  isSavingBbgn = false,
  storeSummaryText,
  onClose,
}: BbgnHistoryModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>('quotes');
  const [query, setQuery] = useState('');
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [openingBbgnId, setOpeningBbgnId] = useState<string | null>(null);
  const [previewLoadingKey, setPreviewLoadingKey] = useState<string | null>(null);
  const [previewEntry, setPreviewEntry] = useState<MergedQuoteEntry | null>(null);
  const [previewBbgnState, setPreviewBbgnState] = useState<{
    record: ArchivedBbgn;
    draft: BbgnDraft;
  } | null>(null);
  const [previewHdnState, setPreviewHdnState] = useState<{
    linkedHdn: ArchivedHdn | null;
    linkedArchived: ArchivedQuotation | null;
    sourceQuoteKey: string;
    sourceQuoteNumber?: string;
    draft: HdnDraft;
  } | null>(null);
  const [previewingBbgnId, setPreviewingBbgnId] = useState<string | null>(null);
  const [creatingQuoteFromBbgnId, setCreatingQuoteFromBbgnId] = useState<string | null>(null);
  const [batchesEntry, setBatchesEntry] = useState<MergedQuoteEntry | null>(null);
  const [hdnsEntry, setHdnsEntry] = useState<MergedQuoteEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ArchivedBbgn | null>(null);
  const [isSaveConfirmOpen, setIsSaveConfirmOpen] = useState(false);
  const [isLoadingSaveSource, setIsLoadingSaveSource] = useState(false);
  const [hydratedSaveSource, setHydratedSaveSource] = useState<ArchivedQuotation | null>(null);

  const mergedQuotes = useMemo<MergedQuoteEntry[]>(() => {
    const out: MergedQuoteEntry[] = [];
    const seenKeys = new Set<string>();

    for (const arch of archivedQuotes) {
      if (arch.recordType === 'bbgn') continue;
      const code = (arch.quoteNumber || '').trim();
      const dateSort = normalizeDateSort(arch.quoteDate || '');
      const key = `${dateSort}||${code.toLocaleUpperCase('vi')}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      out.push({
        kind: 'archived',
        key: `arch-${arch.id}`,
        sourceQuoteKey: key,
        quoteNumber: code,
        dateSort,
        dateLabel: formatViDateFromIso(arch.quoteDate || ''),
        customerName: arch.customerName || '',
        customerTaxCode: arch.customerTaxCode || '',
        itemCount: arch.itemCount,
        totalAmount: arch.totalAmount,
        searchText: normalizeSearchText(
          `${code} ${arch.customerName} ${arch.customerTaxCode} ${arch.quoteDate}`
        ),
        archived: arch,
      });
    }

    const grouped = groupQuotationHistory(quotationHistory);
    for (const group of grouped) {
      const code = (group.quoteNumber || '').trim();
      const dateSort = normalizeDateSort(group.quoteDate || '');
      const key = `${dateSort}||${code.toLocaleUpperCase('vi')}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      const totalAmount = group.items.reduce((s, it) => s + (Number(it.lineTotal) || 0), 0);
      out.push({
        kind: 'sheet',
        key: `sheet-${group.key}`,
        sourceQuoteKey: key,
        quoteNumber: code,
        dateSort,
        dateLabel: group.quoteDate,
        customerName: group.customerName || '',
        customerTaxCode: group.customerTaxCode || '',
        itemCount: group.items.length,
        totalAmount,
        searchText: normalizeSearchText(
          `${code} ${group.customerName} ${group.customerTaxCode} ${group.quoteDate} ${group.items
            .map((it) => `${it.materialGrade} ${it.itemName}`)
            .join(' ')}`
        ),
        group,
      });
    }

    return out.sort((a, b) => b.dateSort.localeCompare(a.dateSort));
  }, [archivedQuotes, quotationHistory]);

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

  function getBbgnStateForQuote(entry: MergedQuoteEntry): {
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
    for (const r of savedBbgnsByQuote.byKey.get(entry.sourceQuoteKey) ?? []) {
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
      const register = (archIdRaw?: string, keyRaw?: string, numRaw?: string) => {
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
      register(
        rec.sourceArchivedId ?? rec.draft?.sourceArchivedId,
        rec.sourceQuoteKey ?? rec.draft?.sourceQuoteKey,
        rec.sourceQuoteNumber ?? rec.draft?.sourceQuoteNumber
      );
      for (const link of rec.sourceQuotes ?? rec.draft?.sourceQuotes ?? []) {
        register(link.sourceArchivedId, link.sourceQuoteKey, link.sourceQuoteNumber);
      }
    }
    return { byArchivedId, byKey, byNumber };
  }, [savedHdns]);

  function getHdnStateForQuote(entry: MergedQuoteEntry): QuoteHdnSummaryState {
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

  function findQuoteEntryForBbgn(rec: ArchivedBbgn): MergedQuoteEntry | null {
    const rawArchId = (rec.sourceArchivedId ?? rec.draft?.sourceArchivedId ?? '').trim();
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
    const srcKey = (rec.sourceQuoteKey ?? rec.draft?.sourceQuoteKey ?? '').trim();
    if (srcKey) {
      const byKey = mergedQuotes.find((e) => e.sourceQuoteKey === srcKey);
      if (byKey) return byKey;
    }
    const normNum = (rec.sourceQuoteNumber ?? rec.draft?.sourceQuoteNumber ?? '')
      .trim()
      .toLocaleUpperCase('vi');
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
    const directByNumList = rec.bbgnNumber.trim()
      ? savedHdnLookup.byNumber.get(rec.bbgnNumber.trim().toLocaleUpperCase('vi')) ?? []
      : [];
    const directCombined: ArchivedHdn[] = [];
    const seenDirect = new Set<string>();
    for (const h of [...directByIdList, ...directByNumList]) {
      if (seenDirect.has(h.id)) continue;
      seenDirect.add(h.id);
      directCombined.push(h);
    }
    const quoteEntry = findQuoteEntryForBbgn(rec);
    const quoteHdn = quoteEntry ? getHdnStateForQuote(quoteEntry) : null;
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

  async function handlePreviewLinkedHdn(params: {
    linkedHdn: ArchivedHdn | null;
    linkedArchived: ArchivedQuotation | null;
    sourceQuoteKey: string;
    sourceQuoteNumber?: string;
    loadingKey: string;
  }) {
    setPreviewLoadingKey(params.loadingKey);
    try {
      let resolvedDraft: HdnDraft | null = params.linkedHdn?.draft ?? null;
      if (!resolvedDraft && params.linkedArchived) {
        resolvedDraft = params.linkedArchived.hdnDraft ?? null;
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
        setPreviewHdnState({
          linkedHdn: params.linkedHdn,
          linkedArchived: params.linkedArchived,
          sourceQuoteKey: params.sourceQuoteKey,
          ...(params.sourceQuoteNumber ? { sourceQuoteNumber: params.sourceQuoteNumber } : {}),
          draft: resolvedDraft,
        });
      } else if (onOpenLinkedHdn) {
        await onOpenLinkedHdn(params.linkedArchived, params.linkedHdn, params.sourceQuoteKey);
        onClose();
      }
    } finally {
      setPreviewLoadingKey(null);
    }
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

  const filteredQuotes = useMemo(() => {
    const q = normalizeSearchText(query);
    const list = !q ? mergedQuotes : mergedQuotes.filter((e) => e.searchText.includes(q));
    return list.slice(0, 60);
  }, [mergedQuotes, query]);

  const filteredBbgns = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) return savedBbgns;
    return savedBbgns.filter((rec) =>
      normalizeSearchText(
        `${rec.bbgnNumber} ${rec.customerName} ${rec.customerTaxCode} ${rec.bbgnDate}`
      ).includes(q)
    );
  }, [savedBbgns, query]);

  if (!open) return null;

  async function handleSelectArchivedQuote(archived: ArchivedQuotation, sourceQuoteKey: string) {
    if (archived.draft) {
      onCreateFromArchivedQuote(archived, sourceQuoteKey);
      onClose();
      return;
    }
    setLoadingId(archived.id);
    const loaded = await onEnsureArchivedLoaded(archived);
    setLoadingId(null);
    if (loaded?.draft) {
      onCreateFromArchivedQuote(loaded, sourceQuoteKey);
      onClose();
    }
  }

  async function handleOpenQuotePreview(entry: MergedQuoteEntry) {
    if (entry.kind === 'sheet' || entry.archived.draft) {
      setPreviewEntry(entry);
      return;
    }
    setPreviewLoadingKey(entry.key);
    const loaded = await onEnsureArchivedLoaded(entry.archived);
    setPreviewLoadingKey(null);
    if (loaded?.draft) {
      setPreviewEntry({ ...entry, archived: loaded });
    }
  }

  function handlePrimaryQuoteAction(entry: MergedQuoteEntry) {
    const state = getBbgnStateForQuote(entry);
    if (state.status !== 'none') {
      setPreviewEntry(null);
      setBatchesEntry(entry);
      return;
    }
    setPreviewEntry(null);
    if (entry.kind === 'archived') {
      void handleSelectArchivedQuote(entry.archived, entry.sourceQuoteKey);
    } else {
      onCreateFromHistoryGroup(entry.group, entry.sourceQuoteKey);
      onClose();
    }
  }

  function findSourceQuoteEntryForDraft(): MergedQuoteEntry | null {
    const rawArchId = (draft.sourceArchivedId || '').trim();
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
    if (draft.sourceQuoteKey) {
      const byKey = mergedQuotes.find((e) => e.sourceQuoteKey === draft.sourceQuoteKey);
      if (byKey) return byKey;
    }
    const normCode = (draft.sourceQuoteNumber || '').trim().toLocaleUpperCase('vi');
    if (normCode) {
      const byNum = mergedQuotes.find(
        (e) => e.quoteNumber.trim().toLocaleUpperCase('vi') === normCode
      );
      if (byNum) return byNum;
    }
    return null;
  }

  async function handleOpenSaveConfirm() {
    setHydratedSaveSource(null);
    setIsSaveConfirmOpen(true);
    const matched = findSourceQuoteEntryForDraft();
    if (matched?.kind === 'archived' && matched.archived.hasBbgn) {
      const hasAllBatches =
        Boolean(matched.archived.bbgnDrafts && matched.archived.bbgnDrafts.length > 0) ||
        Boolean(matched.archived.bbgnDraft && (matched.archived.bbgnCount ?? 1) <= 1);
      if (!hasAllBatches) {
        setIsLoadingSaveSource(true);
        try {
          const loaded = await onEnsureArchivedLoaded(matched.archived);
          if (loaded) setHydratedSaveSource(loaded);
        } catch {
          // Proceed with whatever cached info we have
        } finally {
          setIsLoadingSaveSource(false);
        }
      }
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bbgn-history-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 p-2 sm:p-3 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[95vh] w-full max-w-[98vw] flex-col overflow-hidden rounded-xl border border-[#DCE6EA] bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#DCE6EA] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-[#0F8C7D]" aria-hidden="true" />
            <h2 id="bbgn-history-modal-title" className="text-base font-semibold text-[#16232E]">
              Tra cứu lịch sử Báo giá &amp; Lưu BBGN
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ Tra cứu lịch sử Báo giá & Lưu BBGN"
            className="rounded-md p-1 text-[#556877] hover:bg-[#F6FAFB] hover:text-[#16232E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 2-Tab Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE6EA] bg-[#F6FAFB] px-5">
          <div role="tablist" aria-label="Chọn thao tác BBGN" className="flex">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'quotes'}
              onClick={() => setActiveTab('quotes')}
              className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-3 text-sm font-medium transition-colors ${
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
              role="tab"
              aria-selected={activeTab === 'saved'}
              onClick={() => setActiveTab('saved')}
              className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-3 text-sm font-medium transition-colors ${
                activeTab === 'saved'
                  ? 'border-[#0F8C7D] text-[#0F8C7D]'
                  : 'border-transparent text-[#556877] hover:text-[#16232E]'
              }`}
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>Lưu BBGN &amp; Đã lưu ({savedBbgns.length})</span>
            </button>
          </div>

          <button
            type="button"
            disabled={isSavingBbgn}
            onClick={() => void handleOpenSaveConfirm()}
            className="my-2 inline-flex h-8 items-center gap-1.5 rounded-md bg-[#0F8C7D] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap"
          >
            {isSavingBbgn ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isSavingBbgn ? 'Đang lưu…' : 'Lưu BBGN hiện tại'}</span>
          </button>
        </div>

        {/* Search + Connection Note (no link setup UI!) */}
        <div className="space-y-2 border-b border-[#EFF5F7] px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8496A4]"
                aria-hidden="true"
              />
              <input
                type="text"
                placeholder={
                  activeTab === 'quotes'
                    ? 'Tìm báo giá theo số BG, tên khách hàng, MST, mác vật liệu…'
                    : 'Tìm BBGN đã lưu theo số BBGN, tên khách hàng, MST…'
                }
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-9 w-full rounded-lg border border-[#DCE6EA] bg-white pl-9 pr-3 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>
            {hasLinkedQuoteSheet && (
              <button
                type="button"
                disabled={isSyncingQuotes}
                onClick={onRefreshQuotes}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-[#0F8C7D] ${isSyncingQuotes ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Đồng bộ</span>
              </button>
            )}
          </div>

          {!hasLinkedQuoteSheet && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E8CFA0] bg-[#FEF7E6] px-3 py-2 text-[11px] text-[#7A5000]">
              <span>
                Chưa kết nối Google Sheet. Dữ liệu lịch sử và BBGN đang lưu tạm trên trình duyệt.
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
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {activeTab === 'quotes' ? (
            filteredQuotes.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#556877]">
                {mergedQuotes.length === 0
                  ? 'Chưa có báo giá nào trong lịch sử. Hãy lập hoặc đồng bộ lịch sử ở tab BÁO GIÁ.'
                  : 'Không tìm thấy báo giá phù hợp với từ khóa.'}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredQuotes.map((entry) => {
                  const isLoading =
                    entry.kind === 'archived' && loadingId === entry.archived.id;
                  const isPreviewLoading = previewLoadingKey === entry.key;
                  const bbgnState = getBbgnStateForQuote(entry);
                  return (
                    <div
                      key={entry.key}
                      onClick={() => {
                        if (loadingId !== null || previewLoadingKey !== null) return;
                        void handleOpenQuotePreview(entry);
                      }}
                      className="flex cursor-pointer flex-col gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3.5 py-2 transition-colors hover:border-[#0F8C7D]/60 hover:bg-[#F6FAFB] lg:flex-row lg:items-center lg:justify-between lg:gap-4"
                    >
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="font-mono text-xs font-semibold text-[#16232E] whitespace-nowrap">
                          {entry.quoteNumber || 'Chưa đặt số BG'}
                        </span>
                        <span className="text-[11px] text-[#8496A4] tabular-nums whitespace-nowrap">
                          {entry.dateLabel}
                        </span>
                        <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 text-[10px] font-medium text-[#0C7568] whitespace-nowrap">
                          {entry.itemCount} hạng mục
                        </span>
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
                        {(() => {
                          const hdnBadge = getHdnStateForQuote(entry);
                          if (hdnBadge.status === 'completed') {
                            return (
                              <span className="rounded bg-[#EBF7F5] px-1.5 py-0.5 text-[10px] font-semibold text-[#0C7568] whitespace-nowrap">
                                {hdnBadge.label}
                              </span>
                            );
                          }
                          if (hdnBadge.status === 'partial') {
                            return (
                              <span className="rounded border border-[#E5C97B] bg-[#FFF8DC] px-1.5 py-0.5 text-[10px] font-semibold text-[#7A5400] whitespace-nowrap">
                                {hdnBadge.label}
                              </span>
                            );
                          }
                          return null;
                        })()}
                        {isPreviewLoading && (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin text-[#0F8C7D]"
                            aria-hidden="true"
                          />
                        )}
                        <span className="hidden text-[#DCE6EA] lg:inline" aria-hidden="true">
                          |
                        </span>
                        <span className="min-w-0 text-xs font-medium text-[#16232E]">
                          {entry.customerName || 'Chưa nhập tên khách hàng'}
                        </span>
                        {entry.customerTaxCode && (
                          <span className="font-mono text-[11px] text-[#556877] whitespace-nowrap">
                            MST: {entry.customerTaxCode}
                          </span>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 lg:flex-nowrap lg:justify-end lg:gap-3">
                        {entry.totalAmount > 0 && (
                          <span className="font-mono text-xs font-semibold text-[#0F8C7D] tabular-nums whitespace-nowrap">
                            {formatVnd(entry.totalAmount)} đ
                          </span>
                        )}
                        <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={loadingId !== null || previewLoadingKey !== null}
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePrimaryQuoteAction(entry);
                          }}
                          className={
                            bbgnState.status === 'completed'
                              ? 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-[#0F8C7D] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap'
                              : bbgnState.status === 'partial'
                                ? 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#E5C97B] bg-[#FFF8DC] px-3 text-xs font-semibold text-[#7A5400] transition-colors hover:bg-[#FEF0B8] disabled:opacity-60 whitespace-nowrap'
                                : 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#DCE6EA] bg-white px-3 text-xs font-semibold text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap'
                          }
                        >
                          {isLoading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : bbgnState.status === 'completed' ? (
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
                        {(() => {
                          const hdnState = getHdnStateForQuote(entry);
                          if (
                            hdnState.status === 'none' &&
                            (!onCreateHdnFromArchived || !onCreateHdnFromHistoryGroup)
                          ) {
                            return null;
                          }
                          return (
                            <button
                              type="button"
                              disabled={loadingId !== null || previewLoadingKey !== null}
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (hdnState.count >= 1) {
                                  setHdnsEntry(entry);
                                  return;
                                }
                                if (entry.kind === 'archived') {
                                  const loaded = entry.archived.draft
                                    ? entry.archived
                                    : await onEnsureArchivedLoaded(entry.archived);
                                  if (loaded?.draft) {
                                    onCreateHdnFromArchived?.(loaded, entry.sourceQuoteKey);
                                    onClose();
                                  }
                                } else {
                                  onCreateHdnFromHistoryGroup?.(entry.group, entry.sourceQuoteKey);
                                  onClose();
                                }
                              }}
                              className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-md border px-2.5 text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${
                                hdnState.status === 'completed'
                                  ? 'border-[#0C7568] bg-[#0C7568] text-white hover:bg-[#095E53]'
                                  : hdnState.status === 'partial'
                                    ? 'border-[#E5C97B] bg-[#FFF8DC] text-[#7A5400] hover:bg-[#FEF0B8]'
                                    : 'border-[#F2C7C1] bg-white text-[#CC0000] hover:bg-[#FDF2F0]'
                              }`}
                            >
                              {hdnState.status === 'completed' ? (
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : hdnState.status === 'partial' ? (
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>{hdnState.label}</span>
                            </button>
                          );
                        })()}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-4">
              {/* Current draft quick summary */}
              <div className="rounded-lg border border-[#CBE7E2] bg-[#EFFAF8] px-3.5 py-2.5 text-xs text-[#16232E]">
                <span className="font-semibold text-[#0C7568]">BBGN đang mở: </span>
                <span className="font-mono font-semibold">{draft.bbgnNumber || '—'}</span>
                {draft.customerName ? ` · ${draft.customerName}` : ''}
                {` · ${draft.items.length} hạng mục`}
              </div>

              {filteredBbgns.length === 0 ? (
                <div className="py-10 text-center text-sm text-[#556877]">
                  {savedBbgns.length === 0
                    ? 'Chưa có BBGN nào được lưu. Bấm "Lưu BBGN hiện tại" ở trên để lưu lại.'
                    : 'Không tìm thấy BBGN phù hợp với từ khóa.'}
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredBbgns.map((rec) => {
                    const hasQuoteLink = Boolean(rec.sourceQuoteKey || rec.sourceQuoteNumber);
                    const isUnlinkedBbgn = !hasQuoteLink;
                    const isBusy =
                      openingBbgnId !== null ||
                      previewingBbgnId !== null ||
                      creatingQuoteFromBbgnId !== null;
                    const openSavedPreview = async () => {
                      if (isBusy) return;
                      if (rec.draft) {
                        setPreviewBbgnState({ record: rec, draft: rec.draft });
                        return;
                      }
                      if (!onHydrateSavedBbgn) return;
                      setPreviewingBbgnId(rec.id);
                      try {
                        const loaded = await onHydrateSavedBbgn(rec);
                        if (loaded) {
                          setPreviewBbgnState({ record: rec, draft: loaded });
                        }
                      } finally {
                        setPreviewingBbgnId(null);
                      }
                    };
                    return (
                    <div
                      key={rec.id}
                      onClick={() => void openSavedPreview()}
                      className={`flex cursor-pointer flex-col gap-2 rounded-lg border px-3.5 py-2 transition-colors lg:flex-row lg:items-center lg:justify-between lg:gap-4 ${
                        isUnlinkedBbgn
                          ? 'border-[#F3D27A] bg-[#FFFBEB] hover:border-[#D9A72A] hover:bg-[#FEF6D8]'
                          : 'border-[#DCE6EA] bg-white hover:border-[#0F8C7D]/60 hover:bg-[#F6FAFB]'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                        {rec.batchNumber !== undefined && (
                          <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 text-[10px] font-semibold text-[#0C7568] whitespace-nowrap">
                            Đợt {rec.batchNumber}
                          </span>
                        )}
                        <span className="font-mono text-xs font-semibold text-[#16232E] whitespace-nowrap">
                          {rec.bbgnNumber || 'Chưa đặt số BBGN'}
                        </span>
                        <span className="text-[11px] text-[#8496A4] tabular-nums whitespace-nowrap">
                          {formatViDateFromIso(rec.bbgnDate)}
                        </span>
                        {rec.itemCount > 0 && (
                          <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 text-[10px] font-medium text-[#0C7568] whitespace-nowrap">
                            {rec.itemCount} hạng mục
                          </span>
                        )}
                        {rec.hideUnitPrice && (
                          <span className="rounded bg-[#FBF8EE] px-1.5 py-0.5 text-[10px] font-medium text-[#6E4F16] whitespace-nowrap">
                            Ẩn giá
                          </span>
                        )}
                        {rec.isDeliveryComplete !== undefined && (
                          <span
                            className={
                              rec.isDeliveryComplete
                                ? 'rounded bg-[#EBF7F5] px-1.5 py-0.5 text-[10px] font-semibold text-[#0C7568] whitespace-nowrap'
                                : 'rounded border border-[#E5C97B] bg-[#FFF8DC] px-1.5 py-0.5 text-[10px] font-semibold text-[#7A5400] whitespace-nowrap'
                            }
                          >
                            {rec.isDeliveryComplete ? 'Đã giao xong' : 'Đang giao'}
                          </span>
                        )}
                        {rec.isCorrupted && (
                          <span className="rounded border border-[#F2C7C1] bg-[#FDF2F0] px-1.5 py-0.5 text-[10px] font-semibold text-[#C93B2B] whitespace-nowrap">
                            {rec.corruptReason || 'Dữ liệu dòng này bị lỗi định dạng'}
                          </span>
                        )}
                        {isUnlinkedBbgn ? (
                          <span className="rounded border border-[#F3D27A] bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E] whitespace-nowrap">
                            Chưa liên kết BG
                          </span>
                        ) : rec.sourceQuoteNumber ? (
                          (() => {
                            const qEntry = findQuoteEntryForBbgn(rec);
                            return qEntry ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleOpenQuotePreview(qEntry);
                                }}
                                title="Nhấn để xem nhanh Báo giá đã liên kết"
                                className="inline-flex items-center gap-1 rounded border border-[#0F8C7D]/30 bg-[#EBF7F5] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0C7568] transition-colors hover:bg-[#D9EFEA] whitespace-nowrap"
                              >
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                <span>BG: {rec.sourceQuoteNumber}</span>
                              </button>
                            ) : (
                              <span className="rounded bg-[#EBF7F5] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#0C7568] whitespace-nowrap">
                                BG: {rec.sourceQuoteNumber}
                              </span>
                            );
                          })()
                        ) : null}
                        {previewingBbgnId === rec.id && (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin text-[#0F8C7D]"
                            aria-hidden="true"
                          />
                        )}
                        {rec.sourceSheetUrl && (
                          <span className="rounded bg-[#EFF5F7] px-1.5 py-0.5 text-[10px] font-medium text-[#556877] whitespace-nowrap">
                            {rec.isStandalone
                              ? hasQuoteLink
                                ? rec.sourceArchivedId?.startsWith('lookup-')
                                  ? 'Link phụ (dòng riêng)'
                                  : 'Sheet (dòng riêng)'
                                : rec.sourceArchivedId?.startsWith('lookup-')
                                  ? 'Link phụ (chưa có BG)'
                                  : 'Sheet (chưa có BG)'
                              : rec.sourceArchivedId?.startsWith('lookup-')
                                ? 'Link phụ (cùng dòng BG)'
                                : 'Sheet (cùng dòng BG)'}
                          </span>
                        )}
                        <span className="hidden text-[#DCE6EA] lg:inline" aria-hidden="true">
                          |
                        </span>
                        <span className="min-w-0 text-xs font-medium text-[#16232E]">
                          {rec.customerName || 'Chưa nhập tên khách hàng'}
                        </span>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 lg:flex-nowrap lg:justify-end lg:gap-3">
                        {!rec.hideUnitPrice && rec.totalAmount > 0 && (
                          <span className="font-mono text-xs font-semibold text-[#0F8C7D] tabular-nums whitespace-nowrap">
                            {formatVnd(rec.totalAmount)} đ
                          </span>
                        )}
                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {isUnlinkedBbgn && onCreateQuoteFromBbgn && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async (e) => {
                              e.stopPropagation();
                              setCreatingQuoteFromBbgnId(rec.id);
                              try {
                                await onCreateQuoteFromBbgn(rec);
                                onClose();
                              } finally {
                                setCreatingQuoteFromBbgnId(null);
                              }
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-md bg-[#0F8C7D] px-2.5 text-xs font-semibold text-white hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap"
                          >
                            {creatingQuoteFromBbgnId === rec.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>Lập BG từ BBGN này</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpeningBbgnId(rec.id);
                            void Promise.resolve(onOpenSavedBbgn(rec, 'reopen')).finally(() => {
                              setOpeningBbgnId(null);
                              onClose();
                            });
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap"
                        >
                          {openingBbgnId === rec.id ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin text-[#0F8C7D]"
                              aria-hidden="true"
                            />
                          ) : (
                            <FolderOpen className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                          )}
                          <span>Mở lại</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpeningBbgnId(rec.id);
                            void Promise.resolve(onOpenSavedBbgn(rec, 'duplicate')).finally(() => {
                              setOpeningBbgnId(null);
                              onClose();
                            });
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap"
                        >
                          <Copy className="h-3.5 w-3.5 text-[#556877]" aria-hidden="true" />
                          <span>Nhân bản</span>
                        </button>
                        {(() => {
                          const hdnInfo = findLinkedHdnForBbgn(rec);
                          if (!hdnInfo.linked && !onCreateHdnFromBbgn) return null;
                          return (
                            <button
                              type="button"
                              disabled={isBusy || previewLoadingKey !== null}
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (hdnInfo.linked) {
                                  if (hdnInfo.quoteEntry && hdnInfo.summary && hdnInfo.summary.count >= 1) {
                                    setHdnsEntry(hdnInfo.quoteEntry);
                                    return;
                                  }
                                  await handlePreviewLinkedHdn({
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
                                  return;
                                }
                                if (onCreateHdnFromBbgn) {
                                  await onCreateHdnFromBbgn(rec);
                                  onClose();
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
                              {previewLoadingKey === `bbgn-hdn:${rec.id}` ? (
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
                          );
                        })()}
                        <button
                          type="button"
                          aria-label={`Xóa BBGN ${rec.bbgnNumber}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget(rec);
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DCE6EA] bg-white text-[#556877] hover:bg-[#FDF2F0] hover:text-[#C93B2B]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        variant="danger"
        title="Xóa BBGN đã lưu"
        description={
          deleteTarget
            ? `Bạn có chắc muốn xóa BBGN "${deleteTarget.bbgnNumber || 'Chưa đặt số'}" (${
                deleteTarget.customerName || 'Chưa nhập tên khách hàng'
              })?`
            : ''
        }
        confirmLabel="Xóa"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target.sourceArchivedId && target.batchId && !target.isStandalone) {
            void onDeleteBbgnBatch(target);
          } else {
            void onDeleteSavedBbgn(target.id);
          }
        }}
      />

      {isSaveConfirmOpen && (() => {
        const matchedSource = findSourceQuoteEntryForDraft();
        const isStandaloneSave =
          !matchedSource ||
          Boolean(draft.sourceArchivedId && draft.sourceArchivedId.startsWith('bbgn|'));
        const isSecondarySave = Boolean(
          !isStandaloneSave &&
            ((draft.sourceArchivedId && draft.sourceArchivedId.startsWith('lookup-')) ||
              (matchedSource?.kind === 'archived' &&
                matchedSource.archived.id.startsWith('lookup-')))
        );
        const activeArch =
          hydratedSaveSource ??
          (matchedSource?.kind === 'archived'
            ? archivedQuotes.find((q) => q.id === matchedSource.archived.id) ??
              matchedSource.archived
            : null);
        const sourceQuoteTotal = matchedSource ? matchedSource.totalAmount : 0;
        const sourceQuoteNumber =
          matchedSource?.quoteNumber || draft.sourceQuoteNumber || '';

        const existingDraftsForQuote: BbgnDraft[] = (() => {
          if (activeArch?.bbgnDrafts && activeArch.bbgnDrafts.length > 0) {
            return activeArch.bbgnDrafts;
          }
          if (matchedSource) {
            return getBbgnStateForQuote(matchedSource)
              .batches.map((b) => b.draft)
              .filter((d): d is BbgnDraft => Boolean(d));
          }
          return [];
        })();
        const currentBatchId = draft.bbgnBatchId?.trim();
        const otherBatches = existingDraftsForQuote.filter((b) => {
          if (currentBatchId && b.bbgnBatchId?.trim() === currentBatchId) return false;
          if (
            !currentBatchId &&
            draft.deliveryBatchNumber !== undefined &&
            b.deliveryBatchNumber === draft.deliveryBatchNumber
          ) {
            return false;
          }
          return true;
        });
        const otherBatchesTotal = otherBatches.reduce(
          (sum, b) =>
            sum +
            b.items.reduce(
              (s, it) => s + computeLineAmounts(it, b.vatRate).lineTotal,
              0
            ),
          0
        );

        return (
          <BbgnSaveConfirmModal
            open
            draft={draft}
            quoteTotal={sourceQuoteTotal}
            sourceQuoteNumber={sourceQuoteNumber}
            otherBatchesTotal={otherBatchesTotal}
            otherBatchesCount={otherBatches.length}
            isStandalone={isStandaloneSave}
            isSecondaryLink={isSecondarySave}
            isLoadingSource={isLoadingSaveSource}
            isSaving={isSavingBbgn}
            onCancel={() => {
              if (!isSavingBbgn) setIsSaveConfirmOpen(false);
            }}
            onConfirm={async (isCompleted) => {
              const result = await onSaveCurrentBbgn(isCompleted);
              setIsSaveConfirmOpen(false);
              if (result !== false) {
                setActiveTab('saved');
              }
            }}
          />
        );
      })()}

      {previewEntry && previewDraft && (() => {
        const bbgnState = getBbgnStateForQuote(previewEntry);
        return (
          <HistoryQuotePreviewModal
            open
            sourceKind={previewEntry.kind}
            quoteNumber={previewEntry.quoteNumber}
            quoteDateLabel={previewEntry.dateLabel}
            customerName={previewEntry.customerName}
            draft={previewDraft}
            seller={seller}
            onClose={() => setPreviewEntry(null)}
            onDuplicate={() => handlePrimaryQuoteAction(previewEntry)}
            duplicateLabel={
              bbgnState.status === 'completed'
                ? `Đã giao xong (${bbgnState.count})`
                : bbgnState.status === 'partial'
                  ? `Đã giao đợt (${bbgnState.count})`
                  : 'Lập BBGN từ BG này'
            }
            duplicateIcon={bbgnState.status !== 'none' ? 'reopen' : 'create'}
            duplicateVariant={bbgnState.status === 'completed' ? 'primary' : 'white'}
          />
        );
      })()}

      {batchesEntry && (() => {
        const state = getBbgnStateForQuote(batchesEntry);
        const liveArch =
          batchesEntry.kind === 'archived'
            ? archivedQuotes.find((q) => q.id === batchesEntry.archived.id) ?? batchesEntry.archived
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
                  onCreateFromArchivedQuote(loaded, batchesEntry.sourceQuoteKey, existingBatches);
                }
              } else {
                onCreateFromHistoryGroup(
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

      {previewBbgnState && (
        <HistoryBbgnPreviewModal
          open
          bbgnNumber={previewBbgnState.record.bbgnNumber}
          bbgnDateLabel={formatViDateFromIso(previewBbgnState.record.bbgnDate)}
          customerName={previewBbgnState.record.customerName}
          isUnlinked={
            !previewBbgnState.record.sourceQuoteKey &&
            !previewBbgnState.record.sourceQuoteNumber
          }
          draft={previewBbgnState.draft}
          seller={seller}
          onClose={() => setPreviewBbgnState(null)}
          onReopen={() => {
            const target = previewBbgnState.record;
            setPreviewBbgnState(null);
            void Promise.resolve(onOpenSavedBbgn(target, 'reopen')).finally(() => {
              onClose();
            });
          }}
          {...(onCreateQuoteFromBbgn
            ? {
                onCreateQuote: () => {
                  const target = previewBbgnState.record;
                  setPreviewBbgnState(null);
                  void Promise.resolve(onCreateQuoteFromBbgn(target)).finally(() => {
                    onClose();
                  });
                },
              }
            : {})}
        />
      )}

      {previewHdnState && (
        <HistoryHdnPreviewModal
          open
          invoiceLabel={
            previewHdnState.draft.invoiceNumber?.trim()
              ? `${previewHdnState.draft.serial || '1C26TYY'} - Số ${previewHdnState.draft.invoiceNumber.trim()}`
              : `${previewHdnState.draft.serial || '1C26TYY'} - <Chưa cấp số>`
          }
          invoiceDateLabel={formatViDateFromIso(previewHdnState.draft.invoiceDate || '')}
          customerName={previewHdnState.draft.customerName}
          {...(previewHdnState.sourceQuoteNumber
            ? { sourceQuoteNumber: previewHdnState.sourceQuoteNumber }
            : {})}
          draft={previewHdnState.draft}
          seller={seller}
          reopenLabel="Mở lại HĐN"
          onClose={() => setPreviewHdnState(null)}
          {...(onOpenLinkedHdn
            ? {
                onReopen: () => {
                  const target = previewHdnState;
                  setPreviewHdnState(null);
                  void Promise.resolve(
                    onOpenLinkedHdn(
                      target.linkedArchived,
                      target.linkedHdn,
                      target.sourceQuoteKey
                    )
                  ).finally(() => onClose());
                },
              }
            : {})}
        />
      )}

      {hdnsEntry &&
        (() => {
          const liveArch =
            hdnsEntry.kind === 'archived'
              ? archivedQuotes.find((q) => q.id === hdnsEntry.archived.id) ?? hdnsEntry.archived
              : null;
          const hdnSummary = getHdnStateForQuote(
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
                }
                onClose();
              }}
              onCreateAnotherHdn={async () => {
                if (hdnsEntry.kind === 'archived') {
                  const targetArch = liveArch ?? hdnsEntry.archived;
                  const loaded = targetArch.draft
                    ? targetArch
                    : await onEnsureArchivedLoaded(targetArch);
                  if (loaded?.draft) {
                    onCreateHdnFromArchived?.(loaded, hdnsEntry.sourceQuoteKey);
                    onClose();
                  }
                } else {
                  onCreateHdnFromHistoryGroup?.(hdnsEntry.group, hdnsEntry.sourceQuoteKey);
                  onClose();
                }
              }}
              {...(onDeleteSavedHdn ? { onDeleteHdn: onDeleteSavedHdn } : {})}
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
