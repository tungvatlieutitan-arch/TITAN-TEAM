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
  phone: '',
  email: 'titanketoan@gmail.com',
  website: '',
  bankName: '',
  bankAccount: '',
  bankOwner: 'Công ty TNHH Một Thành Viên Vật Liệu Titan',
  logoDataUrl: DEFAULT_SELLER_LOGO,
  stampDataUrl: '',
  showStamp: false,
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

export function saveCustomersToStorage(customers: SavedCustomer[]): boolean {
  try {
    window.localStorage.setItem(CUSTOMERS_STORAGE_KEY, JSON.stringify(customers));
    return true;
  } catch {
    return false;
  }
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

export function saveSellerProfile(profile: SellerProfile): boolean {
  try {
    window.localStorage.setItem(SELLER_STORAGE_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

const QUOTE_DAILY_SEQ_KEY = 'alu_quote_daily_seq_v1';
const COMPANY_SEQ_KEY_PATTERN = /^\d{6}\|[A-Z0-9]+$/;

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
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      // Only keep per-company keys (YYMMDD|COMPANYSLUG); discard legacy global date-only keys
      if (isValidCompanyDailySeqKey(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
        out[k] = Math.floor(v);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function mergeDailyQuoteSeqMap(remote: Record<string, number>): Record<string, number> {
  const local = readDailySeqMap();
  const merged: Record<string, number> = { ...local };
  for (const [k, v] of Object.entries(remote)) {
    if (!isValidCompanyDailySeqKey(k) || typeof v !== 'number' || !Number.isFinite(v) || v <= 0) {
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
  queue: QueuedQuotation[] = []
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
  try {
    window.localStorage.setItem(QUOTATION_QUEUE_KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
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

const ARCHIVED_QUOTES_KEY = 'alu_archived_quotes_v1';

export const MAX_LOCAL_ARCHIVED_QUOTES = 100;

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

export function saveArchivedQuotesToStorage(quotes: ArchivedQuotation[]): boolean {
  try {
    const fullQuotes = quotes.filter((q) => Boolean(q.draft));
    const sorted = [...fullQuotes].sort((a, b) =>
      (b.updatedAt || b.quoteDate || '').localeCompare(a.updatedAt || a.quoteDate || '')
    );
    window.localStorage.setItem(
      ARCHIVED_QUOTES_KEY,
      JSON.stringify(sorted.slice(0, MAX_LOCAL_ARCHIVED_QUOTES))
    );
    return true;
  } catch {
    return false;
  }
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
  deliveryTime: '1-3 ngày làm việc sau khi xác nhận đơn',
  deliveryLocation: 'Kho bên bán',
  origin: 'Châu Á',
  paymentMethod: 'Chuyển khoản',
  paymentTerm: 'Thanh toán 100% trước khi giao hàng',
  notes:
    '+ VAT xuất theo đầu vào bên bán\n+ Quy cách, chất lượng sản phẩm theo tiêu chuẩn ASTM/Tiêu chuẩn nhà máy\n+ Hàng mới 100%',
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


