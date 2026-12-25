import defaultFirebaseConfig from '../firebase-applet-config.json';
import type {
  ArchivedQuotation,
  QuotationDefaults,
  QuotationDraft,
  QuotationHistoryRecord,
  SavedCustomer,
  SellerProfile,
} from '../types/business';
import {
  buildShapeSheetHeaders,
  formatDimensionsSummary,
  getDimensionFieldsForShape,
  normalizeDimValue,
  normalizeGradeKey,
  parseDimensionsSummary,
  type CustomCatalogSnapshot,
} from '../utils/materialCatalog';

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
  const range = formatSheetRange(metadata.sheetTitle, 'A1:G1000');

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

  const customers: SavedCustomer[] = [];
  for (let i = startIdx; i < rawRows.length; i++) {
    const row = rawRows[i];
    if (!row || row.every((cell) => !String(cell || '').trim())) continue;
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
  };
}): Promise<{ metadata: SheetMetadata; appendedRowNumber: number }> {
  const { metadata, hasHeader, customers } = await fetchCustomersFromSheet(
    params.spreadsheetUrlOrId,
    params.accessToken,
    params.preferredSheetTitle
  );

  // Format Tax Code (col C) and Phone (col F) as Plain Text so leading zeros are preserved
  await formatTaxAndPhoneColumnsAsText(metadata.spreadsheetId, metadata.sheetId, params.accessToken);

  // If sheet is completely empty, write header row first
  if (!hasHeader && customers.length === 0) {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
        formatSheetRange(metadata.sheetTitle, 'A1:G1')
      )}?valueInputOption=RAW`,
      params.accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [SHEET_HEADERS] }),
      }
    );
  }

  const rowValues = [
    params.row.dateAdded,
    params.row.addedBy,
    params.row.taxCode,
    params.row.companyName,
    params.row.address,
    params.row.phone,
    params.row.email,
  ];

  interface AppendResponse {
    updates?: {
      updatedRange?: string;
    };
  }

  const appendRes = await sheetsFetch<AppendResponse>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange(metadata.sheetTitle, 'A:G')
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

export async function updateCustomerRowInSheet(params: {
  spreadsheetId: string;
  sheetId?: number;
  sheetTitle: string;
  rowNumber: number;
  accessToken: string;
  row: {
    dateAdded: string;
    addedBy: string;
    taxCode: string;
    companyName: string;
    address: string;
    phone: string;
    email: string;
  };
}): Promise<void> {
  if (typeof params.sheetId === 'number') {
    await formatTaxAndPhoneColumnsAsText(params.spreadsheetId, params.sheetId, params.accessToken);
  }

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
}

export async function deleteCustomerRowFromSheet(params: {
  spreadsheetId: string;
  sheetId: number;
  rowNumber: number;
  accessToken: string;
}): Promise<void> {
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

  await sheetsFetch(
    `${SHEETS_API_BASE}/${created.spreadsheetId}/values/${encodeURIComponent(
      formatSheetRange('Khách hàng', 'A1:G1')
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
  const cleaned = String(raw).trim();
  if (!cleaned) return 0;
  // Support pure numeric string with decimal point or VN thousands dots
  if (/^-?\d+(\.\d{1,2})?$/.test(cleaned)) {
    return Math.round(Number.parseFloat(cleaned) || 0);
  }
  const digits = cleaned.replace(/\D/g, '');
  return digits ? Number.parseInt(digits, 10) || 0 : 0;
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
    .map((row, idx) => ({ row, idx, root: find(idx) }))
    .sort((a, b) => {
      // 1. Company group (MST / Tên CTY trùng nhau nằm sát nhau)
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

function parseQuotationRowsFromTab(
  tab: { sheetId: number; title: string },
  rawRows: string[][]
): QuotationHistoryRecord[] {
  if (rawRows.length === 0) return [];
  const headerRow = rawRows[0] ?? [];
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
  preferredSheetTitle?: string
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

  const candidateTabs = metadata.allTabs.filter((tab) => !tab.title.trim().startsWith('_'));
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
        if (rawRows.length > 0 && isQuotationHeaderRow(rawRows[0] ?? [])) {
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
          if (rawRows.length > 0 && isQuotationHeaderRow(rawRows[0] ?? [])) {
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
        }
      } else {
        // Keep any non-empty rows untouched in canonical order if header wasn't present
        for (const row of rawRows) {
          if (!row || row.every((cell) => !String(cell || '').trim())) continue;
          const padded = effectiveHeaders.map((_, i) => row[i] ?? '');
          existingDataRows.push(padded);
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

    const applyUpdateInPlace = (existingIdx: number, incoming: Array<string | number>) => {
      const target = existingDataRows[existingIdx];
      if (!target) return;
      const merged = [...target];
      while (merged.length < effectiveHeaders.length) merged.push('');
      for (let c = 0; c < canonicalHeaders.length; c++) {
        merged[c] = incoming[c] ?? '';
      }
      existingDataRows[existingIdx] = merged;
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

    // Keep original row order when only updating existing rows in place
    const finalRows =
      addedRows.length > 0
        ? sortQuotationSheetRows([...existingDataRows, ...addedRows], effectiveHeaders, dimFields)
        : existingDataRows;

    const targetRowCount = 1 + finalRows.length;
    const targetColCount = Math.max(effectiveHeaders.length, tab.columnCount);
    const writeLastCol = colIndexToLetter(effectiveHeaders.length - 1);

    // Grow sheet grid before writing if needed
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

    // Trim unused trailing rows so the sheet only contains header + real data rows
    if (targetRowCount < tab.rowCount) {
      await resizeSheetGrid(
        metadata.spreadsheetId,
        tab.sheetId,
        targetRowCount,
        targetColCount,
        params.accessToken
      );
    }

    const tabEntry = allTabs.find((t) => t.sheetId === tab.sheetId);
    if (tabEntry) {
      tabEntry.rowCount = targetRowCount;
      tabEntry.columnCount = targetColCount;
    }

    await formatQuotationTextColumns(metadata.spreadsheetId, tab.sheetId, params.accessToken);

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
    return { grades, gradeDensities, shapes, shapeDims, units };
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
const HISTORY_STORE_HEADERS = ['id', 'updated_at', 'index', 'payload_v1'];

export function buildArchivedQuoteId(draft: QuotationDraft): string {
  const num = draft.quoteNumber.trim().toUpperCase();
  const date = draft.quoteDate.trim();
  if (num) return date ? `${num}|${date}` : num;
  return `DRAFT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function encodeDraftChunks(draft: QuotationDraft): string[] {
  const json = JSON.stringify(draft);
  if (json.length <= HISTORY_STORE_CHUNK_SIZE) return [json];
  const chunks: string[] = [];
  for (let i = 0; i < json.length; i += HISTORY_STORE_CHUNK_SIZE) {
    chunks.push(json.slice(i, i + HISTORY_STORE_CHUNK_SIZE));
  }
  return chunks;
}

function decodeDraftChunks(cells: string[]): QuotationDraft | null {
  const raw = cells.join('');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (!Array.isArray(obj['items'])) return null;
    return parsed as QuotationDraft;
  } catch {
    return null;
  }
}

export async function fetchArchivedQuoteIndexFromSheet(
  spreadsheetUrlOrId: string,
  accessToken: string
): Promise<{
  metadata: SheetMetadata;
  quotes: ArchivedQuotation[];
}> {
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken, undefined, {
    skipCache: true,
  });
  const normTarget = HISTORY_STORE_SHEET_TITLE.toLocaleLowerCase('vi');
  const storeTab = metadata.allTabs.find(
    (t) => t.title.trim().toLocaleLowerCase('vi') === normTarget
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
    const totalFromIndex = Number.parseFloat(indexParts[4] ?? '');
    quotes.push({
      id,
      rowNumber: i + 2,
      sourceSheetUrl: spreadsheetUrlOrId,
      updatedAt,
      quoteNumber: (indexParts[0] ?? '').trim(),
      quoteDate: (indexParts[1] ?? '').trim(),
      customerTaxCode: (indexParts[2] ?? '').trim(),
      customerName: (indexParts[3] ?? '').trim(),
      itemCount: 0,
      totalAmount: Number.isFinite(totalFromIndex) ? totalFromIndex : 0,
    });
  }

  quotes.sort((a, b) => {
    const cmpDate = (b.quoteDate || '').localeCompare(a.quoteDate || '');
    if (cmpDate !== 0) return cmpDate;
    return (b.updatedAt || '').localeCompare(a.updatedAt || '');
  });

  return { metadata, quotes };
}

export async function fetchArchivedQuoteDraftFromSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  target: { id: string; rowNumber?: number }
): Promise<{
  draft: QuotationDraft;
  rowNumber: number;
}> {
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const normTarget = HISTORY_STORE_SHEET_TITLE.toLocaleLowerCase('vi');
  const storeTab = metadata.allTabs.find(
    (t) => t.title.trim().toLocaleLowerCase('vi') === normTarget
  );
  if (!storeTab) {
    throw new Error('Không tìm thấy tab lưu trữ đơn hàng (_TitanQuoteStore) trên Google Sheet.');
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
      const draft = decodeDraftChunks(row.slice(3));
      if (!draft) {
        throw new Error('Dữ liệu chi tiết báo giá trên Google Sheet bị lỗi hoặc trống.');
      }
      return { draft, rowNumber: target.rowNumber };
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
    throw new Error('Không tìm thấy đơn báo giá này trên Google Sheet (có thể đã bị xóa).');
  }

  const payloadRange = formatSheetRange(storeTab.title, `D${foundRow}:${maxColLetter}${foundRow}`);
  const payloadRes = await sheetsFetch<RawValues>(
    `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(payloadRange)}`,
    accessToken
  );
  const payloadRow = payloadRes.values?.[0] ?? [];
  const draft = decodeDraftChunks(payloadRow);
  if (!draft) {
    throw new Error('Dữ liệu chi tiết báo giá trên Google Sheet bị lỗi hoặc trống.');
  }
  return { draft, rowNumber: foundRow };
}

export async function upsertArchivedQuoteToSheet(
  spreadsheetUrlOrId: string,
  accessToken: string,
  quote: ArchivedQuotation
): Promise<{
  metadata: SheetMetadata;
  rowNumber: number;
  mode: 'created' | 'updated' | 'unchanged';
}> {
  if (!quote.draft) {
    throw new Error('Chưa có dữ liệu chi tiết báo giá để lưu lên Google Sheet.');
  }
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const allTabs = [...metadata.allTabs];
  const chunks = encodeDraftChunks(quote.draft);
  const neededCols = 3 + chunks.length;

  const tab = await ensureSheetTabExists(
    metadata.spreadsheetId,
    accessToken,
    HISTORY_STORE_SHEET_TITLE,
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

  const compactIndex = [
    quote.quoteNumber.replace(/\|/g, ' '),
    quote.quoteDate,
    quote.customerTaxCode.replace(/\|/g, ' '),
    quote.customerName.replace(/\|/g, ' '),
    String(Math.round(quote.totalAmount)),
  ].join('|');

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

  // Fast ID-only scan (single column A) to upsert if quote already exists
  interface RawValues {
    values?: string[][];
  }
  let existingRowNumber: number | null = null;
  let dataRowCount = 1;
  if (!tab.created) {
    const idRange = formatSheetRange(tab.title, 'A:A');
    const idRes = await sheetsFetch<RawValues>(
      `${SHEETS_API_BASE}/${metadata.spreadsheetId}/values/${encodeURIComponent(idRange)}`,
      accessToken
    );
    const idRows = idRes.values ?? [];
    dataRowCount = Math.max(1, idRows.length);
    if (idRows.length === 0) {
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
      for (let i = 1; i < idRows.length; i++) {
        if ((idRows[i]?.[0] ?? '').trim() === quote.id) {
          existingRowNumber = i + 1;
          break;
        }
      }
    }
  }

  if (existingRowNumber !== null) {
    const readLastCol = colIndexToLetter(Math.max(tab.columnCount - 1, rowValues.length - 1));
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
      const incomingPayload = [compactIndex, ...chunks];
      const maxLen = Math.max(existingPayload.length, incomingPayload.length);
      let isSame = true;
      for (let i = 0; i < maxLen; i++) {
        if ((existingPayload[i] ?? '') !== (incomingPayload[i] ?? '')) {
          isSame = false;
          break;
        }
      }
      if (isSame) {
        return {
          metadata: { ...metadata, allTabs },
          rowNumber: existingRowNumber,
          mode: 'unchanged',
        };
      }
    } catch {
      // Fallback to writing if read-back check fails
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
    return { metadata: { ...metadata, allTabs }, rowNumber: existingRowNumber, mode: 'updated' };
  }

  const nextRowNumber = dataRowCount + 1;
  if (nextRowNumber > tab.rowCount) {
    await resizeSheetGrid(
      metadata.spreadsheetId,
      tab.sheetId,
      nextRowNumber,
      Math.max(tab.columnCount, rowValues.length),
      accessToken
    );
  }

  const putRange = formatSheetRange(tab.title, `A${nextRowNumber}:${writeLastCol}${nextRowNumber}`);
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
  return { metadata: { ...metadata, allTabs }, rowNumber: nextRowNumber, mode: 'created' };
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
      'notes',
    ];
    for (const k of qKeys) {
      const val = quotationDefaultsObj[k];
      if (typeof val === 'string') {
        quotationDefaults[k] = val;
      }
    }
  }

  const hasAnyData = Boolean(
    seller || catalog || dailySeq || sheetLinks || pdfPrefs || quotationDefaults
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
    },
  };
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
  }
): Promise<{ metadata: SheetMetadata; updatedAt: string }> {
  const metadata = await getSpreadsheetMetadata(spreadsheetUrlOrId, accessToken);
  const allTabs = [...metadata.allTabs];
  const updatedAt = new Date().toISOString();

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
      value: JSON.stringify(payload.dailySeq),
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

  return { metadata: { ...metadata, allTabs }, updatedAt };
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

