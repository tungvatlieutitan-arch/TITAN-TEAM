import defaultFirebaseConfig from '../firebase-applet-config.json';
import type {
  ArchivedBbgn,
  ArchivedHdn,
  ArchivedQuotation,
  BbgnDefaults,
  BbgnDraft,
  HdnDefaults,
  HdnDraft,
  HdnPointerMeta,
  QuotationDefaults,
  QuotationDraft,
  QuotationHistoryRecord,
  SavedCustomer,
  SellerProfile,
} from '../types/business';
import { computeLineAmounts } from '../components/quotation/quotationHelpers';
import {
  buildShapeSheetHeaders,
  formatDimensionsSummary,
  getDimensionFieldsForShape,
  normalizeDimValue,
  normalizeGradeKey,
  parseDimensionsSummary,
  type CustomCatalogSnapshot,
} from '../utils/materialCatalog';
import { dedupeHdnDraftForStorage, hydrateHdnDraftFromStorage } from '../utils/hdnGrouping';
import {
  computeHdnDraftGrandTotal,
  getHdnIdentityKey,
  isHdnAmountFullyMatched,
} from '../utils/hdnStatus';

export const APP_CONFIG_SHEET_TITLE = '_CauHinhTitan';

export interface RemoteAppConfig {
  catalog: CustomCatalogSnapshot;
  dailySeq: Record<string, number>;
}

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const SHEET_HEADERS = [
  'Ngày thêm',
  'User thêm',
  'Mã số thuế',
  'Tên công ty',
  'Địa chỉ công ty',
  'Số điện thoại công ty',
  'Email công ty',
  'Mã số Doanh nghiệp',
  'Địa điểm & LH BBGN',
  'Ngày lập BBGN-HĐ',
  'Thư mục Khách hàng',
];

export const QUOTATION_SHEET_HEADERS = [
  'Ngày báo giá',
  'Số báo giá',
  'Mã số thuế',
  'Tên công ty',
  'Tên hạng mục',
  'Mác',
  'Dạng',
  'Kích thước',
  'ĐVT',
  'Số lượng',
  'Đơn giá',
  'Thuế VAT',
  'Thành tiền',
];

export interface SheetMetadata {
  spreadsheetId: string;
  spreadsheetTitle: string;
  sheetId: number;
  sheetTitle: string;
  allTabs: Array<{
    sheetId: number;
    title: string;
    rowCount?: number;
    columnCount?: number;
  }>;
}

export class SheetsAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SheetsAuthError';
  }
}

export function extractSpreadsheetId(urlOrId: string): string | null {
  const trimmed = urlOrId.trim();
  if (!trimmed) return null;
  const urlMatch = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(trimmed);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

export function extractSheetGid(url: string): number | null {
  const match = /[?#&]gid=(\d+)/.exec(url);
  if (!match?.[1]) return null;
  const gid = Number.parseInt(match[1], 10);
  return Number.isFinite(gid) ? gid : null;
}

function formatSheetRange(sheetTitle: string, cells: string): string {
  const escaped = sheetTitle.replace(/'/g, "''");
  return `'${escaped}'!${cells}`;
}

interface GoogleApiErrorDetail {
  '@type'?: string;
  reason?: string;
  metadata?: {
    consumer?: string;
    service?: string;
    activationUrl?: string;
  };
}

interface GoogleApiErrorBody {
  error?: {
    code?: number;
    status?: string;
    message?: string;
    details?: GoogleApiErrorDetail[];
  };
}

async function sheetsFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (response.status === 401) {
    let message = 'Phiên đăng nhập Google đã hết hạn. Vui lòng đăng nhập lại.';
    try {
      const errBody = (await response.json()) as GoogleApiErrorBody;
      if (errBody.error?.message) {
        message = `[HTTP 401] ${errBody.error.message} — Vui lòng đăng nhập lại.`;
      }
    } catch {
      // ignore json parse error
    }
    throw new SheetsAuthError(message);
  }

  if (!response.ok) {
    let detail = `Lỗi Google Sheets (HTTP ${response.status})`;
    let isScopeInsufficient = false;
    try {
      const errBody = (await response.json()) as GoogleApiErrorBody;
      const apiMsg = errBody.error?.message;
      const errorDetails = errBody.error?.details ?? [];
      const errorInfo = errorDetails.find((d) => d.reason);

      if (
        errorInfo?.reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' ||
        (apiMsg && apiMsg.toLowerCase().includes('insufficient authentication scopes'))
      ) {
        isScopeInsufficient = true;
      }

      if (apiMsg) {
        detail = `[HTTP ${response.status}] ${apiMsg}`;
      }

      if (errorInfo?.reason === 'SERVICE_DISABLED') {
        const activeProjectId =
          (import.meta.env as Record<string, string | undefined>)['VITE_FIREBASE_PROJECT_ID']?.trim() ||
          defaultFirebaseConfig.projectId;
        const activationUrl =
          errorInfo.metadata?.activationUrl ||
          `https://console.cloud.google.com/apis/library/sheets.googleapis.com?project=${encodeURIComponent(activeProjectId)}`;
        detail = `${detail} (Hãy bật Google Sheets API tại: ${activationUrl})`;
      }
    } catch {
      // ignore json parse error
    }

    if (isScopeInsufficient) {
      throw new SheetsAuthError(
        `${detail} — Thiếu quyền truy cập Google Sheets (scope spreadsheets). Vui lòng đăng nhập lại và tích chọn cấp quyền.`
      );
    }

    throw new Error(detail);
  }

  return (await response.json()) as T;
}

const METADATA_CACHE_TTL_MS = 60_000;
const spreadsheetMetaCache = new Map<
  string,
  {
    expiresAt: number;
    spreadsheetTitle: string;
    allTabs: SheetMetadata['allTabs'];
  }
>();

export function invalidateSpreadsheetMetadataCache(spreadsheetUrlOrId?: string): void {
  if (!spreadsheetUrlOrId) {
    spreadsheetMetaCache.clear();
    return;
  }
  const id = extractSpreadsheetId(spreadsheetUrlOrId) ?? spreadsheetUrlOrId.trim();
  if (id) spreadsheetMetaCache.delete(id);
}

export async function getSpreadsheetMetadata(
  spreadsheetUrlOrId: string,
  accessToken: string,
  preferredSheetTitle?: string,
  options?: { skipCache?: boolean }
): Promise<SheetMetadata> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetUrlOrId);
  if (!spreadsheetId) {
    throw new Error('Link Google Sheet không hợp lệ. Hãy kiểm tra lại đường dẫn.');
  }

  let spreadsheetTitle: string;
  let allTabs: SheetMetadata['allTabs'];
  const cached = !options?.skipCache ? spreadsheetMetaCache.get(spreadsheetId) : undefined;

  if (cached && cached.expiresAt > Date.now()) {
    spreadsheetTitle = cached.spreadsheetTitle;
    allTabs = cached.allTabs;
  } else {
    interface RawMeta {
      properties?: { title?: string };
      sheets?: Array<{
        properties?: {
          sheetId?: number;
          title?: string;
          gridProperties?: {
            rowCount?: number;
            columnCount?: number;
          };
        };
      }>;
    }

    const meta = await sheetsFetch<RawMeta>(
      `${SHEETS_API_BASE}/${spreadsheetId}?fields=properties.title,sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))`,
      accessToken
    );

    allTabs = (meta.sheets || [])
      .map((s) => ({
        sheetId: s.properties?.sheetId ?? 0,
        title: s.properties?.title || 'Sheet1',
        ...(s.properties?.gridProperties?.rowCount !== undefined
          ? { rowCount: s.properties.gridProperties.rowCount }
          : {}),
        ...(s.properties?.gridProperties?.columnCount !== undefined
          ? { columnCount: s.properties.gridProperties.columnCount }
          : {}),
      }))
      .filter((s) => Boolean(s.title));

    if (allTabs.length === 0) {
      throw new Error('Không tìm thấy trang tính (tab) nào trong file Google Sheet này.');
    }

    spreadsheetTitle = meta.properties?.title || 'Google Sheet';
    spreadsheetMetaCache.set(spreadsheetId, {
      expiresAt: Date.now() + METADATA_CACHE_TTL_MS,
      spreadsheetTitle,
      allTabs,
    });
  }

  const targetGid = extractSheetGid(spreadsheetUrlOrId);
  const chosen =
    (preferredSheetTitle && allTabs.find((t) => t.title === preferredSheetTitle)) ||
    (targetGid !== null ? allTabs.find((t) => t.sheetId === targetGid) : undefined) ||
    allTabs[0];
  if (!chosen) {
    throw new Error('Không tìm thấy trang tính (tab) nào trong file Google Sheet này.');
  }

  return {
    spreadsheetId,
    spreadsheetTitle,
    sheetId: chosen.sheetId,
    sheetTitle: chosen.title,
    allTabs,
  };
}

function isHeaderRow(row: string[]): boolean {
  const joined = row.join(' ').toLowerCase();
  return (
    joined.includes('mã số thuế') ||
    joined.includes('tên công ty') ||
    joined.includes('ngày thêm') ||
    joined.includes('tax')
  );
}

export async function fetchCustomersFromSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  preferredSheetTitle?: string
): Promise<{ metadata: SheetMetadata; customers: SavedCustomer[]; hasHeader: boolean }> {
  const metadata = await getSpreadsheetMetadata(
    spreadsheetUrlOrId,
    accessToken,
    preferredSheetTitle
  );
  const matchedTab = metadata.allTabs.find((t) => t.title === metadata.sheetTitle);
  const lastColIdx = Math.min(Math.max(matchedTab?.columnCount ?? 11, 10), 15) - 1;
  const range = formatSheetRange(metadata.sheetTitle, `A1:${colIndexToLetter(lastColIdx)}1000`);

  interface RawValues {
    values?: string[][];
  }

  const data = await sheetsFetch<RawValues>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(range)}`,
    accessToken
  );

  const rawRows = data.values || [];
  if (rawRows.length === 0) {
    return { metadata, customers: [], hasHeader: false };
  }

  const hasHeader = isHeaderRow(rawRows[0] ?? []);
  const startIdx = hasHeader ? 1 : 0;
  const colMap = resolveCustomerExtraColumnIndices(hasHeader ? rawRows[0] : undefined);

  const customers: SavedCustomer[] = [];
  for (let i = startIdx; i < rawRows.length; i++) {
    const row = rawRows[i];
    if (!row || row.every((cell) => !String(cell || '').trim())) continue;
    const companyCode = (row[colMap.companyCodeIdx] || '').trim();
    const bbgnDeliveryInfo = (row[colMap.bbgnDeliveryInfoIdx] || '').trim();
    const firstBbgnDate = (row[colMap.firstBbgnDateIdx] || '').trim();
    const customerFolder = (row[colMap.customerFolderIdx] || '').trim();
    customers.push({
      id: `gs-${metadata.sheetId}-${i + 1}`,
      rowNumber: i + 1,
      dateAdded: (row[0] || '').trim(),
      addedBy: (row[1] || '').trim(),
      taxCode: (row[2] || '').trim(),
      companyName: (row[3] || '').trim(),
      address: (row[4] || '').trim(),
      phone: (row[5] || '').trim(),
      email: (row[6] || '').trim(),
      ...(bbgnDeliveryInfo ? { bbgnDeliveryInfo } : {}),
      ...(firstBbgnDate ? { firstBbgnDate } : {}),
      ...(companyCode ? { companyCode } : {}),
      ...(customerFolder ? { customerFolder } : {}),
    });
  }

  // Show newest rows first
  customers.reverse();
  return { metadata, customers, hasHeader };
}

async function formatTaxAndPhoneColumnsAsText(
  spreadsheetId: string,
  sheetId: number,
  accessToken: string
): Promise<void> {
  try {
    await sheetsFetch(`${SHEETS_API_BASE}/${spreadsheetId}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            repeatCell: {
              range: {
                sheetId,
                startColumnIndex: 2,
                endColumnIndex: 3,
              },
              cell: {
                userEnteredFormat: {
                  numberFormat: {
                    type: 'TEXT',
                  },
                },
              },
              fields: 'userEnteredFormat.numberFormat',
            },
          },
          {
            repeatCell: {
              range: {
                sheetId,
                startColumnIndex: 5,
                endColumnIndex: 6,
              },
              cell: {
                userEnteredFormat: {
                  numberFormat: {
                    type: 'TEXT',
                  },
                },
              },
              fields: 'userEnteredFormat.numberFormat',
            },
          },
        ],
      }),
    });
  } catch {
    // Non-fatal: valueInputOption=RAW already preserves leading zeros
  }
}

const DEFAULT_CUSTOMER_EXTRA_COLS = {
  companyCodeIdx: 7, // Col H
  bbgnDeliveryInfoIdx: 8, // Col I
  firstBbgnDateIdx: 9, // Col J
  customerFolderIdx: 10, // Col K
};

function resolveCustomerExtraColumnIndices(headerRow: string[] | undefined): {
  companyCodeIdx: number;
  bbgnDeliveryInfoIdx: number;
  firstBbgnDateIdx: number;
  customerFolderIdx: number;
} {
  if (!headerRow || headerRow.length === 0) return DEFAULT_CUSTOMER_EXTRA_COLS;
  let companyCodeIdx = -1;
  let bbgnDeliveryInfoIdx = -1;
  let firstBbgnDateIdx = -1;
  let customerFolderIdx = -1;
  for (let i = 7; i < Math.min(headerRow.length, 15); i++) {
    const h = (headerRow[i] ?? '')
      .normalize('NFC')
      .trim()
      .toLocaleLowerCase('vi')
      .replace(/\s+/g, ' ');
    if (!h) continue;
    if (h.includes('mã số doanh nghiệp') || h.includes('ma so doanh nghiep')) {
      companyCodeIdx = i;
    } else if (h.includes('địa điểm') || h.includes('dia diem') || h.includes('lh bbgn')) {
      bbgnDeliveryInfoIdx = i;
    } else if (h.includes('ngày lập bbgn') || h.includes('ngay lap bbgn')) {
      firstBbgnDateIdx = i;
    } else if (h.includes('thư mục') || h.includes('thu muc') || h.includes('folder')) {
      customerFolderIdx = i;
    }
  }
  return {
    companyCodeIdx: companyCodeIdx >= 0 ? companyCodeIdx : DEFAULT_CUSTOMER_EXTRA_COLS.companyCodeIdx,
    bbgnDeliveryInfoIdx:
      bbgnDeliveryInfoIdx >= 0
        ? bbgnDeliveryInfoIdx
        : DEFAULT_CUSTOMER_EXTRA_COLS.bbgnDeliveryInfoIdx,
    firstBbgnDateIdx:
      firstBbgnDateIdx >= 0 ? firstBbgnDateIdx : DEFAULT_CUSTOMER_EXTRA_COLS.firstBbgnDateIdx,
    customerFolderIdx:
      customerFolderIdx >= 0 ? customerFolderIdx : DEFAULT_CUSTOMER_EXTRA_COLS.customerFolderIdx,
  };
}

async function ensureCustomerBbgnColumns(
  spreadsheetId: string,
  sheetId: number | undefined,
  sheetTitle: string,
  accessToken: string,
  allTabs?: SheetMetadata['allTabs']
): Promise<{
  companyCodeIdx: number;
  bbgnDeliveryInfoIdx: number;
  firstBbgnDateIdx: number;
  customerFolderIdx: number;
}> {
  const matchedTab = allTabs?.find((t) => t.title === sheetTitle);
  const currentCols = matchedTab?.columnCount ?? 0;
  if (typeof sheetId === 'number' && currentCols > 0 && currentCols < 11) {
    await resizeSheetGrid(
      spreadsheetId,
      sheetId,
      Math.max(matchedTab?.rowCount ?? 1000, 1000),
      11,
      accessToken
    );
  }
  try {
    const headerRange = formatSheetRange(sheetTitle, 'H1:K1');
    interface RawValues {
      values?: string[][];
    }
    const existing = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${spreadsheetId}/values/${encodeURIComponent(headerRange)}`,
      accessToken
    );
    const rawHeaders = [
      (existing.values?.[0]?.[0] ?? '').trim(),
      (existing.values?.[0]?.[1] ?? '').trim(),
      (existing.values?.[0]?.[2] ?? '').trim(),
      (existing.values?.[0]?.[3] ?? '').trim(),
    ];
    let dirty = false;
    // Rename legacy header "Ngày lập BBGN" -> "Ngày lập BBGN-HĐ" in-place without scrambling data
    const nextHeaders = rawHeaders.map((val) => {
      const norm = val.normalize('NFC').trim().toLocaleLowerCase('vi').replace(/\s+/g, ' ');
      if (norm === 'ngày lập bbgn' || norm === 'ngay lap bbgn') {
        dirty = true;
        return 'Ngày lập BBGN-HĐ';
      }
      return val;
    });
    const presentNorms = new Set(
      nextHeaders.map((val) => val.normalize('NFC').trim().toLocaleLowerCase('vi').replace(/\s+/g, ' '))
    );
    const defaultHeaders = [
      SHEET_HEADERS[7]!,
      SHEET_HEADERS[8]!,
      SHEET_HEADERS[9]!,
      SHEET_HEADERS[10]!,
    ];
    for (let i = 0; i < 4; i++) {
      if (!nextHeaders[i]) {
        const preferred = defaultHeaders[i]!;
        const prefNorm = preferred.toLocaleLowerCase('vi');
        const fill = !presentNorms.has(prefNorm)
          ? preferred
          : defaultHeaders.find((cand) => !presentNorms.has(cand.toLocaleLowerCase('vi'))) ?? preferred;
        nextHeaders[i] = fill;
        presentNorms.add(fill.toLocaleLowerCase('vi'));
        dirty = true;
      }
    }
    if (dirty) {
      await sheetsFetch(
        `${SHEETS_API_BASE}/${spreadsheetId}/values/${encodeURIComponent(
          headerRange
        )}?valueInputOption=RAW`,
        accessToken,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [nextHeaders] }),
        }
      );
    }
    return resolveCustomerExtraColumnIndices(['', '', '', '', '', '', '', ...nextHeaders]);
  } catch {
    return DEFAULT_CUSTOMER_EXTRA_COLS;
  }
}

export async function appendCustomerToSheet(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  preferredSheetTitle?: string;
  row: {
    dateAdded: string;
    addedBy: string;
    taxCode: string;
    companyName: string;
    address: string;
    phone: string;
    email: string;
    bbgnDeliveryInfo?: string;
    firstBbgnDate?: string;
    companyCode?: string;
    customerFolder?: string;
  };
}): Promise<{ metadata: SheetMetadata; appendedRowNumber: number }> {
  const { metadata, hasHeader, customers } = await fetchCustomersFromSheet(
    params.spreadsheetUrlOrId,
    params.accessToken,
    params.preferredSheetTitle
  );

  // Format Tax Code (col C) and Phone (col F) as Plain Text so leading zeros are preserved
  await formatTaxAndPhoneColumnsAsText(metadata.spreadsheetId, metadata.sheetId, params.accessToken);

  const hasExtraCols =
    Boolean(params.row.bbgnDeliveryInfo) ||
    Boolean(params.row.firstBbgnDate) ||
    Boolean(params.row.companyCode) ||
    Boolean(params.row.customerFolder);

  let colMap = DEFAULT_CUSTOMER_EXTRA_COLS;
  // If sheet is completely empty, write header row first
  if (!hasHeader && customers.length === 0) {
    if ((metadata.allTabs.find((t) => t.title === metadata.sheetTitle)?.columnCount ?? 0) < 11) {
      await resizeSheetGrid(metadata.spreadsheetId, metadata.sheetId, 1000, 11, params.accessToken);
    }
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(metadata.sheetTitle, 'A1:K1')
      )}?valueInputOption=RAW`,
      params.accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [SHEET_HEADERS] }),
      }
    );
  } else if (hasExtraCols) {
    colMap = await ensureCustomerBbgnColumns(
      metadata.spreadsheetId,
      metadata.sheetId,
      metadata.sheetTitle,
      params.accessToken,
      metadata.allTabs
    );
  }

  let rowValues: string[];
  if (hasExtraCols) {
    rowValues = [
      params.row.dateAdded,
      params.row.addedBy,
      params.row.taxCode,
      params.row.companyName,
      params.row.address,
      params.row.phone,
      params.row.email,
      '',
      '',
      '',
      '',
    ];
    rowValues[colMap.companyCodeIdx] = params.row.companyCode ?? '';
    rowValues[colMap.bbgnDeliveryInfoIdx] = params.row.bbgnDeliveryInfo ?? '';
    rowValues[colMap.firstBbgnDateIdx] = params.row.firstBbgnDate ?? '';
    rowValues[colMap.customerFolderIdx] = params.row.customerFolder ?? '';
  } else {
    rowValues = [
      params.row.dateAdded,
      params.row.addedBy,
      params.row.taxCode,
      params.row.companyName,
      params.row.address,
      params.row.phone,
      params.row.email,
    ];
  }

  interface AppendResponse {
    updates?: {
      updatedRange?: string;
    };
  }

  const appendRange = hasExtraCols ? 'A:K' : 'A:G';
  const appendRes = await sheetsFetch<AppendResponse>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(metadata.sheetTitle, appendRange)
    )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    params.accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ values: [rowValues] }),
    }
  );

  const rangeMatch = /(\d+)$/.exec(appendRes.updates?.updatedRange || '');
  const appendedRowNumber = rangeMatch?.[1] ? Number.parseInt(rangeMatch[1], 10) : customers.length + 2;

  return { metadata, appendedRowNumber };
}

async function assertCustomerRowTaxCodeMatches(params: {
  spreadsheetId: string;
  sheetTitle: string;
  rowNumber: number;
  expectedTaxCode?: string;
  accessToken: string;
  actionLabel: string;
}): Promise<void> {
  if (params.expectedTaxCode === undefined) return;
  const normExpected = params.expectedTaxCode.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  if (!normExpected) return;
  const checkRange = formatSheetRange(
    params.sheetTitle,
    `C${params.rowNumber}:C${params.rowNumber}`
  );
  const checkRes = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_API_BASE}/${params.spreadsheetId}/values/${encodeURIComponent(checkRange)}`,
    params.accessToken
  );
  const actualRaw = (checkRes.values?.[0]?.[0] ?? '').trim();
  const normActual = actualRaw.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  if (normActual && normActual !== normExpected) {
    throw new SheetConflictError(
      `Dòng #${params.rowNumber} trên Google Sheet DSKH đã thay đổi (MST hiện tại là "${actualRaw}", khác với "${params.expectedTaxCode}"). Vui lòng bấm Đồng bộ danh sách khách hàng rồi thử ${params.actionLabel} lại để tránh thao tác nhầm khách.`
    );
  }
}

export async function updateCustomerRowInSheet(params: {
  spreadsheetId: string;
  sheetId?: number;
  sheetTitle: string;
  rowNumber: number;
  accessToken: string;
  allTabs?: SheetMetadata['allTabs'];
  expectedTaxCode?: string;
  row: {
    dateAdded: string;
    addedBy: string;
    taxCode: string;
    companyName: string;
    address: string;
    phone: string;
    email: string;
    bbgnDeliveryInfo?: string;
    firstBbgnDate?: string;
    companyCode?: string;
    customerFolder?: string;
  };
}): Promise<void> {
  if (typeof params.sheetId === 'number') {
    await formatTaxAndPhoneColumnsAsText(params.spreadsheetId, params.sheetId, params.accessToken);
  }

  // Guard against shifted rows when multiple machines edit the customer sheet concurrently
  await assertCustomerRowTaxCodeMatches({
    spreadsheetId: params.spreadsheetId,
    sheetTitle: params.sheetTitle,
    rowNumber: params.rowNumber,
    ...(params.expectedTaxCode !== undefined ? { expectedTaxCode: params.expectedTaxCode } : {}),
    accessToken: params.accessToken,
    actionLabel: 'cập nhật',
  });

  const range = formatSheetRange(params.sheetTitle, `A${params.rowNumber}:G${params.rowNumber}`);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${params.spreadsheetId}/values/${encodeURIComponent(
      range
    )}?valueInputOption=RAW`,
    params.accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        values: [
          [
            params.row.dateAdded,
            params.row.addedBy,
            params.row.taxCode,
            params.row.companyName,
            params.row.address,
            params.row.phone,
            params.row.email,
          ],
        ],
      }),
    }
  );

  // Only update optional BBGN / Company Code / Customer Folder columns when explicitly provided
  if (
    params.row.bbgnDeliveryInfo !== undefined ||
    params.row.firstBbgnDate !== undefined ||
    params.row.companyCode !== undefined ||
    params.row.customerFolder !== undefined
  ) {
    const colMap = await ensureCustomerBbgnColumns(
      params.spreadsheetId,
      params.sheetId,
      params.sheetTitle,
      params.accessToken,
      params.allTabs
    );
    if (params.row.companyCode !== undefined) {
      const colLetter = colIndexToLetter(colMap.companyCodeIdx);
      const cellRange = formatSheetRange(params.sheetTitle, `${colLetter}${params.rowNumber}`);
      await sheetsFetch(
        `${SHEETS_API_BASE}/${params.spreadsheetId}/values/${encodeURIComponent(
          cellRange
        )}?valueInputOption=RAW`,
        params.accessToken,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [[params.row.companyCode]] }),
        }
      );
    }
    if (params.row.bbgnDeliveryInfo !== undefined) {
      const colLetter = colIndexToLetter(colMap.bbgnDeliveryInfoIdx);
      const cellRange = formatSheetRange(params.sheetTitle, `${colLetter}${params.rowNumber}`);
      await sheetsFetch(
        `${SHEETS_API_BASE}/${params.spreadsheetId}/values/${encodeURIComponent(
          cellRange
        )}?valueInputOption=RAW`,
        params.accessToken,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [[params.row.bbgnDeliveryInfo]] }),
        }
      );
    }
    if (params.row.firstBbgnDate !== undefined) {
      const colLetter = colIndexToLetter(colMap.firstBbgnDateIdx);
      const cellRange = formatSheetRange(params.sheetTitle, `${colLetter}${params.rowNumber}`);
      await sheetsFetch(
        `${SHEETS_API_BASE}/${params.spreadsheetId}/values/${encodeURIComponent(
          cellRange
        )}?valueInputOption=RAW`,
        params.accessToken,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [[params.row.firstBbgnDate]] }),
        }
      );
    }
    if (params.row.customerFolder !== undefined) {
      const colLetter = colIndexToLetter(colMap.customerFolderIdx);
      const cellRange = formatSheetRange(params.sheetTitle, `${colLetter}${params.rowNumber}`);
      await sheetsFetch(
        `${SHEETS_API_BASE}/${params.spreadsheetId}/values/${encodeURIComponent(
          cellRange
        )}?valueInputOption=RAW`,
        params.accessToken,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [[params.row.customerFolder]] }),
        }
      );
    }
  }
}

export async function setCustomerFirstBbgnDateIfEmpty(params: {
  spreadsheetId: string;
  sheetId?: number;
  sheetTitle: string;
  rowNumber: number;
  accessToken: string;
  dateVi: string;
  allTabs?: SheetMetadata['allTabs'];
  expectedTaxCode?: string;
}): Promise<{ updated: boolean; date: string }> {
  await assertCustomerRowTaxCodeMatches({
    spreadsheetId: params.spreadsheetId,
    sheetTitle: params.sheetTitle,
    rowNumber: params.rowNumber,
    ...(params.expectedTaxCode !== undefined ? { expectedTaxCode: params.expectedTaxCode } : {}),
    accessToken: params.accessToken,
    actionLabel: 'ghi ngày BBGN-HĐ đầu tiên',
  });
  const colMap = await ensureCustomerBbgnColumns(
    params.spreadsheetId,
    params.sheetId,
    params.sheetTitle,
    params.accessToken,
    params.allTabs
  );
  const dateColLetter = colIndexToLetter(colMap.firstBbgnDateIdx);
  const cellRange = formatSheetRange(params.sheetTitle, `${dateColLetter}${params.rowNumber}`);
  interface RawValues {
    values?: string[][];
  }
  const existingRes = await sheetsFetch<RawValues>(
    `${SHEETS_API_BASE}/${params.spreadsheetId}/values/${encodeURIComponent(cellRange)}`,
    params.accessToken
  );
  const current = (existingRes.values?.[0]?.[0] ?? '').trim();
  if (current) {
    return { updated: false, date: current };
  }
  await sheetsFetch(
    `${SHEETS_API_BASE}/${params.spreadsheetId}/values/${encodeURIComponent(
      cellRange
    )}?valueInputOption=RAW`,
    params.accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [[params.dateVi]] }),
    }
  );
  return { updated: true, date: params.dateVi };
}

export async function deleteCustomerRowFromSheet(params: {
  spreadsheetId: string;
  sheetId: number;
  rowNumber: number;
  accessToken: string;
  sheetTitle?: string;
  expectedTaxCode?: string;
}): Promise<void> {
  if (params.sheetTitle && params.expectedTaxCode !== undefined) {
    await assertCustomerRowTaxCodeMatches({
      spreadsheetId: params.spreadsheetId,
      sheetTitle: params.sheetTitle,
      rowNumber: params.rowNumber,
      expectedTaxCode: params.expectedTaxCode,
      accessToken: params.accessToken,
      actionLabel: 'xóa',
    });
  }
  await sheetsFetch(`${SHEETS_API_BASE}/${params.spreadsheetId}:batchUpdate`, params.accessToken, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: params.sheetId,
              dimension: 'ROWS',
              startIndex: params.rowNumber - 1,
              endIndex: params.rowNumber,
            },
          },
        },
      ],
    }),
  });
}

export async function createCustomerSpreadsheet(accessToken: string): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheetTitle: string;
}> {
  interface CreateRes {
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: Array<{ properties?: { sheetId?: number } }>;
  }

  const created = await sheetsFetch<CreateRes>(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: 'Danh sách khách hàng - Titan Materials',
      },
      sheets: [
        {
          properties: {
            title: 'Khách hàng',
          },
        },
      ],
    }),
  });

  const createdSheetId = created.sheets?.[0]?.properties?.sheetId ?? 0;
  await formatTaxAndPhoneColumnsAsText(created.spreadsheetId, createdSheetId, accessToken);

  if (SHEET_HEADERS.length > 10) {
    await resizeSheetGrid(created.spreadsheetId, createdSheetId, 1000, SHEET_HEADERS.length, accessToken);
  }
  await sheetsFetch(
    `${SHEETS_API_BASE}/${created.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange('Khách hàng', `A1:${colIndexToLetter(SHEET_HEADERS.length - 1)}1`)
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [SHEET_HEADERS] }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    sheetTitle: 'Khách hàng',
  };
}

function colIndexToLetter(index: number): string {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

function normalizeHeaderCell(cell: string | undefined): string {
  return (cell ?? '')
    .normalize('NFC')
    .trim()
    .toLocaleLowerCase('vi')
    .replace(/\s+/g, ' ');
}

function normalizeDimHeaderCell(cell: string | undefined): string {
  return normalizeHeaderCell(cell)
    .replace(/\s*\((mm|cm|m)\)\s*$/i, '')
    .trim();
}

function isQuotationHeaderRow(row: string[]): boolean {
  const joined = row.join(' ').toLocaleLowerCase('vi');
  return (
    joined.includes('số báo giá') ||
    joined.includes('tên hạng mục') ||
    joined.includes('mác vật liệu') ||
    joined.includes('mác') ||
    joined.includes('đơn giá')
  );
}

function parseNumericCell(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = String(raw).trim().replace(/\s+/g, '');
  if (!cleaned) return 0;

  const isNegative = cleaned.startsWith('-');
  const unsigned = cleaned.replace(/[^\d.,]/g, '');
  if (!unsigned) return 0;

  const dotCount = (unsigned.match(/\./g) || []).length;
  const commaCount = (unsigned.match(/,/g) || []).length;

  let normalized = unsigned;
  if (dotCount > 0 && commaCount > 0) {
    if (unsigned.lastIndexOf(',') > unsigned.lastIndexOf('.')) {
      normalized = unsigned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = unsigned.replace(/,/g, '');
    }
  } else if (dotCount > 1) {
    normalized = unsigned.replace(/\./g, '');
  } else if (dotCount === 1) {
    const [before = '', after = ''] = unsigned.split('.');
    if (!/^0+$/.test(before) && after.length >= 3) {
      normalized = unsigned.replace('.', '');
    }
  } else if (commaCount > 1) {
    normalized = unsigned.replace(/,/g, '');
  } else if (commaCount === 1) {
    normalized = unsigned.replace(',', '.');
  }

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed)) return 0;
  const signed = isNegative ? -parsed : parsed;
  return Math.round(signed * 100) / 100;
}

