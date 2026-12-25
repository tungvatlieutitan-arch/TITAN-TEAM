export const DEFAULT_MATERIAL_GRADES: readonly string[] = [
  '201',
  '301',
  '304',
  '310',
  '321',
  '410',
  '420',
  '430',
  '440',
  '630',
  '2205',
  'A1050',
  'A5052',
  'A6061',
  'A7075',
  'POM',
  'MC',
  'TEFLON',
  'PET',
  'ĐỒNG THAU',
  'ĐỒNG ĐỎ',
  'GR1',
  'GR2',
  'GR5',
];

export const DEFAULT_MATERIAL_SHAPES: readonly string[] = [
  'Cuộn',
  'Tấm',
  'Ống',
  'Láp',
  'La',
  'Vuông đặc',
  'Lục giác',
  'Hộp',
  'U',
  'V',
  'L',
  'Dây',
  'Dây đai',
  'Bi',
  'Cáp',
  'Xích',
  'Lưới',
  'Phụ kiện',
];

export const DEFAULT_MATERIAL_UNITS: readonly string[] = [
  'Kg',
  'Tấm',
  'Cây',
  'Cái',
  'Bộ',
  'PCS',
  'Đoạn',
  'Khúc',
];

const CUSTOM_GRADES_KEY = 'alu_custom_material_grades_v1';
const CUSTOM_SHAPES_KEY = 'alu_custom_material_shapes_v1';
const CUSTOM_UNITS_KEY = 'alu_custom_material_units_v1';
const CUSTOM_SHAPE_DIMS_KEY = 'alu_custom_shape_dims_v1';
const CUSTOM_GRADE_DENSITIES_KEY = 'alu_custom_grade_densities_v1';

/** Sort catalog items with 0-9 numeric entries first, then ABC (Vietnamese natural order). */
export function sortCatalogItems(items: readonly string[]): string[] {
  return [...items].sort((a, b) => {
    const aTrim = a.trim();
    const bTrim = b.trim();
    const aStartsDigit = /^\d/.test(aTrim);
    const bStartsDigit = /^\d/.test(bTrim);
    if (aStartsDigit !== bStartsDigit) {
      return aStartsDigit ? -1 : 1;
    }
    return aTrim.localeCompare(bTrim, 'vi', { numeric: true, sensitivity: 'base' });
  });
}

export interface DimensionField {
  key: string;
  label: string;
  title: string;
}

