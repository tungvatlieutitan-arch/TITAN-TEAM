import type {
  ArchivedQuotation,
  BusinessRecord,
  QueuedQuotation,
  QuotationDefaults,
  QuotationHistoryRecord,
  SavedCustomer,
  SellerProfile,
} from '../types/business';
import {
  formatCustomerSlugForQuote,
  formatIsoToYyMmDd,
  isSameTaxCode,
} from '../utils/vietnameseMoney';
import { dedupeHdnDraftForStorage, hydrateHdnDraftFromStorage } from '../utils/hdnGrouping';
import { IDB_KEYS, idbDelete, idbGet, idbSet } from './titanIdb';

const CUSTOMERS_STORAGE_KEY = 'alu_saved_customers_v1';
const SELLER_STORAGE_KEY = 'alu_seller_profile_v3';

export const DEFAULT_USER_EMAIL = 'titanketoan@gmail.com';
export const DEFAULT_SELLER_LOGO = '/assets/aistudio/LOGO_TITAN_7e8f1592.png';

export const SAMPLE_TAX_CODES = [
  { code: '0100109106', label: 'Viettel' },
  { code: '0101243150', label: 'Tập đoàn FPT' },
  { code: '0300588569', label: 'Vinamilk' },
  { code: '0303217354', label: 'Thế Giới Di Động' },
];

export const DEFAULT_SELLER_PROFILE: SellerProfile = {
  companyName: 'Công ty TNHH Một Thành Viên Vật Liệu Titan',
  taxCode: '0312983281',
  address: '133/14/5 Bình Thành, Phường Bình Tân, Thành phố Hồ Chí Minh, Việt Nam',
  warehouseAddress: '',
  warehouseAddressColor: '#556877',
  salespersonName: '',
  phone: '',
  phoneColor: '#556877',
  email: 'titanketoan@gmail.com',
  website: '',
  bankName: '',
  bankNameColor: '#556877',
  bankAccount: '',
  bankAccountColor: '#16232E',
  bankOwner: 'Công ty TNHH Một Thành Viên Vật Liệu Titan',
  logoDataUrl: DEFAULT_SELLER_LOGO,
  stampDataUrl: '',
  showStamp: false,
  bbgnShowStamp: false,
  stampScale: 100,
  stampOffsetX: 18,
  stampOffsetY: 0,
  logoScale: 100,
  logoOffsetX: 0,
  logoOffsetY: 0,
  signerTitle: '',
  signerName: '',
  signerTopGap: 48,
};

export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

interface VietQrBusinessResponse {
  code?: string;
  desc?: string;
  data?: {
    id?: string;
    name?: string;
    internationalName?: string | null;
    shortName?: string | null;
    address?: string;
    status?: string;
  } | null;
}

export async function lookupBusinessByTaxCode(taxCode: string): Promise<{
  ok: boolean;
  record?: BusinessRecord;
  error?: string;
}> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);

  try {
    const response = await fetch(
      `https://api.vietqr.io/v2/business/${encodeURIComponent(taxCode)}`,
      { signal: controller.signal }
    );
    window.clearTimeout(timer);

    if (!response.ok) {
      return {
        ok: false,
        error: `Máy chủ VietQR phản hồi mã ${response.status}. Bạn có thể nhập thủ công bên dưới.`,
      };
    }

    const payload = (await response.json()) as VietQrBusinessResponse;
    if (payload.code !== '00' || !payload.data || !payload.data.name) {
      return {
        ok: false,
        error:
          payload.desc && payload.desc !== 'Success - Thành công'
            ? `Không tìm thấy doanh nghiệp với MST ${taxCode} (${payload.desc}).`
            : `Không tìm thấy thông tin tự động cho mã số thuế ${taxCode}. Bạn có thể nhập tay để lưu vào danh sách.`,
      };
    }

    return {
      ok: true,
      record: {
        taxCode: payload.data.id || taxCode,
        companyName: payload.data.name.trim(),
        ...(payload.data.internationalName
          ? { internationalName: payload.data.internationalName }
          : {}),
        ...(payload.data.shortName ? { shortName: payload.data.shortName } : {}),
        address: (payload.data.address || '').trim(),
        phone: '',
        email: '',
        status: payload.data.status || 'NNT đang hoạt động',
        source: 'VietQR',
      },
    };
  } catch (err) {
    window.clearTimeout(timer);
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        error: 'Kết nối VietQR quá thời gian phản hồi. Bạn có thể thử lại hoặc nhập thủ công.',
      };
    }
    return {
      ok: false,
      error: 'Không kết nối được nguồn tra cứu VietQR. Bạn có thể nhập thông tin thủ công bên dưới.',
    };
  }
}

export interface BusinessSearchMatch {
  id: string;
  taxCode: string;
  companyName: string;
  address?: string;
  fromSaved?: boolean;
  rowNumber?: number;
}

export async function searchBusinessesByName(query: string): Promise<{
  ok: boolean;
  items: BusinessSearchMatch[];
  error?: string;
}> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return {
      ok: false,
      items: [],
      error: 'Vui lòng nhập ít nhất 2 ký tự để tìm theo tên doanh nghiệp.',
    };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(`/api/search-business?q=${encodeURIComponent(trimmed)}`, {
      signal: controller.signal,
    });
    window.clearTimeout(timer);

    const payload = (await response.json()) as {
      ok?: boolean;
      items?: Array<{ id?: string; taxCode?: string; companyName?: string; address?: string }>;
      error?: string;
    };

    if (!response.ok || !payload.ok) {
      return {
        ok: false,
        items: [],
        error:
          payload.error ||
          'Không tìm kiếm được theo tên doanh nghiệp lúc này. Bạn có thể nhập MST trực tiếp hoặc thử lại.',
      };
    }

    const items: BusinessSearchMatch[] = (payload.items ?? [])
      .filter((it) => Boolean(it.taxCode && it.companyName))
      .map((it) => ({
        id: it.id || it.taxCode || '',
        taxCode: (it.taxCode ?? '').trim(),
        companyName: (it.companyName ?? '').trim(),
        ...(it.address?.trim() ? { address: it.address.trim() } : {}),
      }));

    return { ok: true, items };
  } catch (err) {
    window.clearTimeout(timer);
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        items: [],
        error: 'Kết nối tra cứu theo tên quá thời gian phản hồi. Vui lòng thử lại.',
      };
    }
    return {
      ok: false,
      items: [],
      error: 'Không kết nối được dịch vụ tìm kiếm doanh nghiệp theo tên.',
    };
  }
}