async function formatQuotationTextColumns(
  spreadsheetId: string,
  sheetId: number,
  accessToken: string
): Promise<void> {
  // Col C (index 2): Mã số thuế, Col K (index 10): Mác vật liệu
  try {
    await sheetsFetch(`${SHEETS_API_BASE}/${spreadsheetId}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            repeatCell: {
              range: { sheetId, startColumnIndex: 2, endColumnIndex: 3 },
              cell: { userEnteredFormat: { numberFormat: { type: 'TEXT' } } },
              fields: 'userEnteredFormat.numberFormat',
            },
          },
          {
            repeatCell: {
              range: { sheetId, startColumnIndex: 10, endColumnIndex: 11 },
              cell: { userEnteredFormat: { numberFormat: { type: 'TEXT' } } },
              fields: 'userEnteredFormat.numberFormat',
            },
          },
        ],
      }),
    });
  } catch {
    // Non-critical formatting failure
  }
}

async function resizeSheetGrid(
  spreadsheetId: string,
  sheetId: number,
  rowCount: number,
  columnCount: number,
  accessToken: string
): Promise<void> {
  await sheetsFetch(`${SHEETS_API_BASE}/${spreadsheetId}:batchUpdate`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          updateSheetProperties: {
            properties: {
              sheetId,
              gridProperties: {
                rowCount: Math.max(1, rowCount),
                columnCount: Math.max(1, columnCount),
              },
            },
            fields: 'gridProperties.rowCount,gridProperties.columnCount',
          },
        },
      ],
    }),
  });
  spreadsheetMetaCache.delete(spreadsheetId);
}

function normalizeTaxKey(raw: string | number | undefined): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/^0+/, '');
}

function normalizeCompanyNameKey(raw: string | number | undefined): string {
  return String(raw ?? '')
    .normalize('NFC')
    .trim()
    .toLocaleLowerCase('vi')
    .replace(/\s+/g, ' ');
}

function sortQuotationSheetRows(
  rows: Array<Array<string | number>>,
  headers: string[],
  dimFields: Array<{ key: string; label: string; title: string }>
): Array<Array<string | number>> {
  if (rows.length <= 1) return rows;

  const headerLookup = new Map<string, number>();
  const dimHeaderLookup = new Map<string, number>();
  headers.forEach((h, idx) => {
    const key = normalizeHeaderCell(h);
    if (key && !headerLookup.has(key)) headerLookup.set(key, idx);
    const dimKey = normalizeDimHeaderCell(h);
    if (dimKey && !dimHeaderLookup.has(dimKey)) dimHeaderLookup.set(dimKey, idx);
  });

  const dateCol = headerLookup.get('ngày báo giá') ?? 0;
  const taxCol = headerLookup.get('mã số thuế') ?? 2;
  const companyCol = headerLookup.get('tên công ty') ?? 3;
  const gradeCol = headerLookup.get('mác vật liệu') ?? headerLookup.get('mác') ?? 10;
  const dimCols: number[] = [];
  for (const field of dimFields) {
    const idx =
      dimHeaderLookup.get(normalizeDimHeaderCell(field.label)) ??
      dimHeaderLookup.get(normalizeDimHeaderCell(field.title));
    if (idx !== undefined) dimCols.push(idx);
  }

  // Union-Find so rows sharing either MST or Tên công ty stay strictly grouped together
  const parent = rows.map((_, i) => i);
  const find = (x: number): number => {
    let cur = x;
    while (parent[cur] !== cur) {
      const next = parent[cur] ?? cur;
      parent[cur] = parent[next] ?? next;
      cur = parent[cur] ?? next;
    }
    return cur;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const taxToRow = new Map<string, number>();
  const nameToRow = new Map<string, number>();
  rows.forEach((row, i) => {
    const taxKey = normalizeTaxKey(row[taxCol]);
    const nameKey = normalizeCompanyNameKey(row[companyCol]);
    if (taxKey) {
      const prev = taxToRow.get(taxKey);
      if (prev !== undefined) union(prev, i);
      else taxToRow.set(taxKey, i);
    }
    if (nameKey) {
      const prev = nameToRow.get(nameKey);
      if (prev !== undefined) union(prev, i);
      else nameToRow.set(nameKey, i);
    }
  });

  // Assign a canonical sortable label to every company group
  const groupLabel = new Map<number, string>();
  const groupHasIdentity = new Map<number, boolean>();
  rows.forEach((row, i) => {
    const root = find(i);
    const nameKey = normalizeCompanyNameKey(row[companyCol]);
    const taxKey = normalizeTaxKey(row[taxCol]);
    const candidate = nameKey || taxKey;
    if (candidate) {
      groupHasIdentity.set(root, true);
      const cur = groupLabel.get(root);
      if (!cur || (nameKey && cur === taxKey) || candidate.localeCompare(cur, 'vi') < 0) {
        groupLabel.set(root, candidate);
      }
    } else if (!groupLabel.has(root)) {
      groupLabel.set(root, '');
      groupHasIdentity.set(root, false);
    }
  });

  const compareDimCell = (aRaw: string | number | undefined, bRaw: string | number | undefined): number => {
    const aNorm = normalizeDimValue(aRaw);
    const bNorm = normalizeDimValue(bRaw);
    if (!aNorm && !bNorm) return 0;
    if (!aNorm) return 1;
    if (!bNorm) return -1;

    const aNum = Number.parseFloat(aNorm);
    const bNum = Number.parseFloat(bNorm);
    const aIsNum = Number.isFinite(aNum) && /^\d+(\.\d+)?$/.test(aNorm);
    const bIsNum = Number.isFinite(bNum) && /^\d+(\.\d+)?$/.test(bNorm);
    if (aIsNum && bIsNum) {
      if (Math.abs(aNum - bNum) > 1e-9) return aNum - bNum;
      return 0;
    }
    return aNorm.localeCompare(bNorm, 'vi', { numeric: true, sensitivity: 'base' });
  };

  return rows
    .map((row, idx) => ({
      row,
      idx,
      root: find(idx),
      dateKey: normalizeDateKeyForCompare(row[dateCol]),
    }))
    .sort((a, b) => {
      // 1. Ngày báo giá (cũ -> mới)
      if (a.dateKey !== b.dateKey) {
        if (!a.dateKey) return 1;
        if (!b.dateKey) return -1;
        return a.dateKey.localeCompare(b.dateKey);
      }

      // 2. Company group (MST / Tên CTY trùng nhau nằm sát nhau)
      if (a.root !== b.root) {
        const aHas = groupHasIdentity.get(a.root) ?? false;
        const bHas = groupHasIdentity.get(b.root) ?? false;
        if (aHas !== bHas) return aHas ? -1 : 1;
        const aLbl = groupLabel.get(a.root) ?? '';
        const bLbl = groupLabel.get(b.root) ?? '';
        const cmpLbl = aLbl.localeCompare(bLbl, 'vi', { numeric: true, sensitivity: 'base' });
        if (cmpLbl !== 0) return cmpLbl;
        return a.root - b.root;
      }

      // 2. Mác vật liệu
      const gradeCmp = normalizeGradeKey(String(a.row[gradeCol] ?? '')).localeCompare(
        normalizeGradeKey(String(b.row[gradeCol] ?? '')),
        'vi',
        { numeric: true, sensitivity: 'base' }
      );
      if (gradeCmp !== 0) return gradeCmp;

      // 3. Size từ nhỏ tới lớn
      for (const col of dimCols) {
        const sizeCmp = compareDimCell(a.row[col], b.row[col]);
        if (sizeCmp !== 0) return sizeCmp;
      }

      // Stable tie-breaker
      return a.idx - b.idx;
    })
    .map((entry) => entry.row);
}

async function ensureSheetTabExists(
  spreadsheetId: string,
  accessToken: string,
  desiredTitle: string,
  allTabs: SheetMetadata['allTabs'],
  initialRowCount: number,
  initialColumnCount: number
): Promise<{
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
  created: boolean;
}> {
  const trimmed = desiredTitle.trim();
  const norm = trimmed.normalize('NFC').toLocaleLowerCase('vi');
  const existing = allTabs.find((t) => t.title.trim().normalize('NFC').toLocaleLowerCase('vi') === norm);
  if (existing) {
    return {
      sheetId: existing.sheetId,
      title: existing.title,
      rowCount: existing.rowCount ?? 1,
      columnCount: existing.columnCount ?? initialColumnCount,
      created: false,
    };
  }

  interface BatchUpdateRes {
    replies?: Array<{
      addSheet?: {
        properties?: {
          sheetId?: number;
          title?: string;
          gridProperties?: {
            rowCount?: number;
            columnCount?: number;
          };
        };
      };
    }>;
  }

  const rowCount = Math.max(1, initialRowCount);
  const columnCount = Math.max(1, initialColumnCount);

  const res = await sheetsFetch<BatchUpdateRes>(
    `${SHEETS_API_BASE}/${spreadsheetId}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: trimmed,
                gridProperties: {
                  rowCount,
                  columnCount,
                },
              },
            },
          },
        ],
      }),
    }
  );

  const createdProps = res.replies?.[0]?.addSheet?.properties;
  const tab = {
    sheetId: createdProps?.sheetId ?? 0,
    title: createdProps?.title || trimmed,
    rowCount: createdProps?.gridProperties?.rowCount ?? rowCount,
    columnCount: createdProps?.gridProperties?.columnCount ?? columnCount,
  };
  allTabs.push(tab);
  spreadsheetMetaCache.delete(spreadsheetId);
  return { ...tab, created: true };
}

export const COMPACT_ITEMS_HEADERS = ['quote_key', 'updated_at', 'items_v1'] as const;

const COMPACT_ITEMS_CELL_LIMIT = 40000;

export function isDsHangMucTab(title: string): boolean {
  return (title || '').trim().normalize('NFC').toLocaleLowerCase('vi').includes('_dshạngmục');
}

export function isDsDonHangTab(title: string): boolean {
  return (title || '').trim().normalize('NFC').toLocaleLowerCase('vi').includes('_dsđơnhàng');
}

export function extractTabYear(title: string): number {
  const match = /(20\d{2}|19\d{2})/.exec(title || '');
  return match?.[1] ? Number.parseInt(match[1], 10) : 0;
}

export function compareUnifiedTabTitles(aTitle: string, bTitle: string): number {
  const aIsOrder = isDsDonHangTab(aTitle);
  const aIsItem = isDsHangMucTab(aTitle);
  const bIsOrder = isDsDonHangTab(bTitle);
  const bIsItem = isDsHangMucTab(bTitle);
  const aManaged = aIsOrder || aIsItem;
  const bManaged = bIsOrder || bIsItem;

  if (aManaged && !bManaged) return -1;
  if (!aManaged && bManaged) return 1;
  if (aManaged && bManaged) {
    const yearDiff = extractTabYear(bTitle) - extractTabYear(aTitle);
    if (yearDiff !== 0) return yearDiff;
    if (aIsOrder && bIsItem) return -1;
    if (aIsItem && bIsOrder) return 1;
  }
  return aTitle.localeCompare(bTitle, 'vi');
}

export async function sortUnifiedTabsInSpreadsheet(
  spreadsheetUrlOrId: string,
  accessToken: string
): Promise<{ metadata: SheetMetadata; reordered: boolean }> {
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken, undefined, {
    skipCache: true,
  });
  const managed = metadata.allTabs.filter(
    (t) => isDsDonHangTab(t.title) || isDsHangMucTab(t.title)
  );
  if (managed.length < 2) {
    return { metadata, reordered: false };
  }
  const desiredOrder = [
    ...[...managed].sort((a, b) => compareUnifiedTabTitles(a.title, b.title)),
    ...metadata.allTabs.filter((t) => !isDsDonHangTab(t.title) && !isDsHangMucTab(t.title)),
  ];
  const alreadySorted = desiredOrder.every((t, idx) => metadata.allTabs[idx]?.sheetId === t.sheetId);
  if (alreadySorted) {
    return { metadata, reordered: false };
  }

  const requests = desiredOrder.map((t, index) => ({
    updateSheetProperties: {
      properties: { sheetId: t.sheetId, index },
      fields: 'index',
    },
  }));
  await sheetsFetch(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ requests }),
    }
  );
  invalidateSpreadsheetMetadataCache(spreadsheetUrlOrId);
  const refreshed = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken, undefined, {
    skipCache: true,
  });
  return { metadata: refreshed, reordered: true };
}

function isCompactItemsHeaderRow(row: string[]): boolean {
  const c0 = normalizeHeaderCell(row[0] ?? '');
  const c2 = normalizeHeaderCell(row[2] ?? '');
  return c0 === 'quote_key' || c2 === 'items_v1';
}

type CompactItemTuple = Array<string | number | Record<string, string>>;

function encodeCompactItemTuple(r: Omit<QuotationHistoryRecord, 'id' | 'rowNumber'>): CompactItemTuple {
  const dimsObj = r.dimsMap && Object.keys(r.dimsMap).length > 0 ? r.dimsMap : '';
  const tuple: CompactItemTuple = [
    r.itemName ?? '',
    r.unit ?? '',
    r.quantity ?? '',
    Number(r.unitPrice) || 0,
    r.vatLabel ?? '',
    Number(r.lineTotal) || 0,
    r.materialGrade ?? '',
    r.materialShape ?? '',
    r.dimensions ?? '',
    dimsObj,
    r.supplierName ?? '',
    r.supplierQty ?? '',
    r.supplierWeight ?? '',
    r.supplierPriceMode ?? '',
    Number(r.supplierUnitPrice) || 0,
  ];
  while (tuple.length > 1) {
    const last = tuple[tuple.length - 1];
    if (last === '' || last === 0) tuple.pop();
    else break;
  }
  return tuple;
}

function buildCompactRowsForQuote(
  quoteKey: string,
  updatedAt: string,
  rows: Array<Omit<QuotationHistoryRecord, 'id' | 'rowNumber'>>
): Array<[string, string, string]> {
  if (rows.length === 0) return [];
  const head = rows[0]!;
  const tuples = rows.map(encodeCompactItemTuple);

  const chunks: CompactItemTuple[][] = [];
  let current: CompactItemTuple[] = [];
  const baseOverhead =
    JSON.stringify([1, head.quoteDate ?? '', head.quoteNumber ?? '', head.customerTaxCode ?? '', head.customerName ?? '', []]).length;
  let currentLen = baseOverhead;

  for (const t of tuples) {
    const tStr = JSON.stringify(t);
    if (current.length > 0 && currentLen + tStr.length + 1 > COMPACT_ITEMS_CELL_LIMIT) {
      chunks.push(current);
      current = [t];
      currentLen = baseOverhead + tStr.length;
    } else {
      current.push(t);
      currentLen += tStr.length + 1;
    }
  }
  if (current.length > 0) chunks.push(current);

  return chunks.map((chunk, idx) => {
    const rowKey = idx === 0 ? quoteKey : `${quoteKey}#${idx + 1}`;
    const payload = JSON.stringify([
      1,
      head.quoteDate ?? '',
      head.quoteNumber ?? '',
      head.customerTaxCode ?? '',
      head.customerName ?? '',
      chunk,
    ]);
    return [rowKey, updatedAt, payload];
  });
}

function parseCompactItemRowsFromTab(
  tab: { sheetId: number; title: string },
  rawRows: string[][]
): QuotationHistoryRecord[] {
  const out: QuotationHistoryRecord[] = [];
  for (let i = 1; i < rawRows.length; i++) {
    const row = rawRows[i];
    if (!row) continue;
    const rawJson = (row[2] ?? '').trim();
    if (!rawJson) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      continue;
    }
    if (!Array.isArray(parsed) || parsed[0] !== 1 || !Array.isArray(parsed[5])) continue;
    const quoteDate = String(parsed[1] ?? '');
    const quoteNumber = String(parsed[2] ?? '');
    const customerTaxCode = String(parsed[3] ?? '');
    const customerName = String(parsed[4] ?? '');
    const items = parsed[5] as unknown[];

    for (let j = 0; j < items.length; j++) {
      const tuple = items[j];
      if (!Array.isArray(tuple)) continue;
      const rawDimsMap = tuple[9];
      const dimsMap =
        rawDimsMap && typeof rawDimsMap === 'object' && !Array.isArray(rawDimsMap)
          ? (rawDimsMap as Record<string, string>)
          : undefined;
      const supplierName = String(tuple[10] ?? '');
      const supplierQty = String(tuple[11] ?? '');
      const supplierWeight = String(tuple[12] ?? '');
      const rawMode = String(tuple[13] ?? '');
      const supplierPriceMode: 'kg' | 'pcs' | '' =
        rawMode === 'kg' ? 'kg' : rawMode === 'pcs' ? 'pcs' : '';
      const supplierUnitPrice = Number(tuple[14] ?? 0) || 0;

      out.push({
        id: `qhc-${tab.sheetId}-${i + 1}-${j}`,
        rowNumber: i + 1,
        quoteDate,
        quoteNumber,
        customerTaxCode,
        customerName,
        itemName: String(tuple[0] ?? ''),
        unit: String(tuple[1] ?? ''),
        quantity: String(tuple[2] ?? ''),
        unitPrice: Number(tuple[3] ?? 0) || 0,
        vatLabel: String(tuple[4] ?? ''),
        lineTotal: Number(tuple[5] ?? 0) || 0,
        materialGrade: String(tuple[6] ?? ''),
        materialShape: String(tuple[7] ?? ''),
        dimensions: String(tuple[8] ?? ''),
        ...(dimsMap && Object.keys(dimsMap).length > 0 ? { dimsMap } : {}),
        ...(supplierName ? { supplierName } : {}),
        ...(supplierQty ? { supplierQty } : {}),
        ...(supplierWeight ? { supplierWeight } : {}),
        ...(supplierPriceMode ? { supplierPriceMode } : {}),
        ...(supplierUnitPrice > 0 ? { supplierUnitPrice } : {}),
      });
    }
  }
  return out;
}

export async function createSheetTabWithHeaders(
  spreadsheetUrlOrId: string,
  accessToken: string,
  tabTitle: string,
  headers: readonly string[]
): Promise<{ metadata: SheetMetadata; tabTitle: string; created: boolean }> {
  const trimmed = tabTitle.trim();
  if (!trimmed) {
    throw new Error('Vui lòng nhập tên sheet mới.');
  }
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken, undefined, {
    skipCache: true,
  });
  const allTabs = [...metadata.allTabs];
  const colCount = Math.max(4, headers.length);
  const tab = await ensureSheetTabExists(
    metadata.spreadsheetId,
    accessToken,
    trimmed,
    allTabs,
    2,
    colCount
  );
  if (tab.created && headers.length > 0) {
    const endCol = colIndexToLetter(headers.length - 1);
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(tab.title, `A1:${endCol}1`)
      )}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [[...headers]] }),
      }
    );
  }
  invalidateSpreadsheetMetadataCache(spreadsheetUrlOrId);
  if (isDsDonHangTab(tab.title) || isDsHangMucTab(tab.title)) {
    try {
      await sortUnifiedTabsInSpreadsheet(spreadsheetUrlOrId, accessToken);
    } catch {
      // Non-fatal: tab was already created successfully
    }
  }
  const refreshed = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken, tab.title, {
    skipCache: true,
  });
  return { metadata: refreshed, tabTitle: tab.title, created: tab.created };
}

function parseQuotationRowsFromTab(
  tab: { sheetId: number; title: string },
  rawRows: string[][]
): QuotationHistoryRecord[] {
  if (rawRows.length === 0) return [];
  const headerRow = rawRows[0] ?? [];
  if (isCompactItemsHeaderRow(headerRow)) {
    return parseCompactItemRowsFromTab(tab, rawRows);
  }
  if (!isQuotationHeaderRow(headerRow)) return [];

  const headerIndex = new Map<string, number>();
  const dimHeaderIndex = new Map<string, number>();
  headerRow.forEach((h, idx) => {
    const key = normalizeHeaderCell(h);
    if (key && !headerIndex.has(key)) {
      headerIndex.set(key, idx);
    }
    const dimKey = normalizeDimHeaderCell(h);
    if (dimKey && !dimHeaderIndex.has(dimKey)) {
      dimHeaderIndex.set(dimKey, idx);
    }
  });

  const getIdx = (...names: string[]): number => {
    for (const name of names) {
      const idx = headerIndex.get(name.normalize('NFC').toLocaleLowerCase('vi'));
      if (idx !== undefined) return idx;
    }
    return -1;
  };

  const getCell = (row: string[], idx: number): string =>
    idx >= 0 ? (row[idx] ?? '').trim() : '';

  const quoteDateIdx = getIdx('ngày báo giá');
  const quoteNumberIdx = getIdx('số báo giá');
  const taxCodeIdx = getIdx('mã số thuế');
  const customerNameIdx = getIdx('tên công ty');
  const itemNameIdx = getIdx('tên hạng mục');
  const unitIdx = getIdx('đvt');
  const qtyIdx = getIdx('số lượng');
  const unitPriceIdx = getIdx('đơn giá');
  const vatIdx = getIdx('thuế vat');
  const lineTotalIdx = getIdx('thành tiền');
  const gradeIdx = getIdx('mác vật liệu', 'mác');
  const shapeIdx = getIdx('dạng vật liệu', 'dạng');
  const dimensionsIdx = getIdx('kích thước');
  const supplierNameIdx = getIdx('tên ncc');
  const supplierQtyIdx = getIdx('số lượng ncc', 'sl ncc');
  const supplierWeightIdx = getIdx(
    'trọng lượng/pcs',
    'trọng lượng/pcs ncc',
    'trọng lượng ncc'
  );
  const supplierModeIdx = getIdx('loại giá ncc', 'đơn vị giá ncc', 'chế độ giá ncc');
  const supplierPriceIdx = getIdx('đơn giá ncc');
  const supplierPriceKgIdx = getIdx('đơn giá ncc (theo kg)');
  const supplierPricePcsIdx = getIdx('đơn giá ncc (theo pcs)');

  // Must match at least quotation-identifying columns
  if (itemNameIdx < 0 && unitPriceIdx < 0 && quoteNumberIdx < 0) return [];

  const dimFields = getDimensionFieldsForShape(tab.title);
  const dimColIndexes: Array<{ key: string; idx: number }> = [];
  for (const field of dimFields) {
    const labelKey = normalizeDimHeaderCell(field.label);
    const titleKey = normalizeDimHeaderCell(field.title);
    const idx = dimHeaderIndex.get(labelKey) ?? dimHeaderIndex.get(titleKey);
    if (idx !== undefined) {
      dimColIndexes.push({ key: field.key, idx });
    }
  }

  const out: QuotationHistoryRecord[] = [];
  for (let i = 1; i < rawRows.length; i++) {
    const row = rawRows[i];
    if (!row || row.every((cell) => !String(cell || '').trim())) continue;

    const materialShape = (shapeIdx >= 0 ? getCell(row, shapeIdx) : '') || tab.title;
    const dimsMap: Record<string, string> = {};

    for (const entry of dimColIndexes) {
      const val = getCell(row, entry.idx);
      if (val) dimsMap[entry.key] = val;
    }

    const legacyDimText = dimensionsIdx >= 0 ? getCell(row, dimensionsIdx) : '';
    if (Object.keys(dimsMap).length === 0 && legacyDimText) {
      const parsedLegacy = parseDimensionsSummary(legacyDimText);
      for (const field of dimFields) {
        const val = parsedLegacy[field.key.toLowerCase()];
        if (val) dimsMap[field.key] = val;
      }
    }

    const dimensions =
      Object.keys(dimsMap).length > 0
        ? formatDimensionsSummary(materialShape, dimsMap) || legacyDimText
        : legacyDimText;

    const supplierName = getCell(row, supplierNameIdx);
    const supplierQty = getCell(row, supplierQtyIdx);
    const supplierWeight = getCell(row, supplierWeightIdx);
    const rawSupplierMode = getCell(row, supplierModeIdx).toLocaleLowerCase('vi');
    const legacyPriceKg =
      supplierPriceKgIdx >= 0 ? parseNumericCell(row[supplierPriceKgIdx]) : 0;
    const legacyPricePcs =
      supplierPricePcsIdx >= 0 ? parseNumericCell(row[supplierPricePcsIdx]) : 0;
    const supplierPriceMode: 'pcs' | 'kg' | undefined = rawSupplierMode.includes('kg')
      ? 'kg'
      : rawSupplierMode.includes('pcs')
        ? 'pcs'
        : legacyPriceKg > 0
          ? 'kg'
          : legacyPricePcs > 0
            ? 'pcs'
            : undefined;
    const primarySupplierPrice =
      supplierPriceIdx >= 0 ? parseNumericCell(row[supplierPriceIdx]) : 0;
    const supplierUnitPrice =
      primarySupplierPrice > 0
        ? primarySupplierPrice
        : legacyPriceKg > 0
          ? legacyPriceKg
          : legacyPricePcs;

    out.push({
      id: `qhs-${tab.sheetId}-${i + 1}`,
      rowNumber: i + 1,
      quoteDate: getCell(row, quoteDateIdx),
      quoteNumber: getCell(row, quoteNumberIdx),
      customerTaxCode: getCell(row, taxCodeIdx),
      customerName: getCell(row, customerNameIdx),
      itemName: getCell(row, itemNameIdx),
      materialGrade: getCell(row, gradeIdx),
      materialShape,
      dimensions,
      ...(Object.keys(dimsMap).length > 0 ? { dimsMap } : {}),
      unit: getCell(row, unitIdx),
      quantity: getCell(row, qtyIdx),
      unitPrice: unitPriceIdx >= 0 ? parseNumericCell(row[unitPriceIdx]) : 0,
      vatLabel: getCell(row, vatIdx),
      lineTotal: lineTotalIdx >= 0 ? parseNumericCell(row[lineTotalIdx]) : 0,
      ...(supplierName ? { supplierName } : {}),
      ...(supplierQty ? { supplierQty } : {}),
      ...(supplierWeight ? { supplierWeight } : {}),
      ...(supplierPriceMode ? { supplierPriceMode } : {}),
      ...(supplierUnitPrice > 0 || supplierPriceIdx >= 0 ? { supplierUnitPrice } : {}),
    });
  }

  return out;
}

export async function fetchQuotationHistoryFromSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  preferredSheetTitle?: string,
  options?: { singleTabOnly?: boolean }
): Promise<{
  metadata: SheetMetadata;
  records: QuotationHistoryRecord[];
  hasHeader: boolean;
}> {
  const metadata = await getSpreadsheetMetadata(
    spreadsheetUrlOrId,
    accessToken,
    preferredSheetTitle
  );

  interface RawValues {
    values?: string[][];
  }
  interface BatchGetResponse {
    valueRanges?: Array<{
      range?: string;
      values?: string[][];
    }>;
  }

  let candidateTabs = metadata.allTabs.filter((tab) => !tab.title.trim().startsWith('_'));
  if (options?.singleTabOnly && preferredSheetTitle?.trim()) {
    const normPref = preferredSheetTitle.trim().normalize('NFC').toLocaleLowerCase('vi');
    const matched = metadata.allTabs.filter(
      (tab) => tab.title.trim().normalize('NFC').toLocaleLowerCase('vi') === normPref
    );
    candidateTabs = matched;
  }
  const allRecords: QuotationHistoryRecord[] = [];
  let foundAnyHeader = false;
  const BATCH_SIZE = 20;

  for (let start = 0; start < candidateTabs.length; start += BATCH_SIZE) {
    const chunk = candidateTabs.slice(start, start + BATCH_SIZE);
    const ranges = chunk.map((tab) => {
      const maxRows = Math.max(1, tab.rowCount ?? 100);
      const maxColLetter = colIndexToLetter(Math.max(0, (tab.columnCount ?? 26) - 1));
      return formatSheetRange(tab.title, `A1:${maxColLetter}${maxRows}`);
    });

    try {
      const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
      const batchData = await sheetsFetch<BatchGetResponse>(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values:batchGet?${query}`,
        accessToken
      );
      const valueRanges = batchData.valueRanges ?? [];
      for (let i = 0; i < chunk.length; i++) {
        const tab = chunk[i]!;
        const rawRows = valueRanges[i]?.values ?? [];
        if (
          rawRows.length > 0 &&
          (isCompactItemsHeaderRow(rawRows[0] ?? []) || isQuotationHeaderRow(rawRows[0] ?? []))
        ) {
          foundAnyHeader = true;
        }
        allRecords.push(...parseQuotationRowsFromTab(tab, rawRows));
      }
    } catch (err) {
      if (err instanceof SheetsAuthError) throw err;
      // Fallback per-tab so one unreadable tab doesn't block valid tabs in the same batch
      for (let i = 0; i < chunk.length; i++) {
        const tab = chunk[i]!;
        const range = ranges[i]!;
        try {
          const data = await sheetsFetch<RawValues>(
            `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(range)}`,
            accessToken
          );
          const rawRows = data.values ?? [];
          if (
            rawRows.length > 0 &&
            (isCompactItemsHeaderRow(rawRows[0] ?? []) || isQuotationHeaderRow(rawRows[0] ?? []))
          ) {
            foundAnyHeader = true;
          }
          allRecords.push(...parseQuotationRowsFromTab(tab, rawRows));
        } catch (tabErr) {
          if (tabErr instanceof SheetsAuthError) throw tabErr;
          // Skip unreadable/non-quotation tabs while scanning the workbook
        }
      }
    }
  }

  // Most recent quotes first
  allRecords.reverse();
  return { metadata, records: allRecords, hasHeader: foundAnyHeader };
}

function normalizeDateKeyForCompare(raw: unknown): string {
  const s = String(raw ?? '').trim();
  const vi = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (vi?.[1] && vi[2] && vi[3]) {
    return `${vi[3]}-${vi[2].padStart(2, '0')}-${vi[1].padStart(2, '0')}`;
  }
  return s;
}

function normalizeTextCellForCompare(raw: unknown): string {
  return String(raw ?? '').trim().normalize('NFC');
}

function makeQuoteIdentityKey(quoteDate: unknown, quoteNumber: unknown): string {
  const qNum = normalizeTextCellForCompare(quoteNumber).toLocaleUpperCase('vi');
  if (!qNum) return '';
  return `${normalizeDateKeyForCompare(quoteDate)}||${qNum}`;
}

export async function appendQuotationHistoryToSheet(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  preferredSheetTitle?: string;
  rows: Array<Omit<QuotationHistoryRecord, 'id' | 'rowNumber'>>;
}): Promise<{
  metadata: SheetMetadata;
  addedCount: number;
  updatedCount: number;
  unchangedCount: number;
  tabSummaries: Array<{
    title: string;
    count: number;
    added: number;
    updated: number;
    unchanged: number;
  }>;
}> {
  const metadata = await getSpreadsheetMetadata(
    params.spreadsheetUrlOrId,
    params.accessToken,
    params.preferredSheetTitle
  );

  // Single-sheet compact encoded mode for _DSHạngMục tabs
  if (params.preferredSheetTitle?.trim() && isDsHangMucTab(params.preferredSheetTitle)) {
    const targetTitle = params.preferredSheetTitle.trim();
    const allTabs = [...metadata.allTabs];
    const tab = await ensureSheetTabExists(
      metadata.spreadsheetId,
      params.accessToken,
      targetTitle,
      allTabs,
      2,
      3
    );

    const readRes = await sheetsFetch<{ values?: string[][] }>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(tab.title, `A1:C${Math.max(2, tab.rowCount)}`)
      )}`,
      params.accessToken
    );
    const existingValues = readRes.values ?? [];
    const hasHeader =
      existingValues.length > 0 && isCompactItemsHeaderRow(existingValues[0] ?? []);
    if (!hasHeader && existingValues.length === 0) {
      await sheetsFetch(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
          formatSheetRange(tab.title, 'A1:C1')
        )}?valueInputOption=RAW`,
        params.accessToken,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [[...COMPACT_ITEMS_HEADERS]] }),
        }
      );
    }

    const groupedByQuote = new Map<string, Array<Omit<QuotationHistoryRecord, 'id' | 'rowNumber'>>>();
    for (const r of params.rows) {
      const qKey = makeQuoteIdentityKey(r.quoteDate, r.quoteNumber) || `quote:${r.customerTaxCode || r.customerName}`;
      const list = groupedByQuote.get(qKey);
      if (list) list.push(r);
      else groupedByQuote.set(qKey, [r]);
    }

    const existingRowByBaseKey = new Map<string, Array<{ rowNumber: number; key: string; payload: string }>>();
    for (let i = hasHeader ? 1 : 0; i < existingValues.length; i++) {
      const r = existingValues[i];
      if (!r) continue;
      const k = (r[0] ?? '').trim();
      if (!k) continue;
      const baseKey = k.replace(/#\d+$/, '');
      const list = existingRowByBaseKey.get(baseKey);
      const entry = { rowNumber: i + 1, key: k, payload: r[2] ?? '' };
      if (list) list.push(entry);
      else existingRowByBaseKey.set(baseKey, [entry]);
    }

    const nowIso = new Date().toISOString();
    const updateData: Array<{ range: string; values: string[][] }> = [];
    const appendRows: Array<[string, string, string]> = [];
    let addedCount = 0;
    let updatedCount = 0;
    let unchangedCount = 0;

    for (const [qKey, qRows] of groupedByQuote.entries()) {
      const encodedRows = buildCompactRowsForQuote(qKey, nowIso, qRows);
      const existingEntries = existingRowByBaseKey.get(qKey) ?? [];
      if (existingEntries.length === 0) {
        appendRows.push(...encodedRows);
        addedCount += qRows.length;
        continue;
      }
      const sameAll =
        existingEntries.length === encodedRows.length &&
        encodedRows.every((er, idx) => existingEntries[idx]?.payload === er[2]);
      if (sameAll) {
        unchangedCount += qRows.length;
        continue;
      }
      for (let idx = 0; idx < encodedRows.length; idx++) {
        const er = encodedRows[idx]!;
        const old = existingEntries[idx];
        if (old) {
          updateData.push({
            range: formatSheetRange(tab.title, `A${old.rowNumber}:C${old.rowNumber}`),
            values: [er],
          });
        } else {
          appendRows.push(er);
        }
      }
      // Clear any leftover extra chunk rows for this quote
      for (let idx = encodedRows.length; idx < existingEntries.length; idx++) {
        const old = existingEntries[idx]!;
        updateData.push({
          range: formatSheetRange(tab.title, `A${old.rowNumber}:C${old.rowNumber}`),
          values: [['', '', '']],
        });
      }
      updatedCount += qRows.length;
    }

    if (updateData.length > 0) {
      await sheetsFetch(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values:batchUpdate`,
        params.accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ valueInputOption: 'RAW', data: updateData }),
        }
      );
    }
    if (appendRows.length > 0) {
      await sheetsFetch(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
          formatSheetRange(tab.title, 'A:C')
        )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
        params.accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ values: appendRows }),
        }
      );
    }

    invalidateSpreadsheetMetadataCache(params.spreadsheetUrlOrId);
    const refreshedMeta = await getSpreadsheetMetadata(
      params.spreadsheetUrlOrId,
      params.accessToken,
      tab.title
    );
    return {
      metadata: refreshedMeta,
      addedCount,
      updatedCount,
      unchangedCount,
      tabSummaries: [
        {
          title: tab.title,
          count: params.rows.length,
          added: addedCount,
          updated: updatedCount,
          unchanged: unchangedCount,
        },
      ],
    };
  }

  // Group rows by Dạng vật liệu (each shape maps to its own sheet tab)
  const grouped = new Map<string, Array<Omit<QuotationHistoryRecord, 'id' | 'rowNumber'>>>();
  for (const row of params.rows) {
    const shapeTitle = (row.materialShape || '').trim();
    if (!shapeTitle) {
      throw new Error(
        'Vui lòng chọn "Dạng vật liệu" cho từng hạng mục trước khi lưu vào Google Sheet.'
      );
    }
    const existingGroup = grouped.get(shapeTitle);
    if (existingGroup) {
      existingGroup.push(row);
    } else {
      grouped.set(shapeTitle, [row]);
    }
  }

  const allTabs = [...metadata.allTabs];
  const tabSummaries: Array<{
    title: string;
    count: number;
    added: number;
    updated: number;
    unchanged: number;
  }> = [];
  let addedCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;

  interface RawValues {
    values?: string[][];
  }

  for (const [shapeName, groupRows] of grouped.entries()) {
    const canonicalHeaders = buildShapeSheetHeaders(shapeName);
    const dimFields = getDimensionFieldsForShape(shapeName);
    const tab = await ensureSheetTabExists(
      metadata.spreadsheetId,
      params.accessToken,
      shapeName,
      allTabs,
      1 + groupRows.length,
      canonicalHeaders.length
    );

    let effectiveHeaders = [...canonicalHeaders];
    const existingDataRows: Array<Array<string | number>> = [];
    const existingSheetRowNumbers: number[] = [];
    let headerMatchesExisting = false;

    if (!tab.created) {
      const readLastCol = colIndexToLetter(
        Math.max(canonicalHeaders.length - 1, tab.columnCount - 1)
      );
      const readRange = formatSheetRange(tab.title, `A1:${readLastCol}${Math.max(1, tab.rowCount)}`);
      const existingRes = await sheetsFetch<RawValues>(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(readRange)}`,
        params.accessToken
      );
      const rawRows = existingRes.values || [];
      const firstRow = rawRows[0] ?? [];
      const hasValidHeader = firstRow.length > 0 && isQuotationHeaderRow(firstRow);

      if (hasValidHeader) {
        const canonicalNormSet = new Set(canonicalHeaders.map((h) => normalizeHeaderCell(h)));
        const extraHeaders = firstRow.filter((h) => {
          const norm = normalizeHeaderCell(h);
          return norm && !canonicalNormSet.has(norm);
        });
        effectiveHeaders = [...canonicalHeaders, ...extraHeaders];
        headerMatchesExisting =
          firstRow.length === effectiveHeaders.length &&
          firstRow.every(
            (h, i) => normalizeHeaderCell(h) === normalizeHeaderCell(effectiveHeaders[i] ?? '')
          );

        // Map existing rows into effectiveHeaders order so legacy/reordered columns are preserved cleanly
        const oldHeaderIdx = new Map<string, number>();
        firstRow.forEach((h, i) => {
          const key = normalizeHeaderCell(h);
          if (key && !oldHeaderIdx.has(key)) oldHeaderIdx.set(key, i);
        });

        for (let i = 1; i < rawRows.length; i++) {
          const row = rawRows[i];
          if (!row || row.every((cell) => !String(cell || '').trim())) continue;
          const mapped = effectiveHeaders.map((h) => {
            const oldIdx = oldHeaderIdx.get(normalizeHeaderCell(h));
            return oldIdx !== undefined ? (row[oldIdx] ?? '') : '';
          });
          existingDataRows.push(mapped);
          existingSheetRowNumbers.push(i + 1);
        }
      } else {
        // Keep any non-empty rows untouched in canonical order if header wasn't present
        for (let i = 0; i < rawRows.length; i++) {
          const row = rawRows[i];
          if (!row || row.every((cell) => !String(cell || '').trim())) continue;
          const padded = effectiveHeaders.map((_, colIdx) => row[colIdx] ?? '');
          existingDataRows.push(padded);
          existingSheetRowNumbers.push(i + 1);
        }
      }
    }

    const newRows: Array<Array<string | number>> = groupRows.map((r) => {
      const base: Array<string | number> = [
        r.quoteDate,
        r.quoteNumber,
        r.customerTaxCode,
        r.customerName,
        r.itemName,
        r.unit,
        r.quantity,
        r.unitPrice,
        r.vatLabel,
        r.lineTotal,
        r.materialGrade,
        ...dimFields.map((f) => (r.dimsMap?.[f.key] ?? '').trim()),
        r.supplierName ?? '',
        r.supplierQty ?? '',
        r.supplierWeight ?? '',
        r.supplierPriceMode === 'kg'
          ? 'theo Kg'
          : r.supplierPriceMode === 'pcs'
            ? 'theo PCS'
            : '',
        r.supplierUnitPrice ?? 0,
      ];
      while (base.length < effectiveHeaders.length) base.push('');
      return base;
    });

    const dateColIdx = canonicalHeaders.findIndex((h) => normalizeHeaderCell(h) === 'ngày báo giá');
    const quoteNoColIdx = canonicalHeaders.findIndex(
      (h) => normalizeHeaderCell(h) === 'số báo giá'
    );
    const itemNameColIdx = canonicalHeaders.findIndex(
      (h) => normalizeHeaderCell(h) === 'tên hạng mục'
    );
    const taxColIdx = canonicalHeaders.findIndex(
      (h) => normalizeHeaderCell(h) === 'mã số thuế'
    );
    const companyColIdx = canonicalHeaders.findIndex(
      (h) => normalizeHeaderCell(h) === 'tên công ty'
    );
    const gradeColIdx = canonicalHeaders.findIndex(
      (h) => normalizeHeaderCell(h) === 'mác vật liệu'
    );
    const numericColSet = new Set<number>();
    canonicalHeaders.forEach((h, idx) => {
      const norm = normalizeHeaderCell(h);
      if (norm === 'đơn giá' || norm === 'thành tiền' || norm === 'đơn giá ncc') {
        numericColSet.add(idx);
      }
    });
    const dimColStart = gradeColIdx >= 0 ? gradeColIdx + 1 : -1;
    const dimColEnd = dimColStart >= 0 ? dimColStart + dimFields.length : -1;

    const cellsEqual = (a: unknown, b: unknown, colIdx: number): boolean => {
      if (numericColSet.has(colIdx)) {
        const sa = a === undefined || a === null ? undefined : String(a);
        const sb = b === undefined || b === null ? undefined : String(b);
        return parseNumericCell(sa) === parseNumericCell(sb);
      }
      if (colIdx === dateColIdx) {
        return normalizeDateKeyForCompare(a) === normalizeDateKeyForCompare(b);
      }
      return normalizeTextCellForCompare(a) === normalizeTextCellForCompare(b);
    };

    const rowsCanonicalEqual = (
      existing: Array<string | number>,
      incoming: Array<string | number>
    ): boolean => {
      for (let c = 0; c < canonicalHeaders.length; c++) {
        if (!cellsEqual(existing[c], incoming[c], c)) return false;
      }
      return true;
    };

    const makeItemDimsKey = (row: Array<string | number>): string => {
      const name =
        itemNameColIdx >= 0
          ? normalizeTextCellForCompare(row[itemNameColIdx]).toLocaleLowerCase('vi')
          : '';
      const grade =
        gradeColIdx >= 0
          ? normalizeTextCellForCompare(row[gradeColIdx]).toLocaleLowerCase('vi')
          : '';
      const dims: string[] = [];
      if (dimColStart >= 0) {
        for (let c = dimColStart; c < dimColEnd; c++) {
          dims.push(normalizeTextCellForCompare(row[c]).toLocaleLowerCase('vi'));
        }
      }
      return `${name}||${grade}||${dims.join('x')}`;
    };

    const updatedIndices = new Set<number>();

    const applyUpdateInPlace = (existingIdx: number, incoming: Array<string | number>) => {
      const target = existingDataRows[existingIdx];
      if (!target) return;
      const merged = [...target];
      while (merged.length < effectiveHeaders.length) merged.push('');
      for (let c = 0; c < canonicalHeaders.length; c++) {
        merged[c] = incoming[c] ?? '';
      }
      existingDataRows[existingIdx] = merged;
      updatedIndices.add(existingIdx);
    };

    // Index existing rows by (quoteDate, quoteNumber)
    const candidatesByQuoteKey = new Map<string, number[]>();
    if (dateColIdx >= 0 && quoteNoColIdx >= 0) {
      existingDataRows.forEach((row, idx) => {
        const key = makeQuoteIdentityKey(row[dateColIdx], row[quoteNoColIdx]);
        if (!key) return;
        const list = candidatesByQuoteKey.get(key);
        if (list) list.push(idx);
        else candidatesByQuoteKey.set(key, [idx]);
      });
    }

    const consumedExisting = new Set<number>();
    const unmatchedIncoming: Array<{ key: string; row: Array<string | number> }> = [];
    const addedRows: Array<Array<string | number>> = [];
    let tabUpdated = 0;
    let tabUnchanged = 0;

    // Pass 1: exact canonical match across all columns -> unchanged (do not write)
    for (const incoming of newRows) {
      const key =
        dateColIdx >= 0 && quoteNoColIdx >= 0
          ? makeQuoteIdentityKey(incoming[dateColIdx], incoming[quoteNoColIdx])
          : '';
      const candidates = key ? (candidatesByQuoteKey.get(key) ?? []) : [];
      const exactIdx = candidates.find(
        (idx) => !consumedExisting.has(idx) && rowsCanonicalEqual(existingDataRows[idx] ?? [], incoming)
      );
      if (exactIdx !== undefined) {
        consumedExisting.add(exactIdx);
        tabUnchanged += 1;
      } else {
        unmatchedIncoming.push({ key, row: incoming });
      }
    }

    // Pass 2: same (quoteDate, quoteNumber) + same item name/grade/dims -> update in place
    const afterPass2: Array<{ key: string; row: Array<string | number> }> = [];
    for (const item of unmatchedIncoming) {
      const candidates = item.key ? (candidatesByQuoteKey.get(item.key) ?? []) : [];
      const itemDimsKey = makeItemDimsKey(item.row);
      const matchIdx = candidates.find(
        (idx) =>
          !consumedExisting.has(idx) &&
          makeItemDimsKey(existingDataRows[idx] ?? []) === itemDimsKey
      );
      if (matchIdx !== undefined) {
        applyUpdateInPlace(matchIdx, item.row);
        consumedExisting.add(matchIdx);
        tabUpdated += 1;
      } else {
        afterPass2.push(item);
      }
    }

    // Pass 3: same (quoteDate, quoteNumber) + same item name -> update in place
    const afterPass3: Array<{ key: string; row: Array<string | number> }> = [];
    for (const item of afterPass2) {
      const candidates = item.key ? (candidatesByQuoteKey.get(item.key) ?? []) : [];
      const incomingName =
        itemNameColIdx >= 0
          ? normalizeTextCellForCompare(item.row[itemNameColIdx]).toLocaleLowerCase('vi')
          : '';
      const matchIdx = incomingName
        ? candidates.find((idx) => {
            if (consumedExisting.has(idx)) return false;
            const existingRow = existingDataRows[idx] ?? [];
            const existingName =
              itemNameColIdx >= 0
                ? normalizeTextCellForCompare(existingRow[itemNameColIdx]).toLocaleLowerCase('vi')
                : '';
            return existingName === incomingName;
          })
        : undefined;
      if (matchIdx !== undefined) {
        applyUpdateInPlace(matchIdx, item.row);
        consumedExisting.add(matchIdx);
        tabUpdated += 1;
      } else {
        afterPass3.push(item);
      }
    }

    // Pass 4: remaining rows with same (quoteDate, quoteNumber) update unconsumed row in place;
    // any extra items or different quoteNumber/quoteDate are appended as new rows
    for (const item of afterPass3) {
      const candidates = item.key ? (candidatesByQuoteKey.get(item.key) ?? []) : [];
      const freeIdx = candidates.find((idx) => !consumedExisting.has(idx));
      if (freeIdx !== undefined) {
        applyUpdateInPlace(freeIdx, item.row);
        consumedExisting.add(freeIdx);
        tabUpdated += 1;
      } else {
        addedRows.push(item.row);
      }
    }

    // Nothing added and nothing updated -> skip all write calls for this tab
    if (addedRows.length === 0 && tabUpdated === 0) {
      tabSummaries.push({
        title: tab.title,
        count: 0,
        added: 0,
        updated: 0,
        unchanged: tabUnchanged,
      });
      unchangedCount += tabUnchanged;
      continue;
    }

    const writeLastCol = colIndexToLetter(effectiveHeaders.length - 1);
    const targetColCount = Math.max(effectiveHeaders.length, tab.columnCount);
    let nextTabRowCount = tab.rowCount;

    if (!headerMatchesExisting) {
      // Brand new tab or schema changed -> write full header + sorted data once
      const finalRows = sortQuotationSheetRows(
        [...existingDataRows, ...addedRows],
        effectiveHeaders,
        dimFields
      );
      const targetRowCount = 1 + finalRows.length;

      if (targetRowCount > tab.rowCount || targetColCount > tab.columnCount) {
        await resizeSheetGrid(
          metadata.spreadsheetId,
          tab.sheetId,
          Math.max(targetRowCount, tab.rowCount),
          targetColCount,
          params.accessToken
        );
      }

      await sheetsFetch(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
          formatSheetRange(tab.title, `A1:${writeLastCol}${targetRowCount}`)
        )}?valueInputOption=RAW`,
        params.accessToken,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [effectiveHeaders, ...finalRows] }),
        }
      );

      if (targetRowCount < tab.rowCount) {
        await resizeSheetGrid(
          metadata.spreadsheetId,
          tab.sheetId,
          targetRowCount,
          targetColCount,
          params.accessToken
        );
      }
      nextTabRowCount = targetRowCount;
      await formatQuotationTextColumns(metadata.spreadsheetId, tab.sheetId, params.accessToken);
    } else {
      // Fast surgical path: update only modified rows, insert only new rows in quoteDate order
      if (updatedIndices.size > 0) {
        const updateData = Array.from(updatedIndices)
          .sort((a, b) => a - b)
          .map((idx) => {
            const sheetRow = existingSheetRowNumbers[idx]!;
            return {
              range: formatSheetRange(tab.title, `A${sheetRow}:${writeLastCol}${sheetRow}`),
              values: [existingDataRows[idx]!],
            };
          });
        await sheetsFetch(
          `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values:batchUpdate`,
          params.accessToken,
          {
            method: 'POST',
            body: JSON.stringify({
              valueInputOption: 'RAW',
              data: updateData,
            }),
          }
        );
      }

      if (addedRows.length > 0) {
        const sortedNewRows = sortQuotationSheetRows(addedRows, effectiveHeaders, dimFields);
        const lastDataSheetRow =
          existingSheetRowNumbers.length > 0
            ? existingSheetRowNumbers[existingSheetRowNumbers.length - 1]!
            : 1;

        const findInsertBeforeRow = (newRow: Array<string | number>): number => {
          const newDate = normalizeDateKeyForCompare(newRow[dateColIdx]);
          if (!newDate) return lastDataSheetRow + 1;
          const newCompany =
            normalizeCompanyNameKey(companyColIdx >= 0 ? newRow[companyColIdx] : '') ||
            normalizeTaxKey(taxColIdx >= 0 ? newRow[taxColIdx] : '');
          const newGrade = normalizeGradeKey(
            gradeColIdx >= 0 ? String(newRow[gradeColIdx] ?? '') : ''
          );

          for (let i = 0; i < existingDataRows.length; i++) {
            const exRow = existingDataRows[i]!;
            const exDate = normalizeDateKeyForCompare(exRow[dateColIdx]);
            if (!exDate) {
              return existingSheetRowNumbers[i]!;
            }
            const dateCmp = newDate.localeCompare(exDate);
            if (dateCmp < 0) return existingSheetRowNumbers[i]!;
            if (dateCmp > 0) continue;

            const exCompany =
              normalizeCompanyNameKey(companyColIdx >= 0 ? exRow[companyColIdx] : '') ||
              normalizeTaxKey(taxColIdx >= 0 ? exRow[taxColIdx] : '');
            const companyCmp = newCompany.localeCompare(exCompany, 'vi', {
              numeric: true,
              sensitivity: 'base',
            });
            if (companyCmp < 0) return existingSheetRowNumbers[i]!;
            if (companyCmp > 0) continue;

            const exGrade = normalizeGradeKey(
              gradeColIdx >= 0 ? String(exRow[gradeColIdx] ?? '') : ''
            );
            const gradeCmp = newGrade.localeCompare(exGrade, 'vi', {
              numeric: true,
              sensitivity: 'base',
            });
            if (gradeCmp < 0) return existingSheetRowNumbers[i]!;
          }
          return lastDataSheetRow + 1;
        };

        const groupMap = new Map<number, Array<Array<string | number>>>();
        const trailingRows: Array<Array<string | number>> = [];

        for (const newRow of sortedNewRows) {
          const insertBefore = findInsertBeforeRow(newRow);
          if (insertBefore > lastDataSheetRow) {
            trailingRows.push(newRow);
          } else {
            const list = groupMap.get(insertBefore);
            if (list) list.push(newRow);
            else groupMap.set(insertBefore, [newRow]);
          }
        }

        const interiorGroups = Array.from(groupMap.entries())
          .map(([insertBeforeRow, rows]) => ({ insertBeforeRow, rows }))
          .sort((a, b) => a.insertBeforeRow - b.insertBeforeRow);

        let totalInteriorInserted = 0;
        if (interiorGroups.length > 0) {
          const insertRequests = [...interiorGroups]
            .sort((a, b) => b.insertBeforeRow - a.insertBeforeRow)
            .map((group) => ({
              insertDimension: {
                range: {
                  sheetId: tab.sheetId,
                  dimension: 'ROWS',
                  startIndex: group.insertBeforeRow - 1,
                  endIndex: group.insertBeforeRow - 1 + group.rows.length,
                },
                inheritFromBefore: group.insertBeforeRow > 2,
              },
            }));
          await sheetsFetch(
            `${SHEETS_API_BASE}/${metadata.spreadsheetId}:batchUpdate`,
            params.accessToken,
            {
              method: 'POST',
              body: JSON.stringify({ requests: insertRequests }),
            }
          );
          totalInteriorInserted = interiorGroups.reduce((sum, g) => sum + g.rows.length, 0);
        }

        const insertWriteData: Array<{ range: string; values: Array<Array<string | number>> }> = [];
        let cumulativeShift = 0;
        for (const group of interiorGroups) {
          const startRow = group.insertBeforeRow + cumulativeShift;
          const endRow = startRow + group.rows.length - 1;
          insertWriteData.push({
            range: formatSheetRange(tab.title, `A${startRow}:${writeLastCol}${endRow}`),
            values: group.rows,
          });
          cumulativeShift += group.rows.length;
        }

        let currentRowCapacity = tab.rowCount + totalInteriorInserted;
        if (trailingRows.length > 0) {
          const startRow = lastDataSheetRow + 1 + cumulativeShift;
          const endRow = startRow + trailingRows.length - 1;
          if (endRow > currentRowCapacity) {
            await resizeSheetGrid(
              metadata.spreadsheetId,
              tab.sheetId,
              endRow,
              targetColCount,
              params.accessToken
            );
            currentRowCapacity = endRow;
          }
          insertWriteData.push({
            range: formatSheetRange(tab.title, `A${startRow}:${writeLastCol}${endRow}`),
            values: trailingRows,
          });
        }

        await sheetsFetch(
          `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values:batchUpdate`,
          params.accessToken,
          {
            method: 'POST',
            body: JSON.stringify({
              valueInputOption: 'RAW',
              data: insertWriteData,
            }),
          }
        );

        nextTabRowCount = currentRowCapacity;
        await formatQuotationTextColumns(metadata.spreadsheetId, tab.sheetId, params.accessToken);
      }
    }

    const tabEntry = allTabs.find((t) => t.sheetId === tab.sheetId);
    if (tabEntry) {
      tabEntry.rowCount = nextTabRowCount;
      tabEntry.columnCount = targetColCount;
    }

    tabSummaries.push({
      title: tab.title,
      count: addedRows.length + tabUpdated,
      added: addedRows.length,
      updated: tabUpdated,
      unchanged: tabUnchanged,
    });
    addedCount += addedRows.length;
    updatedCount += tabUpdated;
    unchangedCount += tabUnchanged;
  }

  return {
    metadata: { ...metadata, allTabs },
    addedCount,
    updatedCount,
    unchangedCount,
    tabSummaries,
  };
}

function parseDailySeqJson(raw: string | undefined): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        /^\d{6}\|[A-Z0-9]+$/.test(k) &&
        typeof v === 'number' &&
        Number.isFinite(v) &&
        v > 0
      ) {
        out[k] = Math.floor(v);
      }
    }
    return out;
  } catch {
    return {};
  }
}

function parseCatalogJson(raw: string | undefined): CustomCatalogSnapshot {
  const empty: CustomCatalogSnapshot = {
    grades: [],
    gradeDensities: {},
    shapes: [],
    shapeDims: {},
  };
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return empty;
    const obj = parsed as Record<string, unknown>;
    const grades = Array.isArray(obj['grades'])
      ? (obj['grades'] as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];
    const shapes = Array.isArray(obj['shapes'])
      ? (obj['shapes'] as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];
    const units = Array.isArray(obj['units'])
      ? (obj['units'] as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];
    const gradeDensities: Record<string, number> = {};
    if (obj['gradeDensities'] && typeof obj['gradeDensities'] === 'object') {
      for (const [k, v] of Object.entries(obj['gradeDensities'] as Record<string, unknown>)) {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
          gradeDensities[k] = v;
        }
      }
    }
    const shapeDims: CustomCatalogSnapshot['shapeDims'] = {};
    if (obj['shapeDims'] && typeof obj['shapeDims'] === 'object') {
      for (const [k, v] of Object.entries(obj['shapeDims'] as Record<string, unknown>)) {
        if (!Array.isArray(v)) continue;
        const fields = v
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item) => {
            const label = typeof item['label'] === 'string' ? item['label'].trim() : '';
            const key = typeof item['key'] === 'string' ? item['key'].trim() : label;
            const title = typeof item['title'] === 'string' ? item['title'].trim() : label;
            return { key, label, title: title || label };
          })
          .filter((f) => Boolean(f.label && f.key));
        if (fields.length > 0) {
          shapeDims[k] = fields;
        }
      }
    }
    const parseStringMap = (
      value: unknown,
      trimValue: boolean
    ): Record<string, string> | undefined => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (!k || typeof v !== 'string') continue;
        const normalizedVal = trimValue ? v.trim() : v;
        if (normalizedVal.length > 0) {
          out[k] = normalizedVal;
        }
      }
      return out;
    };
    const gradeDisplayNames = parseStringMap(obj['gradeDisplayNames'], true);
    const shapeDisplayNames = parseStringMap(obj['shapeDisplayNames'], true);
    const shapeDefaultUnits = parseStringMap(obj['shapeDefaultUnits'], true);
    const shapeFormulas = parseStringMap(obj['shapeFormulas'], true);
    const dimDisplayNames = parseStringMap(obj['dimDisplayNames'], false);
    const deletedGrades = Array.isArray(obj['deletedGrades'])
      ? (obj['deletedGrades'] as unknown[]).filter((x): x is string => typeof x === 'string')
      : undefined;
    const deletedShapes = Array.isArray(obj['deletedShapes'])
      ? (obj['deletedShapes'] as unknown[]).filter((x): x is string => typeof x === 'string')
      : undefined;

    return {
      grades,
      gradeDensities,
      shapes,
      shapeDims,
      ...(shapeFormulas ? { shapeFormulas } : {}),
      units,
      ...(gradeDisplayNames ? { gradeDisplayNames } : {}),
      ...(shapeDisplayNames ? { shapeDisplayNames } : {}),
      ...(shapeDefaultUnits ? { shapeDefaultUnits } : {}),
      ...(dimDisplayNames ? { dimDisplayNames } : {}),
      ...(deletedGrades ? { deletedGrades } : {}),
      ...(deletedShapes ? { deletedShapes } : {}),
    };
  } catch {
    return empty;
  }
}