function readStringList(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

function saveStringList(key: string, values: string[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function loadCustomShapeDimsMap(): Record<string, DimensionField[]> {
  try {
    const raw = window.localStorage.getItem(CUSTOM_SHAPE_DIMS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, DimensionField[]> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(v)) continue;
      const validFields: DimensionField[] = [];
      for (const item of v) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const label = typeof obj['label'] === 'string' ? obj['label'].trim() : '';
        const keyVal = typeof obj['key'] === 'string' ? obj['key'].trim() : label;
        const title = typeof obj['title'] === 'string' ? obj['title'].trim() : label;
        if (!label || !keyVal) continue;
        validFields.push({ key: keyVal, label, title: title || label });
      }
      if (validFields.length > 0) {
        out[k] = validFields;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveCustomShapeDims(shape: string, fields: DimensionField[]): void {
  const normKey = normalizeShapeKey(shape);
  if (!normKey) return;
  const map = loadCustomShapeDimsMap();
  const seen = new Set<string>();
  const cleaned: DimensionField[] = [];
  for (const field of fields) {
    const label = field.label.trim();
    if (!label) continue;
    const lower = label.toLocaleLowerCase('vi');
    if (seen.has(lower)) continue;
    seen.add(lower);
    const keyVal = field.key.trim() || label;
    const title = field.title.trim() || label;
    cleaned.push({ key: keyVal, label, title });
  }
  if (cleaned.length === 0) {
    delete map[normKey];
  } else {
    map[normKey] = cleaned;
  }
  try {
    window.localStorage.setItem(CUSTOM_SHAPE_DIMS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export interface CustomCatalogSnapshot {
  grades: string[];
  gradeDensities: Record<string, number>;
  shapes: string[];
  shapeDims: Record<string, DimensionField[]>;
  units?: string[];
}

export function loadCustomGradeDensitiesMap(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(CUSTOM_GRADE_DENSITIES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function getCustomCatalogSnapshot(): CustomCatalogSnapshot {
  return {
    grades: sortCatalogItems(readStringList(CUSTOM_GRADES_KEY)),
    gradeDensities: loadCustomGradeDensitiesMap(),
    shapes: sortCatalogItems(readStringList(CUSTOM_SHAPES_KEY)),
    shapeDims: loadCustomShapeDimsMap(),
    units: sortCatalogItems(readStringList(CUSTOM_UNITS_KEY)),
  };
}

export function getFullCatalogSnapshot(): CustomCatalogSnapshot {
  const customGrades = readStringList(CUSTOM_GRADES_KEY);
  const grades = mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_GRADES, customGrades);

  const gradeDensities: Record<string, number> = {};
  for (const [k, v] of Object.entries(DEFAULT_MATERIAL_DENSITIES)) {
    gradeDensities[normalizeGradeKey(k)] = v;
  }
  const customDensities = loadCustomGradeDensitiesMap();
  for (const [k, v] of Object.entries(customDensities)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      gradeDensities[normalizeGradeKey(k)] = v;
    }
  }

  const customShapes = readStringList(CUSTOM_SHAPES_KEY);
  const shapes = mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_SHAPES, customShapes);

  const shapeDims: Record<string, DimensionField[]> = {};
  for (const shape of DEFAULT_MATERIAL_SHAPES) {
    const key = normalizeShapeKey(shape);
    const fields = getDefaultDimensionFieldsForShape(key);
    if (fields.length > 0) {
      shapeDims[key] = fields.map((f) => ({ ...f }));
    }
  }
  const customDims = loadCustomShapeDimsMap();
  for (const [k, fields] of Object.entries(customDims)) {
    if (Array.isArray(fields) && fields.length > 0) {
      shapeDims[k] = fields.map((f) => ({ ...f }));
    }
  }

  const customUnits = readStringList(CUSTOM_UNITS_KEY);
  const units = sortCatalogItems(
    mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_UNITS, customUnits)
  );

  return {
    grades: sortCatalogItems(grades),
    gradeDensities,
    shapes: sortCatalogItems(shapes),
    shapeDims,
    units,
  };
}

export function mergeCustomCatalogSnapshot(remote: CustomCatalogSnapshot): {
  grades: string[];
  shapes: string[];
} {
  const defaultGradeSet = new Set(DEFAULT_MATERIAL_GRADES.map((g) => g.toLocaleLowerCase('vi')));
  const mergedGrades = mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_GRADES, [
    ...readStringList(CUSTOM_GRADES_KEY),
    ...(Array.isArray(remote.grades) ? remote.grades : []),
  ]);
  saveStringList(
    CUSTOM_GRADES_KEY,
    mergedGrades.filter((g) => !defaultGradeSet.has(g.toLocaleLowerCase('vi')))
  );

  const localDensities = loadCustomGradeDensitiesMap();
  const nextDensities: Record<string, number> = { ...localDensities };
  if (remote.gradeDensities && typeof remote.gradeDensities === 'object') {
    for (const [k, v] of Object.entries(remote.gradeDensities)) {
      if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
      const normKey = normalizeGradeKey(k);
      if (nextDensities[normKey] !== undefined) continue;
      const builtIn = DEFAULT_MATERIAL_DENSITIES[k.toUpperCase()];
      const isDefaultGrade = defaultGradeSet.has(normKey);
      // Only persist custom grades or overridden densities into custom localStorage map
      if (!isDefaultGrade || (builtIn !== undefined && Math.abs(builtIn - v) > 1e-9)) {
        nextDensities[normKey] = v;
      }
    }
  }
  try {
    window.localStorage.setItem(CUSTOM_GRADE_DENSITIES_KEY, JSON.stringify(nextDensities));
  } catch {
    // Ignore storage errors
  }

  const defaultShapeSet = new Set(DEFAULT_MATERIAL_SHAPES.map((s) => s.toLocaleLowerCase('vi')));
  const mergedShapes = mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_SHAPES, [
    ...readStringList(CUSTOM_SHAPES_KEY),
    ...(Array.isArray(remote.shapes) ? remote.shapes : []),
  ]);
  saveStringList(
    CUSTOM_SHAPES_KEY,
    mergedShapes.filter((s) => !defaultShapeSet.has(s.toLocaleLowerCase('vi')))
  );

  const localDims = loadCustomShapeDimsMap();
  const nextDims: Record<string, DimensionField[]> = { ...localDims };
  if (remote.shapeDims && typeof remote.shapeDims === 'object') {
    for (const [k, fields] of Object.entries(remote.shapeDims)) {
      if (!Array.isArray(fields) || fields.length === 0) continue;
      const normShapeKey = normalizeShapeKey(k);
      const isDefaultShape = DEFAULT_MATERIAL_SHAPES.some(
        (s) => normalizeShapeKey(s) === normShapeKey
      );
      if (isDefaultShape) continue;
      if (!nextDims[normShapeKey] || nextDims[normShapeKey].length === 0) {
        nextDims[normShapeKey] = fields.filter(
          (f) => f && typeof f.label === 'string' && f.label.trim().length > 0
        );
      }
    }
  }
  try {
    window.localStorage.setItem(CUSTOM_SHAPE_DIMS_KEY, JSON.stringify(nextDims));
  } catch {
    // Ignore storage errors
  }

  const defaultUnitSet = new Set(DEFAULT_MATERIAL_UNITS.map((u) => u.toLocaleLowerCase('vi')));
  const mergedUnits = sortCatalogItems(
    mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_UNITS, [
      ...readStringList(CUSTOM_UNITS_KEY),
      ...(Array.isArray(remote.units) ? remote.units : []),
    ])
  );
  saveStringList(
    CUSTOM_UNITS_KEY,
    mergedUnits.filter((u) => !defaultUnitSet.has(u.toLocaleLowerCase('vi')))
  );

  return {
    grades: sortCatalogItems(mergedGrades),
    shapes: sortCatalogItems(mergedShapes),
  };
}

function saveCustomGradeDensity(grade: string, densityInput?: string | number): void {
  const normKey = normalizeGradeKey(grade);
  if (!normKey) return;
  const parsed = parseDimNumber(densityInput);
  if (parsed === null) return;
  const map = loadCustomGradeDensitiesMap();
  map[normKey] = parsed;
  try {
    window.localStorage.setItem(CUSTOM_GRADE_DENSITIES_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function mergeUniqueCaseInsensitive(defaults: readonly string[], customs: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of [...defaults, ...customs]) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const norm = trimmed.toLocaleLowerCase('vi');
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push(trimmed);
  }
  return out;
}

export function loadMaterialGrades(): string[] {
  return sortCatalogItems(
    mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_GRADES, readStringList(CUSTOM_GRADES_KEY))
  );
}

export function addCustomMaterialGrade(raw: string, densityInput?: string | number): string[] {
  const trimmed = raw.trim();
  const currentCustoms = readStringList(CUSTOM_GRADES_KEY);
  if (!trimmed) {
    return sortCatalogItems(
      mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_GRADES, currentCustoms)
    );
  }
  const merged = sortCatalogItems(
    mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_GRADES, [...currentCustoms, trimmed])
  );
  const defaultSet = new Set(DEFAULT_MATERIAL_GRADES.map((g) => g.toLocaleLowerCase('vi')));
  const nextCustoms = merged.filter((g) => !defaultSet.has(g.toLocaleLowerCase('vi')));
  saveStringList(CUSTOM_GRADES_KEY, nextCustoms);
  if (densityInput !== undefined && String(densityInput).trim() !== '') {
    saveCustomGradeDensity(trimmed, densityInput);
  }
  return merged;
}

export function loadMaterialShapes(): string[] {
  return sortCatalogItems(
    mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_SHAPES, readStringList(CUSTOM_SHAPES_KEY))
  );
}

