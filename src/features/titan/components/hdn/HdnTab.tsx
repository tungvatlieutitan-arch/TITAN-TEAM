import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  FolderOpen,
  History,
  Link2Off,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeSearchText } from '../../services/taxLookup';
import type {
  ArchivedBbgn,
  ArchivedHdn,
  ArchivedQuotation,
  BbgnDraft,
  HdnDefaults,
  HdnDraft,
  HdnSourceQuoteLink,
  QueuedHdn,
  QuotationHistoryRecord,
  QuotationItem,
  SavedCustomer,
  SellerProfile,
} from '../../types/business';
import { parseAcbSmsList } from '../../utils/acbSmsParser';
import {
  applyHdnQuantityChange,
  applyHdnUnitPriceChange,
  computeHdnDocumentTotals,
  computeHdnLineAmounts,
  computeNormalizedRefGroupNumbers,
  formatVnDecimal,
  isHdnItemComplete,
  regroupHdnDraft,
} from '../../utils/hdnGrouping';
import {
  addCustomMaterialUnit,
  loadMaterialUnitsByRecent,
  recordRecentMaterialUnit,
} from '../../utils/materialCatalog';
import { evaluatePriceFormula, hasFormulaSyntax } from '../../utils/priceFormula';
import {
  buildQuotationCode,
  formatTodayVi,
  formatVnd,
  isSameTaxCode,
} from '../../utils/vietnameseMoney';
import { ConfirmModal } from '../ConfirmModal';
import { FormulaInput } from '../FormulaInput';
import type { SaveCustomerResult } from '../TaxLookupTab';
import { CustomCatalogModals, type CustomUnitModalState } from '../quotation/CustomCatalogModals';
import {
  CUSTOM_OPTION_VALUE,
  computeDocumentTotals,
  computeLineAmounts,
  formatViDateFromIso,
  type GroupedQuotationHistory,
} from '../quotation/quotationHelpers';
import type { QueuedQuoteSaveStatus, SaveQueuedQuoteResult } from '../quotation/QuotationQueueBar';
import { HdnHistoryModal } from './HdnHistoryModal';
import { HdnPreview } from './HdnPreview';

interface HdnTabProps {
  customers: SavedCustomer[];
  seller: SellerProfile;
  googleUserEmail: string | null;
  catalogVersion: number;
  onCatalogUpdated: () => void;
  onSaveCustomer: (
    payload: Omit<SavedCustomer, 'id' | 'rowNumber'>,
    options?: { overwriteRowNumber?: number }
  ) => Promise<SaveCustomerResult>;
  hdnDefaults: HdnDefaults;
  onUpdateHdnDefaults: (next: HdnDefaults) => void;
  draft: HdnDraft;
  onUpdateDraft: React.Dispatch<React.SetStateAction<HdnDraft>>;
  printSheetRef: React.RefObject<HTMLElement | null>;
  pdfStatus: { kind: 'success' | 'error' | 'info'; text: string } | null;
  hdnStatus: { kind: 'success' | 'error' | 'info'; text: string } | null;
  getNextHdnSeq?: (isoDate: string, customerName: string, customerTaxCode?: string) => number;
  hdnQueue: QueuedHdn[];
  onQueueCurrentHdn: () => void;
  onCloseCurrentHdn?: () => void;
  onEnsureCompanyCode?: (
    customer: SavedCustomer,
    onReady: (updated: SavedCustomer) => void
  ) => void;
  onResumeQueuedHdn: (queueId: string) => void;
  onDeleteQueuedHdn: (queueId: string) => void;
  onCheckQueuedHdnSaveStatus: (entry: QueuedHdn) => Promise<QueuedQuoteSaveStatus>;
  onSaveQueuedHdn: (entry: QueuedHdn) => Promise<SaveQueuedQuoteResult>;
  savedHdns: ArchivedHdn[];
  savedBbgns?: ArchivedBbgn[];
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
  onSaveCurrentHdn: () => Promise<void> | void;
  onOpenSavedHdn: (record: ArchivedHdn, mode: 'reopen' | 'duplicate') => Promise<void> | void;
  onDeleteSavedHdn: (id: string) => Promise<void> | void;
  onToggleQuoteHdnCompleted?: (
    archived: ArchivedQuotation,
    completed: boolean
  ) => Promise<void> | void;
  onHydrateSavedHdn?: (record: ArchivedHdn) => Promise<HdnDraft | null>;
  isSavingHdn?: boolean;
  archivedQuotes: ArchivedQuotation[];
  quotationHistory: QuotationHistoryRecord[];
  hasLinkedQuoteSheet: boolean;
  isSyncingQuotes: boolean;
  onRefreshQuotes: () => void;
  onOpenSyncSettings?: () => void;
  onCreateFromArchivedQuote: (archived: ArchivedQuotation, sourceQuoteKey: string) => void;
  onCreateFromHistoryGroup: (group: GroupedQuotationHistory, sourceQuoteKey: string) => void;
  onAddArchivedQuoteToHdn?: (archived: ArchivedQuotation, sourceQuoteKey: string) => void;
  onAddHistoryGroupToHdn?: (group: GroupedQuotationHistory, sourceQuoteKey: string) => void;
  onRemoveSourceQuoteFromHdn?: (sourceQuoteKey: string) => void;
  onOpenLinkedHdn?: (
    archived: ArchivedQuotation | null,
    linkedHdn: ArchivedHdn | null,
    sourceQuoteKey: string
  ) => Promise<void> | void;
  onReopenSourceQuote?: (sourceQuote?: HdnSourceQuoteLink) => Promise<void> | void;
  onEnsureArchivedLoaded: (archived: ArchivedQuotation) => Promise<ArchivedQuotation | null>;
  onPageBreaksChange?: (breaksPx: number[], sourceHeightPx: number) => void;
}

const A4_PREVIEW_WIDTH_PX = 794;