export async function fetchAppConfigFromSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  existingMeta?: SheetMetadata
): Promise<RemoteAppConfig | null> {
  const metadata = existingMeta ?? (await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken));
  const normTarget = APP_CONFIG_SHEET_TITLE.toLocaleLowerCase('vi');
  const configTab = metadata.allTabs.find(
    (t) => t.title.trim().toLocaleLowerCase('vi') === normTarget
  );
  if (!configTab) return null;

  interface RawValues {
    values?: string[][];
  }
  const range = formatSheetRange(configTab.title, 'A1:B10');
  const res = await sheetsFetch<RawValues>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(range)}`,
    accessToken
  );
  const rows = res.values ?? [];
  let catalogRaw: string | undefined;
  let seqRaw: string | undefined;
  for (const row of rows) {
    const key = (row[0] ?? '').trim();
    if (key === 'catalog_v1') catalogRaw = row[1];
    if (key === 'daily_seq_v1') seqRaw = row[1];
  }
  return {
    catalog: parseCatalogJson(catalogRaw),
    dailySeq: parseDailySeqJson(seqRaw),
  };
}

export async function saveAppConfigToSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  config: RemoteAppConfig
): Promise<void> {
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const allTabs = [...metadata.allTabs];
  const tab = await ensureSheetTabExists(
    metadata.spreadsheetId,
    accessToken,
    APP_CONFIG_SHEET_TITLE,
    allTabs,
    6,
    2
  );

  const values: string[][] = [
    ['Khóa cấu hình', 'Giá trị (tự động đồng bộ — không chỉnh tay)'],
    ['catalog_v1', JSON.stringify(config.catalog)],
    ['daily_seq_v1', JSON.stringify(config.dailySeq)],
    ['updated_at', new Date().toISOString()],
  ];

  await sheetsFetch(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(tab.title, 'A1:B4')
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values }),
    }
  );
}

export const HISTORY_STORE_SHEET_TITLE = '_TitanQuoteStore';
const HISTORY_STORE_CHUNK_SIZE = 45000;
export const HISTORY_STORE_HEADERS = ['id', 'updated_at', 'index', 'payload_v1'];

export function buildArchivedQuoteId(draft: QuotationDraft): string {
  const num = draft.quoteNumber.trim().toUpperCase();
  const date = draft.quoteDate.trim();
  if (num) return date ? `${num}|${date}` : num;
  return `DRAFT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export function buildStandaloneBbgnId(bbgnNumber: string, bbgnDate: string): string {
  const num = bbgnNumber.trim().toUpperCase();
  const date = bbgnDate.trim();
  if (num) return date ? `bbgn|${num}|${date}` : `bbgn|${num}`;
  return `bbgn|DRAFT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function encodePayloadChunks(payload: unknown): string[] {
  const json = JSON.stringify(payload);
  if (json.length <= HISTORY_STORE_CHUNK_SIZE) return [json];
  const chunks: string[] = [];
  for (let i = 0; i < json.length; i += HISTORY_STORE_CHUNK_SIZE) {
    chunks.push(json.slice(i, i + HISTORY_STORE_CHUNK_SIZE));
  }
  return chunks;
}

export class SheetConflictError extends Error {
  readonly sheetUpdatedAt: string;
  constructor(message: string, sheetUpdatedAt = '') {
    super(message);
    this.name = 'SheetConflictError';
    this.sheetUpdatedAt = sheetUpdatedAt;
  }
}

async function verifySheetRowBeforeOverwrite(
  spreadsheetId: string,
  sheetTitle: string,
  rowNumber: number,
  expectedId: string,
  accessToken: string,
  expectedUpdatedAt?: string
): Promise<{ actualUpdatedAt: string; isNewerOnSheet: boolean }> {
  interface RawValues {
    values?: string[][];
  }
  const range = formatSheetRange(sheetTitle, `A${rowNumber}:B${rowNumber}`);
  const res = await sheetsFetch<RawValues>(
    `${SHEETS_API_BASE}/${spreadsheetId}/values/${encodeURIComponent(range)}`,
    accessToken
  );
  const row = res.values?.[0];
  const actualId = (row?.[0] ?? '').trim();
  const actualUpdatedAt = (row?.[1] ?? '').trim();
  if (actualId !== expectedId) {
    throw new Error(
      'Thứ tự dòng trên Google Sheet vừa thay đổi do có thao tác lưu ở tab/máy khác. Vui lòng đồng bộ danh sách và bấm lưu lại để tránh ghi đè nhầm dòng.'
    );
  }
  const isNewerOnSheet = Boolean(
    expectedUpdatedAt &&
      actualUpdatedAt &&
      actualUpdatedAt !== expectedUpdatedAt &&
      actualUpdatedAt > expectedUpdatedAt
  );
  return { actualUpdatedAt, isNewerOnSheet };
}

interface DecodedStorePayload {
  quoteDraft: QuotationDraft | null;
  bbgnDraft: BbgnDraft | null;
  bbgnDrafts: BbgnDraft[];
  bbgnCompleted: boolean | null;
  isStandaloneBbgn: boolean;
  isStandaloneHdn: boolean;
  hdnDraft: HdnDraft | null;
  hdnDrafts: HdnDraft[];
  hdnCompleted: boolean | null;
  hdnPointer: HdnPointerMeta | null;
  corrupted?: boolean;
}

function isValidBbgnDraft(value: unknown): value is BbgnDraft {
  return Boolean(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Array.isArray((value as Record<string, unknown>)['items'])
  );
}

function isValidHdnDraft(value: unknown): value is HdnDraft {
  return Boolean(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Array.isArray((value as Record<string, unknown>)['items'])
  );
}

function isValidHdnPointer(value: unknown): value is HdnPointerMeta {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  return typeof obj['primaryRowId'] === 'string' && obj['primaryRowId'].trim().length > 0;
}

function decodeStoreRowChunks(cells: string[]): DecodedStorePayload {
  const raw = cells.join('');
  if (!raw) {
    return {
      quoteDraft: null,
      bbgnDraft: null,
      bbgnDrafts: [],
      bbgnCompleted: null,
      isStandaloneBbgn: false,
      isStandaloneHdn: false,
      hdnDraft: null,
      hdnDrafts: [],
      hdnCompleted: null,
      hdnPointer: null,
    };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        quoteDraft: null,
        bbgnDraft: null,
        bbgnDrafts: [],
        bbgnCompleted: null,
        isStandaloneBbgn: false,
        isStandaloneHdn: false,
        hdnDraft: null,
        hdnDrafts: [],
        hdnCompleted: null,
        hdnPointer: null,
        corrupted: true,
      };
    }
    const obj = parsed as Record<string, unknown>;
    const rawBbgn = obj['__bbgn'];
    const singleBbgn = isValidBbgnDraft(rawBbgn) ? rawBbgn : null;
    const rawList = obj['__bbgns'];
    const bbgnDrafts: BbgnDraft[] = Array.isArray(rawList)
      ? rawList.filter((item): item is BbgnDraft => isValidBbgnDraft(item))
      : singleBbgn
        ? [singleBbgn]
        : [];
    const bbgnDraft = bbgnDrafts[bbgnDrafts.length - 1] ?? singleBbgn;
    const bbgnCompleted =
      typeof obj['__bbgnCompleted'] === 'boolean' ? obj['__bbgnCompleted'] : null;
    const isStandaloneBbgn = Boolean(obj['__standaloneBbgn']);
    const isStandaloneHdn = Boolean(obj['__standaloneHdn']);
    const singleHdn = isValidHdnDraft(obj['__hdn'])
      ? hydrateHdnDraftFromStorage(obj['__hdn'])
      : null;
    const rawHdnList = obj['__hdns'];
    const hdnDrafts: HdnDraft[] = Array.isArray(rawHdnList)
      ? rawHdnList
          .filter((item): item is HdnDraft => isValidHdnDraft(item))
          .map((item) => hydrateHdnDraftFromStorage(item))
      : singleHdn
        ? [singleHdn]
        : [];
    const hdnDraft = hdnDrafts[hdnDrafts.length - 1] ?? singleHdn;
    const hdnCompleted =
      typeof obj['__hdnCompleted'] === 'boolean' ? obj['__hdnCompleted'] : null;
    const hdnPointer = isValidHdnPointer(obj['__hdnPointer']) ? obj['__hdnPointer'] : null;
    if (isStandaloneBbgn) {
      return {
        quoteDraft: null,
        bbgnDraft,
        bbgnDrafts,
        bbgnCompleted,
        isStandaloneBbgn: true,
        isStandaloneHdn: false,
        hdnDraft,
        hdnDrafts,
        hdnCompleted,
        hdnPointer,
        ...(!bbgnDraft ? { corrupted: true } : {}),
      };
    }
    if (isStandaloneHdn) {
      return {
        quoteDraft: null,
        bbgnDraft: null,
        bbgnDrafts: [],
        bbgnCompleted: null,
        isStandaloneBbgn: false,
        isStandaloneHdn: true,
        hdnDraft,
        hdnDrafts: hdnDraft ? [hdnDraft] : [],
        hdnCompleted: true,
        hdnPointer: null,
        ...(!hdnDraft ? { corrupted: true } : {}),
      };
    }
    if (!Array.isArray(obj['items'])) {
      return {
        quoteDraft: null,
        bbgnDraft,
        bbgnDrafts,
        bbgnCompleted,
        isStandaloneBbgn: false,
        isStandaloneHdn: false,
        hdnDraft,
        hdnDrafts,
        hdnCompleted,
        hdnPointer,
        corrupted: true,
      };
    }
    const {
      __bbgn: _ignoreBbgn,
      __bbgns: _ignoreBbgns,
      __bbgnCompleted: _ignoreCompleted,
      __standaloneBbgn: _ignoreFlag,
      __standaloneHdn: _ignoreHdnFlag,
      __hdn: _ignoreHdn,
      __hdns: _ignoreHdns,
      __hdnCompleted: _ignoreHdnCompleted,
      __hdnPointer: _ignoreHdnPointer,
      ...cleanQuote
    } = obj;
    return {
      quoteDraft: cleanQuote as unknown as QuotationDraft,
      bbgnDraft,
      bbgnDrafts,
      bbgnCompleted,
      isStandaloneBbgn: false,
      isStandaloneHdn: false,
      hdnDraft,
      hdnDrafts,
      hdnCompleted,
      hdnPointer,
    };
  } catch {
    return {
      quoteDraft: null,
      bbgnDraft: null,
      bbgnDrafts: [],
      bbgnCompleted: null,
      isStandaloneBbgn: false,
      isStandaloneHdn: false,
      hdnDraft: null,
      hdnDrafts: [],
      hdnCompleted: null,
      hdnPointer: null,
      corrupted: true,
    };
  }
}

function buildPreservedHdnPayloadAndMeta(
  decoded: DecodedStorePayload,
  indexParts: string[],
  fallbackUpdatedAt: string
): {
  payloadFields: Record<string, unknown>;
  hdnMeta:
    | {
        serial: string;
        invoiceNumber: string;
        invoiceDate: string;
        updatedAt: string;
        primaryRowId?: string;
        count?: number;
        totalAmount?: number;
        completed?: boolean;
      }
    | undefined;
} {
  const existingHdnDrafts =
    decoded.hdnDrafts.length > 0
      ? decoded.hdnDrafts
      : decoded.hdnDraft
        ? [decoded.hdnDraft]
        : [];
  const existingHdn = existingHdnDrafts[existingHdnDrafts.length - 1] ?? decoded.hdnDraft;
  const existingHdnPointer = decoded.hdnPointer;
  const existingHdnCompleted =
    decoded.hdnCompleted !== null
      ? decoded.hdnCompleted
      : (indexParts[21] ?? '').trim() === '0'
        ? false
        : (indexParts[21] ?? '').trim() === '1'
          ? true
          : null;
  const existingHdnCountRaw = Number.parseInt((indexParts[19] ?? '').trim(), 10);
  const existingHdnTotalRaw = Number.parseFloat((indexParts[20] ?? '').trim());
  const computedHdnTotal =
    existingHdnDrafts.length > 0
      ? existingHdnDrafts.reduce((sum, h) => sum + computeHdnDraftGrandTotal(h), 0)
      : Number.isFinite(existingHdnTotalRaw)
        ? existingHdnTotalRaw
        : undefined;
  const existingHdnCount =
    existingHdnDrafts.length > 0
      ? existingHdnDrafts.length
      : Number.isFinite(existingHdnCountRaw) && existingHdnCountRaw > 0
        ? existingHdnCountRaw
        : undefined;
  const existingHdnPrimaryRowId = (
    indexParts[18] ||
    existingHdnPointer?.primaryRowId ||
    ''
  ).trim();
  const hasHdn =
    Boolean(existingHdn) ||
    existingHdnDrafts.length > 0 ||
    Boolean(existingHdnPointer) ||
    indexParts[13] === '1';
  const payloadFields: Record<string, unknown> = {
    ...(existingHdn ? { __hdn: existingHdn } : {}),
    ...(existingHdnDrafts.length > 0 ? { __hdns: existingHdnDrafts } : {}),
    ...(existingHdnCompleted !== null ? { __hdnCompleted: existingHdnCompleted } : {}),
    ...(existingHdnPointer ? { __hdnPointer: existingHdnPointer } : {}),
  };
  const hdnMeta = hasHdn
    ? {
        serial: (
          indexParts[14] ||
          existingHdn?.serial ||
          existingHdnPointer?.serial ||
          '1C26TYY'
        ).trim(),
        invoiceNumber: (
          indexParts[15] ||
          existingHdn?.invoiceNumber ||
          existingHdnPointer?.invoiceNumber ||
          ''
        ).trim(),
        invoiceDate: (
          indexParts[16] ||
          existingHdn?.invoiceDate ||
          existingHdnPointer?.invoiceDate ||
          ''
        ).trim(),
        updatedAt: (
          indexParts[17] ||
          existingHdnPointer?.updatedAt ||
          fallbackUpdatedAt
        ).trim(),
        ...(existingHdnPrimaryRowId ? { primaryRowId: existingHdnPrimaryRowId } : {}),
        ...(existingHdnCount !== undefined ? { count: existingHdnCount } : {}),
        ...(computedHdnTotal !== undefined ? { totalAmount: computedHdnTotal } : {}),
        ...(existingHdnCompleted !== null ? { completed: existingHdnCompleted } : {}),
      }
    : undefined;
  return { payloadFields, hdnMeta };
}

function buildCompactStoreIndex(params: {
  quoteNumber: string;
  quoteDate: string;
  customerTaxCode: string;
  customerName: string;
  totalAmount: number;
  bbgn?: {
    bbgnNumber: string;
    bbgnDate: string;
    hideUnitPrice: boolean;
    itemCount: number;
    totalAmount: number;
    updatedAt: string;
    count?: number;
    completed?: boolean;
  };
  hdn?: {
    serial: string;
    invoiceNumber: string;
    invoiceDate: string;
    updatedAt: string;
    primaryRowId?: string;
    count?: number;
    totalAmount?: number;
    completed?: boolean;
  };
}): string {
  const base = [
    params.quoteNumber.replace(/\|/g, ' '),
    params.quoteDate,
    params.customerTaxCode.replace(/\|/g, ' '),
    params.customerName.replace(/\|/g, ' '),
    String(Math.round(params.totalAmount)),
  ];
  if (!params.bbgn && !params.hdn) return base.join('|');
  const bbgnPart = params.bbgn
    ? [
        params.bbgn.bbgnNumber.replace(/\|/g, ' '),
        params.bbgn.bbgnDate,
        params.bbgn.hideUnitPrice ? '1' : '0',
        String(Math.max(0, Math.round(params.bbgn.itemCount))),
        String(Math.round(params.bbgn.totalAmount)),
        params.bbgn.updatedAt.replace(/\|/g, ' '),
        String(Math.max(1, Math.round(params.bbgn.count ?? 1))),
        params.bbgn.completed === false ? '0' : '1',
      ]
    : ['', '', '', '', '', '', '', ''];
  if (!params.hdn) {
    return [...base, ...bbgnPart].join('|');
  }
  const hdnPart = [
    '1',
    params.hdn.serial.replace(/\|/g, ' '),
    params.hdn.invoiceNumber.replace(/\|/g, ' '),
    params.hdn.invoiceDate.replace(/\|/g, ' '),
    params.hdn.updatedAt.replace(/\|/g, ' '),
  ];
  const hasTrailingHdnMeta =
    params.hdn.count !== undefined ||
    params.hdn.totalAmount !== undefined ||
    params.hdn.completed !== undefined;
  if (params.hdn.primaryRowId || hasTrailingHdnMeta) {
    hdnPart.push((params.hdn.primaryRowId ?? '').replace(/\|/g, ' '));
  }
  if (hasTrailingHdnMeta) {
    hdnPart.push(
      params.hdn.count !== undefined ? String(Math.max(1, Math.round(params.hdn.count))) : '',
      params.hdn.totalAmount !== undefined ? String(Math.round(params.hdn.totalAmount)) : '',
      params.hdn.completed === false ? '0' : params.hdn.completed === true ? '1' : ''
    );
  }
  return [...base, ...bbgnPart, ...hdnPart].join('|');
}

export async function fetchArchivedQuoteIndexFromSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  storeSheetTitle?: string
): Promise<{
  metadata: SheetMetadata;
  quotes: ArchivedQuotation[];
}> {
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken, undefined, {
    skipCache: true,
  });
  const effectiveStoreTitle = (storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;
  const normTarget = effectiveStoreTitle.normalize('NFC').toLocaleLowerCase('vi');
  const storeTab = metadata.allTabs.find(
    (t) => t.title.trim().normalize('NFC').toLocaleLowerCase('vi') === normTarget
  );
  if (!storeTab) {
    return { metadata, quotes: [] };
  }

  interface RawValues {
    values?: string[][];
  }
  const maxRows = Math.max(2, storeTab.rowCount ?? 2);
  const range = formatSheetRange(storeTab.title, `A2:C${maxRows}`);
  const res = await sheetsFetch<RawValues>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(range)}`,
    accessToken
  );

  const rows = res.values ?? [];
  const quotes: ArchivedQuotation[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;
    const id = (row[0] ?? '').trim();
    const updatedAt = (row[1] ?? '').trim();
    const indexStr = (row[2] ?? '').trim();
    if (!id) continue;

    const indexParts = indexStr.split('|');
    const isStandaloneBbgn = id.startsWith('bbgn|');
    const isStandaloneHdn = id.startsWith('hdn|');
    const totalRawStr = (indexParts[4] ?? '').trim();
    const totalFromIndex = Number.parseFloat(totalRawStr);
    const isIndexMalformed =
      !indexStr ||
      indexParts.length < 4 ||
      (totalRawStr !== '' && !Number.isFinite(totalFromIndex));
    const bbgnNumberRaw = (indexParts[5] ?? '').trim();
    const bbgnDateRaw = (indexParts[6] ?? '').trim();
    const bbgnUpdatedAtRaw = (indexParts[10] ?? '').trim();
    const bbgnCountStr = (indexParts[11] ?? '').trim();
    const hasBbgnMeta =
      isStandaloneBbgn ||
      Boolean(bbgnNumberRaw) ||
      Boolean(bbgnDateRaw) ||
      Boolean(bbgnUpdatedAtRaw) ||
      Boolean(bbgnCountStr);
    const bbgnItemCountRaw = Number.parseInt(indexParts[8] ?? '', 10);
    const bbgnTotalRaw = Number.parseFloat(indexParts[9] ?? '');
    const bbgnCountRaw = Number.parseInt(bbgnCountStr, 10);
    const bbgnCompletedRaw = (indexParts[12] ?? '').trim();
    const bbgnCompleted = bbgnCompletedRaw === '0' ? false : true;

    const hasHdnMeta = isStandaloneHdn || (indexParts[13] ?? '').trim() === '1';
    const hdnSerialRaw = (indexParts[14] ?? '').trim();
    const hdnNumberRaw =
      (indexParts[15] ?? '').trim() || (isStandaloneHdn ? (indexParts[0] ?? '').trim() : '');
    const hdnDateRaw =
      (indexParts[16] ?? '').trim() || (isStandaloneHdn ? (indexParts[1] ?? '').trim() : '');
    const hdnUpdatedAtRaw = (indexParts[17] ?? '').trim();
    const hdnPrimaryRowIdRaw = (indexParts[18] ?? '').trim();
    const hdnCountRaw = Number.parseInt((indexParts[19] ?? '').trim(), 10);
    const hdnTotalAmountRaw = Number.parseFloat((indexParts[20] ?? '').trim());
    const hdnCompletedRaw = (indexParts[21] ?? '').trim();
    const hdnCompletedParsed =
      hdnCompletedRaw === '1' ? true : hdnCompletedRaw === '0' ? false : undefined;

    quotes.push({
      id,
      rowNumber: i + 2,
      sourceSheetUrl: spreadsheetUrlOrId,
      sourceStoreTab: storeTab.title,
      updatedAt,
      quoteNumber: (indexParts[0] ?? '').trim(),
      quoteDate: (indexParts[1] ?? '').trim(),
      customerTaxCode: (indexParts[2] ?? '').trim(),
      customerName: (indexParts[3] ?? '').trim(),
      itemCount: 0,
      totalAmount: Number.isFinite(totalFromIndex) ? totalFromIndex : 0,
      recordType: isStandaloneBbgn ? 'bbgn' : isStandaloneHdn ? 'hdn' : 'quote',
      ...(isIndexMalformed
        ? { isCorrupted: true, corruptReason: 'Dữ liệu dòng này bị lỗi định dạng' }
        : {}),
      ...(hasBbgnMeta
        ? {
            hasBbgn: true,
            bbgnNumber: bbgnNumberRaw || (isStandaloneBbgn ? (indexParts[0] ?? '').trim() : ''),
            bbgnDate: bbgnDateRaw || (isStandaloneBbgn ? (indexParts[1] ?? '').trim() : ''),
            bbgnHideUnitPrice: indexParts[7] === '1',
            bbgnItemCount: Number.isFinite(bbgnItemCountRaw) ? bbgnItemCountRaw : 0,
            bbgnTotalAmount: Number.isFinite(bbgnTotalRaw)
              ? bbgnTotalRaw
              : Number.isFinite(totalFromIndex)
                ? totalFromIndex
                : 0,
            bbgnUpdatedAt: bbgnUpdatedAtRaw || updatedAt,
            bbgnCount: Number.isFinite(bbgnCountRaw) && bbgnCountRaw > 0 ? bbgnCountRaw : 1,
            bbgnCompleted,
          }
        : {}),
      ...(hasHdnMeta
        ? {
            hasHdn: true,
            ...(hdnSerialRaw ? { hdnSerial: hdnSerialRaw } : {}),
            ...(hdnNumberRaw ? { hdnNumber: hdnNumberRaw } : {}),
            ...(hdnDateRaw ? { hdnDate: hdnDateRaw } : {}),
            hdnUpdatedAt: hdnUpdatedAtRaw || updatedAt,
            ...(hdnPrimaryRowIdRaw ? { hdnPrimaryRowId: hdnPrimaryRowIdRaw } : {}),
            hdnCount: Number.isFinite(hdnCountRaw) && hdnCountRaw > 0 ? hdnCountRaw : 1,
            ...(Number.isFinite(hdnTotalAmountRaw) ? { hdnTotalAmount: hdnTotalAmountRaw } : {}),
            ...(hdnCompletedParsed !== undefined ? { hdnCompleted: hdnCompletedParsed } : {}),
          }
        : {}),
    });
  }

  quotes.sort((a, b) => {
    const cmpDate = (b.quoteDate || '').localeCompare(a.quoteDate || '');
    if (cmpDate !== 0) return cmpDate;
    return (b.updatedAt || '').localeCompare(a.updatedAt || '');
  });

  return { metadata, quotes };
}

export interface HydratedStoreQuoteDraft {
  draft: QuotationDraft;
  bbgnDraft?: BbgnDraft;
  bbgnDrafts?: BbgnDraft[];
  bbgnCompleted?: boolean;
  hdnDraft?: HdnDraft;
  hdnDrafts?: HdnDraft[];
  hdnCompleted?: boolean;
  hdnPointer?: HdnPointerMeta;
  isStandaloneBbgn?: boolean;
  isStandaloneHdn?: boolean;
  rowNumber: number;
  updatedAt?: string;
}

function buildArchivedDraftResult(
  decoded: DecodedStorePayload,
  rowNumber: number,
  updatedAt?: string
): HydratedStoreQuoteDraft {
  if (decoded.isStandaloneBbgn && decoded.bbgnDraft) {
    // Provide a lightweight stub QuotationDraft for type compatibility on standalone BBGN rows
    const stubDraft: QuotationDraft = {
      quoteNumber: decoded.bbgnDraft.bbgnNumber,
      quoteDate: decoded.bbgnDraft.bbgnDate,
      validDays: 0,
      vatRate: decoded.bbgnDraft.vatRate,
      notes: '',
      customerId: decoded.bbgnDraft.customerId,
      customerName: decoded.bbgnDraft.customerName,
      customerTaxCode: decoded.bbgnDraft.customerTaxCode,
      customerAddress: decoded.bbgnDraft.customerAddress,
      customerContact: decoded.bbgnDraft.customerContact,
      customerPhone: decoded.bbgnDraft.customerPhone,
      customerEmail: decoded.bbgnDraft.customerEmail,
      deliveryLocation: decoded.bbgnDraft.deliveryLocation,
      origin: '',
      paymentMethod: '',
      paymentTerm: '',
      items: decoded.bbgnDraft.items,
    };
    return {
      draft: stubDraft,
      bbgnDraft: decoded.bbgnDraft,
      bbgnDrafts: decoded.bbgnDrafts,
      ...(decoded.bbgnCompleted !== null ? { bbgnCompleted: decoded.bbgnCompleted } : {}),
      ...(decoded.hdnDraft ? { hdnDraft: decoded.hdnDraft } : {}),
      ...(decoded.hdnDrafts.length > 0 ? { hdnDrafts: decoded.hdnDrafts } : {}),
      ...(decoded.hdnCompleted !== null ? { hdnCompleted: decoded.hdnCompleted } : {}),
      ...(decoded.hdnPointer ? { hdnPointer: decoded.hdnPointer } : {}),
      isStandaloneBbgn: true,
      isStandaloneHdn: false,
      rowNumber,
      ...(updatedAt ? { updatedAt } : {}),
    };
  }
  if (decoded.isStandaloneHdn && decoded.hdnDraft) {
    const stubDraft: QuotationDraft = {
      quoteNumber: decoded.hdnDraft.invoiceNumber || decoded.hdnDraft.serial,
      quoteDate: decoded.hdnDraft.invoiceDate,
      validDays: 0,
      vatRate: decoded.hdnDraft.vatRate,
      notes: '',
      customerId: decoded.hdnDraft.customerId,
      customerName: decoded.hdnDraft.customerName,
      customerTaxCode: decoded.hdnDraft.customerTaxCode,
      customerAddress: decoded.hdnDraft.customerAddress,
      customerContact: decoded.hdnDraft.buyerName,
      customerPhone: decoded.hdnDraft.customerPhone ?? '',
      customerEmail: decoded.hdnDraft.customerEmail ?? '',
      deliveryLocation: '',
      origin: '',
      paymentMethod: decoded.hdnDraft.paymentMethod,
      paymentTerm: '',
      items: decoded.hdnDraft.items,
    };
    return {
      draft: stubDraft,
      hdnDraft: decoded.hdnDraft,
      hdnDrafts: [decoded.hdnDraft],
      hdnCompleted: true,
      isStandaloneBbgn: false,
      isStandaloneHdn: true,
      rowNumber,
      ...(updatedAt ? { updatedAt } : {}),
    };
  }
  if (decoded.corrupted) {
    throw new Error('Dữ liệu dòng này bị lỗi định dạng.');
  }
  if (!decoded.quoteDraft) {
    throw new Error('Dữ liệu chi tiết báo giá trên Google Sheet bị lỗi hoặc trống.');
  }
  return {
    draft: decoded.quoteDraft,
    ...(decoded.bbgnDraft ? { bbgnDraft: decoded.bbgnDraft } : {}),
    ...(decoded.bbgnDrafts.length > 0 ? { bbgnDrafts: decoded.bbgnDrafts } : {}),
    ...(decoded.bbgnCompleted !== null ? { bbgnCompleted: decoded.bbgnCompleted } : {}),
    ...(decoded.hdnDraft ? { hdnDraft: decoded.hdnDraft } : {}),
    ...(decoded.hdnDrafts.length > 0 ? { hdnDrafts: decoded.hdnDrafts } : {}),
    ...(decoded.hdnCompleted !== null ? { hdnCompleted: decoded.hdnCompleted } : {}),
    ...(decoded.hdnPointer ? { hdnPointer: decoded.hdnPointer } : {}),
    isStandaloneBbgn: false,
    isStandaloneHdn: false,
    rowNumber,
    ...(updatedAt ? { updatedAt } : {}),
  };
}

export async function fetchArchivedQuoteDraftFromSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  target: { id: string; rowNumber?: number },
  storeSheetTitle?: string
): Promise<HydratedStoreQuoteDraft> {
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const effectiveStoreTitle = (storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;
  const normTarget = effectiveStoreTitle.normalize('NFC').toLocaleLowerCase('vi');
  const storeTab = metadata.allTabs.find(
    (t) => t.title.trim().normalize('NFC').toLocaleLowerCase('vi') === normTarget
  );
  if (!storeTab) {
    throw new Error(`Không tìm thấy tab lưu trữ đơn hàng (${effectiveStoreTitle}) trên Google Sheet.`);
  }

  interface RawValues {
    values?: string[][];
  }
  const maxColLetter = colIndexToLetter(Math.max(3, (storeTab.columnCount ?? 6) - 1));

  // Fast path: read the single expected row directly and verify column A matches id
  if (target.rowNumber && target.rowNumber >= 2) {
    const rowRange = formatSheetRange(
      storeTab.title,
      `A${target.rowNumber}:${maxColLetter}${target.rowNumber}`
    );
    const rowRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(rowRange)}`,
      accessToken
    );
    const row = rowRes.values?.[0];
    if (row && (row[0] ?? '').trim() === target.id) {
      const updatedAt = (row[1] ?? '').trim();
      return buildArchivedDraftResult(decodeStoreRowChunks(row.slice(3)), target.rowNumber, updatedAt);
    }
  }

  // Fallback: row shifted or rowNumber unknown — scan column A only to locate id
  const idRange = formatSheetRange(storeTab.title, 'A:A');
  const idRes = await sheetsFetch<RawValues>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(idRange)}`,
    accessToken
  );
  const idRows = idRes.values ?? [];
  let foundRow = -1;
  for (let i = 1; i < idRows.length; i++) {
    if ((idRows[i]?.[0] ?? '').trim() === target.id) {
      foundRow = i + 1;
      break;
    }
  }
  if (foundRow < 2) {
    throw new Error('Không tìm thấy đơn hàng này trên Google Sheet (có thể đã bị xóa).');
  }

  const payloadRange = formatSheetRange(storeTab.title, `B${foundRow}:${maxColLetter}${foundRow}`);
  const payloadRes = await sheetsFetch<RawValues>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(payloadRange)}`,
    accessToken
  );
  const payloadRow = payloadRes.values?.[0] ?? [];
  const updatedAt = (payloadRow[0] ?? '').trim();
  return buildArchivedDraftResult(decodeStoreRowChunks(payloadRow.slice(2)), foundRow, updatedAt);
}

export async function fetchArchivedQuoteDraftsBatchFromSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  targets: Array<{ id: string; rowNumber?: number }>,
  storeSheetTitle?: string
): Promise<Map<string, HydratedStoreQuoteDraft>> {
  const results = new Map<string, HydratedStoreQuoteDraft>();
  const validTargets = targets.filter((t) => Boolean(t.id && t.rowNumber && t.rowNumber >= 2));
  if (validTargets.length === 0) return results;

  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const effectiveStoreTitle = (storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;
  const normTarget = effectiveStoreTitle.normalize('NFC').toLocaleLowerCase('vi');
  const storeTab = metadata.allTabs.find(
    (t) => t.title.trim().normalize('NFC').toLocaleLowerCase('vi') === normTarget
  );
  if (!storeTab) return results;

  const maxColLetter = colIndexToLetter(Math.max(3, (storeTab.columnCount ?? 6) - 1));
  const CHUNK_SIZE = 50;

  interface BatchGetResponse {
    valueRanges?: Array<{
      range?: string;
      values?: string[][];
    }>;
  }

  for (let offset = 0; offset < validTargets.length; offset += CHUNK_SIZE) {
    const chunk = validTargets.slice(offset, offset + CHUNK_SIZE);
    const params = new URLSearchParams();
    for (const target of chunk) {
      const rowRange = formatSheetRange(
        storeTab.title,
        `A${target.rowNumber}:${maxColLetter}${target.rowNumber}`
      );
      params.append('ranges', rowRange);
    }
    const res = await sheetsFetch<BatchGetResponse>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values:batchGet?${params.toString()}`,
      accessToken
    );
    const valueRanges = res.valueRanges ?? [];
    for (let i = 0; i < chunk.length; i++) {
      const target = chunk[i]!;
      const row = valueRanges[i]?.values?.[0];
      if (!row || (row[0] ?? '').trim() !== target.id) continue;
      try {
        const updatedAt = (row[1] ?? '').trim();
        const hydrated = buildArchivedDraftResult(
          decodeStoreRowChunks(row.slice(3)),
          target.rowNumber!,
          updatedAt
        );
        results.set(target.id, hydrated);
      } catch {
        // Skip corrupted or incomplete row during background batch hydration
      }
    }
  }

  return results;
}

export async function upsertArchivedQuoteToSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  quote: ArchivedQuotation,
  options?: {
    replaceStandaloneRowId?: string;
    expectedUpdatedAt?: string;
    allowOverwriteNewer?: boolean;
    rejectIfRowExists?: boolean;
    storeSheetTitle?: string;
  }
): Promise<{
  metadata: SheetMetadata;
  rowNumber: number;
  mode: 'created' | 'updated' | 'unchanged';
  linkedBbgnDrafts?: BbgnDraft[];
  linkedBbgnCompleted?: boolean;
}> {
  if (!quote.draft) {
    throw new Error('Chưa có dữ liệu chi tiết báo giá để lưu lên Google Sheet.');
  }
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const allTabs = [...metadata.allTabs];
  const initialChunks = encodePayloadChunks(quote.draft);
  const neededCols = 3 + initialChunks.length;
  const effectiveStoreTitle = (options?.storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;

  const tab = await ensureSheetTabExists(
    metadata.spreadsheetId,
    accessToken,
    effectiveStoreTitle,
    allTabs,
    2,
    Math.max(4, neededCols)
  );

  // Ensure header exists on fresh tab
  if (tab.created) {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(tab.title, 'A1:D1')
      )}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [HISTORY_STORE_HEADERS] }),
      }
    );
  }

  let compactIndex = buildCompactStoreIndex({
    quoteNumber: quote.quoteNumber,
    quoteDate: quote.quoteDate,
    customerTaxCode: quote.customerTaxCode,
    customerName: quote.customerName,
    totalAmount: quote.totalAmount,
  });
  let chunks = initialChunks;

  // Fast lightweight scan (columns A–C only) to upsert if quote exists or find sorted insert position
  interface RawValues {
    values?: string[][];
  }
  let existingRowNumber: number | null = null;
  let existingIndexParts: string[] = [];
  let existingCellCount = 0;
  let dataRowCount = 1;
  const existingRowDateKeys: string[] = [];
  let existingRowExpectedId = quote.id;
  if (!tab.created) {
    const indexRange = formatSheetRange(tab.title, 'A:C');
    const indexRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(indexRange)}`,
      accessToken
    );
    const indexRows = indexRes.values ?? [];
    dataRowCount = Math.max(1, indexRows.length);
    if (indexRows.length === 0) {
      await sheetsFetch(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
          formatSheetRange(tab.title, 'A1:D1')
        )}?valueInputOption=RAW`,
        accessToken,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [HISTORY_STORE_HEADERS] }),
        }
      );
    } else {
      for (let i = 1; i < indexRows.length; i++) {
        const row = indexRows[i];
        const rowId = (row?.[0] ?? '').trim();
        const rowIndexParts = (row?.[2] ?? '').split('|');
        existingRowDateKeys.push(normalizeDateKeyForCompare(rowIndexParts[1] ?? ''));
        if (rowId === quote.id) {
          existingRowNumber = i + 1;
          existingIndexParts = rowIndexParts;
          existingRowExpectedId = quote.id;
        }
      }
      if (existingRowNumber === null && options?.replaceStandaloneRowId) {
        const targetBbgnId = options.replaceStandaloneRowId.trim();
        for (let i = 1; i < indexRows.length; i++) {
          const row = indexRows[i];
          const rowId = (row?.[0] ?? '').trim();
          if (rowId === targetBbgnId) {
            existingRowNumber = i + 1;
            existingIndexParts = (row?.[2] ?? '').split('|');
            existingRowExpectedId = targetBbgnId;
            break;
          }
        }
      }
    }
  }

  let linkedBbgnDraftsResult: BbgnDraft[] | undefined;
  let linkedBbgnCompletedResult: boolean | undefined;

  if (existingRowNumber !== null) {
    const readLastCol = colIndexToLetter(Math.max(tab.columnCount - 1, 3 + chunks.length - 1));
    const checkRange = formatSheetRange(
      tab.title,
      `C${existingRowNumber}:${readLastCol}${existingRowNumber}`
    );
    try {
      const existingRowRes = await sheetsFetch<RawValues>(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(checkRange)}`,
        accessToken
      );
      const existingPayload = existingRowRes.values?.[0] ?? [];
      existingCellCount = 2 + existingPayload.length;
      // Preserve any existing BBGN batches AND linked HĐNs saved inside this quotation row!
      const decodedExisting = decodeStoreRowChunks(existingPayload.slice(1));
      const { payloadFields: existingHdnPayloadFields, hdnMeta: existingHdnMeta } =
        buildPreservedHdnPayloadAndMeta(decodedExisting, existingIndexParts, quote.updatedAt);
      if (
        decodedExisting.bbgnDraft ||
        decodedExisting.bbgnDrafts.length > 0 ||
        Object.keys(existingHdnPayloadFields).length > 0
      ) {
        const rawDrafts: BbgnDraft[] =
          decodedExisting.bbgnDrafts.length > 0
            ? decodedExisting.bbgnDrafts
            : decodedExisting.bbgnDraft
              ? [decodedExisting.bbgnDraft]
              : [];
        const quoteKeyForLink = `${quote.quoteDate}||${quote.quoteNumber.trim().toLocaleUpperCase('vi')}`;
        const updatedDrafts: BbgnDraft[] = rawDrafts.map((b, idx) => ({
          ...b,
          bbgnBatchId: b.bbgnBatchId || `batch-${Date.now()}-${idx + 1}`,
          deliveryBatchNumber: b.deliveryBatchNumber ?? idx + 1,
          sourceArchivedId: quote.id,
          sourceQuoteKey: quoteKeyForLink,
          sourceQuoteNumber: quote.quoteNumber.trim(),
          sourceRowNumber: existingRowNumber!,
          sourceSheetUrl: spreadsheetUrlOrId,
        }));
        const latestExisting = updatedDrafts[updatedDrafts.length - 1];
        const existingCompleted =
          decodedExisting.bbgnCompleted !== null
            ? decodedExisting.bbgnCompleted
            : existingIndexParts[12] === '0'
              ? false
              : true;
        if (updatedDrafts.length > 0) {
          linkedBbgnDraftsResult = updatedDrafts;
          linkedBbgnCompletedResult = existingCompleted;
        }

        const preservedPayload = {
          ...quote.draft,
          ...(latestExisting
            ? {
                __bbgn: latestExisting,
                __bbgns: updatedDrafts,
                __bbgnCompleted: existingCompleted,
              }
            : {}),
          ...existingHdnPayloadFields,
        };
        chunks = encodePayloadChunks(preservedPayload);
        const bbgnMeta = latestExisting
          ? existingIndexParts.length > 5 && (existingIndexParts[5] || existingIndexParts[6] || existingIndexParts[10] || existingIndexParts[11])
            ? {
                bbgnNumber: (existingIndexParts[5] ?? latestExisting.bbgnNumber).trim(),
                bbgnDate: (existingIndexParts[6] ?? latestExisting.bbgnDate).trim(),
                hideUnitPrice: existingIndexParts[7] === '1',
                itemCount:
                  Number.parseInt(existingIndexParts[8] ?? '', 10) || latestExisting.items.length,
                totalAmount: Number.parseFloat(existingIndexParts[9] ?? '') || 0,
                updatedAt: (existingIndexParts[10] ?? quote.updatedAt).trim(),
                count:
                  Number.parseInt(existingIndexParts[11] ?? '', 10) ||
                  Math.max(1, updatedDrafts.length),
                completed: existingCompleted,
              }
            : {
                bbgnNumber: latestExisting.bbgnNumber,
                bbgnDate: latestExisting.bbgnDate,
                hideUnitPrice: latestExisting.hideUnitPrice,
                itemCount: latestExisting.items.length,
                totalAmount: 0,
                updatedAt: quote.updatedAt,
                count: Math.max(1, updatedDrafts.length),
                completed: existingCompleted,
              }
          : undefined;
        compactIndex = buildCompactStoreIndex({
          quoteNumber: quote.quoteNumber,
          quoteDate: quote.quoteDate,
          customerTaxCode: quote.customerTaxCode,
          customerName: quote.customerName,
          totalAmount: quote.totalAmount,
          ...(bbgnMeta ? { bbgn: bbgnMeta } : {}),
          ...(existingHdnMeta ? { hdn: existingHdnMeta } : {}),
        });
      }

      const incomingPayload = [compactIndex, ...chunks];
      const maxLen = Math.max(existingPayload.length, incomingPayload.length);
      let isSame = true;
      for (let i = 0; i < maxLen; i++) {
        if ((existingPayload[i] ?? '') !== (incomingPayload[i] ?? '')) {
          isSame = false;
          break;
        }
      }
      if (isSame && !options?.replaceStandaloneRowId) {
        return {
          metadata: { ...metadata, allTabs },
          rowNumber: existingRowNumber,
          mode: 'unchanged',
          ...(linkedBbgnDraftsResult ? { linkedBbgnDrafts: linkedBbgnDraftsResult } : {}),
          ...(linkedBbgnCompletedResult !== undefined
            ? { linkedBbgnCompleted: linkedBbgnCompletedResult }
            : {}),
        };
      }
    } catch {
      // Fallback to writing if read-back check fails
    }

    const baseRowValues = [quote.id, quote.updatedAt, compactIndex, ...chunks];
    const rowValues =
      existingCellCount > baseRowValues.length
        ? [...baseRowValues, ...Array<string>(existingCellCount - baseRowValues.length).fill('')]
        : baseRowValues;
    const writeLastCol = colIndexToLetter(rowValues.length - 1);
    if (tab.columnCount < baseRowValues.length) {
      await resizeSheetGrid(
        metadata.spreadsheetId,
        tab.sheetId,
        Math.max(tab.rowCount, existingRowNumber),
        baseRowValues.length,
        accessToken
      );
    }

    const rowCheck = await verifySheetRowBeforeOverwrite(
      metadata.spreadsheetId,
      tab.title,
      existingRowNumber,
      existingRowExpectedId,
      accessToken,
      options?.expectedUpdatedAt
    );
    if (
      options?.rejectIfRowExists &&
      !options?.allowOverwriteNewer &&
      existingRowExpectedId === quote.id
    ) {
      throw new SheetConflictError(
        `Số báo giá này đã tồn tại trên Google Sheet (được lưu lúc ${
          rowCheck.actualUpdatedAt
            ? new Date(rowCheck.actualUpdatedAt).toLocaleString('vi-VN')
            : 'trước đó'
        } từ máy hoặc tab khác). Vui lòng tải lại hoặc đổi sang số báo giá khác để tránh ghi đè mất dữ liệu.`,
        rowCheck.actualUpdatedAt
      );
    }
    if (
      rowCheck.isNewerOnSheet &&
      !options?.allowOverwriteNewer &&
      existingRowExpectedId === quote.id
    ) {
      throw new SheetConflictError(
        `Đơn này trên Google Sheet vừa được cập nhật mới hơn lúc ${new Date(
          rowCheck.actualUpdatedAt
        ).toLocaleString('vi-VN')} ở một tab hoặc thiết bị khác.`,
        rowCheck.actualUpdatedAt
      );
    }

    const putRange = formatSheetRange(
      tab.title,
      `A${existingRowNumber}:${writeLastCol}${existingRowNumber}`
    );
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        putRange
      )}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [rowValues] }),
      }
    );
    return {
      metadata: { ...metadata, allTabs },
      rowNumber: existingRowNumber,
      mode: 'updated',
      ...(linkedBbgnDraftsResult ? { linkedBbgnDrafts: linkedBbgnDraftsResult } : {}),
      ...(linkedBbgnCompletedResult !== undefined
        ? { linkedBbgnCompleted: linkedBbgnCompletedResult }
        : {}),
    };
  }

  const rowValues = [quote.id, quote.updatedAt, compactIndex, ...chunks];
  const writeLastCol = colIndexToLetter(rowValues.length - 1);
  if (tab.columnCount < rowValues.length) {
    await resizeSheetGrid(
      metadata.spreadsheetId,
      tab.sheetId,
      Math.max(tab.rowCount, 2),
      rowValues.length,
      accessToken
    );
  }

  const targetDateKey = normalizeDateKeyForCompare(quote.quoteDate);
  let insertRowNumber = dataRowCount + 1;
  if (targetDateKey) {
    for (let i = 0; i < existingRowDateKeys.length; i++) {
      const existingDateKey = existingRowDateKeys[i] ?? '';
      if (existingDateKey && existingDateKey > targetDateKey) {
        insertRowNumber = i + 2;
        break;
      }
    }
  }

  if (insertRowNumber <= dataRowCount) {
    await sheetsFetch(`${SHEETS_API_BASE}/${metadata.spreadsheetId}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            insertDimension: {
              range: {
                sheetId: tab.sheetId,
                dimension: 'ROWS',
                startIndex: insertRowNumber - 1,
                endIndex: insertRowNumber,
              },
              inheritFromBefore: insertRowNumber > 2,
            },
          },
        ],
      }),
    });
  } else if (insertRowNumber > tab.rowCount) {
    await resizeSheetGrid(
      metadata.spreadsheetId,
      tab.sheetId,
      insertRowNumber,
      Math.max(tab.columnCount, rowValues.length),
      accessToken
    );
  }

  const putRange = formatSheetRange(
    tab.title,
    `A${insertRowNumber}:${writeLastCol}${insertRowNumber}`
  );
  await sheetsFetch(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      putRange
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [rowValues] }),
    }
  );
  return { metadata: { ...metadata, allTabs }, rowNumber: insertRowNumber, mode: 'created' };
}