export function addCustomMaterialShape(raw: string, customFields?: DimensionField[]): string[] {
  const trimmed = raw.trim();
  const currentCustoms = readStringList(CUSTOM_SHAPES_KEY);
  if (!trimmed) {
    return sortCatalogItems(
      mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_SHAPES, currentCustoms)
    );
  }
  const merged = sortCatalogItems(
    mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_SHAPES, [...currentCustoms, trimmed])
  );
  const defaultSet = new Set(DEFAULT_MATERIAL_SHAPES.map((s) => s.toLocaleLowerCase('vi')));
  const nextCustoms = merged.filter((s) => !defaultSet.has(s.toLocaleLowerCase('vi')));
  saveStringList(CUSTOM_SHAPES_KEY, nextCustoms);
  if (customFields !== undefined && !defaultSet.has(trimmed.toLocaleLowerCase('vi'))) {
    saveCustomShapeDims(trimmed, customFields);
  }
  return merged;
}

export function loadMaterialUnits(): string[] {
  return sortCatalogItems(
    mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_UNITS, readStringList(CUSTOM_UNITS_KEY))
  );
}

export function addCustomMaterialUnit(raw: string): string[] {
  const trimmed = raw.trim();
  const currentCustoms = readStringList(CUSTOM_UNITS_KEY);
  if (!trimmed) {
    return sortCatalogItems(
      mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_UNITS, currentCustoms)
    );
  }
  const merged = sortCatalogItems(
    mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_UNITS, [...currentCustoms, trimmed])
  );
  const defaultSet = new Set(DEFAULT_MATERIAL_UNITS.map((u) => u.toLocaleLowerCase('vi')));
  const nextCustoms = merged.filter((u) => !defaultSet.has(u.toLocaleLowerCase('vi')));
  saveStringList(CUSTOM_UNITS_KEY, nextCustoms);
  return merged;
}