function createBlankItem(defaultVatRate: 0 | 8 | 10): QuotationItem {
  return {
    id: `hdn-item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: '',
    unit: 'Cái',
    quantity: 1,
    quantityInput: '1',
    unitPrice: 0,
    unitPriceInput: '',
    vatRate: defaultVatRate,
    vatIncluded: false,
    itemNote: '',
  };
}

function getVatOptionValue(item: QuotationItem, fallback: 0 | 8 | 10): string {
  const rate = item.vatRate ?? fallback;
  return item.vatIncluded ? `inc-${rate}` : `exc-${rate}`;
}

export function HdnTab({
  customers,
  seller,
  googleUserEmail,
  catalogVersion,
  onCatalogUpdated,
  onSaveCustomer,
  hdnDefaults,
  onUpdateHdnDefaults,
  draft,
  onUpdateDraft,
  printSheetRef,
  pdfStatus,
  hdnStatus,
  getNextHdnSeq,
  hdnQueue,
  onQueueCurrentHdn,
  onCloseCurrentHdn,
  onEnsureCompanyCode,
  onResumeQueuedHdn,
  onDeleteQueuedHdn,
  onCheckQueuedHdnSaveStatus,
  onSaveQueuedHdn,
  savedHdns,
  savedBbgns,
  onHydrateSavedBbgn,
  onCreateFromBbgn,
  onCreateBbgnFromArchived,
  onCreateBbgnFromHistoryGroup,
  onOpenSavedBbgn,
  onDeleteBbgnBatch,
  onToggleQuoteBbgnCompleted,
  onSaveCurrentHdn,
  onOpenSavedHdn,
  onDeleteSavedHdn,
  onToggleQuoteHdnCompleted,
  onHydrateSavedHdn,
  isSavingHdn = false,
  archivedQuotes,
  quotationHistory,
  hasLinkedQuoteSheet,
  isSyncingQuotes,
  onRefreshQuotes,
  onOpenSyncSettings,
  onCreateFromArchivedQuote,
  onCreateFromHistoryGroup,
  onAddArchivedQuoteToHdn,
  onAddHistoryGroupToHdn,
  onRemoveSourceQuoteFromHdn,
  onOpenLinkedHdn,
  onReopenSourceQuote,
  onEnsureArchivedLoaded,
  onPageBreaksChange,
}: HdnTabProps) {
  const [historyModalState, setHistoryModalState] = useState<{
    open: boolean;
    tab: 'saved' | 'quotes';
  }>({ open: false, tab: 'saved' });
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const customerPickerRef = useRef<HTMLDivElement>(null);
  const [isUpdatingCustomer, setIsUpdatingCustomer] = useState(false);
  const [isOpeningSourceQuote, setIsOpeningSourceQuote] = useState(false);
  const [showUpdateCustomerConfirm, setShowUpdateCustomerConfirm] = useState(false);
  const [customerFeedback, setCustomerFeedback] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [materialUnits, setMaterialUnits] = useState<string[]>(() => loadMaterialUnitsByRecent());
  const [customUnitModal, setCustomUnitModal] = useState<CustomUnitModalState | null>(null);
  const [checkingQueueId, setCheckingQueueId] = useState<string | null>(null);
  const [queueWarnTarget, setQueueWarnTarget] = useState<{
    entry: QueuedHdn;
    status: 'unsaved' | 'modified';
  } | null>(null);
  const [isSavingQueuedHdn, setIsSavingQueuedHdn] = useState(false);
  const [queueSaveError, setQueueSaveError] = useState<string | null>(null);
  const [isMetaExpanded, setIsMetaExpanded] = useState(false);
  const [isManualInvoiceNumber, setIsManualInvoiceNumber] = useState(false);

  const previewViewportRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(1);
  const [sheetHeight, setSheetHeight] = useState(1123);

  const linkedSourceQuotes = useMemo<HdnSourceQuoteLink[]>(() => {
    if (draft.sourceQuotes && draft.sourceQuotes.length > 0) return draft.sourceQuotes;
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
  }, [draft]);

  const linkedSourceQuoteKeys = useMemo(
    () => linkedSourceQuotes.map((sq) => sq.sourceQuoteKey).filter(Boolean),
    [linkedSourceQuotes]
  );

  const referenceItems = useMemo(() => {
    if (draft.sourceQuotes && draft.sourceQuotes.length > 0) {
      return draft.sourceQuotes.flatMap((sq) => sq.referenceItems ?? []);
    }
    return draft.referenceItems ?? [];
  }, [draft.sourceQuotes, draft.referenceItems]);
  const refGroupState = useMemo(
    () => computeNormalizedRefGroupNumbers(linkedSourceQuotes, draft.referenceItems),
    [linkedSourceQuotes, draft.referenceItems]
  );
  const totals = useMemo(
    () => computeHdnDocumentTotals(draft.items, draft.vatRate),
    [draft.items, draft.vatRate]
  );
  const referenceTotals = useMemo(
    () => computeDocumentTotals(referenceItems, draft.vatRate),
    [referenceItems, draft.vatRate]
  );
  const isAccountantMode = draft.pdfViewMode === 'accountant';
  const parsedAcbSmsList = useMemo(
    () =>
      draft.paymentStatus === 'company_transfer' ? parseAcbSmsList(draft.acbSmsRaw ?? '') : [],
    [draft.paymentStatus, draft.acbSmsRaw]
  );
  const totalAcbTransferAmount = useMemo(() => {
    const valid = parsedAcbSmsList.filter((item) => item.amount !== null);
    if (valid.length === 0) return null;
    return valid.reduce((sum, item) => sum + (item.amount ?? 0), 0);
  }, [parsedAcbSmsList]);
  const allItemsComplete = useMemo(
    () => draft.items.length > 0 && draft.items.every((it) => isHdnItemComplete(it)),
    [draft.items]
  );
  const acbAmountDiff =
    totalAcbTransferAmount !== null ? totalAcbTransferAmount - totals.grandTotal : null;
  const isAcbAmountMatched =
    allItemsComplete && acbAmountDiff !== null && Math.abs(acbAmountDiff) <= 1000;

  function handleChangeRefGroup(globalIdx: number, nextGroupNo: number) {
    onUpdateDraft((prev) => regroupHdnDraft(prev, globalIdx, nextGroupNo));
  }

  async function handleRequestDeleteQueuedHdn(entry: QueuedHdn) {
    setQueueSaveError(null);
    setCheckingQueueId(entry.id);
    try {
      const status = await onCheckQueuedHdnSaveStatus(entry);
      if (status === 'saved') {
        onDeleteQueuedHdn(entry.id);
      } else {
        setQueueWarnTarget({ entry, status });
      }
    } finally {
      setCheckingQueueId(null);
    }
  }

  async function handleSaveThenDeleteQueuedHdn() {
    if (!queueWarnTarget) return;
    setQueueSaveError(null);
    setIsSavingQueuedHdn(true);
    try {
      const res = await onSaveQueuedHdn(queueWarnTarget.entry);
      if (res.ok) {
        const targetId = queueWarnTarget.entry.id;
        setQueueWarnTarget(null);
        onDeleteQueuedHdn(targetId);
      } else {
        setQueueSaveError(
          res.error || 'Chưa lưu được hóa đơn nháp. Vui lòng kiểm tra lại trước khi xóa.'
        );
      }
    } finally {
      setIsSavingQueuedHdn(false);
    }
  }

  useEffect(() => {
    setMaterialUnits(loadMaterialUnitsByRecent());
  }, [catalogVersion]);

  useEffect(() => {
    if (!customUnitModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCustomUnitModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [customUnitModal]);

  // Measure preview viewport to scale A4 sheet smoothly; on xl desktop keep
  // line items + reconciliation/accountant note fitted in the sticky viewport.
  useEffect(() => {
    const vp = previewViewportRef.current;
    if (!vp) return;
    let lastAutoScrollHeight = 0;
    const update = () => {
      const sheetEl = printSheetRef.current;
      const measuredHeight = sheetEl ? sheetEl.offsetHeight : 0;
      const availableWidth = vp.clientWidth - 16;
      const widthScale =
        availableWidth > 0 ? Math.min(1, availableWidth / A4_PREVIEW_WIDTH_PX) : 1;

      const isDesktopSticky = window.innerWidth >= 1280;
      let nextScale = widthScale;
      if (isDesktopSticky && measuredHeight > 0) {
        const availableHeight = Math.max(420, window.innerHeight - 112);
        const heightScale = availableHeight / measuredHeight;
        // Fit whole invoice when readable (>= 0.62); otherwise keep readable and prioritize bottom
        nextScale = Math.min(widthScale, Math.max(0.62, heightScale));
      }

      setPreviewScale(nextScale);
      if (sheetEl) {
        setSheetHeight(measuredHeight);
        onPageBreaksChange?.([], measuredHeight);
      }
      if (
        isDesktopSticky &&
        measuredHeight > 0 &&
        measuredHeight !== lastAutoScrollHeight &&
        measuredHeight * nextScale > window.innerHeight - 112
      ) {
        lastAutoScrollHeight = measuredHeight;
        window.requestAnimationFrame(() => {
          if (previewViewportRef.current) {
            previewViewportRef.current.scrollTop = previewViewportRef.current.scrollHeight;
          }
        });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(vp);
    if (printSheetRef.current) ro.observe(printSheetRef.current);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [
    printSheetRef,
    onPageBreaksChange,
    draft.items,
    draft.showSignatureBox,
    draft.pdfViewMode,
    draft.paymentStatus,
    draft.acbSmsRaw,
    draft.accountantNote,
  ]);

  useEffect(() => {
    if (!customerPickerOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (customerPickerRef.current && !customerPickerRef.current.contains(e.target as Node)) {
        setCustomerPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [customerPickerOpen]);

  const filteredCustomers = useMemo(() => {
    const norm = normalizeSearchText(customerSearch);
    if (!norm) return customers.slice(0, 25);
    return customers
      .filter((c) =>
        normalizeSearchText(`${c.companyName} ${c.taxCode} ${c.address} ${c.phone}`).includes(norm)
      )
      .slice(0, 25);
  }, [customers, customerSearch]);

  function updateItem(itemId: string, updater: (prev: QuotationItem) => QuotationItem) {
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === itemId ? updater(it) : it)),
    }));
  }

  function handleMoveItem(index: number, delta: -1 | 1) {
    onUpdateDraft((prev) => {
      const nextIdx = index + delta;
      if (nextIdx < 0 || nextIdx >= prev.items.length) return prev;
      const copy = [...prev.items];
      const [moved] = copy.splice(index, 1);
      if (moved) copy.splice(nextIdx, 0, moved);
      return { ...prev, items: copy };
    });
  }

  function handleRemoveItem(itemId: string) {
    onUpdateDraft((prev) => {
      const next = prev.items.filter((it) => it.id !== itemId);
      return { ...prev, items: next.length > 0 ? next : [createBlankItem(prev.vatRate)] };
    });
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
    updateItem(customUnitModal.itemId, (prev) => ({ ...prev, unit: savedValue }));
    setCustomUnitModal(null);
  }

  function handlePickCustomer(c: SavedCustomer) {
    setCustomerPickerOpen(false);
    setCustomerSearch('');
    const apply = (resolved: SavedCustomer) => {
      setCustomerFeedback(null);
      onUpdateDraft((prev) => ({
        ...prev,
        customerId: resolved.id,
        customerName: resolved.companyName || '',
        customerTaxCode: resolved.taxCode || '',
        customerAddress: resolved.address || '',
        customerPhone: resolved.phone || '',
        customerEmail: resolved.email || '',
      }));
    };
    if (onEnsureCompanyCode && !(c.companyCode ?? '').trim()) {
      onEnsureCompanyCode(c, apply);
      return;
    }
    apply(c);
  }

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
    return changed;
  }, [existingCustomer, draft.customerName, draft.customerTaxCode, draft.customerAddress]);

  const canUpdateExistingCustomer = Boolean(
    existingCustomer &&
      draft.customerTaxCode.trim() &&
      draft.customerName.trim() &&
      changedCustomerFields.length > 0
  );

  async function handleConfirmUpdateExistingCustomer() {
    if (!existingCustomer) return;
    setIsUpdatingCustomer(true);
    setCustomerFeedback(null);
    const result = await onSaveCustomer(
      {
        dateAdded: existingCustomer.dateAdded || formatTodayVi(),
        addedBy: existingCustomer.addedBy || googleUserEmail || 'titan',
        taxCode: draft.customerTaxCode.trim(),
        companyName: draft.customerName.trim(),
        address: draft.customerAddress.trim(),
        phone: existingCustomer.phone || draft.customerPhone || '',
        email: existingCustomer.email || draft.customerEmail || '',
        status: existingCustomer.status || 'NNT đang hoạt động',
        ...(existingCustomer.companyCode ? { companyCode: existingCustomer.companyCode } : {}),
        ...(existingCustomer.bbgnDeliveryInfo !== undefined
          ? { bbgnDeliveryInfo: existingCustomer.bbgnDeliveryInfo }
          : {}),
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

  const activeStatus = hdnStatus || pdfStatus;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="no-print border-b border-[#DCE6EA] py-6">
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-[#16232E] sm:text-3xl">
              HĐN — Hóa đơn nháp
            </h1>
            {linkedSourceQuotes.map((sq) => (
              <span
                key={sq.sourceQuoteKey || sq.sourceQuoteNumber}
                className="inline-flex items-center gap-1 rounded bg-[#EBF7F5] px-2 py-1 text-xs font-semibold text-[#0C7568]"
              >
                <span>
                  BG: {sq.sourceQuoteNumber}
                  {linkedSourceQuotes.length > 1 && sq.isPrimary ? ' (chính)' : ''}
                </span>
                <button
                  type="button"
                  title="Gỡ liên kết Báo giá này"
                  onClick={() => {
                    if (onRemoveSourceQuoteFromHdn) {
                      onRemoveSourceQuoteFromHdn(sq.sourceQuoteKey || '');
                    } else {
                      onUpdateDraft((prev) => {
                        const {
                          sourceQuoteKey: _k,
                          sourceQuoteNumber: _n,
                          sourceArchivedId: _a,
                          sourceRowNumber: _r,
                          sourceSheetUrl: _u,
                          sourceQuotes: _sq,
                          referenceItems: _ref,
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
            ))}
            {linkedSourceQuotes.length > 0 && (
              <button
                type="button"
                onClick={() => setHistoryModalState({ open: true, tab: 'quotes' })}
                className="inline-flex h-7 items-center gap-1 rounded border border-dashed border-[#0F8C7D]/55 bg-white px-2 text-xs font-semibold text-[#0C7568] hover:bg-[#EBF7F5]"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                <span>Gom thêm BG</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setHistoryModalState({ open: true, tab: 'quotes' })}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#0F8C7D]/35 bg-[#EBF7F5] px-3.5 text-sm font-medium text-[#0C7568] transition-colors hover:bg-[#DCF1ED] whitespace-nowrap shrink-0"
            >
              <History className="h-4 w-4" aria-hidden="true" />
              <span>Tra cứu lịch sử Báo giá &amp; Lưu HĐN</span>
            </button>

            <button
              type="button"
              onClick={onQueueCurrentHdn}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6DBBA] bg-[#F7F2E3] px-3.5 text-sm font-medium text-[#57431F] transition-colors hover:bg-[#EFE7CE] whitespace-nowrap shrink-0"
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>
                Đưa HĐN vào hàng chờ{hdnQueue.length > 0 ? ` (${hdnQueue.length})` : ''}
              </span>
            </button>
            {onCloseCurrentHdn && (
              <button
                type="button"
                onClick={onCloseCurrentHdn}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E8B4AE] bg-[#FDF2F0] px-3.5 text-sm font-medium text-[#C93B2B] transition-colors hover:bg-[#F9E3DF] whitespace-nowrap shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                <span>Đóng HĐN</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Status Alert */}
      {activeStatus && (
        <div
          role={activeStatus.kind === 'error' ? 'alert' : 'status'}
          className={`no-print rounded-lg border px-4 py-2.5 text-xs font-medium ${
            activeStatus.kind === 'error'
              ? 'border-[#F2C7C1] bg-[#FDF2F0] text-[#C93B2B]'
              : activeStatus.kind === 'success'
                ? 'border-[#BFE5DC] bg-[#EBF7F5] text-[#0C7568]'
                : 'border-[#DCE6EA] bg-[#F6FAFB] text-[#334857]'
          }`}
        >
          {activeStatus.text}
        </div>
      )}

      {/* Queue Bar */}
      {hdnQueue.length > 0 && (
        <section
          aria-label="Hàng chờ HĐN"
          className="no-print rounded-xl border border-[#E6DBBA] bg-[#FBF8EE] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#57431F]">
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Hàng chờ HĐN ({hdnQueue.length})</span>
            </div>
            <span className="text-xs text-[#57431F]/80">
              Chọn &ldquo;Tiếp tục&rdquo; để mở lại làm tiếp (HĐN đang mở nếu có dữ liệu sẽ tự được cất vào hàng chờ).
            </span>
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {hdnQueue.map((q) => {
              const isChecking = checkingQueueId === q.id;
              const itemCount = q.draft.items.filter(
                (it) => it.name.trim().length > 0 || Number(it.unitPrice) > 0
              ).length;
              return (
                <div
                  key={q.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[#E6DBBA] bg-white px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs font-semibold text-[#16232E]">
                      {q.draft.invoiceNumber?.trim() ||
                        q.draft.sourceQuoteNumber?.trim() ||
                        q.draft.serial ||
                        'Chưa cấp số HĐ'}
                    </div>
                    <div className="truncate text-xs text-[#556877]">
                      {q.draft.customerName || 'Chưa nhập tên khách hàng'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#8496A4]">
                      {itemCount} hạng mục · {q.queuedAt}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={checkingQueueId !== null}
                      onClick={() => onResumeQueuedHdn(q.id)}
                      className="inline-flex h-8 items-center gap-1 rounded-md bg-[#0F8C7D] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60"
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      <span>Tiếp tục</span>
                    </button>
                    <button
                      type="button"
                      disabled={checkingQueueId !== null}
                      aria-label="Xóa HĐN khỏi hàng chờ"
                      onClick={() => void handleRequestDeleteQueuedHdn(q)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DCE6EA] text-[#556877] transition-colors hover:bg-[#FDF2F0] hover:text-[#C93B2B] disabled:opacity-60"
                    >
                      {isChecking ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(440px,1fr)_820px] items-start">
        {/* Left: Editor Panel */}
        <div className="no-print space-y-4">
          {/* Invoice Metadata (collapsed by default) */}
          <section className="rounded-xl border border-[#DCE6EA] bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#16232E]">Thông tin hóa đơn</h2>
                {!isMetaExpanded && (
                  <p className="mt-0.5 text-xs text-[#556877] tabular-nums">
                    Ký hiệu: <span className="font-mono font-semibold text-[#16232E]">{draft.serial || '1C26TYY'}</span>
                    {' · '}Số HĐ:{' '}
                    <span className="font-mono font-semibold text-[#CC0000]">
                      {draft.invoiceNumber?.trim() || '<Chưa cấp số>'}
                    </span>
                    {' · '}Ngày:{' '}
                    <span className="font-medium text-[#16232E]">
                      {formatViDateFromIso(draft.invoiceDate) || draft.invoiceDate}
                    </span>
                    {' · '}HTTT:{' '}
                    <span className="font-medium text-[#16232E]">{draft.paymentMethod || '—'}</span>
                    {' · '}VAT:{' '}
                    <span className="font-medium text-[#16232E]">{draft.vatRate}%</span>
                    {' · '}Số dòng: <span className="font-medium text-[#16232E]">{draft.items.length}</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsMetaExpanded((prev) => !prev)}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-2.5 text-xs font-semibold text-[#0C7568] hover:bg-[#EBF7F5]"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isMetaExpanded ? 'Thu gọn' : 'Chỉnh sửa'}</span>
              </button>
            </div>

            {isMetaExpanded && (
              <>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#556877]">
                      Ký hiệu (Serial)
                    </label>
                    <input
                      type="text"
                      value={draft.serial}
                      onChange={(e) => {
                        const serial = e.target.value;
                        onUpdateDraft((prev) => ({ ...prev, serial }));
                        onUpdateHdnDefaults({
                          ...hdnDefaults,
                          serial: serial.trim() || '1C26TYY',
                        });
                      }}
                      placeholder="1C26TYY"
                      className="h-9 w-full rounded-lg border border-[#DCE6EA] px-2.5 font-mono text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label className="block text-xs font-medium text-[#556877]">
                        Số hóa đơn (Mã DN_3 số cuối MST/SĐT - YYMMDD - STT)
                      </label>
                      {getNextHdnSeq && draft.invoiceNumber.trim() !== '' && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsManualInvoiceNumber(false);
                            onUpdateDraft((prev) => ({ ...prev, invoiceNumber: '' }));
                          }}
                          className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#556877] hover:text-[#16232E] hover:underline"
                        >
                          Đặt lại &lt;Chưa cấp số&gt;
                        </button>
                      )}
                      {getNextHdnSeq && draft.invoiceNumber.trim() === '' && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsManualInvoiceNumber(true);
                            onUpdateDraft((prev) => {
                              const isoDate = prev.invoiceDate || new Date().toISOString().slice(0, 10);
                              const seq = getNextHdnSeq(isoDate, prev.customerName, prev.customerTaxCode);
                              return {
                                ...prev,
                                invoiceNumber: buildQuotationCode(
                                  prev.customerName,
                                  isoDate,
                                  seq,
                                  prev.customerTaxCode,
                                  prev.customerPhone,
                                  existingCustomer?.companyCode ?? ''
                                ),
                              };
                            });
                          }}
                          className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#0F8C7D] hover:underline"
                        >
                          Tạo mã tự động
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={draft.invoiceNumber}
                      onChange={(e) => {
                        setIsManualInvoiceNumber(true);
                        onUpdateDraft((prev) => ({ ...prev, invoiceNumber: e.target.value }));
                      }}
                      placeholder="<Chưa cấp số>"
                      className="h-9 w-full rounded-lg border border-[#DCE6EA] px-2.5 font-mono text-sm font-semibold text-[#CC0000] placeholder:font-normal placeholder:text-[#98A8B3] focus:border-[#0F8C7D] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#556877]">
                      Ngày lập hóa đơn
                    </label>
                    <input
                      type="date"
                      value={draft.invoiceDate}
                      onChange={(e) => {
                        const nextDate = e.target.value;
                        onUpdateDraft((prev) => ({ ...prev, invoiceDate: nextDate }));
                      }}
                      className="h-9 w-full rounded-lg border border-[#DCE6EA] px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#556877]">
                      Hình thức thanh toán
                    </label>
                    <input
                      type="text"
                      list="hdn-payment-methods"
                      value={draft.paymentMethod}
                      onChange={(e) => {
                        const paymentMethod = e.target.value;
                        onUpdateDraft((prev) => ({ ...prev, paymentMethod }));
                      }}
                      placeholder="TM/CK"
                      className="h-9 w-full rounded-lg border border-[#DCE6EA] px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                    />
                    <datalist id="hdn-payment-methods">
                      <option value="TM/CK" />
                      <option value="Chuyển khoản" />
                      <option value="Tiền mặt" />
                      <option value="Bù trừ công nợ" />
                    </datalist>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#556877]">
                      Thuế GTGT mặc định
                    </label>
                    <select
                      value={draft.vatRate}
                      onChange={(e) => {
                        const nextRate = Number(e.target.value) as 0 | 8 | 10;
                        onUpdateDraft((prev) => ({ ...prev, vatRate: nextRate }));
                      }}
                      className="h-9 w-full rounded-lg border border-[#DCE6EA] bg-white px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                    >
                      <option value={0}>0%</option>
                      <option value={8}>8%</option>
                      <option value={10}>10%</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#556877]">
                      Số dòng bảng tối thiểu
                    </label>
                    <div className="flex h-9 items-center rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-2.5 text-xs font-semibold text-[#16232E] tabular-nums">
                      {draft.items.length} dòng (theo STT sau gộp)
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F6FAFB] px-3 py-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#16232E]">
                    <input
                      type="checkbox"
                      checked={draft.showSignatureBox}
                      onChange={(e) =>
                        onUpdateDraft((prev) => ({
                          ...prev,
                          showSignatureBox: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border-[#B5C6CE] accent-[#CC0000]"
                    />
                    <span>Hiện khung chữ ký điện tử &ldquo;Signature Valid&rdquo; trên hóa đơn này</span>
                  </label>
                  <span className="text-[11px] text-[#556877]">
                    Ngày ký: {formatViDateFromIso(draft.invoiceDate) || draft.invoiceDate}
                  </span>
                </div>
              </>
            )}
          </section>

          {/* Buyer Information */}
          <section className="rounded-xl border border-[#DCE6EA] bg-white p-4 shadow-xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#16232E]">Thông tin người mua</h2>
              <div className="flex flex-wrap items-center gap-2">
                {existingCustomer && (
                  <button
                    type="button"
                    disabled={!canUpdateExistingCustomer || isUpdatingCustomer}
                    title={
                      canUpdateExistingCustomer
                        ? `Cập nhật thay đổi (${changedCustomerFields.join(', ')}) vào dòng #${existingCustomer.rowNumber}`
                        : 'Chưa có thay đổi nào so với thông tin khách hàng đã lưu'
                    }
                    onClick={() => setShowUpdateCustomerConfirm(true)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:cursor-not-allowed ${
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

                <div ref={customerPickerRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setCustomerPickerOpen((prev) => !prev)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-2.5 text-xs font-semibold text-[#0F8C7D] hover:bg-[#EBF7F5]"
                  >
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Chọn từ DSKH ({customers.length})</span>
                  </button>
                  {customerPickerOpen && (
                    <div className="absolute right-0 top-full z-30 mt-1.5 w-80 overflow-hidden rounded-xl border border-[#DCE6EA] bg-white shadow-xl">
                      <div className="border-b border-[#EFF5F7] p-2">
                        <input
                          type="text"
                          autoFocus
                          value={customerSearch}
                          onChange={(e) => setCustomerSearch(e.target.value)}
                          placeholder="Tìm tên công ty hoặc MST..."
                          className="h-8 w-full rounded-md border border-[#DCE6EA] px-2.5 text-xs focus:border-[#0F8C7D] focus:outline-none"
                        />
                      </div>
                      <div className="max-h-60 overflow-y-auto divide-y divide-[#EFF5F7]">
                        {filteredCustomers.length === 0 ? (
                          <p className="p-3 text-center text-xs text-[#556877]">
                            Không tìm thấy khách hàng.
                          </p>
                        ) : (
                          filteredCustomers.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => handlePickCustomer(c)}
                              className="w-full px-3 py-2 text-left hover:bg-[#EBF7F5]"
                            >
                              <p className="truncate text-xs font-semibold text-[#16232E]">
                                {c.companyName}
                              </p>
                              <p className="truncate text-[11px] text-[#556877]">
                                MST: {c.taxCode || '—'} · {c.address || '—'}
                              </p>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {customerFeedback && (
              <p
                role={customerFeedback.kind === 'error' ? 'alert' : 'status'}
                className={`mb-2.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                  customerFeedback.kind === 'error'
                    ? 'border-[#F2C7C1] bg-[#FDF2F0] text-[#C93B2B]'
                    : customerFeedback.kind === 'success'
                      ? 'border-[#BFE5DC] bg-[#EBF7F5] text-[#0C7568]'
                      : 'border-[#DCE6EA] bg-[#F6FAFB] text-[#334857]'
                }`}
              >
                {customerFeedback.text}
              </p>
            )}

            <div className="space-y-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#556877]">
                  Họ tên người mua hàng (Buyer)
                </label>
                <input
                  type="text"
                  value={draft.buyerName}
                  onChange={(e) => onUpdateDraft((prev) => ({ ...prev, buyerName: e.target.value }))}
                  placeholder="Để trống nếu xuất cho đơn vị"
                  className="h-9 w-full rounded-lg border border-[#DCE6EA] px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_170px]">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#556877]">
                    Tên đơn vị (Company name)
                  </label>
                  <input
                    type="text"
                    value={draft.customerName}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      onUpdateDraft((prev) => ({ ...prev, customerName: nextName }));
                    }}
                    className="h-9 w-full rounded-lg border border-[#DCE6EA] px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#556877]">
                    Mã số thuế (Tax code)
                  </label>
                  <input
                    type="text"
                    value={draft.customerTaxCode}
                    onChange={(e) => {
                      const nextTax = e.target.value;
                      onUpdateDraft((prev) => ({ ...prev, customerTaxCode: nextTax }));
                    }}
                    className="h-9 w-full rounded-lg border border-[#DCE6EA] px-2.5 font-mono text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#556877]">
                  Địa chỉ (Address)
                </label>
                <textarea
                  rows={2}
                  value={draft.customerAddress}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({ ...prev, customerAddress: e.target.value }))
                  }
                  className="w-full rounded-lg border border-[#DCE6EA] px-2.5 py-1.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* Read-only Reference Items from linked Báo giá (supports multiple grouped BGs) */}
          {referenceItems.length > 0 && (
            <section className="rounded-xl border border-[#DCE6EA] bg-[#F6FAFB] p-4 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#16232E]">
                  Hàng hóa, dịch vụ từ Báo giá
                  {linkedSourceQuotes.length > 1 ? ` (${linkedSourceQuotes.length} BG)` : ''}
                </h2>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setHistoryModalState({ open: true, tab: 'quotes' })}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#0F8C7D]/35 bg-white px-2.5 text-xs font-semibold text-[#0C7568] hover:bg-[#EBF7F5] whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Gom thêm BG</span>
                  </button>
                  {linkedSourceQuotes.length <= 1 &&
                    onReopenSourceQuote &&
                    (draft.sourceQuoteNumber || draft.sourceArchivedId || draft.sourceQuoteKey) && (
                      <button
                        type="button"
                        disabled={isOpeningSourceQuote}
                        onClick={async () => {
                          setIsOpeningSourceQuote(true);
                          try {
                            await onReopenSourceQuote(linkedSourceQuotes[0]);
                          } finally {
                            setIsOpeningSourceQuote(false);
                          }
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#0F8C7D]/35 bg-white px-2.5 text-xs font-semibold text-[#0C7568] transition-colors hover:bg-[#EBF7F5] disabled:opacity-60 whitespace-nowrap"
                      >
                        {isOpeningSourceQuote ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>Mở lại BG</span>
                      </button>
                    )}
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-[#DCE6EA] bg-white">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE6EA] bg-[#EFF5F7] text-[#556877]">
                      <th
                        className="w-16 px-1.5 py-1.5 text-center font-semibold"
                        title="Chọn cùng số để gom nhiều hạng mục xuất chung 1 dòng trên HĐN"
                      >
                        STT HĐ
                      </th>
                      <th className="w-9 px-2 py-1.5 text-center font-semibold">STT</th>
                      <th className="px-2 py-1.5 text-left font-semibold">Tên hàng hóa, dịch vụ</th>
                      <th className="w-16 px-2 py-1.5 text-right font-semibold">SL</th>
                      <th className="w-14 px-2 py-1.5 text-center font-semibold">ĐVT</th>
                      <th className="w-24 px-2 py-1.5 text-right font-semibold">Đơn giá</th>
                      <th className="w-24 px-2 py-1.5 text-right font-semibold">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFF5F7] text-[#334857]">
                    {linkedSourceQuotes.length > 1
                      ? (() => {
                          let runningIdx = 0;
                          return linkedSourceQuotes.map((sq) => {
                            const groupItems = sq.referenceItems ?? [];
                            const groupSubtotal = groupItems.reduce(
                              (sum, it) => sum + computeLineAmounts(it, draft.vatRate).baseAmount,
                              0
                            );
                            const startIdx = runningIdx;
                            runningIdx += groupItems.length;
                            return (
                              <Fragment key={sq.sourceQuoteKey || sq.sourceQuoteNumber}>
                                <tr className="bg-[#EBF7F5]/75">
                                  <td colSpan={7} className="px-2.5 py-1.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-mono font-bold text-[#0C7568]">
                                          BG: {sq.sourceQuoteNumber}
                                        </span>
                                        {sq.quoteDate && (
                                          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#556877]">
                                            {formatViDateFromIso(sq.quoteDate) || sq.quoteDate}
                                          </span>
                                        )}
                                        <span className="text-[11px] text-[#556877] tabular-nums">
                                          {groupItems.length} dòng · {formatVnd(groupSubtotal)} đ
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-1.5">
                                        {onReopenSourceQuote && (
                                          <button
                                            type="button"
                                            disabled={isOpeningSourceQuote}
                                            onClick={async () => {
                                              setIsOpeningSourceQuote(true);
                                              try {
                                                await onReopenSourceQuote(sq);
                                              } finally {
                                                setIsOpeningSourceQuote(false);
                                              }
                                            }}
                                            className="inline-flex h-6 items-center gap-1 rounded border border-[#0F8C7D]/35 bg-white px-2 text-[11px] font-semibold text-[#0C7568] hover:bg-[#DCF1ED] disabled:opacity-60"
                                          >
                                            <FolderOpen className="h-3 w-3" aria-hidden="true" />
                                            <span>Mở lại BG</span>
                                          </button>
                                        )}
                                        {onRemoveSourceQuoteFromHdn && sq.sourceQuoteKey && (
                                          <button
                                            type="button"
                                            title="Gỡ BG này khỏi HĐN"
                                            onClick={() => onRemoveSourceQuoteFromHdn(sq.sourceQuoteKey)}
                                            className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#DCE6EA] bg-white text-[#556877] hover:bg-[#FDF2F0] hover:text-[#C93B2B]"
                                          >
                                            <Link2Off className="h-3 w-3" aria-hidden="true" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                                {groupItems.map((refItem, idx) => {
                                  const globalIdx = startIdx + idx;
                                  const refLine = computeLineAmounts(refItem, draft.vatRate);
                                  const currentGroup =
                                    refGroupState.groupNumbers[globalIdx] ?? globalIdx + 1;
                                  const isMerged =
                                    (refGroupState.groupCounts.get(currentGroup) ?? 1) >= 2;
                                  const maxOption = isMerged
                                    ? refGroupState.maxGroupNo + 1
                                    : refGroupState.maxGroupNo;
                                  return (
                                    <tr key={refItem.id || `${sq.sourceQuoteKey}-${idx}`}>
                                      <td className="px-1.5 py-1 text-center">
                                        <select
                                          aria-label={`STT hóa đơn cho dòng ${globalIdx + 1}`}
                                          value={currentGroup}
                                          onChange={(e) =>
                                            handleChangeRefGroup(globalIdx, Number(e.target.value))
                                          }
                                          className={`h-6.5 w-full min-w-[46px] rounded border px-1 text-center text-[11px] tabular-nums focus:border-[#0F8C7D] focus:outline-none ${
                                            isMerged
                                              ? 'border-[#0F8C7D] bg-[#EBF7F5] font-bold text-[#0C7568]'
                                              : 'border-[#DCE6EA] bg-white text-[#16232E]'
                                          }`}
                                        >
                                          {Array.from({ length: maxOption }, (_, i) => i + 1).map(
                                            (opt) => (
                                              <option key={opt} value={opt}>
                                                {opt > refGroupState.maxGroupNo
                                                  ? `${opt} (tách)`
                                                  : opt}
                                              </option>
                                            )
                                          )}
                                        </select>
                                      </td>
                                      <td className="px-2 py-1.5 text-center tabular-nums text-[#7D909E]">
                                        {globalIdx + 1}
                                      </td>
                                      <td className="px-2 py-1.5">
                                        <div>{refItem.name || '—'}</div>
                                        {refItem.itemNote?.trim() && (
                                          <div className="text-[11px] italic text-[#7D909E]">
                                            {refItem.itemNote.trim()}
                                          </div>
                                        )}
                                      </td>
                                      <td className="px-2 py-1.5 text-right tabular-nums">
                                        {formatVnd(refItem.quantity)}
                                      </td>
                                      <td className="px-2 py-1.5 text-center">
                                        {refItem.unit || '—'}
                                      </td>
                                      <td className="px-2 py-1.5 text-right tabular-nums">
                                        {formatVnd(refItem.unitPrice)}
                                      </td>
                                      <td className="px-2 py-1.5 text-right font-medium tabular-nums text-[#16232E]">
                                        {formatVnd(refLine.baseAmount)}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </Fragment>
                            );
                          });
                        })()
                      : referenceItems.map((refItem, idx) => {
                          const refLine = computeLineAmounts(refItem, draft.vatRate);
                          const currentGroup = refGroupState.groupNumbers[idx] ?? idx + 1;
                          const isMerged = (refGroupState.groupCounts.get(currentGroup) ?? 1) >= 2;
                          const maxOption = isMerged
                            ? refGroupState.maxGroupNo + 1
                            : refGroupState.maxGroupNo;
                          return (
                            <tr key={refItem.id || `ref-${idx}`}>
                              <td className="px-1.5 py-1 text-center">
                                <select
                                  aria-label={`STT hóa đơn cho dòng ${idx + 1}`}
                                  value={currentGroup}
                                  onChange={(e) =>
                                    handleChangeRefGroup(idx, Number(e.target.value))
                                  }
                                  className={`h-6.5 w-full min-w-[46px] rounded border px-1 text-center text-[11px] tabular-nums focus:border-[#0F8C7D] focus:outline-none ${
                                    isMerged
                                      ? 'border-[#0F8C7D] bg-[#EBF7F5] font-bold text-[#0C7568]'
                                      : 'border-[#DCE6EA] bg-white text-[#16232E]'
                                  }`}
                                >
                                  {Array.from({ length: maxOption }, (_, i) => i + 1).map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt > refGroupState.maxGroupNo ? `${opt} (tách)` : opt}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-2 py-1.5 text-center tabular-nums text-[#7D909E]">
                                {idx + 1}
                              </td>
                              <td className="px-2 py-1.5">
                                <div>{refItem.name || '—'}</div>
                                {refItem.itemNote?.trim() && (
                                  <div className="text-[11px] italic text-[#7D909E]">
                                    {refItem.itemNote.trim()}
                                  </div>
                                )}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums">
                                {formatVnd(refItem.quantity)}
                              </td>
                              <td className="px-2 py-1.5 text-center">{refItem.unit || '—'}</td>
                              <td className="px-2 py-1.5 text-right tabular-nums">
                                {formatVnd(refItem.unitPrice)}
                              </td>
                              <td className="px-2 py-1.5 text-right font-medium tabular-nums text-[#16232E]">
                                {formatVnd(refLine.baseAmount)}
                              </td>
                            </tr>
                          );
                        })}
                  </tbody>
                  <tfoot className="border-t border-[#DCE6EA] bg-[#F6FAFB]">
                    <tr>
                      <td colSpan={6} className="px-2 py-1.5 text-right text-[#556877]">
                        Cộng tiền hàng (chưa VAT):
                      </td>
                      <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-[#16232E] whitespace-nowrap">
                        {formatVnd(referenceTotals.subtotal)} đ
                      </td>
                    </tr>
                    {referenceTotals.vatRows.map((row) => (
                      <tr key={row.rate}>
                        <td colSpan={6} className="px-2 py-1 text-right text-[#556877]">
                          Thuế GTGT ({row.rate}%):
                        </td>
                        <td className="px-2 py-1 text-right font-medium tabular-nums text-[#16232E] whitespace-nowrap">
                          {row.hasExcluded ? (
                            <>
                              {formatVnd(row.vatAmount)} đ
                              {row.hasIncluded && (
                                <span className="ml-1 text-[10px] font-normal text-[#0F8C7D]">
                                  (có mục đã gồm)
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="font-medium text-[#0F8C7D]">Đã gồm</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t border-[#DCE6EA]">
                      <td colSpan={6} className="px-2 py-1.5 text-right font-bold text-[#16232E]">
                        Tổng thanh toán:
                      </td>
                      <td className="px-2 py-1.5 text-right font-bold tabular-nums text-[#0F8C7D] whitespace-nowrap">
                        {formatVnd(referenceTotals.grandTotal)} đ
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {/* Editable Items shown on Invoice PDF */}
          <section className="rounded-xl border border-[#DCE6EA] bg-white p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#16232E]">
                Nội dung xuất hóa đơn — Hiển thị trên PDF
              </h2>
              <button
                type="button"
                onClick={() =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    items: [...prev.items, createBlankItem(prev.vatRate)],
                  }))
                }
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0F8C7D] px-2.5 text-xs font-semibold text-white hover:bg-[#0C7568]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Thêm dòng</span>
              </button>
            </div>

            <div className="space-y-3">
              {draft.items.map((item, idx) => {
                const line = computeHdnLineAmounts(item, draft.vatRate);
                const displayStt =
                  typeof item.hdnGroupNo === 'number' &&
                  Number.isFinite(item.hdnGroupNo) &&
                  item.hdnGroupNo >= 1
                    ? Math.floor(item.hdnGroupNo)
                    : idx + 1;
                const mergedCount =
                  typeof item.hdnGroupNo === 'number'
                    ? (refGroupState.groupCounts.get(Math.floor(item.hdnGroupNo)) ?? 0)
                    : 0;
                const qtyDisplayValue =
                  item.quantityInput !== undefined && item.quantityInput !== ''
                    ? item.quantityInput
                    : item.quantity > 0
                      ? formatVnDecimal(item.quantity, 4)
                      : '';
                const isQtyFormula = Boolean(
                  item.quantityInput && hasFormulaSyntax(item.quantityInput)
                );
                const qtyEval = item.quantityInput ? evaluatePriceFormula(item.quantityInput) : null;
                const isPriceFormula = Boolean(
                  item.unitPriceInput && hasFormulaSyntax(item.unitPriceInput)
                );
                const priceEval = evaluatePriceFormula(item.unitPriceInput);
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

                return (
                  <div
                    key={item.id}
                    className={`rounded-lg border p-3 space-y-2 ${
                      mergedCount >= 2
                        ? 'border-[#0F8C7D]/45 bg-[#F4FBF9]'
                        : 'border-[#DCE6EA] bg-[#FAFDFE]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`mt-1.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-bold tabular-nums ${
                          mergedCount >= 2
                            ? 'bg-[#0F8C7D] text-white'
                            : 'bg-[#EFF5F7] text-[#556877]'
                        }`}
                      >
                        {displayStt}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) =>
                            updateItem(item.id, (prev) => ({ ...prev, name: e.target.value }))
                          }
                          placeholder="Tên hàng hóa, dịch vụ"
                          className="h-8.5 w-full rounded-md border border-[#DCE6EA] bg-white px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={item.hdnInputInvoice ?? ''}
                          onChange={(e) =>
                            updateItem(item.id, (prev) => ({
                              ...prev,
                              hdnInputInvoice: e.target.value,
                            }))
                          }
                          placeholder="Hóa đơn đầu vào"
                          className="h-8.5 w-full rounded-md border border-[#F2C7C1] bg-white px-2.5 text-sm font-bold text-[#CC0000] placeholder:font-normal placeholder:text-[#98A8B3] focus:border-[#CC0000] focus:outline-none"
                        />
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          aria-label="Di chuyển lên"
                          onClick={() => handleMoveItem(idx, -1)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded text-[#556877] hover:bg-[#EFF5F7] disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draft.items.length - 1}
                          aria-label="Di chuyển xuống"
                          onClick={() => handleMoveItem(idx, 1)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded text-[#556877] hover:bg-[#EFF5F7] disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="Xóa dòng"
                          onClick={() => handleRemoveItem(item.id)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded text-[#C93B2B] hover:bg-[#FDF2F0]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-[92px_96px_118px_108px_1fr]">
                      <div>
                        <label className="mb-0.5 block text-[11px] text-[#556877]">Số lượng</label>
                        <FormulaInput
                          value={qtyDisplayValue}
                          placeholder="0 hoặc =10*2"
                          allowFormula
                          onClear={() =>
                            updateItem(item.id, (prev) => applyHdnQuantityChange(prev, '', null))
                          }
                          onChangeValue={(nextValue) => {
                            const res = evaluatePriceFormula(nextValue);
                            updateItem(item.id, (prev) =>
                              applyHdnQuantityChange(prev, nextValue, res.value)
                            );
                          }}
                          className={`h-8 w-full rounded-md border bg-white px-2 text-right text-xs tabular-nums text-[#16232E] focus:outline-none ${
                            qtyEval?.error
                              ? 'border-[#C93B2B] bg-[#FDF2F0]'
                              : 'border-[#DCE6EA] focus:border-[#0F8C7D]'
                          }`}
                        />
                        {qtyEval?.error ? (
                          <p className="mt-0.5 text-[10px] text-[#C93B2B]">{qtyEval.error}</p>
                        ) : qtyEval && isQtyFormula && qtyEval.value !== null ? (
                          <p className="mt-0.5 text-right font-mono text-[10px] text-[#0F8C7D] tabular-nums">
                            = {formatVnDecimal(qtyEval.value, 4)}
                          </p>
                        ) : null}
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[11px] text-[#556877]">ĐVT</label>
                        <select
                          value={selectedUnitValue}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === CUSTOM_OPTION_VALUE) {
                              setCustomUnitModal({ itemId: item.id, name: '', error: '' });
                            } else {
                              if (val) {
                                recordRecentMaterialUnit(val);
                                onCatalogUpdated();
                              }
                              updateItem(item.id, (prev) => ({ ...prev, unit: val }));
                            }
                          }}
                          className="h-8 w-full rounded-md border border-[#DCE6EA] bg-white px-1.5 text-xs text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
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
                        <label className="mb-0.5 block text-[11px] text-[#556877]">Đơn giá</label>
                        <FormulaInput
                          value={
                            item.unitPriceInput !== undefined && item.unitPriceInput !== ''
                              ? item.unitPriceInput
                              : item.unitPrice > 0
                                ? formatVnDecimal(item.unitPrice, 4)
                                : ''
                          }
                          placeholder="0 hoặc =100000*1,1"
                          allowFormula
                          onClear={() =>
                            updateItem(item.id, (prev) => applyHdnUnitPriceChange(prev, '', null))
                          }
                          onChangeValue={(nextValue) => {
                            const res = evaluatePriceFormula(nextValue);
                            updateItem(item.id, (prev) =>
                              applyHdnUnitPriceChange(prev, nextValue, res.value)
                            );
                          }}
                          className={`h-8 w-full rounded-md border bg-white px-2 text-right text-xs tabular-nums text-[#16232E] focus:outline-none ${
                            priceEval.error
                              ? 'border-[#C93B2B] bg-[#FDF2F0]'
                              : 'border-[#DCE6EA] focus:border-[#0F8C7D]'
                          }`}
                        />
                        {priceEval.error ? (
                          <p className="mt-0.5 text-[10px] text-[#C93B2B]">{priceEval.error}</p>
                        ) : isPriceFormula && priceEval.value !== null ? (
                          <p className="mt-0.5 text-right font-mono text-[10px] text-[#0F8C7D] tabular-nums">
                            = {formatVnDecimal(priceEval.value, 4)}
                          </p>
                        ) : null}
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[11px] text-[#556877]">Thuế GTGT</label>
                        <select
                          value={getVatOptionValue(item, draft.vatRate)}
                          onChange={(e) => {
                            const [mode, rateStr] = e.target.value.split('-');
                            const vatRate = Number(rateStr) as 0 | 8 | 10;
                            const vatIncluded = mode === 'inc';
                            updateItem(item.id, (prev) => ({
                              ...prev,
                              vatRate,
                              vatIncluded,
                            }));
                          }}
                          className="h-8 w-full rounded-md border border-[#DCE6EA] bg-white px-1.5 text-xs text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                        >
                          <option value="exc-0">0%</option>
                          <option value="exc-8">8%</option>
                          <option value="exc-10">10%</option>
                          <option value="inc-0">Đã gồm 0%</option>
                          <option value="inc-8">Đã gồm 8%</option>
                          <option value="inc-10">Đã gồm 10%</option>
                        </select>
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <label className="mb-0.5 flex items-center justify-end gap-1 text-[11px] text-[#556877]">
                          {mergedCount >= 2 && (
                            <span className="font-semibold text-[#0C7568]">
                              (gộp {mergedCount})
                            </span>
                          )}
                          <span>Thành tiền</span>
                        </label>
                        <div className="flex h-8 items-center justify-end rounded-md bg-[#EFF5F7] px-2 text-xs font-semibold tabular-nums text-[#16232E]">
                          {formatVnd(line.baseAmount)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Đối chiếu công nợ & Chế độ hiển thị GỬI KHÁCH / GỬI KẾ TOÁN */}
          <section className="rounded-xl border border-[#DCE6EA] bg-white p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#16232E]">Đối chiếu công nợ</h2>
              <label
                className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors select-none ${
                  isAccountantMode
                    ? 'border-[#CC0000] bg-[#FDF2F0] text-[#CC0000]'
                    : 'border-[#0F8C7D]/45 bg-[#EBF7F5] text-[#0C7568]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isAccountantMode}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      pdfViewMode: e.target.checked ? 'accountant' : 'customer',
                    }))
                  }
                  className="h-3.5 w-3.5 accent-[#CC0000]"
                />
                <span>{isAccountantMode ? 'GỬI KẾ TOÁN' : 'GỬI KHÁCH'}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(
                [
                  { value: 'company_transfer', label: 'Chuyển khoản Công ty' },
                  { value: 'personal_transfer', label: 'Chuyển khoản Cá nhân' },
                  { value: 'cash', label: 'Tiền mặt' },
                  { value: 'debt', label: 'Công nợ' },
                ] as const
              ).map((opt) => {
                const checked = draft.paymentStatus === opt.value;
                return (
                  <label
                    key={opt.value}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      checked
                        ? 'border-[#CC0000] bg-[#FDF2F0] text-[#CC0000]'
                        : 'border-[#DCE6EA] bg-[#F6FAFB] text-[#334857] hover:bg-[#EFF5F7]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        onUpdateDraft((prev) => {
                          const nextStatus = checked ? null : opt.value;
                          let nextPaymentMethod = prev.paymentMethod;
                          if (nextStatus === 'cash' || nextStatus === 'personal_transfer') {
                            nextPaymentMethod = 'TM';
                          } else if (nextStatus === 'company_transfer' || nextStatus === 'debt') {
                            nextPaymentMethod = 'CK';
                          }
                          return {
                            ...prev,
                            paymentStatus: nextStatus,
                            paymentMethod: nextPaymentMethod,
                          };
                        })
                      }
                      className="h-4 w-4 accent-[#CC0000]"
                    />
                    <span>{opt.label}</span>
                  </label>
                );
              })}
            </div>

            {draft.paymentStatus === 'company_transfer' && (
              <div className="space-y-2.5">
                <div>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
                    <label className="text-xs font-medium text-[#556877]">
                      Nội dung chuyển khoản (ACB SMS)
                    </label>
                    <span className="text-[11px] text-[#8496A4]">
                      Nhiều đợt: xuống hàng dán thêm SMS mới (tự cộng tổng)
                    </span>
                  </div>
                  <textarea
                    rows={Math.max(3, Math.min(8, (draft.acbSmsRaw ?? '').split('\n').length + 1))}
                    value={draft.acbSmsRaw ?? ''}
                    onChange={(e) =>
                      onUpdateDraft((prev) => ({ ...prev, acbSmsRaw: e.target.value }))
                    }
                    placeholder={
                      'ACB: TK 188533919(VND) + 320,144,000 luc 08:05 09/10/2026. So du 2,175,355,772. GD: CTY TNHH SX & TM THEP TAY NAM-THANH TOAN TIEN HANG HD 3045\n(Xuống dòng để dán thêm đợt chuyển khoản tiếp theo nếu có)'
                    }
                    className="w-full rounded-lg border border-[#DCE6EA] px-2.5 py-2 text-xs text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                  />
                </div>

                {parsedAcbSmsList.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-[#DCE6EA]">
                    <table className="w-full border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-[#DCE6EA] bg-[#EFF5F7] text-[#556877]">
                          <th className="px-2 py-1.5 text-center font-semibold whitespace-nowrap">
                            Ngày chuyển khoản
                          </th>
                          <th className="px-2 py-1.5 text-center font-semibold whitespace-nowrap">
                            Số tài khoản
                          </th>
                          <th className="px-2 py-1.5 text-right font-semibold whitespace-nowrap">
                            Số tiền
                          </th>
                          <th className="px-2 py-1.5 text-left font-semibold whitespace-nowrap">
                            Công ty chuyển khoản
                          </th>
                          <th className="px-2 py-1.5 text-left font-semibold whitespace-nowrap">
                            Nội dung chuyển khoản
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFF5F7]">
                        {parsedAcbSmsList.map((row, idx) => (
                          <tr
                            key={`${row.transferDate}-${row.accountNumber}-${idx}`}
                            className="bg-white text-[#16232E]"
                          >
                            <td className="px-2 py-1.5 text-center whitespace-nowrap tabular-nums">
                              {row.transferDate || '—'}
                            </td>
                            <td className="px-2 py-1.5 text-center font-mono whitespace-nowrap">
                              {row.accountNumber || '—'}
                            </td>
                            <td className="px-2 py-1.5 text-right font-bold whitespace-nowrap tabular-nums text-[#0C7568]">
                              {row.amount !== null ? `${formatVnd(row.amount)} đ` : '—'}
                            </td>
                            <td className="px-2 py-1.5 text-left">
                              {row.senderCompany || '—'}
                            </td>
                            <td className="px-2 py-1.5 text-left">{row.content || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                      {parsedAcbSmsList.length > 1 && totalAcbTransferAmount !== null && (
                        <tfoot>
                          <tr className="border-t border-[#DCE6EA] bg-[#F6FAFB] font-bold text-[#16232E]">
                            <td colSpan={2} className="px-2 py-1.5 text-right whitespace-nowrap">
                              Tổng cộng ({parsedAcbSmsList.length} đợt):
                            </td>
                            <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums text-[#0C7568]">
                              {formatVnd(totalAcbTransferAmount)} đ
                            </td>
                            <td colSpan={2} className="px-2 py-1.5" />
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                )}

                {totalAcbTransferAmount !== null && (
                  <div>
                    {!allItemsComplete ? (
                      <p className="rounded-lg border border-[#E5C97B] bg-[#FFFBEB] px-3 py-2 text-xs font-medium text-[#7A5400]">
                        Chưa điền đủ Số lượng và Đơn giá cho tất cả hạng mục để đối chiếu tổng
                        thanh toán.
                      </p>
                    ) : isAcbAmountMatched ? (
                      <p className="inline-flex w-full items-center gap-1.5 rounded-lg border border-[#BFE5DC] bg-[#EBF7F5] px-3 py-2 text-xs font-bold text-[#0C7568]">
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          Đã khớp số tiền cần thanh toán
                          {parsedAcbSmsList.length > 1
                            ? ` (${parsedAcbSmsList.length} đợt)`
                            : ''}
                        </span>
                      </p>
                    ) : (
                      <p className="rounded-lg border border-[#F2C7C1] bg-[#FDF2F0] px-3 py-2 text-xs font-semibold text-[#C93B2B] tabular-nums">
                        Chưa khớp tổng thanh toán (lệch{' '}
                        {acbAmountDiff !== null && acbAmountDiff > 0 ? '+' : ''}
                        {acbAmountDiff !== null ? formatVnd(acbAmountDiff) : '0'} đ so với{' '}
                        {formatVnd(totals.grandTotal)} đ)
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-[#556877]">
                Ghi chú dành cho Kế toán
              </label>
              <textarea
                rows={2}
                value={draft.accountantNote ?? ''}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({ ...prev, accountantNote: e.target.value }))
                }
                placeholder="Nhập ghi chú gửi kế toán (áp dụng cho cả 4 trường hợp thanh toán)"
                className="w-full rounded-lg border border-[#DCE6EA] px-2.5 py-1.5 text-xs text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
              />
            </div>
          </section>
        </div>

        {/* Right: Sticky Live A4 Preview matching official Vietnamese VAT Invoice PDF */}
        <div
          ref={previewViewportRef}
          className="overflow-hidden rounded-xl border border-[#DCE6EA] bg-[#DCE4E8] p-2 sm:p-3 xl:sticky xl:top-[76px] xl:max-h-[calc(100vh-88px)] xl:overflow-y-auto"
        >
          <div
            style={{
              height: `${Math.ceil(sheetHeight * previewScale)}px`,
            }}
            className="relative mx-auto flex justify-center overflow-hidden"
          >
            <div
              style={{
                width: `${A4_PREVIEW_WIDTH_PX}px`,
                transform: `scale(${previewScale})`,
                transformOrigin: 'top center',
              }}
            >
              <HdnPreview
                printSheetRef={printSheetRef}
                draft={draft}
                seller={seller}
                totals={totals}
              />
            </div>
          </div>
        </div>
      </div>

      <HdnHistoryModal
        open={historyModalState.open}
        initialTab={historyModalState.tab}
        seller={seller}
        savedHdns={savedHdns}
        {...(savedBbgns ? { savedBbgns } : {})}
        {...(onHydrateSavedBbgn ? { onHydrateSavedBbgn } : {})}
        {...(onCreateFromBbgn ? { onCreateFromBbgn } : {})}
        {...(onCreateBbgnFromArchived ? { onCreateBbgnFromArchived } : {})}
        {...(onCreateBbgnFromHistoryGroup ? { onCreateBbgnFromHistoryGroup } : {})}
        {...(onOpenSavedBbgn ? { onOpenSavedBbgn } : {})}
        {...(onDeleteBbgnBatch ? { onDeleteBbgnBatch } : {})}
        {...(onToggleQuoteBbgnCompleted ? { onToggleQuoteBbgnCompleted } : {})}
        archivedQuotes={archivedQuotes}
        quotationHistory={quotationHistory}
        hasLinkedQuoteSheet={hasLinkedQuoteSheet}
        isSyncingQuotes={isSyncingQuotes}
        onRefreshQuotes={onRefreshQuotes}
        {...(onOpenSyncSettings ? { onOpenSyncSettings } : {})}
        onSaveCurrentHdn={onSaveCurrentHdn}
        isSavingHdn={isSavingHdn}
        onOpenSavedHdn={onOpenSavedHdn}
        onDeleteSavedHdn={onDeleteSavedHdn}
        {...(onToggleQuoteHdnCompleted ? { onToggleQuoteHdnCompleted } : {})}
        {...(onHydrateSavedHdn ? { onHydrateSavedHdn } : {})}
        onCreateFromArchivedQuote={onCreateFromArchivedQuote}
        onCreateFromHistoryGroup={onCreateFromHistoryGroup}
        {...(onAddArchivedQuoteToHdn ? { onAddArchivedQuoteToHdn } : {})}
        {...(onAddHistoryGroupToHdn ? { onAddHistoryGroupToHdn } : {})}
        linkedSourceQuoteKeys={linkedSourceQuoteKeys}
        linkedCustomerTaxCode={draft.customerTaxCode}
        {...(onOpenLinkedHdn ? { onOpenLinkedHdn } : {})}
        onEnsureArchivedLoaded={onEnsureArchivedLoaded}
        onClose={() => setHistoryModalState((prev) => ({ ...prev, open: false }))}
      />

      <ConfirmModal
        open={Boolean(queueWarnTarget)}
        wide
        busy={isSavingQueuedHdn}
        title={
          queueWarnTarget?.status === 'modified'
            ? 'HĐN đã chỉnh sửa nhưng chưa lưu'
            : 'HĐN mới chưa được lưu'
        }
        description={
          queueWarnTarget
            ? queueWarnTarget.status === 'modified'
              ? `HĐN "${
                  queueWarnTarget.entry.draft.invoiceNumber?.trim() ||
                  queueWarnTarget.entry.draft.sourceQuoteNumber?.trim() ||
                  queueWarnTarget.entry.draft.serial
                }" (${
                  queueWarnTarget.entry.draft.customerName || 'Chưa nhập tên đơn vị'
                }) đã lưu trước đó nhưng có nội dung mới chỉnh sửa. Bạn có muốn lưu lại trước khi xóa khỏi hàng chờ không?`
              : `HĐN "${
                  queueWarnTarget.entry.draft.invoiceNumber?.trim() ||
                  queueWarnTarget.entry.draft.sourceQuoteNumber?.trim() ||
                  queueWarnTarget.entry.draft.serial
                }" (${
                  queueWarnTarget.entry.draft.customerName || 'Chưa nhập tên đơn vị'
                }) là bản mới chưa từng lưu. Bạn có muốn lưu trước khi xóa khỏi hàng chờ không?`
            : ''
        }
        errorText={queueSaveError}
        confirmLabel="Lưu HĐN rồi xóa khỏi hàng chờ"
        secondaryActionLabel="Xóa không cần lưu"
        onCancel={() => {
          setQueueWarnTarget(null);
          setQueueSaveError(null);
        }}
        onSecondaryAction={() => {
          if (!queueWarnTarget) return;
          const targetId = queueWarnTarget.entry.id;
          setQueueWarnTarget(null);
          setQueueSaveError(null);
          onDeleteQueuedHdn(targetId);
        }}
        onConfirm={() => void handleSaveThenDeleteQueuedHdn()}
      />

      {showUpdateCustomerConfirm && existingCustomer && (
        <ConfirmModal
          open={showUpdateCustomerConfirm}
          title="Cập nhật thông tin khách hàng"
          description={`Xác nhận cập nhật dòng #${existingCustomer.rowNumber} (${existingCustomer.companyName})? Các mục thay đổi: ${changedCustomerFields.join(', ') || 'Không có'}.`}
          confirmLabel="Cập nhật"
          variant="primary"
          busy={isUpdatingCustomer}
          onCancel={() => setShowUpdateCustomerConfirm(false)}
          onConfirm={() => void handleConfirmUpdateExistingCustomer()}
        />
      )}

      <CustomCatalogModals
        customGradeModal={null}
        customShapeModal={null}
        customUnitModal={customUnitModal}
        materialUnits={materialUnits}
        onChangeGradeModal={() => {}}
        onSaveGradeModal={() => {}}
        onCloseGradeModal={() => {}}
        onChangeShapeModal={() => {}}
        onAddShapeFieldRow={() => {}}
        onSaveShapeModal={() => {}}
        onCloseShapeModal={() => {}}
        onChangeUnitModal={setCustomUnitModal}
        onSaveUnitModal={handleSaveCustomUnitModal}
        onCloseUnitModal={() => setCustomUnitModal(null)}
      />
    </div>
  );
}