export async function upsertBbgnToStoreSheet(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  bbgnRecord: ArchivedBbgn;
  targetQuote?: { id: string; rowNumber?: number };
  completedOverride?: boolean;
  expectedUpdatedAt?: string;
  allowOverwriteNewer?: boolean;
  rejectIfRowExists?: boolean;
  storeSheetTitle?: string;
}): Promise<{
  metadata: SheetMetadata;
  rowNumber: number;
  id: string;
  mode: 'updated_quote_row' | 'updated_standalone' | 'created_standalone';
  bbgnDrafts: BbgnDraft[];
  bbgnCount: number;
  bbgnCompleted: boolean;
  savedBatch: BbgnDraft;
}> {
  const {
    spreadsheetUrlOrId,
    accessToken,
    bbgnRecord,
    targetQuote,
    completedOverride,
    expectedUpdatedAt,
    allowOverwriteNewer,
    rejectIfRowExists,
    storeSheetTitle,
  } = params;
  if (!bbgnRecord.draft) {
    throw new Error('Chưa có dữ liệu chi tiết BBGN để lưu lên Google Sheet.');
  }

  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const allTabs = [...metadata.allTabs];
  const effectiveStoreTitle = (storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;
  const tab = await ensureSheetTabExists(
    metadata.spreadsheetId,
    accessToken,
    effectiveStoreTitle,
    allTabs,
    2,
    4
  );

  if (tab.created) {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(tab.title, 'A1:D1')
      )}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [HISTORY_STORE_HEADERS] }),
      }
    );
  }

  interface RawValues {
    values?: string[][];
  }
  const bbgnMeta = {
    bbgnNumber: bbgnRecord.bbgnNumber.trim(),
    bbgnDate: bbgnRecord.bbgnDate,
    hideUnitPrice: bbgnRecord.hideUnitPrice,
    itemCount: bbgnRecord.itemCount,
    totalAmount: bbgnRecord.totalAmount,
    updatedAt: bbgnRecord.updatedAt,
  };

  // 1) Fast path: attach/update BBGN in the EXACT same row as the source quotation (primary OR secondary link!)
  const sourceQuoteNumNorm = (bbgnRecord.sourceQuoteNumber || '').trim().toLocaleUpperCase('vi');
  const sourceQuoteDate = (bbgnRecord.sourceQuoteKey || '').includes('||')
    ? (bbgnRecord.sourceQuoteKey || '').split('||')[0]!.trim()
    : '';
  if ((targetQuote?.id || sourceQuoteNumNorm) && !tab.created) {
    const readLastCol = colIndexToLetter(Math.max(3, (tab.columnCount ?? 6) - 1));
    let matchedRowNumber: number | null = null;
    let matchedRowValues: string[] | null = null;
    let matchedQuoteId: string | null = null;

    if (targetQuote?.id && targetQuote.rowNumber && targetQuote.rowNumber >= 2) {
      const rowRange = formatSheetRange(
        tab.title,
        `A${targetQuote.rowNumber}:${readLastCol}${targetQuote.rowNumber}`
      );
      const rowRes = await sheetsFetch<RawValues>(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(rowRange)}`,
        accessToken
      );
      const row = rowRes.values?.[0];
      if (row && (row[0] ?? '').trim() === targetQuote.id) {
        matchedRowNumber = targetQuote.rowNumber;
        matchedRowValues = row;
        matchedQuoteId = targetQuote.id;
      }
    }

    if (matchedRowNumber === null) {
      // Fallback: scan columns A–C to locate shifted quote row by ID or by sourceQuoteNumber (+ date)
      const indexRange = formatSheetRange(tab.title, 'A:C');
      const indexRes = await sheetsFetch<RawValues>(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(indexRange)}`,
        accessToken
      );
      const indexRows = indexRes.values ?? [];
      let fallbackCodeRow: number | null = null;
      let fallbackCodeId: string | null = null;
      for (let i = 1; i < indexRows.length; i++) {
        const rowId = (indexRows[i]?.[0] ?? '').trim();
        if (!rowId || rowId.startsWith('bbgn|')) continue;
        if (targetQuote?.id && rowId === targetQuote.id) {
          matchedRowNumber = i + 1;
          matchedQuoteId = rowId;
          break;
        }
        if (sourceQuoteNumNorm && fallbackCodeRow === null) {
          const parts = (indexRows[i]?.[2] ?? '').split('|');
          const rowQuoteNum = (parts[0] ?? '').trim().toLocaleUpperCase('vi');
          const rowQuoteDate = (parts[1] ?? '').trim();
          if (rowQuoteNum === sourceQuoteNumNorm) {
            if (!sourceQuoteDate || !rowQuoteDate || rowQuoteDate === sourceQuoteDate) {
              fallbackCodeRow = i + 1;
              fallbackCodeId = rowId;
            }
          }
        }
      }
      if (matchedRowNumber === null && fallbackCodeRow !== null && fallbackCodeId) {
        matchedRowNumber = fallbackCodeRow;
        matchedQuoteId = fallbackCodeId;
      }
      if (matchedRowNumber !== null) {
        const rowRange = formatSheetRange(
          tab.title,
          `A${matchedRowNumber}:${readLastCol}${matchedRowNumber}`
        );
        const rowRes = await sheetsFetch<RawValues>(
          `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(rowRange)}`,
          accessToken
        );
        matchedRowValues = rowRes.values?.[0] ?? null;
      }
    }

    if (matchedRowNumber !== null && matchedRowValues && matchedQuoteId) {
      const indexParts = (matchedRowValues[2] ?? '').split('|');
      const decoded = decodeStoreRowChunks(matchedRowValues.slice(3));
      const existingBatches = decoded.bbgnDrafts.map((b, idx) => ({
        ...b,
        bbgnBatchId: b.bbgnBatchId || `legacy-${matchedQuoteId}-${idx + 1}`,
        deliveryBatchNumber: b.deliveryBatchNumber ?? idx + 1,
      }));
      const incomingBatchId =
        bbgnRecord.draft.bbgnBatchId?.trim() ||
        `batch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const existingIdx = existingBatches.findIndex((b) => b.bbgnBatchId === incomingBatchId);
      const isEditingOlderBatch = existingIdx >= 0 && existingIdx < existingBatches.length - 1;
      const existingCompleted =
        decoded.bbgnCompleted !== null
          ? decoded.bbgnCompleted
          : indexParts[12] === '0'
            ? false
            : existingBatches.length > 0;
      const resolvedCompleted =
        completedOverride !== undefined
          ? completedOverride
          : isEditingOlderBatch
            ? existingCompleted
            : Boolean(bbgnRecord.draft.isDeliveryComplete);
      const savedBatch: BbgnDraft = {
        ...bbgnRecord.draft,
        bbgnBatchId: incomingBatchId,
        deliveryBatchNumber:
          existingIdx >= 0
            ? existingBatches[existingIdx]?.deliveryBatchNumber ?? existingIdx + 1
            : existingBatches.length + 1,
        isDeliveryComplete:
          completedOverride !== undefined
            ? completedOverride
            : isEditingOlderBatch
              ? Boolean(existingBatches[existingIdx]?.isDeliveryComplete)
              : Boolean(bbgnRecord.draft.isDeliveryComplete),
      };
      const nextBatches =
        existingIdx >= 0
          ? existingBatches.map((b, idx) => (idx === existingIdx ? savedBatch : b))
          : [...existingBatches, savedBatch];
      const latestBatch = nextBatches[nextBatches.length - 1] ?? savedBatch;
      const latestTotal = latestBatch.items.reduce(
        (sum, it) => sum + computeLineAmounts(it, latestBatch.vatRate).lineTotal,
        0
      );
      const nextMeta = isEditingOlderBatch
        ? {
            bbgnNumber: (indexParts[5] ?? latestBatch.bbgnNumber).trim(),
            bbgnDate: (indexParts[6] ?? latestBatch.bbgnDate).trim(),
            hideUnitPrice: latestBatch.hideUnitPrice,
            itemCount: latestBatch.items.length,
            totalAmount: latestTotal,
            updatedAt: bbgnRecord.updatedAt,
            count: nextBatches.length,
            completed: resolvedCompleted,
          }
        : {
            ...bbgnMeta,
            count: nextBatches.length,
            completed: resolvedCompleted,
          };
      const { payloadFields: existingHdnPayloadFields, hdnMeta: existingHdnMeta } =
        buildPreservedHdnPayloadAndMeta(decoded, indexParts, bbgnRecord.updatedAt);
      const mergedPayload = decoded.isStandaloneBbgn
        ? {
            items: savedBatch.items,
            __bbgn: savedBatch,
            __bbgns: [savedBatch],
            __bbgnCompleted: resolvedCompleted,
            __standaloneBbgn: true,
            ...existingHdnPayloadFields,
          }
        : decoded.quoteDraft
          ? {
              ...decoded.quoteDraft,
              __bbgn: latestBatch,
              __bbgns: nextBatches,
              __bbgnCompleted: resolvedCompleted,
              ...existingHdnPayloadFields,
            }
          : {
              items: latestBatch.items,
              __bbgn: latestBatch,
              __bbgns: nextBatches,
              __bbgnCompleted: resolvedCompleted,
              __standaloneBbgn: true,
              ...existingHdnPayloadFields,
            };
      const chunks = encodePayloadChunks(mergedPayload);
      const compactIndex = buildCompactStoreIndex({
        quoteNumber: (indexParts[0] ?? bbgnRecord.sourceQuoteNumber ?? '').trim(),
        quoteDate: (indexParts[1] ?? bbgnRecord.bbgnDate).trim(),
        customerTaxCode: (indexParts[2] ?? bbgnRecord.customerTaxCode).trim(),
        customerName: (indexParts[3] ?? bbgnRecord.customerName).trim(),
        totalAmount: Number.parseFloat(indexParts[4] ?? '') || 0,
        bbgn: nextMeta,
        ...(existingHdnMeta ? { hdn: existingHdnMeta } : {}),
      });
      const baseRowValues = [matchedQuoteId, bbgnRecord.updatedAt, compactIndex, ...chunks];
      const rowValues =
        matchedRowValues.length > baseRowValues.length
          ? [
              ...baseRowValues,
              ...Array<string>(matchedRowValues.length - baseRowValues.length).fill(''),
            ]
          : baseRowValues;
      const writeLastCol = colIndexToLetter(rowValues.length - 1);
      if (tab.columnCount < baseRowValues.length) {
        await resizeSheetGrid(
          metadata.spreadsheetId,
          tab.sheetId,
          Math.max(tab.rowCount, matchedRowNumber),
          baseRowValues.length,
          accessToken
        );
      }
      const checkQuote = await verifySheetRowBeforeOverwrite(
        metadata.spreadsheetId,
        tab.title,
        matchedRowNumber,
        matchedQuoteId,
        accessToken,
        expectedUpdatedAt
      );
      if (checkQuote.isNewerOnSheet && !allowOverwriteNewer) {
        throw new SheetConflictError(
          `Dòng báo giá/BBGN này vừa được cập nhật mới hơn trên Google Sheet (${checkQuote.actualUpdatedAt}) từ một tab hoặc thiết bị khác.`,
          checkQuote.actualUpdatedAt
        );
      }
      const putRange = formatSheetRange(
        tab.title,
        `A${matchedRowNumber}:${writeLastCol}${matchedRowNumber}`
      );
      await sheetsFetch(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
          putRange
        )}?valueInputOption=RAW`,
        accessToken,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [rowValues] }),
        }
      );
      return {
        metadata: { ...metadata, allTabs },
        rowNumber: matchedRowNumber,
        id: matchedQuoteId,
        mode: 'updated_quote_row',
        bbgnDrafts: nextBatches,
        bbgnCount: nextBatches.length,
        bbgnCompleted: resolvedCompleted,
        savedBatch,
      };
    }
  }

  // 2) Standalone BBGN row (or fallback when source quote was not in primary store sheet)
  const standaloneId =
    bbgnRecord.sourceArchivedId && bbgnRecord.sourceArchivedId.startsWith('bbgn|')
      ? bbgnRecord.sourceArchivedId
      : buildStandaloneBbgnId(bbgnRecord.bbgnNumber, bbgnRecord.bbgnDate);
  const standaloneResolvedCompleted =
    completedOverride !== undefined
      ? completedOverride
      : (bbgnRecord.draft.isDeliveryComplete ?? true);
  const standaloneBatch: BbgnDraft = {
    ...bbgnRecord.draft,
    bbgnBatchId:
      bbgnRecord.draft.bbgnBatchId?.trim() ||
      `batch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    deliveryBatchNumber: 1,
    isDeliveryComplete: standaloneResolvedCompleted,
  };
  const standalonePayload = {
    items: standaloneBatch.items,
    __bbgn: standaloneBatch,
    __bbgns: [standaloneBatch],
    __bbgnCompleted: standaloneResolvedCompleted,
    __standaloneBbgn: true,
  };
  const chunks = encodePayloadChunks(standalonePayload);
  const compactIndex = buildCompactStoreIndex({
    quoteNumber: bbgnRecord.bbgnNumber,
    quoteDate: bbgnRecord.bbgnDate,
    customerTaxCode: bbgnRecord.customerTaxCode,
    customerName: bbgnRecord.customerName,
    totalAmount: bbgnRecord.totalAmount,
    bbgn: {
      ...bbgnMeta,
      count: 1,
      completed: standaloneResolvedCompleted,
    },
  });
  const baseRowValues = [standaloneId, bbgnRecord.updatedAt, compactIndex, ...chunks];

  let existingRowNumber: number | null = null;
  let dataRowCount = 1;
  const existingRowDateKeys: string[] = [];
  if (!tab.created) {
    const indexRange = formatSheetRange(tab.title, 'A:C');
    const indexRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(indexRange)}`,
      accessToken
    );
    const indexRows = indexRes.values ?? [];
    dataRowCount = Math.max(1, indexRows.length);
    if (indexRows.length === 0) {
      await sheetsFetch(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
          formatSheetRange(tab.title, 'A1:D1')
        )}?valueInputOption=RAW`,
        accessToken,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [HISTORY_STORE_HEADERS] }),
        }
      );
    } else {
      for (let i = 1; i < indexRows.length; i++) {
        const row = indexRows[i];
        const rowId = (row?.[0] ?? '').trim();
        const rowIndexParts = (row?.[2] ?? '').split('|');
        existingRowDateKeys.push(normalizeDateKeyForCompare(rowIndexParts[1] ?? ''));
        if (rowId === standaloneId) {
          existingRowNumber = i + 1;
        }
      }
    }
  }

  if (existingRowNumber !== null) {
    let existingCellCount = baseRowValues.length;
    try {
      const readLastCol = colIndexToLetter(Math.max(3, (tab.columnCount ?? 6) - 1));
      const existingRowRes = await sheetsFetch<RawValues>(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
          formatSheetRange(tab.title, `A${existingRowNumber}:${readLastCol}${existingRowNumber}`)
        )}`,
        accessToken
      );
      existingCellCount = Math.max(existingCellCount, existingRowRes.values?.[0]?.length ?? 0);
    } catch {
      // Ignore read-length failure
    }
    const rowValues =
      existingCellCount > baseRowValues.length
        ? [...baseRowValues, ...Array<string>(existingCellCount - baseRowValues.length).fill('')]
        : baseRowValues;
    const writeLastCol = colIndexToLetter(rowValues.length - 1);
    if (tab.columnCount < baseRowValues.length) {
      await resizeSheetGrid(
        metadata.spreadsheetId,
        tab.sheetId,
        Math.max(tab.rowCount, existingRowNumber),
        baseRowValues.length,
        accessToken
      );
    }
    const checkStandalone = await verifySheetRowBeforeOverwrite(
      metadata.spreadsheetId,
      tab.title,
      existingRowNumber,
      standaloneId,
      accessToken,
      expectedUpdatedAt
    );
    if (rejectIfRowExists && !allowOverwriteNewer) {
      throw new SheetConflictError(
        `Số BBGN này đã tồn tại trên Google Sheet (${
          checkStandalone.actualUpdatedAt || 'đã lưu trước đó'
        }) từ một máy hoặc tab khác. Vui lòng tải lại hoặc đổi số BBGN khác để tránh ghi đè mất dữ liệu.`,
        checkStandalone.actualUpdatedAt
      );
    }
    if (checkStandalone.isNewerOnSheet && !allowOverwriteNewer) {
      throw new SheetConflictError(
        `BBGN này vừa được cập nhật mới hơn trên Google Sheet (${checkStandalone.actualUpdatedAt}) từ một tab hoặc thiết bị khác.`,
        checkStandalone.actualUpdatedAt
      );
    }
    const putRange = formatSheetRange(
      tab.title,
      `A${existingRowNumber}:${writeLastCol}${existingRowNumber}`
    );
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        putRange
      )}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [rowValues] }),
      }
    );
    return {
      metadata: { ...metadata, allTabs },
      rowNumber: existingRowNumber,
      id: standaloneId,
      mode: 'updated_standalone',
      bbgnDrafts: [standaloneBatch],
      bbgnCount: 1,
      bbgnCompleted: standaloneResolvedCompleted,
      savedBatch: standaloneBatch,
    };
  }
  const rowValues = baseRowValues;
  const writeLastCol = colIndexToLetter(rowValues.length - 1);

  if (tab.columnCount < rowValues.length) {
    await resizeSheetGrid(
      metadata.spreadsheetId,
      tab.sheetId,
      Math.max(tab.rowCount, dataRowCount + 1),
      rowValues.length,
      accessToken
    );
  }

  const targetDateKey = normalizeDateKeyForCompare(bbgnRecord.bbgnDate);
  let insertRowNumber = dataRowCount + 1;
  if (targetDateKey) {
    for (let i = 0; i < existingRowDateKeys.length; i++) {
      const existingDateKey = existingRowDateKeys[i] ?? '';
      if (existingDateKey && existingDateKey > targetDateKey) {
        insertRowNumber = i + 2;
        break;
      }
    }
  }

  if (insertRowNumber <= dataRowCount) {
    await sheetsFetch(`${SHEETS_API_BASE}/${metadata.spreadsheetId}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            insertDimension: {
              range: {
                sheetId: tab.sheetId,
                dimension: 'ROWS',
                startIndex: insertRowNumber - 1,
                endIndex: insertRowNumber,
              },
              inheritFromBefore: insertRowNumber > 2,
            },
          },
        ],
      }),
    });
  } else if (insertRowNumber > tab.rowCount) {
    await resizeSheetGrid(
      metadata.spreadsheetId,
      tab.sheetId,
      insertRowNumber,
      Math.max(tab.columnCount, rowValues.length),
      accessToken
    );
  }

  const putRange = formatSheetRange(
    tab.title,
    `A${insertRowNumber}:${writeLastCol}${insertRowNumber}`
  );
  await sheetsFetch(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      putRange
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [rowValues] }),
    }
  );
  return {
    metadata: { ...metadata, allTabs },
    rowNumber: insertRowNumber,
    id: standaloneId,
    mode: 'created_standalone',
    bbgnDrafts: [standaloneBatch],
    bbgnCount: 1,
    bbgnCompleted: standaloneBatch.isDeliveryComplete ?? true,
    savedBatch: standaloneBatch,
  };
}

export async function setQuoteBbgnCompletionInStoreSheet(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  targetQuote: { id: string; rowNumber?: number };
  completed: boolean;
  storeSheetTitle?: string;
}): Promise<{ rowNumber: number; bbgnCompleted: boolean; bbgnCount: number; bbgnDrafts: BbgnDraft[] }> {
  const { spreadsheetUrlOrId, accessToken, targetQuote, completed, storeSheetTitle } = params;
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const effectiveStoreTitle = (storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;
  const normTarget = effectiveStoreTitle.normalize('NFC').toLocaleLowerCase('vi');
  const storeTab = metadata.allTabs.find(
    (t) => t.title.trim().normalize('NFC').toLocaleLowerCase('vi') === normTarget
  );
  if (!storeTab) {
    throw new Error(`Không tìm thấy tab ${effectiveStoreTitle} trên Google Sheet.`);
  }

  interface RawValues {
    values?: string[][];
  }
  const readLastCol = colIndexToLetter(Math.max(3, (storeTab.columnCount ?? 6) - 1));
  let matchedRowNumber: number | null = null;
  let matchedRowValues: string[] | null = null;

  if (targetQuote.rowNumber && targetQuote.rowNumber >= 2) {
    const rowRange = formatSheetRange(
      storeTab.title,
      `A${targetQuote.rowNumber}:${readLastCol}${targetQuote.rowNumber}`
    );
    const rowRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(rowRange)}`,
      accessToken
    );
    const row = rowRes.values?.[0];
    if (row && (row[0] ?? '').trim() === targetQuote.id) {
      matchedRowNumber = targetQuote.rowNumber;
      matchedRowValues = row;
    }
  }
  if (matchedRowNumber === null) {
    const idRange = formatSheetRange(storeTab.title, 'A:A');
    const idRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(idRange)}`,
      accessToken
    );
    const rows = idRes.values ?? [];
    for (let i = 1; i < rows.length; i++) {
      if ((rows[i]?.[0] ?? '').trim() === targetQuote.id) {
        matchedRowNumber = i + 1;
        break;
      }
    }
    if (matchedRowNumber !== null) {
      const rowRange = formatSheetRange(
        storeTab.title,
        `A${matchedRowNumber}:${readLastCol}${matchedRowNumber}`
      );
      const rowRes = await sheetsFetch<RawValues>(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(rowRange)}`,
        accessToken
      );
      matchedRowValues = rowRes.values?.[0] ?? null;
    }
  }
  if (matchedRowNumber === null || !matchedRowValues) {
    throw new Error('Không tìm thấy dòng báo giá tương ứng trên _TitanQuoteStore.');
  }

  const indexParts = (matchedRowValues[2] ?? '').split('|');
  const decoded = decodeStoreRowChunks(matchedRowValues.slice(3));
  const latest = decoded.bbgnDrafts[decoded.bbgnDrafts.length - 1] ?? decoded.bbgnDraft;
  const nowIso = new Date().toISOString();
  const { payloadFields: existingHdnPayloadFields, hdnMeta: existingHdnMeta } =
    buildPreservedHdnPayloadAndMeta(decoded, indexParts, nowIso);
  const payload = decoded.quoteDraft
    ? {
        ...decoded.quoteDraft,
        ...(latest ? { __bbgn: latest } : {}),
        ...(decoded.bbgnDrafts.length > 0 ? { __bbgns: decoded.bbgnDrafts } : {}),
        __bbgnCompleted: completed,
        ...existingHdnPayloadFields,
      }
    : {
        items: latest?.items ?? [],
        ...(latest ? { __bbgn: latest } : {}),
        ...(decoded.bbgnDrafts.length > 0 ? { __bbgns: decoded.bbgnDrafts } : {}),
        __bbgnCompleted: completed,
        __standaloneBbgn: decoded.isStandaloneBbgn,
        ...existingHdnPayloadFields,
      };
  const chunks = encodePayloadChunks(payload);
  const compactIndex = buildCompactStoreIndex({
    quoteNumber: (indexParts[0] ?? '').trim(),
    quoteDate: (indexParts[1] ?? '').trim(),
    customerTaxCode: (indexParts[2] ?? '').trim(),
    customerName: (indexParts[3] ?? '').trim(),
    totalAmount: Number.parseFloat(indexParts[4] ?? '') || 0,
    bbgn: {
      bbgnNumber: (indexParts[5] ?? latest?.bbgnNumber ?? '').trim(),
      bbgnDate: (indexParts[6] ?? latest?.bbgnDate ?? '').trim(),
      hideUnitPrice: indexParts[7] === '1',
      itemCount: Number.parseInt(indexParts[8] ?? '', 10) || latest?.items.length || 0,
      totalAmount: Number.parseFloat(indexParts[9] ?? '') || 0,
      updatedAt: nowIso,
      count: Math.max(1, decoded.bbgnDrafts.length),
      completed,
    },
    ...(existingHdnMeta ? { hdn: existingHdnMeta } : {}),
  });
  const baseRowValues = [targetQuote.id, matchedRowValues[1] ?? nowIso, compactIndex, ...chunks];
  const rowValues =
    matchedRowValues.length > baseRowValues.length
      ? [
          ...baseRowValues,
          ...Array<string>(matchedRowValues.length - baseRowValues.length).fill(''),
        ]
      : baseRowValues;
  const writeLastCol = colIndexToLetter(rowValues.length - 1);
  if ((storeTab.columnCount ?? 4) < baseRowValues.length) {
    await resizeSheetGrid(
      metadata.spreadsheetId,
      storeTab.sheetId,
      Math.max(storeTab.rowCount ?? matchedRowNumber, matchedRowNumber),
      baseRowValues.length,
      accessToken
    );
  }
  await verifySheetRowBeforeOverwrite(
    metadata.spreadsheetId,
    storeTab.title,
    matchedRowNumber,
    targetQuote.id,
    accessToken
  );
  const putRange = formatSheetRange(
    storeTab.title,
    `A${matchedRowNumber}:${writeLastCol}${matchedRowNumber}`
  );
  await sheetsFetch(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      putRange
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [rowValues] }),
    }
  );
  return {
    rowNumber: matchedRowNumber,
    bbgnCompleted: completed,
    bbgnCount: Math.max(1, decoded.bbgnDrafts.length),
    bbgnDrafts: decoded.bbgnDrafts,
  };
}