const SHEET_FIELDS: DimensionField[] = [
  { key: 'T', label: 'T', title: 'Độ dày' },
  { key: 'W', label: 'W', title: 'Chiều rộng' },
  { key: 'L', label: 'L', title: 'Chiều dài' },
];

const PIPE_FIELDS: DimensionField[] = [
  { key: 'OD', label: 'OD', title: 'Đường kính ngoài' },
  { key: 'T', label: 'T', title: 'Độ dày thành ống' },
  { key: 'L', label: 'L', title: 'Chiều dài' },
];

const ROUND_BAR_FIELDS: DimensionField[] = [
  { key: 'D', label: 'D', title: 'Đường kính' },
  { key: 'L', label: 'L', title: 'Chiều dài' },
];

const SQUARE_BAR_FIELDS: DimensionField[] = [
  { key: 'A', label: 'A', title: 'Cạnh vuông' },
  { key: 'L', label: 'L', title: 'Chiều dài' },
];

const HEX_BAR_FIELDS: DimensionField[] = [
  { key: 'S', label: 'S', title: 'Kích thước đối diện hai mặt phẳng' },
  { key: 'L', label: 'L', title: 'Chiều dài' },
];

const BOX_FIELDS: DimensionField[] = [
  { key: 'W', label: 'W', title: 'Chiều rộng ngoài' },
  { key: 'H', label: 'H', title: 'Chiều cao ngoài' },
  { key: 'T', label: 'T', title: 'Độ dày thành' },
  { key: 'L', label: 'L', title: 'Chiều dài' },
];

const U_CHANNEL_FIELDS: DimensionField[] = [
  { key: 'H', label: 'H', title: 'Chiều cao bụng' },
  { key: 'B', label: 'B', title: 'Chiều rộng cánh' },
  { key: 'Tw', label: 'Tw', title: 'Độ dày bụng' },
  { key: 'Tf', label: 'Tf', title: 'Độ dày cánh' },
  { key: 'L', label: 'L', title: 'Chiều dài' },
];

const ANGLE_FIELDS: DimensionField[] = [
  { key: 'A', label: 'A', title: 'Cạnh thứ nhất' },
  { key: 'B', label: 'B', title: 'Cạnh thứ hai' },
  { key: 'T', label: 'T', title: 'Độ dày' },
  { key: 'L', label: 'L', title: 'Chiều dài' },
];

const WIRE_FIELDS: DimensionField[] = [{ key: 'D', label: 'D', title: 'Đường kính dây' }];

const BALL_FIELDS: DimensionField[] = [{ key: 'D', label: 'D', title: 'Đường kính viên bi' }];

const MESH_FIELDS: DimensionField[] = [
  { key: 'd', label: 'd', title: 'Đường kính sợi dây' },
  { key: 'a', label: 'a', title: 'Kích thước ô lưới' },
  { key: 'W', label: 'W', title: 'Chiều rộng lưới' },
  { key: 'L', label: 'L', title: 'Chiều dài lưới' },
];

export function normalizeShapeKey(shape?: string): string {
  return (shape ?? '')
    .trim()
    .toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ');
}