export function loadSavedCustomers(): SavedCustomer[] {
  try {
    const raw = window.localStorage.getItem(CUSTOMERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as SavedCustomer[]) : [];
  } catch {
    return [];
  }
}

export function clearCustomersFromLocalStorage(): void {
  try {
    window.localStorage.removeItem(CUSTOMERS_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export function saveCustomersToStorage(
  customers: SavedCustomer[],
  options?: { skipLocalStorage?: boolean }
): boolean {
  void idbSet(IDB_KEYS.customersCache, customers);
  if (options?.skipLocalStorage) {
    clearCustomersFromLocalStorage();
    return true;
  }
  try {
    window.localStorage.setItem(CUSTOMERS_STORAGE_KEY, JSON.stringify(customers));
    return true;
  } catch {
    return false;
  }
}

export async function loadCustomersFromIdb(): Promise<SavedCustomer[] | null> {
  const cached = await idbGet<SavedCustomer[]>(IDB_KEYS.customersCache);
  return Array.isArray(cached) ? cached : null;
}

export function loadSellerProfile(): SellerProfile {
  try {
    const raw = window.localStorage.getItem(SELLER_STORAGE_KEY);
    if (!raw) return DEFAULT_SELLER_PROFILE;
    const parsed = JSON.parse(raw) as Partial<SellerProfile>;
    return { ...DEFAULT_SELLER_PROFILE, ...parsed };
  } catch {
    return DEFAULT_SELLER_PROFILE;
  }
}

export const STORAGE_QUOTA_EVENT = 'titan:storage-quota';

export interface StorageQuotaWarningDetail {
  kind: 'pruned' | 'failed';
  message: string;
}

function emitStorageQuotaEvent(detail: StorageQuotaWarningDetail): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent<StorageQuotaWarningDetail>(STORAGE_QUOTA_EVENT, { detail }));
  } catch {
    // Ignore event dispatch errors
  }
}

function tryPruneStorageArrayKey(key: string, maxCount: number): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length <= maxCount) return false;
    window.localStorage.setItem(key, JSON.stringify(parsed.slice(0, maxCount)));
    return true;
  } catch {
    return false;
  }
}

const QUOTA_FALLBACK_LIMITS = [30, 15, 5] as const;
const QUEUE_WARN_SIZE_CHARS = 1_800_000;
const warnedLargeQueueKeys = new Set<string>();

function saveQueueWithQuotaGuard(key: string, items: unknown[], label: string): boolean {
  let serialized = '';
  try {
    serialized = JSON.stringify(items);
  } catch {
    emitStorageQuotaEvent({
      kind: 'failed',
      message: `Không thể đóng gói hàng chờ ${label} để lưu trên trình duyệt.`,
    });
    return false;
  }

  try {
    window.localStorage.setItem(key, serialized);
    if (serialized.length >= QUEUE_WARN_SIZE_CHARS && !warnedLargeQueueKeys.has(key)) {
      warnedLargeQueueKeys.add(key);
      emitStorageQuotaEvent({
        kind: 'pruned',
        message: `Hàng chờ ${label} đang chiếm khá nhiều dung lượng trình duyệt (~${(serialized.length / 1_000_000).toFixed(1)} MB). Vui lòng lưu lên Google Sheet và bớt các bản chờ cũ để tránh đầy bộ nhớ.`,
      });
    } else if (serialized.length < QUEUE_WARN_SIZE_CHARS * 0.8) {
      warnedLargeQueueKeys.delete(key);
    }
    return true;
  } catch {
    // Only prune cached histories — NEVER delete queued drafts!
    for (const limit of QUOTA_FALLBACK_LIMITS) {
      const prunedQuotes = tryPruneStorageArrayKey(ARCHIVED_QUOTES_KEY, limit);
      const prunedBbgns = tryPruneStorageArrayKey(BBGN_HISTORY_STORAGE_KEY, limit);
      const prunedHdns = tryPruneStorageArrayKey(HDN_HISTORY_STORAGE_KEY, limit);
      if (prunedQuotes || prunedBbgns || prunedHdns) {
        try {
          window.localStorage.setItem(key, serialized);
          emitStorageQuotaEvent({
            kind: 'pruned',
            message: `Bộ nhớ trình duyệt gần đầy, hệ thống đã tự thu gọn bộ nhớ đệm lịch sử để giữ an toàn cho hàng chờ ${label}. Dữ liệu gốc trên Google Sheets vẫn nguyên vẹn.`,
          });
          return true;
        } catch {
          // Continue pruning cache keys
        }
      }
    }
    emitStorageQuotaEvent({
      kind: 'failed',
      message: `Bộ nhớ trình duyệt đã đầy (~5 MB), không thể lưu hàng chờ ${label} mới nhất trên máy này. Vui lòng lưu ngay các bản quan trọng lên Google Sheet hoặc xóa bớt bản chờ cũ.`,
    });
    return false;
  }
}

export interface SellerImagesCache {
  logoDataUrl?: string;
  stampDataUrl?: string;
}

export async function loadSellerImagesFromIdb(): Promise<SellerImagesCache | null> {
  const cached = await idbGet<SellerImagesCache>(IDB_KEYS.sellerImages);
  return cached && typeof cached === 'object' ? cached : null;
}

function shouldStoreImageInIdb(value?: string): boolean {
  return Boolean(value && value.startsWith('data:') && value.length > 2000);
}

export function saveSellerProfile(profile: SellerProfile): boolean {
  const canUseIdb = typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
  const hasLargeLogo = shouldStoreImageInIdb(profile.logoDataUrl);
  const hasLargeStamp = shouldStoreImageInIdb(profile.stampDataUrl);

  let localProfile: SellerProfile = profile;
  if (canUseIdb && (hasLargeLogo || hasLargeStamp)) {
    void idbSet<SellerImagesCache>(IDB_KEYS.sellerImages, {
      ...(hasLargeLogo ? { logoDataUrl: profile.logoDataUrl } : {}),
      ...(hasLargeStamp ? { stampDataUrl: profile.stampDataUrl } : {}),
    });
    localProfile = {
      ...profile,
      ...(hasLargeLogo ? { logoDataUrl: '' } : {}),
      ...(hasLargeStamp ? { stampDataUrl: '' } : {}),
    };
  } else if (canUseIdb) {
    void idbDelete(IDB_KEYS.sellerImages);
  }

  const serialized = JSON.stringify(localProfile);
  try {
    window.localStorage.setItem(SELLER_STORAGE_KEY, serialized);
    return true;
  } catch {
    for (const limit of QUOTA_FALLBACK_LIMITS) {
      const prunedQuotes = tryPruneStorageArrayKey(ARCHIVED_QUOTES_KEY, limit);
      const prunedBbgns = tryPruneStorageArrayKey(BBGN_HISTORY_STORAGE_KEY, limit);
      if (prunedQuotes || prunedBbgns) {
        try {
          window.localStorage.setItem(SELLER_STORAGE_KEY, serialized);
          emitStorageQuotaEvent({
            kind: 'pruned',
            message: `Bộ nhớ trình duyệt gần đầy nên hệ thống đã tự giảm bộ nhớ đệm lịch sử xuống ${limit} bản gần nhất để lưu an toàn cấu hình/logo/mộc. Dữ liệu gốc trên Google Sheets vẫn an toàn.`,
          });
          return true;
        } catch {
          // Continue trying smaller cache limit
        }
      }
    }
    emitStorageQuotaEvent({
      kind: 'failed',
      message:
        'Bộ nhớ trình duyệt đã đầy (~5 MB), không thể lưu cấu hình/ảnh logo hoặc mộc. Hãy giảm kích thước ảnh hoặc xóa bớt bộ nhớ đệm. Dữ liệu gốc trên Google Sheets vẫn an toàn.',
    });
    return false;
  }
}