export async function deleteBbgnBatchFromStoreSheet(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  targetQuote: { id: string; rowNumber?: number };
  batchId: string;
  storeSheetTitle?: string;
}): Promise<{
  rowNumber: number;
  bbgnDrafts: BbgnDraft[];
  bbgnCount: number;
  bbgnCompleted: boolean;
  latestTotalAmount: number;
  latestItemCount: number;
  latestHideUnitPrice: boolean;
}> {
  const { spreadsheetUrlOrId, accessToken, targetQuote, batchId, storeSheetTitle } = params;
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const effectiveStoreTitle = (storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;
  const normTarget = effectiveStoreTitle.normalize('NFC').toLocaleLowerCase('vi');
  const storeTab = metadata.allTabs.find(
    (t) => t.title.trim().normalize('NFC').toLocaleLowerCase('vi') === normTarget
  );
  if (!storeTab) {
    throw new Error(`Không tìm thấy tab ${effectiveStoreTitle} trên Google Sheet.`);
  }

  interface RawValues {
    values?: string[][];
  }
  const readLastCol = colIndexToLetter(Math.max(3, (storeTab.columnCount ?? 6) - 1));
  let matchedRowNumber: number | null = null;
  let matchedRowValues: string[] | null = null;

  if (targetQuote.rowNumber && targetQuote.rowNumber >= 2) {
    const rowRange = formatSheetRange(
      storeTab.title,
      `A${targetQuote.rowNumber}:${readLastCol}${targetQuote.rowNumber}`
    );
    const rowRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(rowRange)}`,
      accessToken
    );
    const row = rowRes.values?.[0];
    if (row && (row[0] ?? '').trim() === targetQuote.id) {
      matchedRowNumber = targetQuote.rowNumber;
      matchedRowValues = row;
    }
  }
  if (matchedRowNumber === null) {
    // Fallback: scan column A only to locate shifted row
    const idRange = formatSheetRange(storeTab.title, 'A:A');
    const idRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(idRange)}`,
      accessToken
    );
    const rows = idRes.values ?? [];
    for (let i = 1; i < rows.length; i++) {
      if ((rows[i]?.[0] ?? '').trim() === targetQuote.id) {
        matchedRowNumber = i + 1;
        break;
      }
    }
    if (matchedRowNumber !== null) {
      const rowRange = formatSheetRange(
        storeTab.title,
        `A${matchedRowNumber}:${readLastCol}${matchedRowNumber}`
      );
      const rowRes = await sheetsFetch<RawValues>(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(rowRange)}`,
        accessToken
      );
      matchedRowValues = rowRes.values?.[0] ?? null;
    }
  }
  if (matchedRowNumber === null || !matchedRowValues) {
    throw new Error('Không tìm thấy dòng báo giá tương ứng trên _TitanQuoteStore.');
  }

  const indexParts = (matchedRowValues[2] ?? '').split('|');
  const decoded = decodeStoreRowChunks(matchedRowValues.slice(3));
  const normalizedExisting = decoded.bbgnDrafts.map((b, idx) => ({
    ...b,
    bbgnBatchId: b.bbgnBatchId || `legacy-${targetQuote.id}-${idx + 1}`,
    deliveryBatchNumber: b.deliveryBatchNumber ?? idx + 1,
  }));
  const remainingRaw = normalizedExisting
    .filter((b) => b.bbgnBatchId !== batchId)
    .map((b, idx) => ({ ...b, deliveryBatchNumber: idx + 1 }));
  const quoteTotalAmount = Number.parseFloat(indexParts[4] ?? '') || 0;
  const remainingDeliveredTotal = remainingRaw.reduce(
    (sum, b) => sum + b.items.reduce((s, it) => s + computeLineAmounts(it, b.vatRate).lineTotal, 0),
    0
  );
  const nextCompleted =
    remainingRaw.length > 0 && quoteTotalAmount > 0
      ? remainingDeliveredTotal >= quoteTotalAmount - 1000
      : false;
  const remaining = nextCompleted
    ? remainingRaw
    : remainingRaw.map((b) => (b.isDeliveryComplete ? { ...b, isDeliveryComplete: false } : b));
  const latest = remaining[remaining.length - 1];
  const latestTotalAmount = latest
    ? latest.items.reduce((sum, it) => sum + computeLineAmounts(it, latest.vatRate).lineTotal, 0)
    : 0;
  const latestItemCount = latest ? latest.items.length : 0;
  const latestHideUnitPrice = latest ? Boolean(latest.hideUnitPrice) : false;
  const nowIso = new Date().toISOString();

  const { payloadFields: existingHdnPayloadFields, hdnMeta: existingHdnMeta } =
    buildPreservedHdnPayloadAndMeta(decoded, indexParts, nowIso);
  const payload = decoded.quoteDraft
    ? {
        ...decoded.quoteDraft,
        ...(latest ? { __bbgn: latest, __bbgns: remaining, __bbgnCompleted: nextCompleted } : {}),
        ...existingHdnPayloadFields,
      }
    : {
        items: latest?.items ?? [],
        ...(latest ? { __bbgn: latest, __bbgns: remaining, __bbgnCompleted: nextCompleted } : {}),
        __standaloneBbgn: decoded.isStandaloneBbgn,
        ...existingHdnPayloadFields,
      };
  const chunks = encodePayloadChunks(payload);
  const compactIndex = buildCompactStoreIndex({
    quoteNumber: (indexParts[0] ?? '').trim(),
    quoteDate: (indexParts[1] ?? '').trim(),
    customerTaxCode: (indexParts[2] ?? '').trim(),
    customerName: (indexParts[3] ?? '').trim(),
    totalAmount: Number.parseFloat(indexParts[4] ?? '') || 0,
    ...(latest
      ? {
          bbgn: {
            bbgnNumber: latest.bbgnNumber,
            bbgnDate: latest.bbgnDate,
            hideUnitPrice: latestHideUnitPrice,
            itemCount: latestItemCount,
            totalAmount: latestTotalAmount,
            updatedAt: nowIso,
            count: remaining.length,
            completed: nextCompleted,
          },
        }
      : {}),
    ...(existingHdnMeta ? { hdn: existingHdnMeta } : {}),
  });
  const baseRowValues = [targetQuote.id, matchedRowValues[1] ?? nowIso, compactIndex, ...chunks];
  const rowValues =
    matchedRowValues.length > baseRowValues.length
      ? [
          ...baseRowValues,
          ...Array<string>(matchedRowValues.length - baseRowValues.length).fill(''),
        ]
      : baseRowValues;
  const writeLastCol = colIndexToLetter(rowValues.length - 1);
  if ((storeTab.columnCount ?? 4) < baseRowValues.length) {
    await resizeSheetGrid(
      metadata.spreadsheetId,
      storeTab.sheetId,
      Math.max(storeTab.rowCount ?? matchedRowNumber, matchedRowNumber),
      baseRowValues.length,
      accessToken
    );
  }
  await verifySheetRowBeforeOverwrite(
    metadata.spreadsheetId,
    storeTab.title,
    matchedRowNumber,
    targetQuote.id,
    accessToken
  );
  const putRange = formatSheetRange(
    storeTab.title,
    `A${matchedRowNumber}:${writeLastCol}${matchedRowNumber}`
  );
  await sheetsFetch(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      putRange
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [rowValues] }),
    }
  );
  return {
    rowNumber: matchedRowNumber,
    bbgnDrafts: remaining,
    bbgnCount: remaining.length,
    bbgnCompleted: nextCompleted,
    latestTotalAmount,
    latestItemCount,
    latestHideUnitPrice,
  };
}

export async function deleteStoreRowFromSheet(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  targetId: string;
  rowNumber?: number;
  storeSheetTitle?: string;
}): Promise<{ deleted: boolean; rowNumber?: number }> {
  const { spreadsheetUrlOrId, accessToken, targetId, rowNumber, storeSheetTitle } = params;
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const effectiveStoreTitle = (storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;
  const normTarget = effectiveStoreTitle.normalize('NFC').toLocaleLowerCase('vi');
  const storeTab = metadata.allTabs.find(
    (t) => t.title.trim().normalize('NFC').toLocaleLowerCase('vi') === normTarget
  );
  if (!storeTab) {
    return { deleted: false };
  }

  interface RawValues {
    values?: string[][];
  }
  let matchedRowNumber: number | null = null;
  if (rowNumber && rowNumber >= 2) {
    const idCellRange = formatSheetRange(storeTab.title, `A${rowNumber}`);
    const cellRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(idCellRange)}`,
      accessToken
    );
    if ((cellRes.values?.[0]?.[0] ?? '').trim() === targetId) {
      matchedRowNumber = rowNumber;
    }
  }
  if (matchedRowNumber === null) {
    const idRange = formatSheetRange(storeTab.title, 'A:A');
    const idRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(idRange)}`,
      accessToken
    );
    const rows = idRes.values ?? [];
    for (let i = 1; i < rows.length; i++) {
      if ((rows[i]?.[0] ?? '').trim() === targetId) {
        matchedRowNumber = i + 1;
        break;
      }
    }
  }
  if (matchedRowNumber === null) {
    return { deleted: false };
  }

  await sheetsFetch(`${SHEETS_API_BASE}/${metadata.spreadsheetId}:batchUpdate`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: storeTab.sheetId,
              dimension: 'ROWS',
              startIndex: matchedRowNumber - 1,
              endIndex: matchedRowNumber,
            },
          },
        },
      ],
    }),
  });
  return { deleted: true, rowNumber: matchedRowNumber };
}

export const SYSTEM_CONFIG_SHEET_TITLE = '_SYSTEM_CONFIG';
const SYSTEM_CONFIG_CHUNK_SIZE = 45000;
const SYSTEM_CONFIG_HEADERS = ['key', 'updated_at', 'description', 'value'];

export interface SystemSheetLinks {
  customersUrl: string;
  customersTab: string;
  quotationUrl: string;
  quotationTab: string;
  quotationLookupUrl: string;
  historyStoreUrl: string;
  historyLookupUrl: string;
  unifiedDataSheetUrl?: string;
  quotationLookupTab?: string;
  historyStoreTab?: string;
  historyLookupTab?: string;
}

export interface SystemPdfPrefs {
  fitToPages: boolean;
  targetPages: string;
}

export interface SystemConfigSnapshot {
  schemaVersion: number;
  updatedAt: string;
  seller?: Partial<SellerProfile>;
  catalog?: CustomCatalogSnapshot;
  dailySeq?: Record<string, number>;
  sheetLinks?: Partial<SystemSheetLinks>;
  pdfPrefs?: SystemPdfPrefs;
  quotationDefaults?: Partial<QuotationDefaults>;
  bbgnDefaults?: Partial<BbgnDefaults>;
  hdnDefaults?: Partial<HdnDefaults>;
}

function splitValueChunks(value: string): string[] {
  if (!value) return [''];
  if (value.length <= SYSTEM_CONFIG_CHUNK_SIZE) return [value];
  const chunks: string[] = [];
  for (let i = 0; i < value.length; i += SYSTEM_CONFIG_CHUNK_SIZE) {
    chunks.push(value.slice(i, i + SYSTEM_CONFIG_CHUNK_SIZE));
  }
  return chunks;
}

function parseJsonObject(raw: string | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function fetchSystemConfigFromSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  existingMeta?: SheetMetadata
): Promise<{
  metadata: SheetMetadata;
  hasConfigTab: boolean;
  config: SystemConfigSnapshot | null;
}> {
  const metadata = existingMeta ?? (await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken));
  const normTarget = SYSTEM_CONFIG_SHEET_TITLE.toLocaleLowerCase('vi');
  const configTab = metadata.allTabs.find(
    (t) => t.title.trim().toLocaleLowerCase('vi') === normTarget
  );
  if (!configTab) {
    return { metadata, hasConfigTab: false, config: null };
  }

  interface RawValues {
    values?: string[][];
  }
  const maxColLetter = colIndexToLetter(Math.max(3, (configTab.columnCount ?? 6) - 1));
  const maxRows = Math.max(2, configTab.rowCount ?? 30);
  const range = formatSheetRange(configTab.title, `A1:${maxColLetter}${maxRows}`);
  const res = await sheetsFetch<RawValues>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(range)}`,
    accessToken
  );
  const rows = res.values ?? [];
  if (rows.length <= 1) {
    return { metadata, hasConfigTab: true, config: null };
  }

  const kv = new Map<string, string>();
  let latestUpdatedAt = '';
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;
    const key = (row[0] ?? '').trim();
    if (!key) continue;
    const updatedAt = (row[1] ?? '').trim();
    if (updatedAt && updatedAt > latestUpdatedAt) latestUpdatedAt = updatedAt;
    const joinedVal = row.slice(3).join('');
    kv.set(key, joinedVal);
  }

  const schemaVersionRaw = kv.get('schema_version');
  const schemaVersion = schemaVersionRaw ? Number.parseInt(schemaVersionRaw, 10) || 1 : 1;

  const sellerBaseObj = parseJsonObject(kv.get('seller_profile'));
  const logoRaw = kv.get('seller_logo');
  const stampRaw = kv.get('seller_stamp');

  let seller: Partial<SellerProfile> | undefined;
  if (sellerBaseObj || logoRaw !== undefined || stampRaw !== undefined) {
    seller = { ...(sellerBaseObj as Partial<SellerProfile> | null) };
    if (logoRaw !== undefined) seller.logoDataUrl = logoRaw;
    if (stampRaw !== undefined) seller.stampDataUrl = stampRaw;
  }

  const catalogRaw = kv.get('catalog_v1');
  const catalog = catalogRaw !== undefined ? parseCatalogJson(catalogRaw) : undefined;

  const dailySeqRaw = kv.get('daily_seq_v1');
  const dailySeq = dailySeqRaw !== undefined ? parseDailySeqJson(dailySeqRaw) : undefined;

  const sheetLinksObj = parseJsonObject(kv.get('sheet_links_v1'));
  let sheetLinks: Partial<SystemSheetLinks> | undefined;
  if (sheetLinksObj) {
    sheetLinks = {};
    const keys: Array<keyof SystemSheetLinks> = [
      'customersUrl',
      'customersTab',
      'quotationUrl',
      'quotationTab',
      'quotationLookupUrl',
      'historyStoreUrl',
      'historyLookupUrl',
      'unifiedDataSheetUrl',
      'quotationLookupTab',
      'historyStoreTab',
      'historyLookupTab',
    ];
    for (const k of keys) {
      const val = sheetLinksObj[k];
      if (typeof val === 'string') {
        sheetLinks[k] = val;
      }
    }
  }

  const pdfPrefsObj = parseJsonObject(kv.get('pdf_prefs_v1'));
  let pdfPrefs: SystemPdfPrefs | undefined;
  if (pdfPrefsObj) {
    const fitToPages =
      typeof pdfPrefsObj['fitToPages'] === 'boolean' ? pdfPrefsObj['fitToPages'] : true;
    const targetPages =
      typeof pdfPrefsObj['targetPages'] === 'string' && pdfPrefsObj['targetPages'].trim()
        ? pdfPrefsObj['targetPages'].trim()
        : '1';
    pdfPrefs = { fitToPages, targetPages };
  }

  const quotationDefaultsObj = parseJsonObject(kv.get('quotation_defaults_v1'));
  let quotationDefaults: Partial<QuotationDefaults> | undefined;
  if (quotationDefaultsObj) {
    quotationDefaults = {};
    const qKeys: Array<keyof QuotationDefaults> = [
      'documentTitle',
      'deliveryTime',
      'deliveryLocation',
      'origin',
      'paymentMethod',
      'paymentTerm',
      'highlightNotes',
      'notes',
    ];
    for (const k of qKeys) {
      const val = quotationDefaultsObj[k];
      if (typeof val === 'string') {
        quotationDefaults[k] = val;
      }
    }
  }

  const bbgnDefaultsObj = parseJsonObject(kv.get('bbgn_defaults_v1'));
  let bbgnDefaults: Partial<BbgnDefaults> | undefined;
  if (bbgnDefaultsObj) {
    bbgnDefaults = {};
    const bKeys: Array<keyof BbgnDefaults> = [
      'documentTitle',
      'khoHcm',
      'khoHn',
      'cpn',
      'chanhXe',
    ];
    for (const k of bKeys) {
      const val = bbgnDefaultsObj[k];
      if (typeof val === 'string') {
        bbgnDefaults[k] = val;
      }
    }
  }

  const hdnDefaultsObj = parseJsonObject(kv.get('hdn_defaults_v1'));
  let hdnDefaults: Partial<HdnDefaults> | undefined;
  if (hdnDefaultsObj) {
    hdnDefaults = {};
    if (typeof hdnDefaultsObj['serial'] === 'string') {
      hdnDefaults.serial = hdnDefaultsObj['serial'].trim();
    }
    if (typeof hdnDefaultsObj['paymentMethod'] === 'string') {
      hdnDefaults.paymentMethod = hdnDefaultsObj['paymentMethod'].trim();
    }
    if (typeof hdnDefaultsObj['showSignatureBox'] === 'boolean') {
      hdnDefaults.showSignatureBox = hdnDefaultsObj['showSignatureBox'];
    }
    const rawMinRows = hdnDefaultsObj['minRows'];
    if (typeof rawMinRows === 'number' && Number.isFinite(rawMinRows)) {
      hdnDefaults.minRows = Math.max(1, Math.min(30, Math.round(rawMinRows)));
    }
  }

  const hasAnyData = Boolean(
    seller ||
      catalog ||
      dailySeq ||
      sheetLinks ||
      pdfPrefs ||
      quotationDefaults ||
      bbgnDefaults ||
      hdnDefaults
  );
  if (!hasAnyData) {
    return { metadata, hasConfigTab: true, config: null };
  }

  return {
    metadata,
    hasConfigTab: true,
    config: {
      schemaVersion,
      updatedAt: kv.get('updated_at') || latestUpdatedAt || new Date().toISOString(),
      ...(seller ? { seller } : {}),
      ...(catalog ? { catalog } : {}),
      ...(dailySeq ? { dailySeq } : {}),
      ...(sheetLinks ? { sheetLinks } : {}),
      ...(pdfPrefs ? { pdfPrefs } : {}),
      ...(quotationDefaults ? { quotationDefaults } : {}),
      ...(bbgnDefaults ? { bbgnDefaults } : {}),
      ...(hdnDefaults ? { hdnDefaults } : {}),
    },
  };
}

function mergeDailySeqMax(
  base: Record<string, number>,
  incoming: Record<string, number>
): Record<string, number> {
  const merged: Record<string, number> = { ...base };
  for (const [k, v] of Object.entries(incoming)) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
    merged[k] = Math.max(merged[k] ?? 0, Math.floor(v));
  }
  return merged;
}

export async function saveSystemConfigToSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  payload: {
    seller: SellerProfile;
    catalog: CustomCatalogSnapshot;
    dailySeq: Record<string, number>;
    sheetLinks: SystemSheetLinks;
    pdfPrefs: SystemPdfPrefs;
    quotationDefaults: QuotationDefaults;
    bbgnDefaults: BbgnDefaults;
    hdnDefaults: HdnDefaults;
  },
  options?: {
    expectedUpdatedAt?: string;
    allowOverwriteNewer?: boolean;
  }
): Promise<{
  metadata: SheetMetadata;
  updatedAt: string;
  mergedDailySeq: Record<string, number>;
  skippedStaleConfig?: boolean;
  remoteUpdatedAt?: string;
}> {
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const allTabs = [...metadata.allTabs];
  const updatedAt = new Date().toISOString();

  // Merge remote daily_seq_v1 using Math.max so multiple devices never reset counters backwards,
  // and guard against stale tabs wiping newer seller_profile / catalog_v1 written by another device.
  let mergedDailySeq: Record<string, number> = { ...payload.dailySeq };
  let remoteUpdatedAt = '';
  let seqRowIndex = -1;
  const normConfigTitle = SYSTEM_CONFIG_SHEET_TITLE.toLocaleLowerCase('vi');
  const existingConfigTab = allTabs.find(
    (t) => t.title.trim().toLocaleLowerCase('vi') === normConfigTitle
  );
  if (existingConfigTab) {
    try {
      const range = formatSheetRange(
        existingConfigTab.title,
        `A1:D${Math.max(2, existingConfigTab.rowCount ?? 30)}`
      );
      const existingRes = await sheetsFetch<{ values?: string[][] }>(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(range)}`,
        accessToken
      );
      const existingRows = existingRes.values ?? [];
      for (let i = 1; i < existingRows.length; i++) {
        const key = (existingRows[i]?.[0] ?? '').trim();
        if (key === 'daily_seq_v1') {
          seqRowIndex = i + 1;
          const remoteSeq = parseDailySeqJson(existingRows[i]?.slice(3).join('') ?? '');
          if (remoteSeq) {
            mergedDailySeq = mergeDailySeqMax(remoteSeq, payload.dailySeq);
          }
        } else if (key === 'updated_at') {
          remoteUpdatedAt = (existingRows[i]?.[3] ?? existingRows[i]?.[1] ?? '').trim();
        }
      }
    } catch {
      // Proceed with local dailySeq if reading remote config fails transiently
    }
  }

  const isRemoteNewer = Boolean(
    !options?.allowOverwriteNewer &&
      options?.expectedUpdatedAt &&
      remoteUpdatedAt &&
      remoteUpdatedAt > options.expectedUpdatedAt
  );
  if (isRemoteNewer && existingConfigTab && seqRowIndex > 0) {
    // Only merge daily_seq_v1 without overwriting newer seller/catalog/defaults from another machine
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(existingConfigTab.title, `B${seqRowIndex}:D${seqRowIndex}`)
      )}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({
          values: [[updatedAt, 'Bộ đếm số báo giá theo ngày và từng công ty', JSON.stringify(mergedDailySeq)]],
        }),
      }
    );
    return {
      metadata: { ...metadata, allTabs },
      updatedAt: remoteUpdatedAt,
      mergedDailySeq,
      skippedStaleConfig: true,
      remoteUpdatedAt,
    };
  }

  const { logoDataUrl, stampDataUrl, ...sellerWithoutImages } = payload.seller;
  const entries: Array<{ key: string; description: string; value: string }> = [
    {
      key: 'schema_version',
      description: 'Phiên bản cấu trúc cấu hình hệ thống',
      value: '1',
    },
    {
      key: 'seller_profile',
      description: 'Thông tin bên báo giá, chức vụ, tên người ký, thanh trượt logo/mộc',
      value: JSON.stringify(sellerWithoutImages),
    },
    {
      key: 'seller_logo',
      description: 'Ảnh logo bên báo giá (tự động chia cột nếu dài)',
      value: logoDataUrl || '',
    },
    {
      key: 'seller_stamp',
      description: 'Ảnh mộc công ty (tự động chia cột nếu dài)',
      value: stampDataUrl || '',
    },
    {
      key: 'catalog_v1',
      description: 'Danh mục Mác vật liệu, tỷ trọng, Dạng vật liệu, kích thước và ĐVT',
      value: JSON.stringify(payload.catalog),
    },
    {
      key: 'daily_seq_v1',
      description: 'Bộ đếm số báo giá theo ngày và từng công ty',
      value: JSON.stringify(mergedDailySeq),
    },
    {
      key: 'sheet_links_v1',
      description: 'Các đường link Google Sheet liên kết trong ứng dụng',
      value: JSON.stringify(payload.sheetLinks),
    },
    {
      key: 'pdf_prefs_v1',
      description: 'Tùy chọn xuất PDF (bóp tỷ lệ và số trang mặc định)',
      value: JSON.stringify(payload.pdfPrefs),
    },
    {
      key: 'quotation_defaults_v1',
      description: 'Thiết lập mặc định file Báo giá (tiêu đề, giao hàng, xuất xứ, thanh toán, ghi chú)',
      value: JSON.stringify(payload.quotationDefaults),
    },
    {
      key: 'bbgn_defaults_v1',
      description: 'Thiết lập mặc định file BBGN (tiêu đề, kho HCM/HN, CPN, chành xe)',
      value: JSON.stringify(payload.bbgnDefaults),
    },
    {
      key: 'hdn_defaults_v1',
      description: 'Thiết lập mặc định file HĐN (ký hiệu, hình thức thanh toán, ô chữ ký, số dòng tối thiểu)',
      value: JSON.stringify(payload.hdnDefaults),
    },
    {
      key: 'updated_at',
      description: 'Thời điểm đồng bộ cấu hình gần nhất',
      value: updatedAt,
    },
  ];

  const valueRows: string[][] = entries.map((entry) => [
    entry.key,
    updatedAt,
    entry.description,
    ...splitValueChunks(entry.value),
  ]);

  const maxCols = Math.max(4, ...valueRows.map((r) => r.length));
  const paddedRows: string[][] = valueRows.map((r) => {
    const copy = [...r];
    while (copy.length < maxCols) copy.push('');
    return copy;
  });
  const headerRow = [...SYSTEM_CONFIG_HEADERS];
  while (headerRow.length < maxCols) {
    headerRow.push(`value_part_${headerRow.length - 2}`);
  }
  const allRows = [headerRow, ...paddedRows];
  const targetRowCount = allRows.length;

  const tab = await ensureSheetTabExists(
    metadata.spreadsheetId,
    accessToken,
    SYSTEM_CONFIG_SHEET_TITLE,
    allTabs,
    targetRowCount,
    maxCols
  );

  if (tab.rowCount < targetRowCount || tab.columnCount < maxCols) {
    await resizeSheetGrid(
      metadata.spreadsheetId,
      tab.sheetId,
      Math.max(tab.rowCount, targetRowCount),
      Math.max(tab.columnCount, maxCols),
      accessToken
    );
  }

  const lastCol = colIndexToLetter(maxCols - 1);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(tab.title, `A1:${lastCol}${targetRowCount}`)
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: allRows }),
    }
  );

  // Clear leftover trailing cells if previous image had more chunks
  if (tab.columnCount > maxCols) {
    await resizeSheetGrid(
      metadata.spreadsheetId,
      tab.sheetId,
      targetRowCount,
      maxCols,
      accessToken
    );
  }

  return { metadata: { ...metadata, allTabs }, updatedAt, mergedDailySeq };
}

export async function createSystemConfigSpreadsheet(accessToken: string): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheetTitle: string;
}> {
  interface CreateRes {
    spreadsheetId: string;
    spreadsheetUrl: string;
  }

  const created = await sheetsFetch<CreateRes>(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: 'Cấu hình hệ thống - Titan Materials',
      },
      sheets: [
        {
          properties: {
            title: SYSTEM_CONFIG_SHEET_TITLE,
            gridProperties: {
              rowCount: 12,
              columnCount: 4,
            },
          },
        },
      ],
    }),
  });

  await sheetsFetch(
    `${SHEETS_API_BASE}/${created.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(SYSTEM_CONFIG_SHEET_TITLE, 'A1:D1')
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [SYSTEM_CONFIG_HEADERS] }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    sheetTitle: SYSTEM_CONFIG_SHEET_TITLE,
  };
}

// ============================================================
// Isolated HĐN (Hóa đơn nháp) store tab (_TitanHdnStore)
// Keeps _TitanQuoteStore completely untouched.
// ============================================================

export const HDN_STORE_SHEET_TITLE = '_TitanHdnStore';
const HDN_STORE_HEADERS = ['id', 'updated_at', 'index', 'payload_v1'];

export function buildArchivedHdnId(draft: HdnDraft): string {
  const serial = (draft.serial || '1C26TYY').trim().toUpperCase();
  const num = (draft.invoiceNumber || '').trim().toUpperCase();
  const date = (draft.invoiceDate || '').trim();
  if (num) return `hdn|${serial}|${num}|${date}`;
  const qNum = (draft.sourceQuoteNumber || '').trim().toUpperCase();
  if (qNum) return `hdn|${serial}|BG-${qNum}|${date}`;
  return `hdn|DRAFT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function buildCompactHdnIndex(hdn: ArchivedHdn): string {
  return [
    hdn.serial || '',
    hdn.invoiceNumber || '',
    hdn.invoiceDate || '',
    hdn.customerTaxCode || '',
    (hdn.customerName || '').replace(/\|/g, ' '),
    String(hdn.itemCount || 0),
    String(Math.round(hdn.totalAmount || 0)),
    hdn.sourceQuoteNumber || '',
    hdn.sourceQuoteKey || '',
  ].join('|');
}

export async function fetchArchivedHdnsFromSheet(
  spreadsheetUrlOrId: string,
  accessToken: string
): Promise<ArchivedHdn[]> {
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const normTarget = HDN_STORE_SHEET_TITLE.toLocaleLowerCase('vi');
  const tab = metadata.allTabs.find(
    (t) => t.title.trim().toLocaleLowerCase('vi') === normTarget
  );
  if (!tab) return [];

  interface RawValues {
    values?: string[][];
  }
  const res = await sheetsFetch<RawValues>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(tab.title, 'A:Z')
    )}`,
    accessToken
  );
  const rows = res.values ?? [];
  const results: ArchivedHdn[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const id = (row?.[0] ?? '').trim();
    if (!id) continue;
    const updatedAt = (row?.[1] ?? '').trim();
    const parts = (row?.[2] ?? '').split('|');
    const chunks = (row ?? []).slice(3);
    const rawJson = chunks.join('');
    let draft: HdnDraft | undefined;
    let corruptReason: string | null = null;
    if (rawJson.trim()) {
      try {
        const parsed = JSON.parse(rawJson) as unknown;
        if (parsed && typeof parsed === 'object' && Array.isArray((parsed as HdnDraft).items)) {
          draft = parsed as HdnDraft;
        } else {
          corruptReason = 'Cấu trúc JSON hóa đơn nháp không hợp lệ';
        }
      } catch {
        corruptReason = 'Dữ liệu JSON bị hỏng';
      }
    }
    const totalRaw = Number(parts[6] ?? '0');
    const itemCountRaw = Number(parts[5] ?? '0');
    results.push({
      id,
      rowNumber: i + 1,
      sourceSheetUrl: spreadsheetUrlOrId,
      updatedAt,
      serial: parts[0] || draft?.serial || '1C26TYY',
      invoiceNumber: parts[1] || draft?.invoiceNumber || '',
      invoiceDate: parts[2] || draft?.invoiceDate || '',
      customerTaxCode: parts[3] || draft?.customerTaxCode || '',
      customerName: parts[4] || draft?.customerName || '',
      itemCount: Number.isFinite(itemCountRaw) ? itemCountRaw : draft?.items.length ?? 0,
      totalAmount: Number.isFinite(totalRaw) ? totalRaw : 0,
      ...(parts[7] || draft?.sourceQuoteNumber
        ? { sourceQuoteNumber: parts[7] || draft?.sourceQuoteNumber || '' }
        : {}),
      ...(parts[8] || draft?.sourceQuoteKey
        ? { sourceQuoteKey: parts[8] || draft?.sourceQuoteKey || '' }
        : {}),
      ...(draft?.sourceArchivedId ? { sourceArchivedId: draft.sourceArchivedId } : {}),
      ...(draft ? { draft } : {}),
      ...(corruptReason ? { isCorrupted: true, corruptReason } : {}),
    });
  }
  return results;
}

export async function upsertHdnToStoreSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  record: ArchivedHdn
): Promise<{ rowNumber: number; mode: 'created' | 'updated' }> {
  if (!record.draft) {
    throw new Error('Thiếu dữ liệu chi tiết hóa đơn nháp để lưu.');
  }
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const chunks = encodePayloadChunks(record.draft);
  const neededCols = 3 + chunks.length;
  const tab = await ensureSheetTabExists(
    metadata.spreadsheetId,
    accessToken,
    HDN_STORE_SHEET_TITLE,
    [...metadata.allTabs],
    2,
    Math.max(4, neededCols)
  );
  if (tab.created) {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(tab.title, 'A1:D1')
      )}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [HDN_STORE_HEADERS] }),
      }
    );
  }

  interface RawValues {
    values?: string[][];
  }
  let matchedRow: number | null = null;
  if (!tab.created) {
    const idRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(tab.title, 'A:A')
      )}`,
      accessToken
    );
    const idRows = idRes.values ?? [];
    for (let i = 1; i < idRows.length; i++) {
      if ((idRows[i]?.[0] ?? '').trim() === record.id) {
        matchedRow = i + 1;
        break;
      }
    }
  }

  const rowValues = [record.id, record.updatedAt, buildCompactHdnIndex(record), ...chunks];
  if (matchedRow !== null) {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(tab.title, `A${matchedRow}:Z${matchedRow}`)
      )}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [rowValues] }),
      }
    );
    return { rowNumber: matchedRow, mode: 'updated' };
  }

  const appendRes = await sheetsFetch<{ updates?: { updatedRange?: string } }>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(tab.title, 'A:D')
    )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ values: [rowValues] }),
    }
  );
  const match = /!A(\d+)/.exec(appendRes.updates?.updatedRange ?? '');
  return { rowNumber: match?.[1] ? Number(match[1]) : 2, mode: 'created' };
}

export async function deleteHdnFromStoreSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  targetId: string
): Promise<{ deleted: boolean }> {
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const normTarget = HDN_STORE_SHEET_TITLE.toLocaleLowerCase('vi');
  const tab = metadata.allTabs.find(
    (t) => t.title.trim().toLocaleLowerCase('vi') === normTarget
  );
  if (!tab) return { deleted: false };

  interface RawValues {
    values?: string[][];
  }
  const idRes = await sheetsFetch<RawValues>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(tab.title, 'A:A')
    )}`,
    accessToken
  );
  const rows = idRes.values ?? [];
  let matchedRow: number | null = null;
  for (let i = 1; i < rows.length; i++) {
    if ((rows[i]?.[0] ?? '').trim() === targetId) {
      matchedRow = i + 1;
      break;
    }
  }
  if (matchedRow === null) return { deleted: false };

  await sheetsFetch(`${SHEETS_API_BASE}/${metadata.spreadsheetId}:batchUpdate`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: tab.sheetId,
              dimension: 'ROWS',
              startIndex: matchedRow - 1,
              endIndex: matchedRow,
            },
          },
        },
      ],
    }),
  });
  return { deleted: true };
}

/**
 * Updates the exact Báo giá row in `_TitanQuoteStore` (works for BOTH primary
 * and secondary/lookup spreadsheet links!) to attach or update `__hdns` / `__hdn`
 * and `__hdnCompleted` while preserving the quote draft and any linked BBGN batches intact.
 */