export function normalizeGradeKey(grade?: string): string {
  return (grade ?? '')
    .normalize('NFC')
    .trim()
    .toLocaleLowerCase('vi')
    .replace(/\s+/g, ' ');
}

export function normalizeDimValue(raw?: string | number): string {
  if (raw === undefined || raw === null) return '';
  let s = String(raw).normalize('NFC').trim().toLocaleLowerCase('vi');
  if (!s) return '';
  // Remove common trailing unit suffixes such as mm, cm, m
  s = s.replace(/\s*(mm|cm|m)\s*$/i, '').replace(/\s+/g, '');
  if (!s) return '';

  // Match thousands-formatted integers like "6.000", "6,000", "1.220.000"
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) {
    const intVal = Number.parseInt(s.replace(/[.,]/g, ''), 10);
    if (Number.isFinite(intVal)) return String(intVal);
  }

  // Match standard decimal numbers like "4", "4.0", "4,5", "6000.00"
  if (/^\d+([.,]\d+)?$/.test(s)) {
    const num = Number.parseFloat(s.replace(',', '.'));
    if (Number.isFinite(num)) {
      return String(num);
    }
  }

  return s;
}

export function parseDimensionsSummary(summary?: string): Record<string, string> {
  const out: Record<string, string> = {};
  const raw = (summary ?? '').normalize('NFC').trim();
  if (!raw) return out;
  const parts = raw.split(/[|;,/\n]+/);
  for (const part of parts) {
    const match = /^\s*([^:=|;,/\n]+?)\s*[:=]\s*(.+?)\s*$/.exec(part);
    if (match?.[1] && match[2]) {
      out[match[1].trim().toLowerCase()] = match[2].trim();
    }
  }
  return out;
}

export function areDimensionsMatching(
  shape: string | undefined,
  currentDims: Record<string, string> | undefined,
  recordDimsMap: Record<string, string> | undefined,
  recordSummary: string | undefined
): boolean {
  const fields = getDimensionFieldsForShape(shape);

  // Build normalized maps keyed by lowercased dimension label (e.g. 'd', 'l', 't', 'w', 'od')
  const curNorm = new Map<string, string>();
  if (currentDims) {
    for (const [k, v] of Object.entries(currentDims)) {
      const nv = normalizeDimValue(v);
      if (nv) curNorm.set(k.trim().toLowerCase(), nv);
    }
  }

  const recNorm = new Map<string, string>();
  if (recordDimsMap) {
    for (const [k, v] of Object.entries(recordDimsMap)) {
      const nv = normalizeDimValue(v);
      if (nv) recNorm.set(k.trim().toLowerCase(), nv);
    }
  }
  if (recNorm.size === 0 && recordSummary) {
    const parsed = parseDimensionsSummary(recordSummary);
    for (const [k, v] of Object.entries(parsed)) {
      const nv = normalizeDimValue(v);
      if (nv) recNorm.set(k, nv);
    }
  }

  // Shapes with no dimension inputs (e.g. Phụ kiện)
  if (fields.length === 0) {
    return curNorm.size === 0 && recNorm.size === 0;
  }

  // Must have at least one dimension entered on both sides
  if (curNorm.size === 0 || recNorm.size === 0) return false;

  // Compare every expected field for this shape (case-insensitive on key)
  let comparedAny = false;
  for (const field of fields) {
    const k = field.key.toLowerCase();
    const cv = curNorm.get(k) ?? '';
    const rv = recNorm.get(k) ?? '';
    if (cv || rv) {
      if (cv !== rv) return false;
      comparedAny = true;
    }
  }

  return comparedAny;
}

function getDefaultDimensionFieldsForShape(key: string): DimensionField[] {
  switch (key) {
    case 'tam':
    case 'cuon':
    case 'la':
    case 'day dai':
      return SHEET_FIELDS;
    case 'ong':
      return PIPE_FIELDS;
    case 'lap':
      return ROUND_BAR_FIELDS;
    case 'vuong dac':
      return SQUARE_BAR_FIELDS;
    case 'luc giac':
      return HEX_BAR_FIELDS;
    case 'hop':
      return BOX_FIELDS;
    case 'u':
      return U_CHANNEL_FIELDS;
    case 'v':
    case 'l':
      return ANGLE_FIELDS;
    case 'day':
    case 'cap':
    case 'xich':
      return WIRE_FIELDS;
    case 'bi':
      return BALL_FIELDS;
    case 'luoi':
      return MESH_FIELDS;
    case 'phu kien':
      return [];
    default:
      return [];
  }
}