const QUOTE_DAILY_SEQ_KEY = 'alu_quote_daily_seq_v1';
const COMPANY_SEQ_KEY_PATTERN = /^\d{6}\|[A-Z0-9]+$/;
const DAILY_SEQ_RETENTION_DAYS = 90;

function getDailySeqCutoffYyMmDd(): string {
  const d = new Date();
  d.setDate(d.getDate() - DAILY_SEQ_RETENTION_DAYS);
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

export function isValidCompanyDailySeqKey(key: string): boolean {
  return COMPANY_SEQ_KEY_PATTERN.test(key);
}

export function buildDailyCompanySeqKey(yymmdd: string, customerName: string): string {
  return `${yymmdd}|${formatCustomerSlugForQuote(customerName)}`;
}

export function extractSequenceFromQuoteCode(
  quoteNumber: string,
  expectedYyMmDd?: string
): number | null {
  const cleaned = quoteNumber.trim().toUpperCase();
  if (!cleaned) return null;
  if (expectedYyMmDd) {
    const datedMatch = new RegExp(`-${expectedYyMmDd}-(\\d+)$`).exec(cleaned);
    if (datedMatch?.[1]) {
      const n = Number.parseInt(datedMatch[1], 10);
      if (Number.isFinite(n) && n > 0 && n <= 9999) return n;
    }
    return null;
  }
  const trailingMatch = /-(\d+)$/.exec(cleaned);
  if (trailingMatch?.[1]) {
    const n = Number.parseInt(trailingMatch[1], 10);
    if (Number.isFinite(n) && n > 0 && n <= 9999) return n;
  }
  return null;
}

function parseDateToYyMmDd(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch?.[1] && isoMatch[2] && isoMatch[3]) {
    return `${isoMatch[1].slice(2)}${isoMatch[2]}${isoMatch[3]}`;
  }
  const viMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (viMatch?.[1] && viMatch[2] && viMatch[3]) {
    return `${viMatch[3].slice(2)}${viMatch[2].padStart(2, '0')}${viMatch[1].padStart(2, '0')}`;
  }
  return null;
}

function isSameCompanyEntry(
  targetSlug: string,
  targetTaxCode: string,
  entryName: string,
  entryTaxCode: string
): boolean {
  if (targetTaxCode && entryTaxCode && isSameTaxCode(targetTaxCode, entryTaxCode)) {
    return true;
  }
  const entrySlug = formatCustomerSlugForQuote(entryName);
  return targetSlug !== 'KHACHHANG' && entrySlug === targetSlug;
}