export async function upsertHdnToQuoteStoreSheet(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  targetQuoteId: string;
  targetRowNumber?: number;
  hdnDraft: HdnDraft;
  updatedAt: string;
  expectedUpdatedAt?: string;
  allowOverwriteNewer?: boolean;
  storeSheetTitle?: string;
  replaceHdnKey?: string;
  quoteTotalAmount?: number;
  hdnCompletedOverride?: boolean;
}): Promise<{
  rowNumber: number;
  updated: boolean;
  hdnDraft: HdnDraft;
  hdnDrafts: HdnDraft[];
  hdnCount: number;
  hdnTotalAmount: number;
  hdnCompleted: boolean;
}> {
  const {
    spreadsheetUrlOrId,
    accessToken,
    targetQuoteId,
    targetRowNumber,
    hdnDraft,
    updatedAt,
    expectedUpdatedAt,
    allowOverwriteNewer,
    storeSheetTitle,
    replaceHdnKey,
    quoteTotalAmount,
    hdnCompletedOverride,
  } = params;
  const cleanId = targetQuoteId.startsWith('lookup-')
    ? targetQuoteId.slice('lookup-'.length)
    : targetQuoteId;
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const effectiveStoreTitle = (storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;
  const normTarget = effectiveStoreTitle.normalize('NFC').toLocaleLowerCase('vi');
  const storeTab = metadata.allTabs.find(
    (t) => t.title.trim().normalize('NFC').toLocaleLowerCase('vi') === normTarget
  );
  if (!storeTab) {
    throw new Error(`Không tìm thấy tab ${effectiveStoreTitle} trên Google Sheet để cập nhật HĐN.`);
  }

  interface RawValues {
    values?: string[][];
  }
  const readLastCol = colIndexToLetter(Math.max(3, (storeTab.columnCount ?? 6) - 1));
  let matchedRowNumber: number | null = null;
  let matchedRowValues: string[] | null = null;

  if (targetRowNumber && targetRowNumber >= 2) {
    const rowRange = formatSheetRange(
      storeTab.title,
      `A${targetRowNumber}:${readLastCol}${targetRowNumber}`
    );
    const rowRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(rowRange)}`,
      accessToken
    );
    const row = rowRes.values?.[0];
    if (row && (row[0] ?? '').trim() === cleanId) {
      matchedRowNumber = targetRowNumber;
      matchedRowValues = row;
    }
  }

  if (matchedRowNumber === null) {
    const idRange = formatSheetRange(storeTab.title, 'A:A');
    const idRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(idRange)}`,
      accessToken
    );
    const idRows = idRes.values ?? [];
    for (let i = 1; i < idRows.length; i++) {
      if ((idRows[i]?.[0] ?? '').trim() === cleanId) {
        matchedRowNumber = i + 1;
        break;
      }
    }
    if (matchedRowNumber !== null) {
      const rowRange = formatSheetRange(
        storeTab.title,
        `A${matchedRowNumber}:${readLastCol}${matchedRowNumber}`
      );
      const rowRes = await sheetsFetch<RawValues>(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(rowRange)}`,
        accessToken
      );
      matchedRowValues = rowRes.values?.[0] ?? null;
    }
  }

  if (matchedRowNumber === null || !matchedRowValues) {
    const fallbackTotal = computeHdnDraftGrandTotal(hdnDraft);
    return {
      rowNumber: -1,
      updated: false,
      hdnDraft,
      hdnDrafts: [hdnDraft],
      hdnCount: 1,
      hdnTotalAmount: fallbackTotal,
      hdnCompleted: hdnCompletedOverride ?? false,
    };
  }

  const remoteUpdatedAt = (matchedRowValues[1] ?? '').trim();
  const isNewerOnSheet = Boolean(
    expectedUpdatedAt &&
      remoteUpdatedAt &&
      remoteUpdatedAt !== expectedUpdatedAt &&
      remoteUpdatedAt > expectedUpdatedAt
  );
  if (isNewerOnSheet && !allowOverwriteNewer) {
    throw new SheetConflictError(
      `Hóa đơn nháp/dòng dữ liệu này vừa được cập nhật mới hơn trên Google Sheet (${remoteUpdatedAt}) từ một tab hoặc thiết bị khác.`,
      remoteUpdatedAt
    );
  }

  const indexParts = (matchedRowValues[2] ?? '').split('|');
  const decoded = decodeStoreRowChunks(matchedRowValues.slice(3));
  const savedHdn: HdnDraft = {
    ...hdnDraft,
    sourceArchivedId: targetQuoteId,
    sourceRowNumber: matchedRowNumber,
    sourceSheetUrl: spreadsheetUrlOrId,
  };
  const hdnForStorage = dedupeHdnDraftForStorage(savedHdn);

  const existingHdns: HdnDraft[] =
    decoded.hdnDrafts.length > 0
      ? decoded.hdnDrafts
      : decoded.hdnDraft
        ? [decoded.hdnDraft]
        : [];
  const normReplaceKey = (replaceHdnKey ?? '').trim();
  const nextIdentityKey = getHdnIdentityKey(savedHdn);
  let matchedIdx = -1;
  if (normReplaceKey) {
    matchedIdx = existingHdns.findIndex((h) => getHdnIdentityKey(h) === normReplaceKey);
  }
  if (matchedIdx < 0 && nextIdentityKey) {
    matchedIdx = existingHdns.findIndex((h) => getHdnIdentityKey(h) === nextIdentityKey);
  }
  const nextHdnsForStorage: HdnDraft[] =
    matchedIdx >= 0
      ? existingHdns.map((h, i) =>
          i === matchedIdx ? hdnForStorage : dedupeHdnDraftForStorage(h)
        )
      : [...existingHdns.map((h) => dedupeHdnDraftForStorage(h)), hdnForStorage];
  const nextHdnsHydrated: HdnDraft[] =
    matchedIdx >= 0
      ? existingHdns.map((h, i) => (i === matchedIdx ? savedHdn : h))
      : [...existingHdns, savedHdn];
  const latestHdnForStorage = nextHdnsForStorage[nextHdnsForStorage.length - 1] ?? hdnForStorage;
  const hdnTotalAmount = nextHdnsHydrated.reduce(
    (sum, h) => sum + computeHdnDraftGrandTotal(h),
    0
  );
  const indexQuoteTotal = Number.parseFloat(indexParts[4] ?? '') || 0;
  const effectiveQuoteTotal =
    quoteTotalAmount !== undefined && quoteTotalAmount > 0 ? quoteTotalAmount : indexQuoteTotal;
  const hdnCompleted =
    hdnCompletedOverride !== undefined
      ? hdnCompletedOverride
      : effectiveQuoteTotal > 0
        ? isHdnAmountFullyMatched(effectiveQuoteTotal, hdnTotalAmount)
        : decoded.hdnCompleted ?? true;

  const latestBbgn = decoded.bbgnDrafts[decoded.bbgnDrafts.length - 1] ?? decoded.bbgnDraft;
  const mergedPayload = decoded.isStandaloneBbgn && latestBbgn
    ? {
        items: latestBbgn.items,
        __bbgn: latestBbgn,
        __bbgns: decoded.bbgnDrafts.length > 0 ? decoded.bbgnDrafts : [latestBbgn],
        ...(decoded.bbgnCompleted !== null ? { __bbgnCompleted: decoded.bbgnCompleted } : {}),
        __standaloneBbgn: true,
        __hdn: latestHdnForStorage,
        __hdns: nextHdnsForStorage,
        __hdnCompleted: hdnCompleted,
      }
    : decoded.quoteDraft
      ? {
          ...decoded.quoteDraft,
          ...(latestBbgn
            ? {
                __bbgn: latestBbgn,
                __bbgns: decoded.bbgnDrafts.length > 0 ? decoded.bbgnDrafts : [latestBbgn],
                __bbgnCompleted: decoded.bbgnCompleted ?? true,
              }
            : {}),
          __hdn: latestHdnForStorage,
          __hdns: nextHdnsForStorage,
          __hdnCompleted: hdnCompleted,
        }
      : {
          items: latestHdnForStorage.items,
          __hdn: latestHdnForStorage,
          __hdns: nextHdnsForStorage,
          __hdnCompleted: hdnCompleted,
        };

  const hasBbgnMeta =
    Boolean((indexParts[5] ?? '').trim()) ||
    Boolean((indexParts[6] ?? '').trim()) ||
    Boolean((indexParts[10] ?? '').trim()) ||
    Boolean((indexParts[11] ?? '').trim()) ||
    Boolean(latestBbgn);
  const bbgnMeta =
    hasBbgnMeta && latestBbgn
      ? {
          bbgnNumber: (indexParts[5] ?? latestBbgn.bbgnNumber).trim(),
          bbgnDate: (indexParts[6] ?? latestBbgn.bbgnDate).trim(),
          hideUnitPrice: indexParts[7] === '1',
          itemCount: Number.parseInt(indexParts[8] ?? '', 10) || latestBbgn.items.length,
          totalAmount: Number.parseFloat(indexParts[9] ?? '') || 0,
          updatedAt: (indexParts[10] ?? updatedAt).trim(),
          count:
            Number.parseInt(indexParts[11] ?? '', 10) || Math.max(1, decoded.bbgnDrafts.length),
          completed: decoded.bbgnCompleted ?? (indexParts[12] === '0' ? false : true),
        }
      : undefined;

  const compactIndex = buildCompactStoreIndex({
    quoteNumber: (indexParts[0] ?? savedHdn.sourceQuoteNumber ?? '').trim(),
    quoteDate: (indexParts[1] ?? savedHdn.invoiceDate).trim(),
    customerTaxCode: (indexParts[2] ?? savedHdn.customerTaxCode).trim(),
    customerName: (indexParts[3] ?? savedHdn.customerName).trim(),
    totalAmount: indexQuoteTotal,
    ...(bbgnMeta ? { bbgn: bbgnMeta } : {}),
    hdn: {
      serial: latestHdnForStorage.serial || '1C26TYY',
      invoiceNumber: latestHdnForStorage.invoiceNumber || '',
      invoiceDate: latestHdnForStorage.invoiceDate || '',
      updatedAt,
      count: nextHdnsHydrated.length,
      totalAmount: hdnTotalAmount,
      completed: hdnCompleted,
    },
  });

  const chunks = encodePayloadChunks(mergedPayload);
  const baseRowValues = [cleanId, updatedAt, compactIndex, ...chunks];
  const rowValues =
    matchedRowValues.length > baseRowValues.length
      ? [
          ...baseRowValues,
          ...Array<string>(matchedRowValues.length - baseRowValues.length).fill(''),
        ]
      : baseRowValues;
  const writeLastCol = colIndexToLetter(rowValues.length - 1);
  if ((storeTab.columnCount ?? 0) < baseRowValues.length) {
    await resizeSheetGrid(
      metadata.spreadsheetId,
      storeTab.sheetId,
      Math.max(storeTab.rowCount ?? matchedRowNumber, matchedRowNumber),
      baseRowValues.length,
      accessToken
    );
  }
  await sheetsFetch(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(storeTab.title, `A${matchedRowNumber}:${writeLastCol}${matchedRowNumber}`)
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [rowValues] }),
    }
  );
  return {
    rowNumber: matchedRowNumber,
    updated: true,
    hdnDraft: savedHdn,
    hdnDrafts: nextHdnsHydrated,
    hdnCount: nextHdnsHydrated.length,
    hdnTotalAmount,
    hdnCompleted,
  };
}

/**
 * Toggles the manual VAT completion flag (`__hdnCompleted` and compact index slot [21])
 * on a Báo giá row inside `_TitanQuoteStore` while keeping all linked HĐNs and BBGNs intact.
 */
export async function setQuoteHdnCompletionInStoreSheet(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  targetQuote: { id: string; rowNumber?: number };
  completed: boolean;
  storeSheetTitle?: string;
}): Promise<{
  rowNumber: number;
  hdnCompleted: boolean;
  hdnCount: number;
  hdnTotalAmount: number;
  hdnDrafts: HdnDraft[];
}> {
  const { spreadsheetUrlOrId, accessToken, targetQuote, completed, storeSheetTitle } = params;
  const cleanId = targetQuote.id.startsWith('lookup-')
    ? targetQuote.id.slice('lookup-'.length)
    : targetQuote.id;
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const effectiveStoreTitle = (storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;
  const normTarget = effectiveStoreTitle.normalize('NFC').toLocaleLowerCase('vi');
  const storeTab = metadata.allTabs.find(
    (t) => t.title.trim().normalize('NFC').toLocaleLowerCase('vi') === normTarget
  );
  if (!storeTab) {
    throw new Error(`Không tìm thấy tab ${effectiveStoreTitle} trên Google Sheet.`);
  }

  interface RawValues {
    values?: string[][];
  }
  const readLastCol = colIndexToLetter(Math.max(3, (storeTab.columnCount ?? 6) - 1));
  let matchedRowNumber: number | null = null;
  let matchedRowValues: string[] | null = null;

  if (targetQuote.rowNumber && targetQuote.rowNumber >= 2) {
    const rowRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(storeTab.title, `A${targetQuote.rowNumber}:${readLastCol}${targetQuote.rowNumber}`)
      )}`,
      accessToken
    );
    const row = rowRes.values?.[0];
    if (row && (row[0] ?? '').trim() === cleanId) {
      matchedRowNumber = targetQuote.rowNumber;
      matchedRowValues = row;
    }
  }
  if (matchedRowNumber === null) {
    const idRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(storeTab.title, 'A:A')
      )}`,
      accessToken
    );
    const idRows = idRes.values ?? [];
    for (let i = 1; i < idRows.length; i++) {
      if ((idRows[i]?.[0] ?? '').trim() === cleanId) {
        matchedRowNumber = i + 1;
        break;
      }
    }
    if (matchedRowNumber !== null) {
      const rowRes = await sheetsFetch<RawValues>(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
          formatSheetRange(storeTab.title, `A${matchedRowNumber}:${readLastCol}${matchedRowNumber}`)
        )}`,
        accessToken
      );
      matchedRowValues = rowRes.values?.[0] ?? null;
    }
  }
  if (matchedRowNumber === null || !matchedRowValues) {
    throw new Error('Không tìm thấy dòng báo giá tương ứng trên _TitanQuoteStore.');
  }

  const indexParts = (matchedRowValues[2] ?? '').split('|');
  const decoded = decodeStoreRowChunks(matchedRowValues.slice(3));
  const hdnDrafts =
    decoded.hdnDrafts.length > 0
      ? decoded.hdnDrafts
      : decoded.hdnDraft
        ? [decoded.hdnDraft]
        : [];
  const latestHdn = hdnDrafts[hdnDrafts.length - 1] ?? decoded.hdnDraft;
  const hdnTotalAmount =
    hdnDrafts.length > 0
      ? hdnDrafts.reduce((sum, h) => sum + computeHdnDraftGrandTotal(h), 0)
      : Number.parseFloat((indexParts[20] ?? '').trim()) || 0;
  const hdnCount = Math.max(1, hdnDrafts.length);
  const nowIso = new Date().toISOString();
  const latestBbgn = decoded.bbgnDrafts[decoded.bbgnDrafts.length - 1] ?? decoded.bbgnDraft;

  const hdnDraftsForStorage = hdnDrafts.map((h) => dedupeHdnDraftForStorage(h));
  const latestHdnForStorage = latestHdn ? dedupeHdnDraftForStorage(latestHdn) : null;
  const payload = decoded.isStandaloneBbgn && latestBbgn
    ? {
        items: latestBbgn.items,
        __bbgn: latestBbgn,
        __bbgns: decoded.bbgnDrafts.length > 0 ? decoded.bbgnDrafts : [latestBbgn],
        ...(decoded.bbgnCompleted !== null ? { __bbgnCompleted: decoded.bbgnCompleted } : {}),
        __standaloneBbgn: true,
        ...(latestHdnForStorage ? { __hdn: latestHdnForStorage } : {}),
        ...(hdnDraftsForStorage.length > 0 ? { __hdns: hdnDraftsForStorage } : {}),
        __hdnCompleted: completed,
        ...(decoded.hdnPointer ? { __hdnPointer: decoded.hdnPointer } : {}),
      }
    : decoded.quoteDraft
      ? {
          ...decoded.quoteDraft,
          ...(latestBbgn
            ? {
                __bbgn: latestBbgn,
                __bbgns: decoded.bbgnDrafts.length > 0 ? decoded.bbgnDrafts : [latestBbgn],
                __bbgnCompleted: decoded.bbgnCompleted ?? true,
              }
            : {}),
          ...(latestHdnForStorage ? { __hdn: latestHdnForStorage } : {}),
          ...(hdnDraftsForStorage.length > 0 ? { __hdns: hdnDraftsForStorage } : {}),
          __hdnCompleted: completed,
          ...(decoded.hdnPointer ? { __hdnPointer: decoded.hdnPointer } : {}),
        }
      : {
          items: latestHdnForStorage?.items ?? [],
          ...(latestHdnForStorage ? { __hdn: latestHdnForStorage } : {}),
          ...(hdnDraftsForStorage.length > 0 ? { __hdns: hdnDraftsForStorage } : {}),
          __hdnCompleted: completed,
          ...(decoded.hdnPointer ? { __hdnPointer: decoded.hdnPointer } : {}),
        };

  const hasBbgnMeta =
    Boolean((indexParts[5] ?? '').trim()) ||
    Boolean((indexParts[6] ?? '').trim()) ||
    Boolean(latestBbgn);
  const bbgnMeta =
    hasBbgnMeta && latestBbgn
      ? {
          bbgnNumber: (indexParts[5] ?? latestBbgn.bbgnNumber).trim(),
          bbgnDate: (indexParts[6] ?? latestBbgn.bbgnDate).trim(),
          hideUnitPrice: indexParts[7] === '1',
          itemCount: Number.parseInt(indexParts[8] ?? '', 10) || latestBbgn.items.length,
          totalAmount: Number.parseFloat(indexParts[9] ?? '') || 0,
          updatedAt: (indexParts[10] ?? nowIso).trim(),
          count:
            Number.parseInt(indexParts[11] ?? '', 10) || Math.max(1, decoded.bbgnDrafts.length),
          completed: decoded.bbgnCompleted ?? (indexParts[12] === '0' ? false : true),
        }
      : undefined;

  const existingHdnPrimaryRowId = (
    indexParts[18] ||
    decoded.hdnPointer?.primaryRowId ||
    ''
  ).trim();
  const compactIndex = buildCompactStoreIndex({
    quoteNumber: (indexParts[0] ?? '').trim(),
    quoteDate: (indexParts[1] ?? '').trim(),
    customerTaxCode: (indexParts[2] ?? '').trim(),
    customerName: (indexParts[3] ?? '').trim(),
    totalAmount: Number.parseFloat(indexParts[4] ?? '') || 0,
    ...(bbgnMeta ? { bbgn: bbgnMeta } : {}),
    hdn: {
      serial: (
        indexParts[14] ||
        latestHdn?.serial ||
        decoded.hdnPointer?.serial ||
        '1C26TYY'
      ).trim(),
      invoiceNumber: (
        indexParts[15] ||
        latestHdn?.invoiceNumber ||
        decoded.hdnPointer?.invoiceNumber ||
        ''
      ).trim(),
      invoiceDate: (
        indexParts[16] ||
        latestHdn?.invoiceDate ||
        decoded.hdnPointer?.invoiceDate ||
        ''
      ).trim(),
      updatedAt: nowIso,
      ...(existingHdnPrimaryRowId ? { primaryRowId: existingHdnPrimaryRowId } : {}),
      count: hdnCount,
      totalAmount: hdnTotalAmount,
      completed,
    },
  });

  const chunks = encodePayloadChunks(payload);
  const baseRowValues = [cleanId, matchedRowValues[1] ?? nowIso, compactIndex, ...chunks];
  const rowValues =
    matchedRowValues.length > baseRowValues.length
      ? [
          ...baseRowValues,
          ...Array<string>(matchedRowValues.length - baseRowValues.length).fill(''),
        ]
      : baseRowValues;
  const writeLastCol = colIndexToLetter(rowValues.length - 1);
  if ((storeTab.columnCount ?? 0) < baseRowValues.length) {
    await resizeSheetGrid(
      metadata.spreadsheetId,
      storeTab.sheetId,
      Math.max(storeTab.rowCount ?? matchedRowNumber, matchedRowNumber),
      baseRowValues.length,
      accessToken
    );
  }
  await sheetsFetch(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(storeTab.title, `A${matchedRowNumber}:${writeLastCol}${matchedRowNumber}`)
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [rowValues] }),
    }
  );
  return {
    rowNumber: matchedRowNumber,
    hdnCompleted: completed,
    hdnCount,
    hdnTotalAmount,
    hdnDrafts,
  };
}

/**
 * Writes a tiny pointer (`__hdnPointer` + compact index [13..18]) on secondary Báo giá rows
 * when multiple Báo giá are combined into 1 HĐN stored on a single primary row.
 */
export async function upsertHdnPointerToQuoteStoreSheet(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  targetQuoteId: string;
  targetRowNumber?: number;
  pointer: HdnPointerMeta;
  updatedAt: string;
  storeSheetTitle?: string;
}): Promise<{ rowNumber: number; updated: boolean }> {
  const {
    spreadsheetUrlOrId,
    accessToken,
    targetQuoteId,
    targetRowNumber,
    pointer,
    updatedAt,
    storeSheetTitle,
  } = params;
  const cleanId = targetQuoteId.startsWith('lookup-')
    ? targetQuoteId.slice('lookup-'.length)
    : targetQuoteId;
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const effectiveStoreTitle = (storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;
  const normTarget = effectiveStoreTitle.normalize('NFC').toLocaleLowerCase('vi');
  const storeTab = metadata.allTabs.find(
    (t) => t.title.trim().normalize('NFC').toLocaleLowerCase('vi') === normTarget
  );
  if (!storeTab) {
    return { rowNumber: -1, updated: false };
  }

  interface RawValues {
    values?: string[][];
  }
  const readLastCol = colIndexToLetter(Math.max(3, (storeTab.columnCount ?? 6) - 1));
  let matchedRowNumber: number | null = null;
  let matchedRowValues: string[] | null = null;

  if (targetRowNumber && targetRowNumber >= 2) {
    const rowRange = formatSheetRange(
      storeTab.title,
      `A${targetRowNumber}:${readLastCol}${targetRowNumber}`
    );
    const rowRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(rowRange)}`,
      accessToken
    );
    const row = rowRes.values?.[0];
    if (row && (row[0] ?? '').trim() === cleanId) {
      matchedRowNumber = targetRowNumber;
      matchedRowValues = row;
    }
  }

  if (matchedRowNumber === null) {
    const idRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(storeTab.title, 'A:A')
      )}`,
      accessToken
    );
    const idRows = idRes.values ?? [];
    for (let i = 1; i < idRows.length; i++) {
      if ((idRows[i]?.[0] ?? '').trim() === cleanId) {
        matchedRowNumber = i + 1;
        break;
      }
    }
    if (matchedRowNumber !== null) {
      const rowRange = formatSheetRange(
        storeTab.title,
        `A${matchedRowNumber}:${readLastCol}${matchedRowNumber}`
      );
      const rowRes = await sheetsFetch<RawValues>(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(rowRange)}`,
        accessToken
      );
      matchedRowValues = rowRes.values?.[0] ?? null;
    }
  }

  if (matchedRowNumber === null || !matchedRowValues) {
    return { rowNumber: -1, updated: false };
  }

  const indexParts = (matchedRowValues[2] ?? '').split('|');
  const decoded = decodeStoreRowChunks(matchedRowValues.slice(3));
  const latestBbgn = decoded.bbgnDrafts[decoded.bbgnDrafts.length - 1] ?? decoded.bbgnDraft;
  const existingHdns =
    decoded.hdnDrafts.length > 0
      ? decoded.hdnDrafts.map((h) => dedupeHdnDraftForStorage(h))
      : decoded.hdnDraft
        ? [dedupeHdnDraftForStorage(decoded.hdnDraft)]
        : [];
  const latestExistingHdn = existingHdns[existingHdns.length - 1] ?? null;

  const mergedPayload = decoded.isStandaloneBbgn && latestBbgn
    ? {
        items: latestBbgn.items,
        __bbgn: latestBbgn,
        __bbgns: decoded.bbgnDrafts.length > 0 ? decoded.bbgnDrafts : [latestBbgn],
        ...(decoded.bbgnCompleted !== null ? { __bbgnCompleted: decoded.bbgnCompleted } : {}),
        __standaloneBbgn: true,
        ...(latestExistingHdn ? { __hdn: latestExistingHdn } : {}),
        ...(existingHdns.length > 0 ? { __hdns: existingHdns } : {}),
        ...(decoded.hdnCompleted !== null ? { __hdnCompleted: decoded.hdnCompleted } : {}),
        __hdnPointer: pointer,
      }
    : decoded.quoteDraft
      ? {
          ...decoded.quoteDraft,
          ...(latestBbgn
            ? {
                __bbgn: latestBbgn,
                __bbgns: decoded.bbgnDrafts.length > 0 ? decoded.bbgnDrafts : [latestBbgn],
                __bbgnCompleted: decoded.bbgnCompleted ?? true,
              }
            : {}),
          ...(latestExistingHdn ? { __hdn: latestExistingHdn } : {}),
          ...(existingHdns.length > 0 ? { __hdns: existingHdns } : {}),
          ...(decoded.hdnCompleted !== null ? { __hdnCompleted: decoded.hdnCompleted } : {}),
          __hdnPointer: pointer,
        }
      : {
          items: [],
          ...(latestExistingHdn ? { __hdn: latestExistingHdn } : {}),
          ...(existingHdns.length > 0 ? { __hdns: existingHdns } : {}),
          ...(decoded.hdnCompleted !== null ? { __hdnCompleted: decoded.hdnCompleted } : {}),
          __hdnPointer: pointer,
        };

  const hasBbgnMeta =
    Boolean((indexParts[5] ?? '').trim()) ||
    Boolean((indexParts[6] ?? '').trim()) ||
    Boolean((indexParts[10] ?? '').trim()) ||
    Boolean((indexParts[11] ?? '').trim()) ||
    Boolean(latestBbgn);
  const bbgnMeta =
    hasBbgnMeta && latestBbgn
      ? {
          bbgnNumber: (indexParts[5] ?? latestBbgn.bbgnNumber).trim(),
          bbgnDate: (indexParts[6] ?? latestBbgn.bbgnDate).trim(),
          hideUnitPrice: indexParts[7] === '1',
          itemCount: Number.parseInt(indexParts[8] ?? '', 10) || latestBbgn.items.length,
          totalAmount: Number.parseFloat(indexParts[9] ?? '') || 0,
          updatedAt: (indexParts[10] ?? updatedAt).trim(),
          count:
            Number.parseInt(indexParts[11] ?? '', 10) || Math.max(1, decoded.bbgnDrafts.length),
          completed: decoded.bbgnCompleted ?? (indexParts[12] === '0' ? false : true),
        }
      : undefined;

  const existingTotal =
    existingHdns.length > 0
      ? decoded.hdnDrafts.reduce((sum, h) => sum + computeHdnDraftGrandTotal(h), 0)
      : Number.parseFloat((indexParts[20] ?? '').trim());
  const existingCount = Math.max(1, existingHdns.length);
  const compactIndex = buildCompactStoreIndex({
    quoteNumber: (indexParts[0] ?? '').trim(),
    quoteDate: (indexParts[1] ?? '').trim(),
    customerTaxCode: (indexParts[2] ?? '').trim(),
    customerName: (indexParts[3] ?? '').trim(),
    totalAmount: Number.parseFloat(indexParts[4] ?? '') || 0,
    ...(bbgnMeta ? { bbgn: bbgnMeta } : {}),
    hdn: {
      serial: pointer.serial || '1C26TYY',
      invoiceNumber: pointer.invoiceNumber || '',
      invoiceDate: pointer.invoiceDate || '',
      updatedAt: pointer.updatedAt || updatedAt,
      primaryRowId: pointer.primaryRowId,
      ...(existingHdns.length > 0 ? { count: existingCount } : {}),
      ...(Number.isFinite(existingTotal) ? { totalAmount: existingTotal } : {}),
      ...(decoded.hdnCompleted !== null ? { completed: decoded.hdnCompleted } : {}),
    },
  });

  const chunks = encodePayloadChunks(mergedPayload);
  const baseRowValues = [cleanId, updatedAt, compactIndex, ...chunks];
  const rowValues =
    matchedRowValues.length > baseRowValues.length
      ? [
          ...baseRowValues,
          ...Array<string>(matchedRowValues.length - baseRowValues.length).fill(''),
        ]
      : baseRowValues;
  const writeLastCol = colIndexToLetter(rowValues.length - 1);
  if ((storeTab.columnCount ?? 0) < baseRowValues.length) {
    await resizeSheetGrid(
      metadata.spreadsheetId,
      storeTab.sheetId,
      Math.max(storeTab.rowCount ?? matchedRowNumber, matchedRowNumber),
      baseRowValues.length,
      accessToken
    );
  }
  await sheetsFetch(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(storeTab.title, `A${matchedRowNumber}:${writeLastCol}${matchedRowNumber}`)
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [rowValues] }),
    }
  );
  return { rowNumber: matchedRowNumber, updated: true };
}

/**
 * Removes a single HĐN (when `targetHdnKey` matches and others remain) or clears
 * all `__hdn` / `__hdns` / `__hdnPointer` fields from a Báo giá row inside `_TitanQuoteStore`
 * while keeping the Báo giá and any BBGN batches intact.
 */
export async function clearHdnFromQuoteStoreSheet(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  targetQuoteId: string;
  targetRowNumber?: number;
  targetHdnKey?: string;
  targetHdnIndex?: number;
  quoteTotalAmount?: number;
  storeSheetTitle?: string;
}): Promise<{
  updated: boolean;
  remainingHdns: HdnDraft[];
  hdnTotalAmount: number;
  hdnCompleted: boolean | null;
}> {
  const {
    spreadsheetUrlOrId,
    accessToken,
    targetQuoteId,
    targetRowNumber,
    targetHdnKey,
    targetHdnIndex,
    quoteTotalAmount,
    storeSheetTitle,
  } = params;
  const cleanId = targetQuoteId.startsWith('lookup-')
    ? targetQuoteId.slice('lookup-'.length)
    : targetQuoteId;
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const effectiveStoreTitle = (storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;
  const normTarget = effectiveStoreTitle.normalize('NFC').toLocaleLowerCase('vi');
  const storeTab = metadata.allTabs.find(
    (t) => t.title.trim().normalize('NFC').toLocaleLowerCase('vi') === normTarget
  );
  if (!storeTab) {
    return { updated: false, remainingHdns: [], hdnTotalAmount: 0, hdnCompleted: null };
  }

  interface RawValues {
    values?: string[][];
  }
  const readLastCol = colIndexToLetter(Math.max(3, (storeTab.columnCount ?? 6) - 1));
  let matchedRowNumber: number | null = null;
  let matchedRowValues: string[] | null = null;

  if (targetRowNumber && targetRowNumber >= 2) {
    const rowRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(storeTab.title, `A${targetRowNumber}:${readLastCol}${targetRowNumber}`)
      )}`,
      accessToken
    );
    const row = rowRes.values?.[0];
    if (row && (row[0] ?? '').trim() === cleanId) {
      matchedRowNumber = targetRowNumber;
      matchedRowValues = row;
    }
  }
  if (matchedRowNumber === null) {
    const idRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(storeTab.title, 'A:A')
      )}`,
      accessToken
    );
    const idRows = idRes.values ?? [];
    for (let i = 1; i < idRows.length; i++) {
      if ((idRows[i]?.[0] ?? '').trim() === cleanId) {
        matchedRowNumber = i + 1;
        break;
      }
    }
    if (matchedRowNumber !== null) {
      const rowRes = await sheetsFetch<RawValues>(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
          formatSheetRange(storeTab.title, `A${matchedRowNumber}:${readLastCol}${matchedRowNumber}`)
        )}`,
        accessToken
      );
      matchedRowValues = rowRes.values?.[0] ?? null;
    }
  }
  if (matchedRowNumber === null || !matchedRowValues) {
    return { updated: false, remainingHdns: [], hdnTotalAmount: 0, hdnCompleted: null };
  }

  const indexParts = (matchedRowValues[2] ?? '').split('|');
  const decoded = decodeStoreRowChunks(matchedRowValues.slice(3));
  if (
    !decoded.hdnDraft &&
    decoded.hdnDrafts.length === 0 &&
    !decoded.hdnPointer &&
    indexParts[13] !== '1'
  ) {
    return { updated: false, remainingHdns: [], hdnTotalAmount: 0, hdnCompleted: null };
  }

  const existingHdns =
    decoded.hdnDrafts.length > 0
      ? decoded.hdnDrafts
      : decoded.hdnDraft
        ? [decoded.hdnDraft]
        : [];
  const normTargetKey = (targetHdnKey ?? '').trim();
  const remainingHdns =
    existingHdns.length > 1
      ? normTargetKey
        ? existingHdns.filter((h) => getHdnIdentityKey(h) !== normTargetKey)
        : targetHdnIndex !== undefined && targetHdnIndex >= 0 && targetHdnIndex < existingHdns.length
          ? existingHdns.filter((_, idx) => idx !== targetHdnIndex)
          : existingHdns.slice(0, -1)
      : normTargetKey
        ? existingHdns.filter((h) => getHdnIdentityKey(h) !== normTargetKey)
        : [];
  const finalRemaining =
    normTargetKey && remainingHdns.length === existingHdns.length && existingHdns.length > 1
      ? targetHdnIndex !== undefined && targetHdnIndex >= 0 && targetHdnIndex < existingHdns.length
        ? existingHdns.filter((_, idx) => idx !== targetHdnIndex)
        : existingHdns.slice(0, -1)
      : remainingHdns;
  const remainingForStorage = finalRemaining.map((h) => dedupeHdnDraftForStorage(h));
  const latestRemaining = remainingForStorage[remainingForStorage.length - 1] ?? null;
  const nextTotalAmount = finalRemaining.reduce(
    (sum, h) => sum + computeHdnDraftGrandTotal(h),
    0
  );
  const indexQuoteTotal = Number.parseFloat(indexParts[4] ?? '') || 0;
  const effectiveQuoteTotal =
    quoteTotalAmount !== undefined && quoteTotalAmount > 0 ? quoteTotalAmount : indexQuoteTotal;
  const nextCompleted =
    finalRemaining.length > 0
      ? effectiveQuoteTotal > 0
        ? isHdnAmountFullyMatched(effectiveQuoteTotal, nextTotalAmount)
        : false
      : null;

  const latestBbgn = decoded.bbgnDrafts[decoded.bbgnDrafts.length - 1] ?? decoded.bbgnDraft;
  const nowIso = new Date().toISOString();
  const hdnPayloadFields: Record<string, unknown> = latestRemaining
    ? {
        __hdn: latestRemaining,
        __hdns: remainingForStorage,
        __hdnCompleted: nextCompleted ?? false,
      }
    : {};
  const mergedPayload = decoded.isStandaloneBbgn && latestBbgn
    ? {
        items: latestBbgn.items,
        __bbgn: latestBbgn,
        __bbgns: decoded.bbgnDrafts.length > 0 ? decoded.bbgnDrafts : [latestBbgn],
        ...(decoded.bbgnCompleted !== null ? { __bbgnCompleted: decoded.bbgnCompleted } : {}),
        __standaloneBbgn: true,
        ...hdnPayloadFields,
      }
    : decoded.quoteDraft
      ? {
          ...decoded.quoteDraft,
          ...(latestBbgn
            ? {
                __bbgn: latestBbgn,
                __bbgns: decoded.bbgnDrafts.length > 0 ? decoded.bbgnDrafts : [latestBbgn],
                __bbgnCompleted: decoded.bbgnCompleted ?? true,
              }
            : {}),
          ...hdnPayloadFields,
        }
      : {
          items: [],
          ...hdnPayloadFields,
        };

  const hasBbgnMeta =
    Boolean((indexParts[5] ?? '').trim()) ||
    Boolean((indexParts[6] ?? '').trim()) ||
    Boolean(latestBbgn);
  const bbgnMeta =
    hasBbgnMeta && latestBbgn
      ? {
          bbgnNumber: (indexParts[5] ?? latestBbgn.bbgnNumber).trim(),
          bbgnDate: (indexParts[6] ?? latestBbgn.bbgnDate).trim(),
          hideUnitPrice: indexParts[7] === '1',
          itemCount: Number.parseInt(indexParts[8] ?? '', 10) || latestBbgn.items.length,
          totalAmount: Number.parseFloat(indexParts[9] ?? '') || 0,
          updatedAt: (indexParts[10] ?? nowIso).trim(),
          count:
            Number.parseInt(indexParts[11] ?? '', 10) || Math.max(1, decoded.bbgnDrafts.length),
          completed: decoded.bbgnCompleted ?? (indexParts[12] === '0' ? false : true),
        }
      : undefined;

  const compactIndex = buildCompactStoreIndex({
    quoteNumber: (indexParts[0] ?? '').trim(),
    quoteDate: (indexParts[1] ?? '').trim(),
    customerTaxCode: (indexParts[2] ?? '').trim(),
    customerName: (indexParts[3] ?? '').trim(),
    totalAmount: indexQuoteTotal,
    ...(bbgnMeta ? { bbgn: bbgnMeta } : {}),
    ...(latestRemaining
      ? {
          hdn: {
            serial: latestRemaining.serial || '1C26TYY',
            invoiceNumber: latestRemaining.invoiceNumber || '',
            invoiceDate: latestRemaining.invoiceDate || '',
            updatedAt: nowIso,
            count: finalRemaining.length,
            totalAmount: nextTotalAmount,
            completed: nextCompleted ?? false,
          },
        }
      : {}),
  });

  const chunks = encodePayloadChunks(mergedPayload);
  const baseRowValues = [cleanId, matchedRowValues[1] ?? nowIso, compactIndex, ...chunks];
  const rowValues =
    matchedRowValues.length > baseRowValues.length
      ? [
          ...baseRowValues,
          ...Array<string>(matchedRowValues.length - baseRowValues.length).fill(''),
        ]
      : baseRowValues;
  const writeLastCol = colIndexToLetter(rowValues.length - 1);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(storeTab.title, `A${matchedRowNumber}:${writeLastCol}${matchedRowNumber}`)
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [rowValues] }),
    }
  );
  return {
    updated: true,
    remainingHdns: finalRemaining,
    hdnTotalAmount: nextTotalAmount,
    hdnCompleted: nextCompleted,
  };
}