export function getDimensionFieldsForShape(shape?: string): DimensionField[] {
  if (!shape) return [];
  const key = normalizeShapeKey(shape);
  const builtIn = getDefaultDimensionFieldsForShape(key);
  if (builtIn.length > 0 || key === 'phu kien') return builtIn;
  const customMap = loadCustomShapeDimsMap();
  return customMap[key] ?? [];
}

export function formatDimensionsSummary(
  shape?: string,
  dims?: Record<string, string>
): string {
  if (!shape || !dims) return '';
  const fields = getDimensionFieldsForShape(shape);
  const parts: string[] = [];
  for (const field of fields) {
    const val = (dims[field.key] ?? '').trim();
    if (val) {
      parts.push(`${field.label}: ${val}`);
    }
  }
  return parts.join(' | ');
}

export function formatDotsInteger(value: number): string {
  const num = Number(value) || 0;
  if (num === 0) return '';
  const rounded = Math.round(num * 100) / 100;
  const sign = rounded < 0 ? '-' : '';
  const [intPart = '0', decPart] = String(Math.abs(rounded)).split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decPart ? `${sign}${formattedInt},${decPart}` : `${sign}${formattedInt}`;
}

export function parseDigitsToNumber(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  return Number.parseInt(digits, 10) || 0;
}

/** Parse a user-entered numeric string supporting '.' or ',' decimal separator (rounded to 2 decimals) and Vietnamese thousands dots. */
export function parseDecimalInput(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return 0;
  const dotCount = (cleaned.match(/\./g) || []).length;
  const commaCount = (cleaned.match(/,/g) || []).length;

  let normalized = cleaned;
  if (dotCount > 0 && commaCount > 0) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (dotCount > 1) {
    normalized = cleaned.replace(/\./g, '');
  } else if (dotCount === 1) {
    const parts = cleaned.split('.');
    if (parts[1] && parts[1].length === 3 && (parts[0]?.length ?? 0) >= 1) {
      normalized = cleaned.replace('.', '');
    }
  } else if (commaCount > 1) {
    normalized = cleaned.replace(/,/g, '');
  } else if (commaCount === 1) {
    const parts = cleaned.split(',');
    if (parts[1] && parts[1].length === 3 && (parts[0]?.length ?? 0) >= 1) {
      normalized = cleaned.replace(',', '');
    } else {
      normalized = cleaned.replace(',', '.');
    }
  }

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed)) return 0;
  return Math.round(parsed * 100) / 100;
}

export const DEFAULT_MATERIAL_DENSITIES: Readonly<Record<string, number>> = {
  '201': 7.93,
  '301': 7.93,
  '304': 7.93,
  '310': 7.98,
  '321': 7.93,
  '410': 7.75,
  '420': 7.75,
  '430': 7.7,
  '440': 7.8,
  '630': 7.8,
  '2205': 7.8,
  A1050: 2.71,
  A5052: 2.68,
  A6061: 2.7,
  A7075: 2.81,
  POM: 1.41,
  MC: 1.15,
  TEFLON: 2.2,
  PET: 1.38,
  'ĐỒNG THAU': 8.5,
  'ĐỒNG ĐỎ': 8.96,
  GR1: 4.51,
  GR2: 4.51,
  GR5: 4.43,
};

export function getDefaultDensityForGrade(grade?: string): number | null {
  if (!grade) return null;
  const trimmed = grade.trim();
  if (!trimmed) return null;
  const customMap = loadCustomGradeDensitiesMap();
  const customExact = customMap[normalizeGradeKey(trimmed)];
  if (customExact !== undefined) return customExact;
  const exact = DEFAULT_MATERIAL_DENSITIES[trimmed.toUpperCase()];
  if (exact !== undefined) return exact;
  const norm = trimmed.toLocaleLowerCase('vi');
  for (const [k, v] of Object.entries(DEFAULT_MATERIAL_DENSITIES)) {
    if (k.toLocaleLowerCase('vi') === norm) return v;
  }
  return null;
}