export function readDailySeqMap(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(QUOTE_DAILY_SEQ_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const cutoff = getDailySeqCutoffYyMmDd();
    const out: Record<string, number> = {};
    let droppedAny = false;
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      // Only keep per-company keys (YYMMDD|COMPANYSLUG) within the retention window
      if (
        isValidCompanyDailySeqKey(k) &&
        k.slice(0, 6) >= cutoff &&
        typeof v === 'number' &&
        Number.isFinite(v) &&
        v > 0
      ) {
        out[k] = Math.floor(v);
      } else {
        droppedAny = true;
      }
    }
    if (droppedAny) {
      try {
        window.localStorage.setItem(QUOTE_DAILY_SEQ_KEY, JSON.stringify(out));
      } catch {
        // Ignore storage quota errors during cleanup
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function mergeDailyQuoteSeqMap(remote: Record<string, number>): Record<string, number> {
  const local = readDailySeqMap();
  const cutoff = getDailySeqCutoffYyMmDd();
  const merged: Record<string, number> = { ...local };
  for (const [k, v] of Object.entries(remote)) {
    if (
      !isValidCompanyDailySeqKey(k) ||
      k.slice(0, 6) < cutoff ||
      typeof v !== 'number' ||
      !Number.isFinite(v) ||
      v <= 0
    ) {
      continue;
    }
    const prev = merged[k] ?? 0;
    merged[k] = Math.max(prev, Math.floor(v));
  }
  try {
    window.localStorage.setItem(QUOTE_DAILY_SEQ_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
  return merged;
}

export function getDailyCompanyQuoteSequence(
  isoDate: string,
  customerName: string,
  customerTaxCode = '',
  history: QuotationHistoryRecord[] = [],
  queue: QueuedQuotation[] = [],
  archivedQuotes: ArchivedQuotation[] = []
): number {
  const trimmedName = customerName.trim();
  const trimmedTax = customerTaxCode.trim();
  if (!trimmedName && !trimmedTax) return 1;

  const yymmdd = formatIsoToYyMmDd(isoDate);
  const slug = formatCustomerSlugForQuote(trimmedName);
  const map = readDailySeqMap();
  const storedNext = slug !== 'KHACHHANG' ? (map[`${yymmdd}|${slug}`] ?? 1) : 1;

  let maxUsed = 0;

  for (const rec of history) {
    if (!isSameCompanyEntry(slug, trimmedTax, rec.customerName, rec.customerTaxCode)) continue;
    const recYyMmDd = parseDateToYyMmDd(rec.quoteDate);
    if (recYyMmDd && recYyMmDd !== yymmdd) continue;
    const seq =
      extractSequenceFromQuoteCode(rec.quoteNumber, yymmdd) ??
      (recYyMmDd === yymmdd ? extractSequenceFromQuoteCode(rec.quoteNumber) : null);
    if (seq !== null && seq > maxUsed) {
      maxUsed = seq;
    }
  }

  for (const arch of archivedQuotes) {
    if (!isSameCompanyEntry(slug, trimmedTax, arch.customerName, arch.customerTaxCode)) continue;
    const archYyMmDd = parseDateToYyMmDd(arch.quoteDate);
    if (archYyMmDd && archYyMmDd !== yymmdd) continue;
    const seq =
      extractSequenceFromQuoteCode(arch.quoteNumber, yymmdd) ??
      (archYyMmDd === yymmdd ? extractSequenceFromQuoteCode(arch.quoteNumber) : null);
    if (seq !== null && seq > maxUsed) {
      maxUsed = seq;
    }
  }

  for (const entry of queue) {
    const qDraft = entry.draft;
    if (!isSameCompanyEntry(slug, trimmedTax, qDraft.customerName, qDraft.customerTaxCode)) {
      continue;
    }
    const qYyMmDd = parseDateToYyMmDd(qDraft.quoteDate);
    if (qYyMmDd && qYyMmDd !== yymmdd) continue;
    const seq =
      extractSequenceFromQuoteCode(qDraft.quoteNumber, yymmdd) ??
      (qYyMmDd === yymmdd ? extractSequenceFromQuoteCode(qDraft.quoteNumber) : null);
    if (seq !== null && seq > maxUsed) {
      maxUsed = seq;
    }
  }

  return Math.max(storedNext, maxUsed + 1, 1);
}

export function setCompanyQuoteNextSequence(
  isoDate: string,
  customerName: string,
  nextSeq: number
): number {
  const slug = formatCustomerSlugForQuote(customerName);
  if (slug === 'KHACHHANG') return 1;
  const yymmdd = formatIsoToYyMmDd(isoDate);
  const key = `${yymmdd}|${slug}`;
  const map = readDailySeqMap();
  const safeNext = Math.max(1, Math.floor(nextSeq));
  const mergedVal = Math.max(map[key] ?? 1, safeNext);
  try {
    window.localStorage.setItem(QUOTE_DAILY_SEQ_KEY, JSON.stringify({ ...map, [key]: mergedVal }));
  } catch {
    // Ignore storage quota errors
  }
  return mergedVal;
}

export function recordUsedCompanyQuoteSequence(
  isoDate: string,
  customerName: string,
  usedSeq: number
): number {
  const safeUsed = Math.max(1, Math.floor(usedSeq));
  return setCompanyQuoteNextSequence(isoDate, customerName, safeUsed + 1);
}

const GOOGLE_SHEET_URL_KEY = 'alu_google_sheet_url_v1';

export function loadGoogleSheetUrl(): string {
  try {
    return window.localStorage.getItem(GOOGLE_SHEET_URL_KEY) || '';
  } catch {
    return '';
  }
}

export function saveGoogleSheetUrl(url: string): boolean {
  try {
    if (!url.trim()) {
      window.localStorage.removeItem(GOOGLE_SHEET_URL_KEY);
    } else {
      window.localStorage.setItem(GOOGLE_SHEET_URL_KEY, url.trim());
    }
    return true;
  } catch {
    return false;
  }
}

const GOOGLE_SHEET_TAB_KEY = 'alu_google_sheet_tab_v1';

export function loadGoogleSheetTab(): string {
  try {
    return window.localStorage.getItem(GOOGLE_SHEET_TAB_KEY) || '';
  } catch {
    return '';
  }
}

export function saveGoogleSheetTab(tabTitle: string): boolean {
  try {
    if (!tabTitle.trim()) {
      window.localStorage.removeItem(GOOGLE_SHEET_TAB_KEY);
    } else {
      window.localStorage.setItem(GOOGLE_SHEET_TAB_KEY, tabTitle.trim());
    }
    return true;
  } catch {
    return false;
  }
}

const QUOTATION_SHEET_URL_KEY = 'alu_quotation_sheet_url_v1';

export function loadQuotationSheetUrl(): string {
  try {
    return window.localStorage.getItem(QUOTATION_SHEET_URL_KEY) || '';
  } catch {
    return '';
  }
}

export function saveQuotationSheetUrl(url: string): boolean {
  try {
    if (!url.trim()) {
      window.localStorage.removeItem(QUOTATION_SHEET_URL_KEY);
    } else {
      window.localStorage.setItem(QUOTATION_SHEET_URL_KEY, url.trim());
    }
    return true;
  } catch {
    return false;
  }
}

const QUOTATION_LOOKUP_SHEET_URL_KEY = 'alu_quotation_lookup_sheet_url_v1';

export function loadQuotationLookupSheetUrl(): string {
  try {
    return window.localStorage.getItem(QUOTATION_LOOKUP_SHEET_URL_KEY) || '';
  } catch {
    return '';
  }
}

export function saveQuotationLookupSheetUrl(url: string): boolean {
  try {
    if (!url.trim()) {
      window.localStorage.removeItem(QUOTATION_LOOKUP_SHEET_URL_KEY);
    } else {
      window.localStorage.setItem(QUOTATION_LOOKUP_SHEET_URL_KEY, url.trim());
    }
    return true;
  } catch {
    return false;
  }
}

const QUOTATION_SHEET_TAB_KEY = 'alu_quotation_sheet_tab_v1';

export function loadQuotationSheetTab(): string {
  try {
    return window.localStorage.getItem(QUOTATION_SHEET_TAB_KEY) || '';
  } catch {
    return '';
  }
}

export function saveQuotationSheetTab(tabTitle: string): boolean {
  try {
    if (!tabTitle.trim()) {
      window.localStorage.removeItem(QUOTATION_SHEET_TAB_KEY);
    } else {
      window.localStorage.setItem(QUOTATION_SHEET_TAB_KEY, tabTitle.trim());
    }
    return true;
  } catch {
    return false;
  }
}

const QUOTATION_HISTORY_KEY = 'alu_quotation_history_v1';

export function clearLegacyQuotationHistoryStorage(): void {
  try {
    window.localStorage.removeItem(QUOTATION_HISTORY_KEY);
  } catch {
    // Ignore storage access errors
  }
}

const QUOTATION_QUEUE_KEY = 'alu_quotation_queue_v1';

export function loadQuotationQueueFromStorage(): import('../types/business').QueuedQuotation[] {
  try {
    const raw = window.localStorage.getItem(QUOTATION_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? (parsed as import('../types/business').QueuedQuotation[])
      : [];
  } catch {
    return [];
  }
}

export function saveQuotationQueueToStorage(
  items: import('../types/business').QueuedQuotation[]
): boolean {
  void idbSet(IDB_KEYS.quotationQueue, items);
  return saveQueueWithQuotaGuard(QUOTATION_QUEUE_KEY, items, 'Báo giá');
}

const ACTIVE_QUOTE_DRAFT_KEY = 'alu_active_quote_draft_v1';

export function loadActiveQuoteDraft(): import('../types/business').QuotationDraft | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_QUOTE_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (!Array.isArray(obj['items']) || obj['items'].length === 0) return null;
    return parsed as import('../types/business').QuotationDraft;
  } catch {
    return null;
  }
}

export function saveActiveQuoteDraft(draft: import('../types/business').QuotationDraft): boolean {
  try {
    window.localStorage.setItem(ACTIVE_QUOTE_DRAFT_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearActiveQuoteDraft(): void {
  try {
    window.localStorage.removeItem(ACTIVE_QUOTE_DRAFT_KEY);
  } catch {
    // Ignore storage errors
  }
}

const HISTORY_STORE_SHEET_URL_KEY = 'alu_history_store_sheet_url_v1';

export function loadHistoryStoreSheetUrl(): string {
  try {
    return window.localStorage.getItem(HISTORY_STORE_SHEET_URL_KEY) || '';
  } catch {
    return '';
  }
}

export function saveHistoryStoreSheetUrl(url: string): boolean {
  try {
    if (!url.trim()) {
      window.localStorage.removeItem(HISTORY_STORE_SHEET_URL_KEY);
    } else {
      window.localStorage.setItem(HISTORY_STORE_SHEET_URL_KEY, url.trim());
    }
    return true;
  } catch {
    return false;
  }
}

const HISTORY_LOOKUP_SHEET_URL_KEY = 'alu_history_lookup_sheet_url_v1';

export function loadHistoryLookupSheetUrl(): string {
  try {
    return window.localStorage.getItem(HISTORY_LOOKUP_SHEET_URL_KEY) || '';
  } catch {
    return '';
  }
}

export function saveHistoryLookupSheetUrl(url: string): boolean {
  try {
    if (!url.trim()) {
      window.localStorage.removeItem(HISTORY_LOOKUP_SHEET_URL_KEY);
    } else {
      window.localStorage.setItem(HISTORY_LOOKUP_SHEET_URL_KEY, url.trim());
    }
    return true;
  } catch {
    return false;
  }
}

const UNIFIED_DATA_SHEET_URL_KEY = 'alu_unified_data_sheet_url_v1';
const QUOTATION_LOOKUP_TAB_KEY = 'alu_quotation_lookup_tab_v1';
const HISTORY_STORE_TAB_KEY = 'alu_history_store_tab_v1';
const HISTORY_LOOKUP_TAB_KEY = 'alu_history_lookup_tab_v1';

export function loadUnifiedDataSheetUrl(): string {
  try {
    const saved = window.localStorage.getItem(UNIFIED_DATA_SHEET_URL_KEY);
    if (saved && saved.trim()) return saved.trim();
    return loadQuotationSheetUrl() || loadHistoryStoreSheetUrl() || '';
  } catch {
    return '';
  }
}

export function saveUnifiedDataSheetUrl(url: string): boolean {
  try {
    if (!url.trim()) {
      window.localStorage.removeItem(UNIFIED_DATA_SHEET_URL_KEY);
    } else {
      window.localStorage.setItem(UNIFIED_DATA_SHEET_URL_KEY, url.trim());
    }
    return true;
  } catch {
    return false;
  }
}

export function loadQuotationLookupTab(): string {
  try {
    return window.localStorage.getItem(QUOTATION_LOOKUP_TAB_KEY) || '';
  } catch {
    return '';
  }
}

export function saveQuotationLookupTab(tabTitle: string): boolean {
  try {
    if (!tabTitle.trim()) {
      window.localStorage.removeItem(QUOTATION_LOOKUP_TAB_KEY);
    } else {
      window.localStorage.setItem(QUOTATION_LOOKUP_TAB_KEY, tabTitle.trim());
    }
    return true;
  } catch {
    return false;
  }
}

export function loadHistoryStoreTab(): string {
  try {
    const saved = window.localStorage.getItem(HISTORY_STORE_TAB_KEY);
    return saved && saved.trim() ? saved.trim() : '_TitanQuoteStore';
  } catch {
    return '_TitanQuoteStore';
  }
}

export function saveHistoryStoreTab(tabTitle: string): boolean {
  try {
    if (!tabTitle.trim()) {
      window.localStorage.removeItem(HISTORY_STORE_TAB_KEY);
    } else {
      window.localStorage.setItem(HISTORY_STORE_TAB_KEY, tabTitle.trim());
    }
    return true;
  } catch {
    return false;
  }
}

export function loadHistoryLookupTab(): string {
  try {
    return window.localStorage.getItem(HISTORY_LOOKUP_TAB_KEY) || '';
  } catch {
    return '';
  }
}

export function saveHistoryLookupTab(tabTitle: string): boolean {
  try {
    if (!tabTitle.trim()) {
      window.localStorage.removeItem(HISTORY_LOOKUP_TAB_KEY);
    } else {
      window.localStorage.setItem(HISTORY_LOOKUP_TAB_KEY, tabTitle.trim());
    }
    return true;
  } catch {
    return false;
  }
}

const ARCHIVED_QUOTES_KEY = 'alu_archived_quotes_v1';

export const MAX_LOCAL_ARCHIVED_QUOTES = 100;
export const MAX_CACHED_ARCHIVED_QUOTES_WITH_SHEET = 100;

export function loadArchivedQuotesFromStorage(): ArchivedQuotation[] {
  try {
    const raw = window.localStorage.getItem(ARCHIVED_QUOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return (parsed as ArchivedQuotation[]).slice(0, MAX_LOCAL_ARCHIVED_QUOTES);
  } catch {
    return [];
  }
}

export function saveArchivedQuotesToStorage(
  quotes: ArchivedQuotation[],
  maxCount: number = MAX_LOCAL_ARCHIVED_QUOTES
): boolean {
  const fullQuotes = quotes.filter((q) => Boolean(q.draft));
  const sorted = [...fullQuotes].sort((a, b) => {
    const cmpDate = (b.quoteDate || '').localeCompare(a.quoteDate || '');
    if (cmpDate !== 0) return cmpDate;
    return (b.updatedAt || '').localeCompare(a.updatedAt || '');
  });
  void idbSet(IDB_KEYS.archivedQuotes, sorted.slice(0, Math.max(maxCount, 100)));

  const attemptLimits = [
    maxCount,
    ...QUOTA_FALLBACK_LIMITS.filter((limit) => limit < maxCount),
  ];

  for (let i = 0; i < attemptLimits.length; i++) {
    const limit = attemptLimits[i]!;
    try {
      window.localStorage.setItem(
        ARCHIVED_QUOTES_KEY,
        JSON.stringify(sorted.slice(0, limit))
      );
      if (i > 0) {
        emitStorageQuotaEvent({
          kind: 'pruned',
          message: `Bộ nhớ trình duyệt gần đầy, hệ thống đã tự giảm bộ nhớ đệm Báo giá xuống ${limit} bản gần nhất. Dữ liệu gốc trên Google Sheets vẫn an toàn.`,
        });
      }
      return true;
    } catch {
      // Try smaller cache limit
    }
  }

  emitStorageQuotaEvent({
    kind: 'failed',
    message:
      'Bộ nhớ trình duyệt đã đầy (~5 MB), không thể lưu thêm bộ nhớ đệm Báo giá trên máy này. Hãy nén nhỏ ảnh logo/mộc nếu cần; dữ liệu gốc trên Google Sheets vẫn an toàn.',
  });
  return false;
}

const SYSTEM_CONFIG_SHEET_URL_KEY = 'alu_system_config_sheet_url_v1';

export function loadSystemConfigSheetUrl(): string {
  try {
    return window.localStorage.getItem(SYSTEM_CONFIG_SHEET_URL_KEY) || '';
  } catch {
    return '';
  }
}

export function saveSystemConfigSheetUrl(url: string): boolean {
  try {
    if (!url.trim()) {
      window.localStorage.removeItem(SYSTEM_CONFIG_SHEET_URL_KEY);
    } else {
      window.localStorage.setItem(SYSTEM_CONFIG_SHEET_URL_KEY, url.trim());
    }
    return true;
  } catch {
    return false;
  }
}

const PDF_EXPORT_PREFS_KEY = 'alu_pdf_export_prefs_v1';

export interface PdfExportPrefs {
  fitToPages: boolean;
  targetPages: string;
}

export const DEFAULT_PDF_EXPORT_PREFS: PdfExportPrefs = {
  fitToPages: true,
  targetPages: '1',
};

export function loadPdfExportPrefs(): PdfExportPrefs {
  try {
    const raw = window.localStorage.getItem(PDF_EXPORT_PREFS_KEY);
    if (!raw) return DEFAULT_PDF_EXPORT_PREFS;
    const parsed = JSON.parse(raw) as Partial<PdfExportPrefs>;
    const fitToPages =
      typeof parsed.fitToPages === 'boolean'
        ? parsed.fitToPages
        : DEFAULT_PDF_EXPORT_PREFS.fitToPages;
    const targetPages =
      typeof parsed.targetPages === 'string' && parsed.targetPages.trim()
        ? parsed.targetPages.trim()
        : DEFAULT_PDF_EXPORT_PREFS.targetPages;
    return { fitToPages, targetPages };
  } catch {
    return DEFAULT_PDF_EXPORT_PREFS;
  }
}

export function savePdfExportPrefs(prefs: PdfExportPrefs): boolean {
  try {
    window.localStorage.setItem(PDF_EXPORT_PREFS_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

const QUOTATION_DEFAULTS_STORAGE_KEY = 'alu_quotation_defaults_v1';

export const DEFAULT_QUOTATION_DEFAULTS: QuotationDefaults = {
  documentTitle: 'BẢNG BÁO GIÁ KIÊM XÁC NHẬN ĐẶT HÀNG',
  deliveryTime: '1-3 ngày làm việc',
  deliveryLocation: 'Kho bên bán',
  origin: 'Châu Á',
  paymentMethod: 'Chuyển khoản',
  paymentTerm: 'Thanh toán 100% trước khi giao hàng',
  highlightNotes: '+ Xuất VAT không ghi quy cách',
  notes:
    '+ Quy cách, chất lượng sản phẩm theo tiêu chuẩn ASTM/Tiêu chuẩn nhà máy\n+ Hàng mới 100%',
};

export function loadQuotationDefaults(): QuotationDefaults {
  try {
    const raw = window.localStorage.getItem(QUOTATION_DEFAULTS_STORAGE_KEY);
    if (!raw) return DEFAULT_QUOTATION_DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<QuotationDefaults>;
    return {
      documentTitle:
        typeof parsed.documentTitle === 'string' && parsed.documentTitle.trim()
          ? parsed.documentTitle
          : DEFAULT_QUOTATION_DEFAULTS.documentTitle,
      deliveryTime:
        typeof parsed.deliveryTime === 'string'
          ? parsed.deliveryTime
          : DEFAULT_QUOTATION_DEFAULTS.deliveryTime,
      deliveryLocation:
        typeof parsed.deliveryLocation === 'string'
          ? parsed.deliveryLocation
          : DEFAULT_QUOTATION_DEFAULTS.deliveryLocation,
      origin:
        typeof parsed.origin === 'string' ? parsed.origin : DEFAULT_QUOTATION_DEFAULTS.origin,
      paymentMethod:
        typeof parsed.paymentMethod === 'string'
          ? parsed.paymentMethod
          : DEFAULT_QUOTATION_DEFAULTS.paymentMethod,
      paymentTerm:
        typeof parsed.paymentTerm === 'string'
          ? parsed.paymentTerm
          : DEFAULT_QUOTATION_DEFAULTS.paymentTerm,
      highlightNotes:
        typeof parsed.highlightNotes === 'string'
          ? parsed.highlightNotes
          : (DEFAULT_QUOTATION_DEFAULTS.highlightNotes ?? ''),
      notes: typeof parsed.notes === 'string' ? parsed.notes : DEFAULT_QUOTATION_DEFAULTS.notes,
    };
  } catch {
    return DEFAULT_QUOTATION_DEFAULTS;
  }
}

export function saveQuotationDefaults(defaults: QuotationDefaults): boolean {
  try {
    window.localStorage.setItem(QUOTATION_DEFAULTS_STORAGE_KEY, JSON.stringify(defaults));
    return true;
  } catch {
    return false;
  }
}

export const ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024;

export interface BrowserStorageUsage {
  usedBytes: number;
  quotaBytes: number;
  remainingBytes: number;
  percentUsed: number;
  breakdown: {
    sellerBytes: number;
    archivedBytes: number;
    customersBytes: number;
    queueBytes: number;
    otherBytes: number;
  };
}

export function getBrowserStorageUsage(): BrowserStorageUsage {
  const quotaBytes = ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES;
  const breakdown = {
    sellerBytes: 0,
    archivedBytes: 0,
    customersBytes: 0,
    queueBytes: 0,
    otherBytes: 0,
  };
  try {
    let usedBytes = 0;
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key === null) continue;
      const value = window.localStorage.getItem(key) ?? '';
      // UTF-16 code units occupy 2 bytes each in standard browser localStorage quotas
      const bytes = (key.length + value.length) * 2;
      usedBytes += bytes;
      if (key === SELLER_STORAGE_KEY) breakdown.sellerBytes += bytes;
      else if (key === ARCHIVED_QUOTES_KEY) breakdown.archivedBytes += bytes;
      else if (key === CUSTOMERS_STORAGE_KEY) breakdown.customersBytes += bytes;
      else if (key === QUOTATION_QUEUE_KEY) breakdown.queueBytes += bytes;
      else breakdown.otherBytes += bytes;
    }
    const remainingBytes = Math.max(0, quotaBytes - usedBytes);
    const percentUsed = Math.min(100, Math.round((usedBytes / quotaBytes) * 100));
    return { usedBytes, quotaBytes, remainingBytes, percentUsed, breakdown };
  } catch {
    return { usedBytes: 0, quotaBytes, remainingBytes: quotaBytes, percentUsed: 0, breakdown };
  }
}

export const DEFAULT_BBGN_LOCATION = 'KHO INOX TITAN';

export const DEFAULT_BBGN_DEFAULTS: import('../types/business').BbgnDefaults = {
  documentTitle: 'BIÊN BẢN GIAO NHẬN KIÊM PHIẾU XUẤT KHO',
  khoHcm: 'KHO INOX TITAN HCM',
  khoHn: 'KHO INOX TITAN HN',
  cpn: 'Gửi CPN',
  chanhXe: 'Gửi chành xe',
};

const BBGN_DEFAULTS_STORAGE_KEY = 'alu_bbgn_defaults_v1';
const BBGN_DRAFT_STORAGE_KEY = 'alu_bbgn_draft_v1';
const BBGN_QUEUE_STORAGE_KEY = 'alu_bbgn_queue_v1';
const BBGN_HISTORY_STORAGE_KEY = 'alu_bbgn_history_v1';

export const MAX_LOCAL_ARCHIVED_BBGNS = 100;

export function loadBbgnDefaults(): import('../types/business').BbgnDefaults {
  try {
    const raw = window.localStorage.getItem(BBGN_DEFAULTS_STORAGE_KEY);
    if (!raw) return DEFAULT_BBGN_DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<import('../types/business').BbgnDefaults>;
    return {
      documentTitle:
        typeof parsed.documentTitle === 'string' && parsed.documentTitle.trim()
          ? parsed.documentTitle
          : DEFAULT_BBGN_DEFAULTS.documentTitle,
      khoHcm:
        typeof parsed.khoHcm === 'string' ? parsed.khoHcm : DEFAULT_BBGN_DEFAULTS.khoHcm,
      khoHn: typeof parsed.khoHn === 'string' ? parsed.khoHn : DEFAULT_BBGN_DEFAULTS.khoHn,
      cpn: typeof parsed.cpn === 'string' ? parsed.cpn : DEFAULT_BBGN_DEFAULTS.cpn,
      chanhXe:
        typeof parsed.chanhXe === 'string' ? parsed.chanhXe : DEFAULT_BBGN_DEFAULTS.chanhXe,
    };
  } catch {
    return DEFAULT_BBGN_DEFAULTS;
  }
}

export function saveBbgnDefaults(defaults: import('../types/business').BbgnDefaults): boolean {
  try {
    window.localStorage.setItem(BBGN_DEFAULTS_STORAGE_KEY, JSON.stringify(defaults));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveBbgnDraft(): import('../types/business').BbgnDraft | null {
  try {
    const raw = window.localStorage.getItem(BBGN_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (!Array.isArray(obj['items']) || obj['items'].length === 0) return null;
    return parsed as import('../types/business').BbgnDraft;
  } catch {
    return null;
  }
}

export function saveActiveBbgnDraft(draft: import('../types/business').BbgnDraft): boolean {
  try {
    window.localStorage.setItem(BBGN_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function loadBbgnQueueFromStorage(): import('../types/business').QueuedBbgn[] {
  try {
    const raw = window.localStorage.getItem(BBGN_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? (parsed as import('../types/business').QueuedBbgn[])
      : [];
  } catch {
    return [];
  }
}

export function saveBbgnQueueToStorage(
  items: import('../types/business').QueuedBbgn[]
): boolean {
  void idbSet(IDB_KEYS.bbgnQueue, items);
  return saveQueueWithQuotaGuard(BBGN_QUEUE_STORAGE_KEY, items, 'BBGN');
}

export function loadArchivedBbgnsFromStorage(): import('../types/business').ArchivedBbgn[] {
  try {
    const raw = window.localStorage.getItem(BBGN_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return (parsed as import('../types/business').ArchivedBbgn[]).slice(
      0,
      MAX_LOCAL_ARCHIVED_BBGNS
    );
  } catch {
    return [];
  }
}

export function saveArchivedBbgnsToStorage(
  records: import('../types/business').ArchivedBbgn[],
  maxCount: number = MAX_LOCAL_ARCHIVED_BBGNS
): boolean {
  const sorted = [...records].sort((a, b) => {
    const cmpDate = (b.bbgnDate || '').localeCompare(a.bbgnDate || '');
    if (cmpDate !== 0) return cmpDate;
    return (b.updatedAt || '').localeCompare(a.updatedAt || '');
  });
  void idbSet(IDB_KEYS.bbgnHistory, sorted.slice(0, Math.max(maxCount, 150)));

  const attemptLimits = [
    maxCount,
    ...QUOTA_FALLBACK_LIMITS.filter((limit) => limit < maxCount),
  ];

  for (let i = 0; i < attemptLimits.length; i++) {
    const limit = attemptLimits[i]!;
    try {
      window.localStorage.setItem(
        BBGN_HISTORY_STORAGE_KEY,
        JSON.stringify(sorted.slice(0, limit))
      );
      if (i > 0) {
        emitStorageQuotaEvent({
          kind: 'pruned',
          message: `Bộ nhớ trình duyệt gần đầy, hệ thống đã tự giảm bộ nhớ đệm BBGN xuống ${limit} bản gần nhất. Dữ liệu gốc trên Google Sheets vẫn an toàn.`,
        });
      }
      return true;
    } catch {
      // Try smaller cache limit
    }
  }

  emitStorageQuotaEvent({
    kind: 'failed',
    message:
      'Bộ nhớ trình duyệt đã đầy (~5 MB), không thể lưu thêm bộ nhớ đệm BBGN trên máy này. Hãy nén nhỏ ảnh logo/mộc nếu cần; dữ liệu gốc trên Google Sheets vẫn an toàn.',
  });
  return false;
}

export function encodeBbgnDeliveryInfo(location: string, contact: string): string {
  const loc = location.replace(/\r\n/g, '\n').trim();
  const ctc = contact.trim();
  if (!loc && !ctc) return '';
  return JSON.stringify({ l: loc, c: ctc });
}

export function decodeBbgnDeliveryInfo(
  raw?: string | null
): { location: string; contact: string } | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const obj = parsed as Record<string, unknown>;
      const location = typeof obj['l'] === 'string' ? obj['l'] : '';
      const contact = typeof obj['c'] === 'string' ? obj['c'] : '';
      if (!location && !contact) return null;
      return { location, contact };
    }
  } catch {
    // Fallback if someone entered plain text directly in column H
  }
  return { location: trimmed, contact: '' };
}

const HDN_DEFAULTS_STORAGE_KEY = 'alu_hdn_defaults_v1';
const HDN_DRAFT_STORAGE_KEY = 'alu_hdn_draft_v1';
const HDN_QUEUE_STORAGE_KEY = 'alu_hdn_queue_v1';
const HDN_HISTORY_STORAGE_KEY = 'alu_hdn_history_v1';

export const MAX_LOCAL_ARCHIVED_HDNS = 100;

export const DEFAULT_HDN_DEFAULTS: import('../types/business').HdnDefaults = {
  serial: '1C26TYY',
  paymentMethod: 'TM/CK',
  showSignatureBox: true,
  minRows: 8,
};

export function loadHdnDefaults(): import('../types/business').HdnDefaults {
  try {
    const raw = window.localStorage.getItem(HDN_DEFAULTS_STORAGE_KEY);
    if (!raw) return DEFAULT_HDN_DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<import('../types/business').HdnDefaults>;
    return {
      serial: typeof parsed.serial === 'string' && parsed.serial.trim() ? parsed.serial.trim() : DEFAULT_HDN_DEFAULTS.serial,
      paymentMethod:
        typeof parsed.paymentMethod === 'string' && parsed.paymentMethod.trim()
          ? parsed.paymentMethod.trim()
          : DEFAULT_HDN_DEFAULTS.paymentMethod,
      showSignatureBox:
        typeof parsed.showSignatureBox === 'boolean'
          ? parsed.showSignatureBox
          : DEFAULT_HDN_DEFAULTS.showSignatureBox,
      minRows:
        typeof parsed.minRows === 'number' && Number.isFinite(parsed.minRows)
          ? Math.max(1, Math.min(30, Math.round(parsed.minRows)))
          : DEFAULT_HDN_DEFAULTS.minRows,
    };
  } catch {
    return DEFAULT_HDN_DEFAULTS;
  }
}

export function saveHdnDefaults(defaults: import('../types/business').HdnDefaults): boolean {
  try {
    window.localStorage.setItem(HDN_DEFAULTS_STORAGE_KEY, JSON.stringify(defaults));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveHdnDraft(): import('../types/business').HdnDraft | null {
  try {
    const raw = window.localStorage.getItem(HDN_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as import('../types/business').HdnDraft;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) return null;
    return hydrateHdnDraftFromStorage(parsed);
  } catch {
    return null;
  }
}

export function saveActiveHdnDraft(draft: import('../types/business').HdnDraft): boolean {
  try {
    window.localStorage.setItem(
      HDN_DRAFT_STORAGE_KEY,
      JSON.stringify(dedupeHdnDraftForStorage(draft))
    );
    return true;
  } catch {
    return false;
  }
}

export function loadHdnQueueFromStorage(): import('../types/business').QueuedHdn[] {
  try {
    const raw = window.localStorage.getItem(HDN_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return (parsed as import('../types/business').QueuedHdn[])
      .filter((x) => x && typeof x === 'object' && x.id && x.draft && Array.isArray(x.draft.items))
      .map((x) => ({
        ...x,
        draft: hydrateHdnDraftFromStorage(x.draft),
      }));
  } catch {
    return [];
  }
}

export function saveHdnQueueToStorage(items: import('../types/business').QueuedHdn[]): boolean {
  const deduped = items.map((entry) => ({
    ...entry,
    draft: dedupeHdnDraftForStorage(entry.draft),
  }));
  void idbSet(IDB_KEYS.hdnQueue, deduped);
  return saveQueueWithQuotaGuard(HDN_QUEUE_STORAGE_KEY, deduped, 'HĐN');
}

export function loadArchivedHdnsFromStorage(): import('../types/business').ArchivedHdn[] {
  try {
    const raw = window.localStorage.getItem(HDN_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return (parsed as import('../types/business').ArchivedHdn[])
      .slice(0, MAX_LOCAL_ARCHIVED_HDNS)
      .map((rec) =>
        rec.draft
          ? {
              ...rec,
              draft: hydrateHdnDraftFromStorage(rec.draft),
            }
          : rec
      );
  } catch {
    return [];
  }
}

export function saveArchivedHdnsToStorage(
  records: import('../types/business').ArchivedHdn[],
  maxCount: number = MAX_LOCAL_ARCHIVED_HDNS
): boolean {
  const sorted = [...records]
    .sort((a, b) => {
      const cmpDate = (b.invoiceDate || '').localeCompare(a.invoiceDate || '');
      if (cmpDate !== 0) return cmpDate;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    })
    .map((rec) =>
      rec.draft
        ? {
            ...rec,
            draft: dedupeHdnDraftForStorage(rec.draft),
          }
        : rec
    );
  void idbSet(IDB_KEYS.hdnHistory, sorted.slice(0, Math.max(maxCount, 150)));

  const attemptLimits = [
    maxCount,
    ...QUOTA_FALLBACK_LIMITS.filter((limit) => limit < maxCount),
  ];

  for (let i = 0; i < attemptLimits.length; i++) {
    const limit = attemptLimits[i]!;
    try {
      window.localStorage.setItem(HDN_HISTORY_STORAGE_KEY, JSON.stringify(sorted.slice(0, limit)));
      if (i > 0) {
        emitStorageQuotaEvent({
          kind: 'pruned',
          message: `Bộ nhớ trình duyệt gần đầy, hệ thống đã tự giảm bộ nhớ đệm HĐN xuống ${limit} bản gần nhất. Dữ liệu gốc trên Google Sheets vẫn an toàn.`,
        });
      }
      return true;
    } catch {
      // Try smaller limit
    }
  }

  emitStorageQuotaEvent({
    kind: 'failed',
    message:
      'Bộ nhớ trình duyệt đã đầy (~5 MB), không thể lưu thêm bộ nhớ đệm HĐN trên máy này. Dữ liệu gốc trên Google Sheets vẫn an toàn.',
  });
  return false;
}