/**
 * Stores a standalone HĐN (not linked to any Báo giá) directly inside `_TitanQuoteStore`
 * as an `hdn|...` row — no separate sheet tab required!
 */
export async function upsertStandaloneHdnToQuoteStoreSheet(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  record: ArchivedHdn;
  expectedUpdatedAt?: string;
  allowOverwriteNewer?: boolean;
  storeSheetTitle?: string;
}): Promise<{ rowNumber: number; mode: 'created' | 'updated' }> {
  const {
    spreadsheetUrlOrId,
    accessToken,
    record,
    expectedUpdatedAt,
    allowOverwriteNewer,
    storeSheetTitle,
  } = params;
  if (!record.draft) {
    throw new Error('Thiếu dữ liệu chi tiết hóa đơn nháp để lưu.');
  }
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const hdnForStorage = dedupeHdnDraftForStorage(record.draft);
  const payload = {
    items: hdnForStorage.items,
    __hdn: hdnForStorage,
    __standaloneHdn: true,
  };
  const chunks = encodePayloadChunks(payload);
  const neededCols = 3 + chunks.length;
  const effectiveStoreTitle = (storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;
  const tab = await ensureSheetTabExists(
    metadata.spreadsheetId,
    accessToken,
    effectiveStoreTitle,
    [...metadata.allTabs],
    2,
    Math.max(4, neededCols)
  );
  if (tab.created) {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(tab.title, 'A1:D1')
      )}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [HISTORY_STORE_HEADERS] }),
      }
    );
  }

  interface RawValues {
    values?: string[][];
  }
  let matchedRow: number | null = null;
  let existingCellCount = 0;
  if (!tab.created) {
    const idRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(tab.title, 'A:A')
      )}`,
      accessToken
    );
    const idRows = idRes.values ?? [];
    for (let i = 1; i < idRows.length; i++) {
      if ((idRows[i]?.[0] ?? '').trim() === record.id) {
        matchedRow = i + 1;
        break;
      }
    }
    if (matchedRow !== null) {
      const readLastCol = colIndexToLetter(Math.max(3, (tab.columnCount ?? 6) - 1));
      const rowRes = await sheetsFetch<RawValues>(
        `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
          formatSheetRange(tab.title, `A${matchedRow}:${readLastCol}${matchedRow}`)
        )}`,
        accessToken
      );
      const existingRow = rowRes.values?.[0] ?? [];
      existingCellCount = existingRow.length;
      const remoteUpdatedAt = (existingRow[1] ?? '').trim();
      const isNewerOnSheet = Boolean(
        expectedUpdatedAt &&
          remoteUpdatedAt &&
          remoteUpdatedAt !== expectedUpdatedAt &&
          remoteUpdatedAt > expectedUpdatedAt
      );
      if (isNewerOnSheet && !allowOverwriteNewer) {
        throw new SheetConflictError(
          `Hóa đơn nháp này vừa được cập nhật mới hơn trên Google Sheet (${remoteUpdatedAt}) từ một tab hoặc thiết bị khác.`,
          remoteUpdatedAt
        );
      }
    }
  }

  const compactIndex = buildCompactStoreIndex({
    quoteNumber: record.invoiceNumber || record.serial || 'HDN',
    quoteDate: record.invoiceDate || '',
    customerTaxCode: record.customerTaxCode || '',
    customerName: record.customerName || '',
    totalAmount: record.totalAmount || 0,
    hdn: {
      serial: record.serial || '1C26TYY',
      invoiceNumber: record.invoiceNumber || '',
      invoiceDate: record.invoiceDate || '',
      updatedAt: record.updatedAt,
    },
  });

  const baseRowValues = [record.id, record.updatedAt, compactIndex, ...chunks];
  if (matchedRow !== null) {
    const rowValues =
      existingCellCount > baseRowValues.length
        ? [
            ...baseRowValues,
            ...Array<string>(existingCellCount - baseRowValues.length).fill(''),
          ]
        : baseRowValues;
    if ((tab.columnCount ?? 0) < baseRowValues.length) {
      await resizeSheetGrid(
        metadata.spreadsheetId,
        tab.sheetId,
        Math.max(tab.rowCount ?? matchedRow, matchedRow),
        baseRowValues.length,
        accessToken
      );
    }
    const writeLastCol = colIndexToLetter(rowValues.length - 1);
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(tab.title, `A${matchedRow}:${writeLastCol}${matchedRow}`)
      )}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [rowValues] }),
      }
    );
    return { rowNumber: matchedRow, mode: 'updated' };
  }

  if ((tab.columnCount ?? 0) < baseRowValues.length) {
    await resizeSheetGrid(
      metadata.spreadsheetId,
      tab.sheetId,
      Math.max(tab.rowCount ?? 2, 2),
      baseRowValues.length,
      accessToken
    );
  }
  const appendRes = await sheetsFetch<{ updates?: { updatedRange?: string } }>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(tab.title, 'A:D')
    )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ values: [baseRowValues] }),
    }
  );
  const match = /!A(\d+)/.exec(appendRes.updates?.updatedRange ?? '');
  return { rowNumber: match?.[1] ? Number(match[1]) : 2, mode: 'created' };
}

export async function deleteStandaloneHdnFromQuoteStoreSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  targetId: string,
  storeSheetTitle?: string
): Promise<{ deleted: boolean }> {
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const effectiveStoreTitle = (storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;
  const normTarget = effectiveStoreTitle.normalize('NFC').toLocaleLowerCase('vi');
  const tab = metadata.allTabs.find(
    (t) => t.title.trim().normalize('NFC').toLocaleLowerCase('vi') === normTarget
  );
  if (!tab) return { deleted: false };

  interface RawValues {
    values?: string[][];
  }
  const idRes = await sheetsFetch<RawValues>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(tab.title, 'A:A')
    )}`,
    accessToken
  );
  const rows = idRes.values ?? [];
  let matchedRow: number | null = null;
  for (let i = 1; i < rows.length; i++) {
    if ((rows[i]?.[0] ?? '').trim() === targetId) {
      matchedRow = i + 1;
      break;
    }
  }
  if (matchedRow === null) return { deleted: false };

  await sheetsFetch(`${SHEETS_API_BASE}/${metadata.spreadsheetId}:batchUpdate`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: tab.sheetId,
              dimension: 'ROWS',
              startIndex: matchedRow - 1,
              endIndex: matchedRow,
            },
          },
        },
      ],
    }),
  });
  return { deleted: true };
}

/**
 * Fetches ALL full quotation drafts (skipping standalone BBGN/HĐN rows) from a
 * single `_DSĐơnHàng` / `_TitanQuoteStore` tab in one fast read call.
 */
export async function fetchAllQuoteDraftsFromStoreSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  storeSheetTitle?: string
): Promise<Array<{ id: string; updatedAt: string; draft: QuotationDraft }>> {
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const targetTitle = (storeSheetTitle || '').trim() || HISTORY_STORE_SHEET_TITLE;
  const normTarget = targetTitle.normalize('NFC').toLocaleLowerCase('vi');
  const tab = metadata.allTabs.find(
    (t) => t.title.trim().normalize('NFC').toLocaleLowerCase('vi') === normTarget
  );
  if (!tab) return [];

  const maxCol = colIndexToLetter(Math.max(3, (tab.columnCount ?? 10) - 1));
  const res = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(tab.title, `A1:${maxCol}${Math.max(1, tab.rowCount ?? 100)}`)
    )}`,
    accessToken
  );
  const rows = res.values ?? [];
  const out: Array<{ id: string; updatedAt: string; draft: QuotationDraft }> = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;
    const id = (row[0] ?? '').trim();
    if (!id || id.startsWith('bbgn|') || id.startsWith('hdn|')) continue;
    const updatedAt = (row[1] ?? '').trim();
    const payloadCells = row.slice(3);
    if (payloadCells.length === 0) continue;
    const decoded = decodeStoreRowChunks(payloadCells);
    if (decoded.isStandaloneBbgn || decoded.isStandaloneHdn || !decoded.quoteDraft) continue;
    out.push({ id, updatedAt, draft: decoded.quoteDraft });
  }
  return out;
}

/**
 * Rebuilds a single compact `_DSHạngMục` tab from a list of quotations (1 row per quote,
 * chunking automatically if a single quote exceeds 40,000 characters).
 */
export async function syncAllQuotesToCompactItemsSheet(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  targetTabTitle: string;
  quotes: Array<{
    quoteKey: string;
    updatedAt?: string;
    rows: Array<Omit<QuotationHistoryRecord, 'id' | 'rowNumber'>>;
  }>;
}): Promise<{
  metadata: SheetMetadata;
  quoteCount: number;
  itemCount: number;
  rowCount: number;
  payloadBytes: number;
}> {
  const metadata = await getSpreadsheetMetadata(
    params.spreadsheetUrlOrId,
    params.accessToken,
    params.targetTabTitle,
    { skipCache: true }
  );
  const allTabs = [...metadata.allTabs];
  const targetTitle = params.targetTabTitle.trim();
  const tab = await ensureSheetTabExists(
    metadata.spreadsheetId,
    params.accessToken,
    targetTitle,
    allTabs,
    Math.max(2, params.quotes.length + 1),
    3
  );

  const nowIso = new Date().toISOString();
  const allValues: Array<[string, string, string]> = [
    [COMPACT_ITEMS_HEADERS[0], COMPACT_ITEMS_HEADERS[1], COMPACT_ITEMS_HEADERS[2]],
  ];
  let quoteCount = 0;
  let itemCount = 0;
  let payloadBytes = 0;
  const seenKeys = new Set<string>();

  for (const q of params.quotes) {
    if (q.rows.length === 0) continue;
    const first = q.rows[0]!;
    const qKey =
      q.quoteKey.trim() ||
      makeQuoteIdentityKey(first.quoteDate, first.quoteNumber) ||
      `quote:${quoteCount + 1}`;
    if (seenKeys.has(qKey)) continue;
    seenKeys.add(qKey);

    const encodedRows = buildCompactRowsForQuote(qKey, q.updatedAt || nowIso, q.rows);
    if (encodedRows.length === 0) continue;
    quoteCount += 1;
    itemCount += q.rows.length;
    for (const er of encodedRows) {
      allValues.push(er);
      payloadBytes += er[2].length;
    }
  }

  if (quoteCount === 0 || allValues.length <= 1) {
    throw new Error(
      `Không có dữ liệu hạng mục hợp lệ để đồng bộ vào ${targetTitle}. Đã hủy thao tác để tránh xóa nhầm dữ liệu hiện có.`
    );
  }

  // Clear existing sheet content before writing clean compact rows
  await sheetsFetch(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(tab.title, 'A:Z')
    )}:clear`,
    params.accessToken,
    { method: 'POST', body: '{}' }
  );

  if (allValues.length > (tab.rowCount ?? 0) || (tab.columnCount ?? 0) < 3) {
    await resizeSheetGrid(
      metadata.spreadsheetId,
      tab.sheetId,
      Math.max(allValues.length, tab.rowCount ?? 2),
      Math.max(3, tab.columnCount ?? 3),
      params.accessToken
    );
  }

  const WRITE_BATCH = 500;
  for (let start = 0; start < allValues.length; start += WRITE_BATCH) {
    const chunk = allValues.slice(start, start + WRITE_BATCH);
    const startRow = start + 1;
    const endRow = start + chunk.length;
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(tab.title, `A${startRow}:C${endRow}`)
      )}?valueInputOption=RAW`,
      params.accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: chunk }),
      }
    );
  }

  invalidateSpreadsheetMetadataCache(params.spreadsheetUrlOrId);
  const refreshedMeta = await getSpreadsheetMetadata(
    params.spreadsheetUrlOrId,
    params.accessToken,
    tab.title,
    { skipCache: true }
  );
  return {
    metadata: refreshedMeta,
    quoteCount,
    itemCount,
    rowCount: allValues.length - 1,
    payloadBytes,
  };
}

export const ACTIVE_LOCKS_SHEET_TITLE = '_ActiveLocks';
export const ACTIVE_LOCKS_HEADERS = [
  'lock_key',
  'tab_kind',
  'doc_label',
  'user_email',
  'device_id',
  'device_label',
  'updated_at',
  'expires_at',
] as const;

export const ACTIVE_LOCK_TTL_MS = 90_000;

export interface ActiveDocLock {
  lockKey: string;
  tabKind: 'quotation' | 'bbgn' | 'hdn';
  docLabel: string;
  userEmail: string;
  deviceId: string;
  deviceLabel: string;
  updatedAt: string;
  expiresAt: string;
}

function parseActiveLockRow(row: string[]): ActiveDocLock | null {
  const lockKey = (row[0] ?? '').trim();
  const deviceId = (row[4] ?? '').trim();
  const expiresAt = (row[7] ?? '').trim();
  if (!lockKey || !deviceId || !expiresAt) return null;
  const rawKind = (row[1] ?? '').trim();
  const tabKind: ActiveDocLock['tabKind'] =
    rawKind === 'bbgn' ? 'bbgn' : rawKind === 'hdn' ? 'hdn' : 'quotation';
  return {
    lockKey,
    tabKind,
    docLabel: (row[2] ?? '').trim(),
    userEmail: (row[3] ?? '').trim(),
    deviceId,
    deviceLabel: (row[5] ?? '').trim(),
    updatedAt: (row[6] ?? '').trim(),
    expiresAt,
  };
}

function lockKeysIntersect(a: string, b: string): boolean {
  const aTokens = a
    .split(';;')
    .map((s) => s.trim())
    .filter(Boolean);
  if (aTokens.length === 0) return false;
  const bSet = new Set(
    b
      .split(';;')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  return aTokens.some((token) => bSet.has(token));
}

function isSheetAlreadyExistsError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /already exists|đã tồn tại/i.test(msg);
}

/**
 * Heartbeats this browser tab's lock inside `_ActiveLocks` (auto-creating the tab if needed),
 * prunes expired locks, and returns any OTHER active device/tab locks sharing any lock key.
 */
export async function syncActiveDocLock(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  deviceId: string;
  deviceLabel: string;
  userEmail: string;
  currentLock: {
    lockKey: string;
    tabKind: 'quotation' | 'bbgn' | 'hdn';
    docLabel: string;
  } | null;
}): Promise<{ conflicts: ActiveDocLock[] }> {
  const { spreadsheetUrlOrId, accessToken, deviceId, deviceLabel, userEmail, currentLock } = params;
  const normTarget = ACTIVE_LOCKS_SHEET_TITLE.toLocaleLowerCase('vi');

  let metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  let tab = metadata.allTabs.find((t) => t.title.trim().toLocaleLowerCase('vi') === normTarget);

  if (!tab) {
    if (!currentLock) return { conflicts: [] };
    try {
      tab = await ensureSheetTabExists(
        metadata.spreadsheetId,
        accessToken,
        ACTIVE_LOCKS_SHEET_TITLE,
        [...metadata.allTabs],
        20,
        ACTIVE_LOCKS_HEADERS.length
      );
      invalidateSpreadsheetMetadataCache(spreadsheetUrlOrId);
    } catch (err) {
      if (!isSheetAlreadyExistsError(err)) throw err;
      invalidateSpreadsheetMetadataCache(spreadsheetUrlOrId);
      metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken, undefined, {
        skipCache: true,
      });
      tab = metadata.allTabs.find((t) => t.title.trim().toLocaleLowerCase('vi') === normTarget);
      if (!tab) return { conflicts: [] };
    }
  }

  const readRange = formatSheetRange(tab.title, `A1:H${Math.max(20, tab.rowCount ?? 20)}`);
  const readRes = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(readRange)}`,
    accessToken
  );
  const existingRows = readRes.values ?? [];
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + ACTIVE_LOCK_TTL_MS).toISOString();

  const activeOthers: ActiveDocLock[] = [];
  let hadExpiredOrOwn = false;

  for (let i = 1; i < existingRows.length; i++) {
    const parsed = parseActiveLockRow(existingRows[i] ?? []);
    if (!parsed) continue;
    const expMs = Date.parse(parsed.expiresAt);
    if (!Number.isFinite(expMs) || expMs <= nowMs) {
      hadExpiredOrOwn = true;
      continue;
    }
    if (parsed.deviceId === deviceId) {
      hadExpiredOrOwn = true;
      continue;
    }
    activeOthers.push(parsed);
  }

  const conflicts = currentLock
    ? activeOthers.filter((l) => lockKeysIntersect(l.lockKey, currentLock.lockKey))
    : [];

  // Only write when holding a lock or cleaning up expired/previous own lock rows
  if (currentLock || hadExpiredOrOwn) {
    const nextRows: string[][] = [
      [...ACTIVE_LOCKS_HEADERS],
      ...activeOthers.map((l) => [
        l.lockKey,
        l.tabKind,
        l.docLabel,
        l.userEmail,
        l.deviceId,
        l.deviceLabel,
        l.updatedAt,
        l.expiresAt,
      ]),
    ];
    if (currentLock) {
      nextRows.push([
        currentLock.lockKey,
        currentLock.tabKind,
        currentLock.docLabel,
        userEmail,
        deviceId,
        deviceLabel,
        nowIso,
        expiresIso,
      ]);
    }
    // Pad with empty rows to erase removed trailing entries cleanly without an extra clear call
    const clearDownTo = Math.max(nextRows.length, existingRows.length);
    const paddedRows = [...nextRows];
    while (paddedRows.length < clearDownTo) {
      paddedRows.push(['', '', '', '', '', '', '', '']);
    }
    if (paddedRows.length > (tab.rowCount ?? 0) || (tab.columnCount ?? 0) < ACTIVE_LOCKS_HEADERS.length) {
      await resizeSheetGrid(
        metadata.spreadsheetId,
        tab.sheetId,
        Math.max(paddedRows.length, 20),
        Math.max(ACTIVE_LOCKS_HEADERS.length, tab.columnCount ?? ACTIVE_LOCKS_HEADERS.length),
        accessToken
      );
    }
    const writeRange = formatSheetRange(tab.title, `A1:H${paddedRows.length}`);
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        writeRange
      )}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: paddedRows }),
      }
    );
  }

  return { conflicts };
}

/**
 * Best-effort release of this browser tab's lock inside `_ActiveLocks`.
 */
export async function releaseActiveDocLock(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  deviceId: string;
}): Promise<void> {
  try {
    await syncActiveDocLock({
      spreadsheetUrlOrId: params.spreadsheetUrlOrId,
      accessToken: params.accessToken,
      deviceId: params.deviceId,
      deviceLabel: '',
      userEmail: '',
      currentLock: null,
    });
  } catch {
    // Non-fatal: lock expires automatically after ACTIVE_LOCK_TTL_MS
  }
}

export const SYNC_VERSIONS_SHEET_TITLE = '_SyncVersions';
export const SYNC_VERSIONS_HEADERS = [
  'orders_version',
  'customers_version',
  'config_version',
  'updated_by',
  'updated_at',
] as const;

export type SyncVersionSection = 'orders' | 'customers' | 'config';

export interface SyncVersions {
  ordersVersion: string;
  customersVersion: string;
  configVersion: string;
  updatedBy: string;
  updatedAt: string;
}

function parseSyncVersionsRow(row: string[]): SyncVersions {
  return {
    ordersVersion: (row[0] ?? '').trim(),
    customersVersion: (row[1] ?? '').trim(),
    configVersion: (row[2] ?? '').trim(),
    updatedBy: (row[3] ?? '').trim(),
    updatedAt: (row[4] ?? '').trim(),
  };
}

/**
 * Lightweight single-row read of `_SyncVersions!A1:E2` to detect changes made on other machines.
 */
export async function readSyncVersionsFromSheet(
  spreadsheetUrlOrId: string,
  accessToken: string
): Promise<SyncVersions | null> {
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const normTarget = SYNC_VERSIONS_SHEET_TITLE.toLocaleLowerCase('vi');
  const tab = metadata.allTabs.find((t) => t.title.trim().toLocaleLowerCase('vi') === normTarget);
  if (!tab) return null;

  const range = formatSheetRange(tab.title, 'A1:E2');
  const res = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(range)}`,
    accessToken
  );
  const row = res.values?.[1];
  if (!row) {
    return {
      ordersVersion: '',
      customersVersion: '',
      configVersion: '',
      updatedBy: '',
      updatedAt: '',
    };
  }
  return parseSyncVersionsRow(row);
}

/**
 * Bumps one section token inside `_SyncVersions!A1:E2` (auto-creating the tab if missing).
 */
export async function bumpSyncVersionInSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  section: SyncVersionSection,
  updatedBy: string
): Promise<SyncVersions> {
  const normTarget = SYNC_VERSIONS_SHEET_TITLE.toLocaleLowerCase('vi');
  let metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  let tab = metadata.allTabs.find((t) => t.title.trim().toLocaleLowerCase('vi') === normTarget);

  if (!tab) {
    try {
      tab = await ensureSheetTabExists(
        metadata.spreadsheetId,
        accessToken,
        SYNC_VERSIONS_SHEET_TITLE,
        [...metadata.allTabs],
        10,
        SYNC_VERSIONS_HEADERS.length
      );
      invalidateSpreadsheetMetadataCache(spreadsheetUrlOrId);
    } catch (err) {
      if (!isSheetAlreadyExistsError(err)) throw err;
      invalidateSpreadsheetMetadataCache(spreadsheetUrlOrId);
      metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken, undefined, {
        skipCache: true,
      });
      tab = metadata.allTabs.find((t) => t.title.trim().toLocaleLowerCase('vi') === normTarget);
      if (!tab) throw err;
    }
  }

  const range = formatSheetRange(tab.title, 'A1:E2');
  let current: SyncVersions = {
    ordersVersion: '',
    customersVersion: '',
    configVersion: '',
    updatedBy: '',
    updatedAt: '',
  };
  try {
    const readRes = await sheetsFetch<{ values?: string[][] }>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(range)}`,
      accessToken
    );
    if (readRes.values?.[1]) {
      current = parseSyncVersionsRow(readRes.values[1]);
    }
  } catch {
    // Proceed with fresh tokens if empty
  }

  const nowIso = new Date().toISOString();
  const nextToken = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const next: SyncVersions = {
    ordersVersion: section === 'orders' ? nextToken : current.ordersVersion,
    customersVersion: section === 'customers' ? nextToken : current.customersVersion,
    configVersion: section === 'config' ? nextToken : current.configVersion,
    updatedBy: updatedBy || '',
    updatedAt: nowIso,
  };

  await sheetsFetch(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      range
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        values: [
          [...SYNC_VERSIONS_HEADERS],
          [
            next.ordersVersion,
            next.customersVersion,
            next.configVersion,
            next.updatedBy,
            next.updatedAt,
          ],
        ],
      }),
    }
  );

  return next;
}

/**
 * Combined single-round-trip poller that reads `_ActiveLocks` and `_SyncVersions` via
 * `values:batchGet`, updates/prunes this tab's lock only when needed, and returns both
 * active lock conflicts and the remote sync version tokens.
 */
export async function syncLocksAndVersionsFromSheet(params: {
  spreadsheetUrlOrId: string;
  accessToken: string;
  deviceId: string;
  deviceLabel: string;
  userEmail: string;
  currentLock: {
    lockKey: string;
    tabKind: 'quotation' | 'bbgn' | 'hdn';
    docLabel: string;
  } | null;
}): Promise<{ conflicts: ActiveDocLock[]; versions: SyncVersions | null }> {
  const { spreadsheetUrlOrId, accessToken, deviceId, deviceLabel, userEmail, currentLock } = params;
  const normLocks = ACTIVE_LOCKS_SHEET_TITLE.toLocaleLowerCase('vi');
  const normVersions = SYNC_VERSIONS_SHEET_TITLE.toLocaleLowerCase('vi');

  let metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  let locksTab = metadata.allTabs.find((t) => t.title.trim().toLocaleLowerCase('vi') === normLocks);
  const versionsTab = metadata.allTabs.find(
    (t) => t.title.trim().toLocaleLowerCase('vi') === normVersions
  );

  if (!locksTab && currentLock) {
    try {
      locksTab = await ensureSheetTabExists(
        metadata.spreadsheetId,
        accessToken,
        ACTIVE_LOCKS_SHEET_TITLE,
        [...metadata.allTabs],
        20,
        ACTIVE_LOCKS_HEADERS.length
      );
      invalidateSpreadsheetMetadataCache(spreadsheetUrlOrId);
    } catch (err) {
      if (!isSheetAlreadyExistsError(err)) throw err;
      invalidateSpreadsheetMetadataCache(spreadsheetUrlOrId);
      metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken, undefined, {
        skipCache: true,
      });
      locksTab = metadata.allTabs.find((t) => t.title.trim().toLocaleLowerCase('vi') === normLocks);
    }
  }

  const ranges: string[] = [];
  let locksRangeIdx = -1;
  let versionsRangeIdx = -1;
  if (locksTab) {
    locksRangeIdx = ranges.length;
    ranges.push(formatSheetRange(locksTab.title, `A1:H${Math.max(20, locksTab.rowCount ?? 20)}`));
  }
  if (versionsTab) {
    versionsRangeIdx = ranges.length;
    ranges.push(formatSheetRange(versionsTab.title, 'A1:E2'));
  }

  if (ranges.length === 0) {
    return { conflicts: [], versions: null };
  }

  const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const batchRes = await sheetsFetch<{ valueRanges?: Array<{ values?: string[][] }> }>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values:batchGet?${query}`,
    accessToken
  );
  const valueRanges = batchRes.valueRanges ?? [];

  let versions: SyncVersions | null = null;
  if (versionsRangeIdx >= 0) {
    const row = valueRanges[versionsRangeIdx]?.values?.[1];
    versions = row
      ? parseSyncVersionsRow(row)
      : {
          ordersVersion: '',
          customersVersion: '',
          configVersion: '',
          updatedBy: '',
          updatedAt: '',
        };
  }

  if (!locksTab || locksRangeIdx < 0) {
    return { conflicts: [], versions };
  }

  const existingRows = valueRanges[locksRangeIdx]?.values ?? [];
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + ACTIVE_LOCK_TTL_MS).toISOString();

  const activeOthers: ActiveDocLock[] = [];
  let hadExpiredOrOwn = false;

  for (let i = 1; i < existingRows.length; i++) {
    const parsed = parseActiveLockRow(existingRows[i] ?? []);
    if (!parsed) continue;
    const expMs = Date.parse(parsed.expiresAt);
    if (!Number.isFinite(expMs) || expMs <= nowMs) {
      hadExpiredOrOwn = true;
      continue;
    }
    if (parsed.deviceId === deviceId) {
      hadExpiredOrOwn = true;
      continue;
    }
    activeOthers.push(parsed);
  }

  const conflicts = currentLock
    ? activeOthers.filter((l) => lockKeysIntersect(l.lockKey, currentLock.lockKey))
    : [];

  if (currentLock || hadExpiredOrOwn) {
    const nextRows: string[][] = [
      [...ACTIVE_LOCKS_HEADERS],
      ...activeOthers.map((l) => [
        l.lockKey,
        l.tabKind,
        l.docLabel,
        l.userEmail,
        l.deviceId,
        l.deviceLabel,
        l.updatedAt,
        l.expiresAt,
      ]),
    ];
    if (currentLock) {
      nextRows.push([
        currentLock.lockKey,
        currentLock.tabKind,
        currentLock.docLabel,
        userEmail,
        deviceId,
        deviceLabel,
        nowIso,
        expiresIso,
      ]);
    }
    const clearDownTo = Math.max(nextRows.length, existingRows.length);
    const paddedRows = [...nextRows];
    while (paddedRows.length < clearDownTo) {
      paddedRows.push(['', '', '', '', '', '', '', '']);
    }
    if (
      paddedRows.length > (locksTab.rowCount ?? 0) ||
      (locksTab.columnCount ?? 0) < ACTIVE_LOCKS_HEADERS.length
    ) {
      await resizeSheetGrid(
        metadata.spreadsheetId,
        locksTab.sheetId,
        Math.max(paddedRows.length, 20),
        Math.max(ACTIVE_LOCKS_HEADERS.length, locksTab.columnCount ?? ACTIVE_LOCKS_HEADERS.length),
        accessToken
      );
    }
    const writeRange = formatSheetRange(locksTab.title, `A1:H${paddedRows.length}`);
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        writeRange
      )}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: paddedRows }),
      }
    );
  }

  return { conflicts, versions };
}