function parseDimNumber(raw?: string | number): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : null;
  const cleaned = (raw ?? '').trim().replace(/\s+/g, '').replace(',', '.');
  if (!cleaned) return null;
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function computePieceWeightKg(
  shape?: string,
  dims?: Record<string, string>,
  densityInput?: string | number
): { weightKg: number | null; unit: 'kg/PCS' | 'kg/m' | null } {
  if (!shape || !dims) return { weightKg: null, unit: null };
  const klr = parseDimNumber(densityInput);
  if (klr === null) return { weightKg: null, unit: null };

  const key = normalizeShapeKey(shape);
  const dVal = (k: string) => parseDimNumber(dims[k]);

  let volumeMm3: number | null = null;
  let unit: 'kg/PCS' | 'kg/m' = 'kg/PCS';

  switch (key) {
    case 'tam':
    case 'cuon':
    case 'la':
    case 'day dai': {
      const T = dVal('T');
      const W = dVal('W');
      const L = dVal('L');
      if (T && W && L) volumeMm3 = T * W * L;
      break;
    }
    case 'ong': {
      const OD = dVal('OD');
      const T = dVal('T');
      const L = dVal('L');
      if (OD && T && L && OD > T) {
        volumeMm3 = Math.PI * (OD - T) * T * L;
      }
      break;
    }
    case 'lap': {
      const D = dVal('D');
      const L = dVal('L');
      if (D && L) volumeMm3 = (Math.PI / 4) * D * D * L;
      break;
    }
    case 'vuong dac': {
      const A = dVal('A');
      const L = dVal('L');
      if (A && L) volumeMm3 = A * A * L;
      break;
    }
    case 'luc giac': {
      const S = dVal('S');
      const L = dVal('L');
      if (S && L) volumeMm3 = (Math.sqrt(3) / 2) * S * S * L;
      break;
    }
    case 'hop': {
      const W = dVal('W');
      const H = dVal('H');
      const T = dVal('T');
      const L = dVal('L');
      if (W && H && T && L) {
        const innerW = Math.max(0, W - 2 * T);
        const innerH = Math.max(0, H - 2 * T);
        volumeMm3 = (W * H - innerW * innerH) * L;
      }
      break;
    }
    case 'u': {
      const H = dVal('H');
      const B = dVal('B');
      const Tw = dVal('Tw');
      const Tf = dVal('Tf');
      const L = dVal('L');
      if (H && B && Tw && Tf && L) {
        const crossSection = H * Tw + 2 * Math.max(0, B - Tw) * Tf;
        volumeMm3 = crossSection * L;
      }
      break;
    }
    case 'v':
    case 'l': {
      const A = dVal('A');
      const B = dVal('B');
      const T = dVal('T');
      const L = dVal('L');
      if (A && B && T && L) {
        const crossSection = Math.max(0, A + B - T) * T;
        volumeMm3 = crossSection * L;
      }
      break;
    }
    case 'bi': {
      const D = dVal('D');
      if (D) volumeMm3 = (Math.PI / 6) * D * D * D;
      break;
    }
    case 'day':
    case 'cap':
    case 'xich': {
      const D = dVal('D');
      if (D) {
        volumeMm3 = (Math.PI / 4) * D * D * 1000;
        unit = 'kg/m';
      }
      break;
    }
    default:
      return { weightKg: null, unit: null };
  }

  if (volumeMm3 === null || volumeMm3 <= 0) {
    return { weightKg: null, unit: null };
  }

  // mm^3 * (g/cm^3) / 1,000,000 = kg
  return { weightKg: (volumeMm3 * klr) / 1_000_000, unit };
}

export function buildShapeSheetHeaders(shape: string): string[] {
  const sizeLabels = getDimensionFieldsForShape(shape).map((f) => f.label);
  return [
    'Ngày báo giá',
    'Số báo giá',
    'Mã số thuế',
    'Tên công ty',
    'Tên hạng mục',
    'ĐVT',
    'Số lượng',
    'Đơn giá',
    'Thuế VAT',
    'Thành tiền',
    'Mác vật liệu',
    ...sizeLabels,
    'Tên NCC',
    'Số lượng NCC',
    'Trọng lượng/PCS',
    'Loại giá NCC',
    'Đơn giá NCC',
  ];
}

