import { parseVietnameseNumberLiteral } from './priceFormula';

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
  'Ống oval (Elip)',
  'Ống oval (Viên nhộng)',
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
const CUSTOM_SHAPE_FORMULAS_KEY = 'alu_custom_shape_formulas_v1';
const CUSTOM_GRADE_DENSITIES_KEY = 'alu_custom_grade_densities_v1';
const GRADE_DISPLAY_NAMES_KEY = 'alu_grade_display_names_v1';
const SHAPE_DISPLAY_NAMES_KEY = 'alu_shape_display_names_v1';
const SHAPE_DEFAULT_UNITS_KEY = 'alu_shape_default_units_v1';
const DIM_DISPLAY_NAMES_KEY = 'alu_dim_display_names_v1';
const DELETED_GRADES_KEY = 'alu_deleted_material_grades_v1';
const DELETED_SHAPES_KEY = 'alu_deleted_material_shapes_v1';
const RECENT_GRADES_KEY = 'alu_recent_material_grades_v1';
const RECENT_SHAPES_KEY = 'alu_recent_material_shapes_v1';
const RECENT_UNITS_KEY = 'alu_recent_material_units_v1';
const MAX_RECENT_CATALOG_ITEMS = 100;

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

function sortItemsByRecent(
  items: readonly string[],
  recentKeys: readonly string[],
  normalizeKey: (value: string) => string
): string[] {
  if (recentKeys.length === 0) {
    return sortCatalogItems(items);
  }
  const rank = new Map<string, number>();
  recentKeys.forEach((k, idx) => {
    if (k && !rank.has(k)) rank.set(k, idx);
  });
  const recent: string[] = [];
  const rest: string[] = [];
  for (const item of items) {
    if (rank.has(normalizeKey(item))) {
      recent.push(item);
    } else {
      rest.push(item);
    }
  }
  recent.sort((a, b) => (rank.get(normalizeKey(a)) ?? 0) - (rank.get(normalizeKey(b)) ?? 0));
  return [...recent, ...sortCatalogItems(rest)];
}

export function loadRecentMaterialGrades(): string[] {
  return readStringList(RECENT_GRADES_KEY).map(normalizeGradeKey).filter(Boolean);
}

export function recordRecentMaterialGrade(grade: string): string[] {
  const normKey = normalizeGradeKey(grade);
  const current = loadRecentMaterialGrades();
  if (!normKey) return current;
  const next = [normKey, ...current.filter((k) => k !== normKey)].slice(
    0,
    MAX_RECENT_CATALOG_ITEMS
  );
  saveStringList(RECENT_GRADES_KEY, next);
  return next;
}

function removeRecentMaterialGrade(grade: string): void {
  const normKey = normalizeGradeKey(grade);
  if (!normKey) return;
  const current = loadRecentMaterialGrades();
  const next = current.filter((k) => k !== normKey);
  if (next.length !== current.length) {
    saveStringList(RECENT_GRADES_KEY, next);
  }
}

export function loadRecentMaterialShapes(): string[] {
  return readStringList(RECENT_SHAPES_KEY).map(normalizeShapeKey).filter(Boolean);
}

export function recordRecentMaterialShape(shape: string): string[] {
  const normKey = normalizeShapeKey(shape);
  const current = loadRecentMaterialShapes();
  if (!normKey) return current;
  const next = [normKey, ...current.filter((k) => k !== normKey)].slice(
    0,
    MAX_RECENT_CATALOG_ITEMS
  );
  saveStringList(RECENT_SHAPES_KEY, next);
  return next;
}

function removeRecentMaterialShape(shape: string): void {
  const normKey = normalizeShapeKey(shape);
  if (!normKey) return;
  const current = loadRecentMaterialShapes();
  const next = current.filter((k) => k !== normKey);
  if (next.length !== current.length) {
    saveStringList(RECENT_SHAPES_KEY, next);
  }
}

export function normalizeUnitKey(unit?: string): string {
  return (unit ?? '').normalize('NFC').trim().toLocaleLowerCase('vi').replace(/\s+/g, ' ');
}

export function loadRecentMaterialUnits(): string[] {
  return readStringList(RECENT_UNITS_KEY).map(normalizeUnitKey).filter(Boolean);
}

export function recordRecentMaterialUnit(unit: string): string[] {
  const normKey = normalizeUnitKey(unit);
  const current = loadRecentMaterialUnits();
  if (!normKey || normKey === 'kg') return current;
  const next = [normKey, ...current.filter((k) => k !== normKey && k !== 'kg')].slice(
    0,
    MAX_RECENT_CATALOG_ITEMS
  );
  saveStringList(RECENT_UNITS_KEY, next);
  return next;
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

function readStringMap(key: string): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim().length > 0) {
        out[k] = v.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveStringMap(key: string, map: Record<string, string>): void {
  const cleaned: Record<string, string> = {};
  for (const [k, v] of Object.entries(map)) {
    const trimmed = v.trim();
    if (k.trim() && trimmed) {
      cleaned[k] = trimmed;
    }
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(cleaned));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function normalizeDimKey(dimKey?: string): string {
  return (dimKey ?? '').normalize('NFC').trim().toLocaleLowerCase('vi').replace(/\s+/g, ' ');
}

export function loadGradeDisplayNamesMap(): Record<string, string> {
  return readStringMap(GRADE_DISPLAY_NAMES_KEY);
}

export function saveGradeDisplayNamesMap(map: Record<string, string>): void {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(map)) {
    const nk = normalizeGradeKey(k);
    if (nk && v.trim()) normalized[nk] = v.trim();
  }
  saveStringMap(GRADE_DISPLAY_NAMES_KEY, normalized);
}

export function saveGradeDisplayName(grade: string, displayName: string): void {
  const nk = normalizeGradeKey(grade);
  if (!nk) return;
  const map = loadGradeDisplayNamesMap();
  const trimmed = displayName.trim();
  if (trimmed) {
    map[nk] = trimmed;
  } else {
    delete map[nk];
  }
  saveStringMap(GRADE_DISPLAY_NAMES_KEY, map);
}

export function loadShapeDisplayNamesMap(): Record<string, string> {
  return readStringMap(SHAPE_DISPLAY_NAMES_KEY);
}

export function saveShapeDisplayNamesMap(map: Record<string, string>): void {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(map)) {
    const nk = normalizeShapeKey(k);
    if (nk && v.trim()) normalized[nk] = v.trim();
  }
  saveStringMap(SHAPE_DISPLAY_NAMES_KEY, normalized);
}

export function saveShapeDisplayName(shape: string, displayName: string): void {
  const nk = normalizeShapeKey(shape);
  if (!nk) return;
  const map = loadShapeDisplayNamesMap();
  const trimmed = displayName.trim();
  if (trimmed) {
    map[nk] = trimmed;
  } else {
    delete map[nk];
  }
  saveStringMap(SHAPE_DISPLAY_NAMES_KEY, map);
}

export function loadShapeDefaultUnitsMap(): Record<string, string> {
  return readStringMap(SHAPE_DEFAULT_UNITS_KEY);
}

export function saveShapeDefaultUnitsMap(map: Record<string, string>): void {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(map)) {
    const nk = normalizeShapeKey(k);
    if (nk && v.trim()) normalized[nk] = v.trim();
  }
  saveStringMap(SHAPE_DEFAULT_UNITS_KEY, normalized);
}

export function saveShapeDefaultUnit(shape: string, unit: string): void {
  const nk = normalizeShapeKey(shape);
  if (!nk) return;
  const map = loadShapeDefaultUnitsMap();
  const trimmed = unit.trim();
  if (trimmed) {
    map[nk] = trimmed;
  } else {
    delete map[nk];
  }
  saveStringMap(SHAPE_DEFAULT_UNITS_KEY, map);
}

export function getDefaultUnitForShape(shape?: string): string {
  const nk = normalizeShapeKey(shape);
  if (!nk) return '';
  return loadShapeDefaultUnitsMap()[nk] ?? '';
}

function readRawStringMap(key: string): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.length > 0) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveRawStringMap(key: string, map: Record<string, string>): void {
  const cleaned: Record<string, string> = {};
  for (const [k, v] of Object.entries(map)) {
    if (k.trim() && v.length > 0) {
      cleaned[k] = v;
    }
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(cleaned));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function loadDimDisplayNamesMap(): Record<string, string> {
  return readRawStringMap(DIM_DISPLAY_NAMES_KEY);
}

export function buildShapeDimDisplayKey(shape: string, dimKey: string): string {
  return `${normalizeShapeKey(shape)}::${normalizeDimKey(dimKey)}`;
}

export function getDimDisplayName(
  shape: string | undefined,
  dimKey: string,
  dimLabel: string | undefined,
  dimDisplayNames?: Record<string, string>
): string {
  const dimMap = dimDisplayNames ?? loadDimDisplayNamesMap();
  const nk = normalizeDimKey(dimKey);
  const nl = normalizeDimKey(dimLabel);
  if (shape) {
    const sk = normalizeShapeKey(shape);
    if (sk) {
      const scopedByKey = nk ? `${sk}::${nk}` : '';
      if (scopedByKey && Object.prototype.hasOwnProperty.call(dimMap, scopedByKey)) {
        return dimMap[scopedByKey] ?? '';
      }
      const scopedByLabel = nl ? `${sk}::${nl}` : '';
      if (scopedByLabel && Object.prototype.hasOwnProperty.call(dimMap, scopedByLabel)) {
        return dimMap[scopedByLabel] ?? '';
      }
    }
  }
  if (nk && Object.prototype.hasOwnProperty.call(dimMap, nk)) {
    return dimMap[nk] ?? '';
  }
  if (nl && Object.prototype.hasOwnProperty.call(dimMap, nl)) {
    return dimMap[nl] ?? '';
  }
  return '';
}

export function saveDimDisplayNamesMap(map: Record<string, string>): void {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(map)) {
    if (v.length === 0) continue;
    if (k.includes('::')) {
      const [shapePart = '', dimPart = ''] = k.split('::');
      const ns = normalizeShapeKey(shapePart);
      const nd = normalizeDimKey(dimPart);
      if (ns && nd) normalized[`${ns}::${nd}`] = v;
    } else {
      const nk = normalizeDimKey(k);
      if (nk) normalized[nk] = v;
    }
  }
  saveRawStringMap(DIM_DISPLAY_NAMES_KEY, normalized);
}

export function deleteShapeDimDisplayNames(shape: string): void {
  const sk = normalizeShapeKey(shape);
  if (!sk) return;
  const prefix = `${sk}::`;
  const map = loadDimDisplayNamesMap();
  let changed = false;
  for (const k of Object.keys(map)) {
    if (k.startsWith(prefix)) {
      delete map[k];
      changed = true;
    }
  }
  if (changed) {
    saveRawStringMap(DIM_DISPLAY_NAMES_KEY, map);
  }
}

export function deleteCustomGradeDensity(grade: string): void {
  const normKey = normalizeGradeKey(grade);
  if (!normKey) return;
  const map = loadCustomGradeDensitiesMap();
  if (map[normKey] === undefined) return;
  delete map[normKey];
  try {
    window.localStorage.setItem(CUSTOM_GRADE_DENSITIES_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function saveDimDisplayName(dimKey: string, displayName: string): void {
  const nk = dimKey.includes('::')
    ? (() => {
        const [shapePart = '', dimPart = ''] = dimKey.split('::');
        const ns = normalizeShapeKey(shapePart);
        const nd = normalizeDimKey(dimPart);
        return ns && nd ? `${ns}::${nd}` : '';
      })()
    : normalizeDimKey(dimKey);
  if (!nk) return;
  const map = loadDimDisplayNamesMap();
  if (displayName.length > 0) {
    map[nk] = displayName;
  } else {
    delete map[nk];
  }
  saveRawStringMap(DIM_DISPLAY_NAMES_KEY, map);
}

export function loadDeletedGradeKeys(): string[] {
  return readStringList(DELETED_GRADES_KEY).map(normalizeGradeKey).filter(Boolean);
}

export function loadDeletedShapeKeys(): string[] {
  return readStringList(DELETED_SHAPES_KEY).map(normalizeShapeKey).filter(Boolean);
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

export function loadCustomShapeFormulasMap(): Record<string, string> {
  return readStringMap(CUSTOM_SHAPE_FORMULAS_KEY);
}

export function saveCustomShapeFormulasMap(map: Record<string, string>): void {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(map)) {
    const nk = normalizeShapeKey(k);
    const trimmed = v.trim();
    if (nk && trimmed) normalized[nk] = trimmed;
  }
  saveStringMap(CUSTOM_SHAPE_FORMULAS_KEY, normalized);
}

export function saveCustomShapeFormula(shape: string, formula: string): void {
  const nk = normalizeShapeKey(shape);
  if (!nk) return;
  const map = loadCustomShapeFormulasMap();
  const trimmed = formula.trim();
  if (trimmed) {
    map[nk] = trimmed;
  } else {
    delete map[nk];
  }
  saveStringMap(CUSTOM_SHAPE_FORMULAS_KEY, map);
}

export function deleteCustomShapeFormula(shape: string): void {
  const nk = normalizeShapeKey(shape);
  if (!nk) return;
  const map = loadCustomShapeFormulasMap();
  if (map[nk] === undefined) return;
  delete map[nk];
  saveStringMap(CUSTOM_SHAPE_FORMULAS_KEY, map);
}

export function getCustomShapeFormula(shape?: string): string {
  const nk = normalizeShapeKey(shape);
  if (!nk) return '';
  return loadCustomShapeFormulasMap()[nk] ?? '';
}

export interface CustomCatalogSnapshot {
  grades: string[];
  gradeDensities: Record<string, number>;
  shapes: string[];
  shapeDims: Record<string, DimensionField[]>;
  shapeFormulas?: Record<string, string>;
  units?: string[];
  gradeDisplayNames?: Record<string, string>;
  shapeDisplayNames?: Record<string, string>;
  shapeDefaultUnits?: Record<string, string>;
  dimDisplayNames?: Record<string, string>;
  deletedGrades?: string[];
  deletedShapes?: string[];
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
    shapeFormulas: loadCustomShapeFormulasMap(),
    units: sortCatalogItems(readStringList(CUSTOM_UNITS_KEY)),
    gradeDisplayNames: loadGradeDisplayNamesMap(),
    shapeDisplayNames: loadShapeDisplayNamesMap(),
    shapeDefaultUnits: loadShapeDefaultUnitsMap(),
    dimDisplayNames: loadDimDisplayNamesMap(),
    deletedGrades: loadDeletedGradeKeys(),
    deletedShapes: loadDeletedShapeKeys(),
  };
}

export function getFullCatalogSnapshot(): CustomCatalogSnapshot {
  const grades = loadMaterialGrades();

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

  const shapes = loadMaterialShapes();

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
    grades,
    gradeDensities,
    shapes,
    shapeDims,
    shapeFormulas: loadCustomShapeFormulasMap(),
    units,
    gradeDisplayNames: loadGradeDisplayNamesMap(),
    shapeDisplayNames: loadShapeDisplayNamesMap(),
    shapeDefaultUnits: loadShapeDefaultUnitsMap(),
    dimDisplayNames: loadDimDisplayNamesMap(),
    deletedGrades: loadDeletedGradeKeys(),
    deletedShapes: loadDeletedShapeKeys(),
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

  if (remote.shapeFormulas && typeof remote.shapeFormulas === 'object') {
    const localFormulas = loadCustomShapeFormulasMap();
    const mergedFormulas: Record<string, string> = { ...localFormulas };
    for (const [k, v] of Object.entries(remote.shapeFormulas)) {
      const nk = normalizeShapeKey(k);
      if (nk && typeof v === 'string' && v.trim() && !mergedFormulas[nk]) {
        mergedFormulas[nk] = v.trim();
      }
    }
    saveStringMap(CUSTOM_SHAPE_FORMULAS_KEY, mergedFormulas);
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

  if (remote.gradeDisplayNames && typeof remote.gradeDisplayNames === 'object') {
    const localMap = loadGradeDisplayNamesMap();
    const mergedMap: Record<string, string> = { ...localMap };
    for (const [k, v] of Object.entries(remote.gradeDisplayNames)) {
      const nk = normalizeGradeKey(k);
      if (nk && typeof v === 'string' && v.trim() && !mergedMap[nk]) {
        mergedMap[nk] = v.trim();
      }
    }
    saveStringMap(GRADE_DISPLAY_NAMES_KEY, mergedMap);
  }

  if (remote.shapeDisplayNames && typeof remote.shapeDisplayNames === 'object') {
    const localMap = loadShapeDisplayNamesMap();
    const mergedMap: Record<string, string> = { ...localMap };
    for (const [k, v] of Object.entries(remote.shapeDisplayNames)) {
      const nk = normalizeShapeKey(k);
      if (nk && typeof v === 'string' && v.trim() && !mergedMap[nk]) {
        mergedMap[nk] = v.trim();
      }
    }
    saveStringMap(SHAPE_DISPLAY_NAMES_KEY, mergedMap);
  }

  if (remote.shapeDefaultUnits && typeof remote.shapeDefaultUnits === 'object') {
    const localMap = loadShapeDefaultUnitsMap();
    const mergedMap: Record<string, string> = { ...localMap };
    for (const [k, v] of Object.entries(remote.shapeDefaultUnits)) {
      const nk = normalizeShapeKey(k);
      if (nk && typeof v === 'string' && v.trim() && !mergedMap[nk]) {
        mergedMap[nk] = v.trim();
      }
    }
    saveStringMap(SHAPE_DEFAULT_UNITS_KEY, mergedMap);
  }

  if (remote.dimDisplayNames && typeof remote.dimDisplayNames === 'object') {
    let hasLocalConfig = false;
    try {
      hasLocalConfig = window.localStorage.getItem(DIM_DISPLAY_NAMES_KEY) !== null;
    } catch {
      hasLocalConfig = false;
    }
    const localMap = loadDimDisplayNamesMap();
    const localHasScoped = Object.keys(localMap).some((k) => k.includes('::'));
    const mergedMap: Record<string, string> = { ...localMap };
    for (const [k, v] of Object.entries(remote.dimDisplayNames)) {
      const isScoped = k.includes('::');
      if (!isScoped && (localHasScoped || hasLocalConfig)) continue;
      const nk = isScoped
        ? (() => {
            const [shapePart = '', dimPart = ''] = k.split('::');
            const ns = normalizeShapeKey(shapePart);
            const nd = normalizeDimKey(dimPart);
            return ns && nd ? `${ns}::${nd}` : '';
          })()
        : normalizeDimKey(k);
      if (nk && typeof v === 'string' && v.length > 0 && !Object.prototype.hasOwnProperty.call(mergedMap, nk)) {
        mergedMap[nk] = v;
      }
    }
    saveRawStringMap(DIM_DISPLAY_NAMES_KEY, mergedMap);
  }

  if (Array.isArray(remote.deletedGrades) && remote.deletedGrades.length > 0) {
    const mergedDeleted = Array.from(
      new Set([...loadDeletedGradeKeys(), ...remote.deletedGrades.map(normalizeGradeKey).filter(Boolean)])
    );
    saveStringList(DELETED_GRADES_KEY, mergedDeleted);
  }

  if (Array.isArray(remote.deletedShapes) && remote.deletedShapes.length > 0) {
    const mergedDeleted = Array.from(
      new Set([...loadDeletedShapeKeys(), ...remote.deletedShapes.map(normalizeShapeKey).filter(Boolean)])
    );
    saveStringList(DELETED_SHAPES_KEY, mergedDeleted);
  }

  return {
    grades: loadMaterialGrades(),
    shapes: loadMaterialShapes(),
  };
}

function saveCustomGradeDensity(grade: string, densityInput?: string | number): boolean {
  const normKey = normalizeGradeKey(grade);
  if (!normKey) return false;
  const parsed = parseDimNumber(densityInput);
  if (parsed === null) return false;
  const map = loadCustomGradeDensitiesMap();
  if (map[normKey] !== undefined && Math.abs(map[normKey] - parsed) <= 1e-9) {
    return false;
  }
  map[normKey] = parsed;
  try {
    window.localStorage.setItem(CUSTOM_GRADE_DENSITIES_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
}

/** Update (or override) the default density for any built-in or custom grade. Returns true if changed. */
export function overrideGradeDensity(grade: string, densityInput: string | number): boolean {
  const normKey = normalizeGradeKey(grade);
  if (!normKey) return false;
  const parsed = parseDimNumber(densityInput);
  if (parsed === null) return false;
  const currentDefault = getDefaultDensityForGrade(grade);
  if (currentDefault !== null && Math.abs(currentDefault - parsed) <= 1e-9) {
    return false;
  }
  return saveCustomGradeDensity(grade, parsed);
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
  const deleted = new Set(loadDeletedGradeKeys());
  return sortCatalogItems(
    mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_GRADES, readStringList(CUSTOM_GRADES_KEY)).filter(
      (g) => !deleted.has(normalizeGradeKey(g))
    )
  );
}

export function loadMaterialGradesByRecent(): string[] {
  return sortItemsByRecent(loadMaterialGrades(), loadRecentMaterialGrades(), normalizeGradeKey);
}

export function deleteMaterialGrade(grade: string): string[] {
  const normKey = normalizeGradeKey(grade);
  if (!normKey) return loadMaterialGrades();
  const isBuiltIn = DEFAULT_MATERIAL_GRADES.some((g) => normalizeGradeKey(g) === normKey);
  if (isBuiltIn) {
    const deleted = new Set(loadDeletedGradeKeys());
    deleted.add(normKey);
    saveStringList(DELETED_GRADES_KEY, Array.from(deleted));
  }
  const nextCustoms = readStringList(CUSTOM_GRADES_KEY).filter(
    (g) => normalizeGradeKey(g) !== normKey
  );
  saveStringList(CUSTOM_GRADES_KEY, nextCustoms);
  saveGradeDisplayName(grade, '');
  deleteCustomGradeDensity(grade);
  removeRecentMaterialGrade(grade);
  return loadMaterialGrades();
}

export function addCustomMaterialGrade(
  raw: string,
  densityInput?: string | number,
  displayName?: string
): string[] {
  const trimmed = raw.trim();
  if (!trimmed) {
    return loadMaterialGrades();
  }
  const normKey = normalizeGradeKey(trimmed);
  const deleted = loadDeletedGradeKeys().filter((k) => k !== normKey);
  saveStringList(DELETED_GRADES_KEY, deleted);

  const currentCustoms = readStringList(CUSTOM_GRADES_KEY);
  const mergedAll = sortCatalogItems(
    mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_GRADES, [...currentCustoms, trimmed])
  );
  const defaultSet = new Set(DEFAULT_MATERIAL_GRADES.map((g) => normalizeGradeKey(g)));
  const nextCustoms = mergedAll.filter((g) => !defaultSet.has(normalizeGradeKey(g)));
  saveStringList(CUSTOM_GRADES_KEY, nextCustoms);
  if (densityInput !== undefined && String(densityInput).trim() !== '') {
    saveCustomGradeDensity(trimmed, densityInput);
  }
  if (displayName !== undefined) {
    saveGradeDisplayName(trimmed, displayName);
  }
  return loadMaterialGrades();
}

export function loadMaterialShapes(): string[] {
  const deleted = new Set(loadDeletedShapeKeys());
  return sortCatalogItems(
    mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_SHAPES, readStringList(CUSTOM_SHAPES_KEY)).filter(
      (s) => !deleted.has(normalizeShapeKey(s))
    )
  );
}

export function loadMaterialShapesByRecent(): string[] {
  return sortItemsByRecent(loadMaterialShapes(), loadRecentMaterialShapes(), normalizeShapeKey);
}

export function deleteMaterialShape(shape: string): string[] {
  const normKey = normalizeShapeKey(shape);
  if (!normKey) return loadMaterialShapes();
  const isBuiltIn = DEFAULT_MATERIAL_SHAPES.some((s) => normalizeShapeKey(s) === normKey);
  if (isBuiltIn) {
    const deleted = new Set(loadDeletedShapeKeys());
    deleted.add(normKey);
    saveStringList(DELETED_SHAPES_KEY, Array.from(deleted));
  }
  const nextCustoms = readStringList(CUSTOM_SHAPES_KEY).filter(
    (s) => normalizeShapeKey(s) !== normKey
  );
  saveStringList(CUSTOM_SHAPES_KEY, nextCustoms);
  if (!isBuiltIn) {
    saveCustomShapeDims(shape, []);
  }
  deleteCustomShapeFormula(shape);
  saveShapeDisplayName(shape, '');
  saveShapeDefaultUnit(shape, '');
  deleteShapeDimDisplayNames(shape);
  removeRecentMaterialShape(shape);
  return loadMaterialShapes();
}

export function addCustomMaterialShape(
  raw: string,
  customFields?: DimensionField[],
  displayName?: string,
  defaultUnit?: string,
  weightFormula?: string
): string[] {
  const trimmed = raw.trim();
  if (!trimmed) {
    return loadMaterialShapes();
  }
  const normKey = normalizeShapeKey(trimmed);
  const deleted = loadDeletedShapeKeys().filter((k) => k !== normKey);
  saveStringList(DELETED_SHAPES_KEY, deleted);

  const currentCustoms = readStringList(CUSTOM_SHAPES_KEY);
  const mergedAll = sortCatalogItems(
    mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_SHAPES, [...currentCustoms, trimmed])
  );
  const defaultSet = new Set(DEFAULT_MATERIAL_SHAPES.map((s) => normalizeShapeKey(s)));
  const nextCustoms = mergedAll.filter((s) => !defaultSet.has(normalizeShapeKey(s)));
  saveStringList(CUSTOM_SHAPES_KEY, nextCustoms);
  if (customFields !== undefined && !defaultSet.has(normKey)) {
    saveCustomShapeDims(trimmed, customFields);
  }
  if (displayName !== undefined) {
    saveShapeDisplayName(trimmed, displayName);
  }
  if (defaultUnit !== undefined) {
    saveShapeDefaultUnit(trimmed, defaultUnit);
  }
  if (weightFormula !== undefined) {
    saveCustomShapeFormula(trimmed, weightFormula);
  }
  return loadMaterialShapes();
}

export interface CustomShapeEditorData {
  name: string;
  isBuiltIn: boolean;
  displayName: string;
  defaultUnit: string;
  weightFormula: string;
  fields: Array<{ id: string; label: string; title: string; displayName: string }>;
}

/**
 * Lists user-added material shapes and any built-in shape that has a custom weight formula
 * so the user can edit their dimension symbols and formulas from the "Sửa" tab.
 */
export function loadEditableCustomShapes(): string[] {
  const defaultSet = new Set(DEFAULT_MATERIAL_SHAPES.map((s) => normalizeShapeKey(s)));
  const formulasMap = loadCustomShapeFormulasMap();
  return loadMaterialShapes().filter((shape) => {
    const nk = normalizeShapeKey(shape);
    return !defaultSet.has(nk) || Boolean(formulasMap[nk]?.trim());
  });
}

export function loadCustomShapeEditorData(shape: string): CustomShapeEditorData {
  const nk = normalizeShapeKey(shape);
  const isBuiltIn = DEFAULT_MATERIAL_SHAPES.some((s) => normalizeShapeKey(s) === nk);
  const displayNamesMap = loadShapeDisplayNamesMap();
  const dimDisplayMap = loadDimDisplayNamesMap();
  const fields = getDimensionFieldsForShape(shape).map((f, idx) => {
    const scopedKey = buildShapeDimDisplayKey(shape, f.key || f.label);
    const dimDisplayName = dimDisplayMap[scopedKey] ?? '';
    return {
      id: `edit-field-${nk}-${idx}-${f.label}`,
      label: f.label,
      title: f.title,
      displayName: dimDisplayName,
    };
  });
  return {
    name: shape,
    isBuiltIn,
    displayName: displayNamesMap[nk] ?? '',
    defaultUnit: getDefaultUnitForShape(shape),
    weightFormula: getCustomShapeFormula(shape),
    fields,
  };
}

export function updateCustomMaterialShape(params: {
  shape: string;
  fields?: Array<{ key: string; label: string; title: string; displayName: string }>;
  displayName?: string;
  defaultUnit?: string;
  weightFormula?: string;
}): string[] {
  const { shape, fields, displayName, defaultUnit, weightFormula } = params;
  const trimmed = shape.trim();
  if (!trimmed) return loadMaterialShapes();
  const nk = normalizeShapeKey(trimmed);
  const isBuiltIn = DEFAULT_MATERIAL_SHAPES.some((s) => normalizeShapeKey(s) === nk);

  if (displayName !== undefined) {
    saveShapeDisplayName(trimmed, displayName);
  }
  if (defaultUnit !== undefined) {
    saveShapeDefaultUnit(trimmed, defaultUnit);
  }
  if (weightFormula !== undefined) {
    saveCustomShapeFormula(trimmed, weightFormula);
  }
  if (fields !== undefined && !isBuiltIn) {
    saveCustomShapeDims(
      trimmed,
      fields.map(({ key, label, title }) => ({ key, label, title }))
    );
    deleteShapeDimDisplayNames(trimmed);
    for (const f of fields) {
      if (f.displayName.length > 0) {
        saveDimDisplayName(buildShapeDimDisplayKey(trimmed, f.label), f.displayName);
      }
    }
  }
  return loadMaterialShapes();
}

export function loadMaterialUnits(): string[] {
  return sortCatalogItems(
    mergeUniqueCaseInsensitive(DEFAULT_MATERIAL_UNITS, readStringList(CUSTOM_UNITS_KEY))
  );
}

export function loadMaterialUnitsByRecent(): string[] {
  const all = loadMaterialUnits();
  const pinnedKg = all.filter((u) => normalizeUnitKey(u) === 'kg');
  const others = all.filter((u) => normalizeUnitKey(u) !== 'kg');
  return [...pinnedKg, ...sortItemsByRecent(others, loadRecentMaterialUnits(), normalizeUnitKey)];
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
  { key: 'ID', label: 'ID', title: 'Đường kính trong' },
  { key: 'T', label: 'T', title: 'Độ dày thành ống' },
  { key: 'L', label: 'L', title: 'Chiều dài' },
];

const OVAL_PIPE_FIELDS: DimensionField[] = [
  { key: 'A', label: 'A', title: 'Chiều rộng phủ bì của ống' },
  { key: 'B', label: 'B', title: 'Chiều cao phủ bì của ống' },
  { key: 'T', label: 'T', title: 'Độ dày thành ống' },
  { key: 'L', label: 'L', title: 'Chiều dài cây ống' },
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
  const isPipe = normalizeShapeKey(shape) === 'ong';
  const pipeHasMatchingOdAndT =
    isPipe &&
    Boolean(curNorm.get('od')) &&
    Boolean(curNorm.get('t')) &&
    curNorm.get('od') === recNorm.get('od') &&
    curNorm.get('t') === recNorm.get('t');
  let comparedAny = false;
  for (const field of fields) {
    const k = field.key.toLowerCase();
    const cv = curNorm.get(k) ?? '';
    const rv = recNorm.get(k) ?? '';
    // Keep matching legacy pipe rows (no ID column) when OD and T already match
    if (k === 'id' && pipeHasMatchingOdAndT && (!cv || !rv)) {
      continue;
    }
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
    case 'ong oval (elip)':
    case 'ong oval (vien nhong)':
      return OVAL_PIPE_FIELDS;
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

export interface DimensionCatalogEntry {
  key: string;
  normalizedKey: string;
  label: string;
  title: string;
  usedBy: string[];
}

export function getAllDimensionFieldsCatalog(shapes?: readonly string[]): DimensionCatalogEntry[] {
  const shapeList = shapes ?? loadMaterialShapes();
  const map = new Map<string, DimensionCatalogEntry>();
  for (const shape of shapeList) {
    const fields = getDimensionFieldsForShape(shape);
    for (const field of fields) {
      const normKey = normalizeDimKey(field.key || field.label);
      if (!normKey) continue;
      const existing = map.get(normKey);
      if (existing) {
        if (!existing.usedBy.includes(shape)) {
          existing.usedBy.push(shape);
        }
        if (!existing.title && field.title) {
          existing.title = field.title;
        }
      } else {
        map.set(normKey, {
          key: field.key,
          normalizedKey: normKey,
          label: field.label,
          title: field.title,
          usedBy: [shape],
        });
      }
    }
  }
  return Array.from(map.values());
}

export function buildAutoProductNameParts(params: {
  shape?: string | undefined;
  grade?: string | undefined;
  dims?: Record<string, string> | undefined;
  gradeDisplayNames?: Record<string, string> | undefined;
  shapeDisplayNames?: Record<string, string> | undefined;
  dimDisplayNames?: Record<string, string> | undefined;
}): { headerText: string; sizeText: string } {
  const { shape, grade, dims } = params;
  const gradeMap = params.gradeDisplayNames ?? loadGradeDisplayNamesMap();
  const shapeMap = params.shapeDisplayNames ?? loadShapeDisplayNamesMap();
  const dimMap = params.dimDisplayNames ?? loadDimDisplayNamesMap();

  const headerParts: string[] = [];

  const cleanShape = (shape ?? '').trim();
  const normShape = normalizeShapeKey(cleanShape);
  if (cleanShape) {
    const shapeLabel = (shapeMap[normShape] ?? '').trim();
    if (shapeLabel) {
      headerParts.push(shapeLabel);
    }
  }

  const cleanGrade = (grade ?? '').trim();
  if (cleanGrade) {
    const gradeLabel = (gradeMap[normalizeGradeKey(cleanGrade)] ?? '').trim();
    if (gradeLabel) {
      headerParts.push(gradeLabel);
    }
  }

  const headerText = headerParts.join(' ').replace(/\s+/g, ' ').trim();
  let sizeText = '';

  if (cleanShape && dims) {
    const fields = getDimensionFieldsForShape(cleanShape);
    const isUChannel = normShape === 'u';
    const twRaw = isUChannel ? (dims['Tw'] ?? '').trim() : '';
    const tfRaw = isUChannel ? (dims['Tf'] ?? '').trim() : '';
    const skipTfBecauseEqual =
      isUChannel &&
      Boolean(twRaw) &&
      Boolean(tfRaw) &&
      normalizeDimValue(twRaw) === normalizeDimValue(tfRaw);

    const isPipe = normShape === 'ong';
    const hasPipeThickness = isPipe && Boolean((dims['T'] ?? '').trim());

    const sizeSegments: string[] = [];
    for (const field of fields) {
      if (skipTfBecauseEqual && field.key === 'Tf') {
        continue;
      }
      if (hasPipeThickness && field.key === 'ID') {
        continue;
      }
      const val = (dims[field.key] ?? '').trim();
      if (!val) continue;
      const dimLabel = getDimDisplayName(cleanShape, field.key, field.label, dimMap);
      sizeSegments.push(`${dimLabel}${val}`);
    }

    if (sizeSegments.length > 0) {
      const joinedSize = sizeSegments.join('');
      sizeText = /mm$/i.test(joinedSize) ? joinedSize : `${joinedSize}mm`;
    }
  }

  return { headerText, sizeText };
}

export function buildAutoProductName(params: {
  shape?: string | undefined;
  grade?: string | undefined;
  dims?: Record<string, string> | undefined;
  gradeDisplayNames?: Record<string, string> | undefined;
  shapeDisplayNames?: Record<string, string> | undefined;
  dimDisplayNames?: Record<string, string> | undefined;
}): string {
  const { headerText, sizeText } = buildAutoProductNameParts(params);
  if (headerText && sizeText) {
    const normShape = normalizeShapeKey((params.shape ?? '').trim());
    const isWeldingRod = normShape === 'que han' || normShape.includes('que han');
    return isWeldingRod ? `${headerText} - ${sizeText}` : `${headerText}: ${sizeText}`;
  }
  return headerText || sizeText;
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
  const parsed = parseVietnameseNumberLiteral(raw);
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
  const num = parseVietnameseNumberLiteral(raw ?? '');
  return Number.isFinite(num) && num > 0 ? num : null;
}

function formatPipeDimValue(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded);
}

/**
 * Updates a dimension field and, for pipe (`Ống`), keeps `ID` and `T` synchronized:
 * - Editing `ID` calculates `T = (OD - ID) / 2` (when `OD > ID`)
 * - Editing `T` calculates `ID = OD - 2 * T` (when `OD > 2 * T`)
 * - Editing `OD` recalculates `ID` (if `T` is set) or `T` (if `ID` is set)
 */
export function applyDimensionChangeWithPipeCalc(
  shape: string | undefined,
  prevDims: Record<string, string> | undefined,
  dimKey: string,
  value: string
): Record<string, string> {
  const nextDims: Record<string, string> = {
    ...(prevDims ?? {}),
    [dimKey]: value,
  };
  if (normalizeShapeKey(shape) !== 'ong') {
    return nextDims;
  }

  const od = parseDimNumber(nextDims['OD']);
  if (od === null) return nextDims;

  if (dimKey === 'ID') {
    const id = parseDimNumber(value);
    if (id !== null && od > id) {
      nextDims['T'] = formatPipeDimValue((od - id) / 2);
    }
  } else if (dimKey === 'T') {
    const t = parseDimNumber(value);
    if (t !== null && od > 2 * t) {
      nextDims['ID'] = formatPipeDimValue(od - 2 * t);
    }
  } else if (dimKey === 'OD') {
    const t = parseDimNumber(nextDims['T']);
    if (t !== null && od > 2 * t) {
      nextDims['ID'] = formatPipeDimValue(od - 2 * t);
    } else {
      const id = parseDimNumber(nextDims['ID']);
      if (id !== null && od > id) {
        nextDims['T'] = formatPipeDimValue((od - id) / 2);
      }
    }
  }

  return nextDims;
}

type FormulaToken =
  | { type: 'num'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '^' }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'sep' };

function tokenizeWeightFormula(rawExpr: string): FormulaToken[] {
  const tokens: FormulaToken[] = [];
  let i = 0;
  while (i < rawExpr.length) {
    const ch = rawExpr[i] ?? '';
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(rawExpr[i + 1] ?? ''))) {
      const start = i;
      while (i < rawExpr.length && /[\d.]/.test(rawExpr[i] ?? '')) i += 1;
      const num = Number.parseFloat(rawExpr.slice(start, i));
      if (!Number.isFinite(num)) throw new Error('Số không hợp lệ trong công thức.');
      tokens.push({ type: 'num', value: num });
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < rawExpr.length && /[A-Za-z0-9_]/.test(rawExpr[i] ?? '')) i += 1;
      tokens.push({ type: 'ident', value: rawExpr.slice(start, i).toUpperCase() });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i += 1;
      continue;
    }
    if (ch === ',' || ch === ';') {
      tokens.push({ type: 'sep' });
      i += 1;
      continue;
    }
    throw new Error(`Ký tự không hợp lệ "${ch}" trong công thức.`);
  }
  return tokens;
}

const WEIGHT_FORMULA_FUNCS = new Set(['PI', 'SQRT', 'ABS', 'POW', 'ROUND', 'MIN', 'MAX']);

function evalWeightFormulaTokens(
  tokens: FormulaToken[],
  resolveVar: (name: string) => number | null
): { value: number | null; missingVar: boolean } {
  let pos = 0;
  let missingVar = false;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): number => {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { type: 'op'; value: '+' | '-' }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseUnary();
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[*/]$/)) {
      const op = (consume() as { type: 'op'; value: '*' | '/' }).value;
      const right = parseUnary();
      if (op === '/') {
        if (right === 0) {
          if (missingVar) return 0;
          throw new Error('Không thể chia cho 0.');
        }
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  };

  const parseUnary = (): number => {
    const t = peek();
    if (t?.type === 'op' && (t.value === '+' || t.value === '-')) {
      consume();
      const v = parseUnary();
      return t.value === '-' ? -v : v;
    }
    return parsePower();
  };

  const parsePower = (): number => {
    const base = parsePrimary();
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      consume();
      const exp = parseUnary();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parsePrimary = (): number => {
    const t = peek();
    if (!t) throw new Error('Công thức chưa đầy đủ.');
    if (t.type === 'num') {
      consume();
      return t.value;
    }
    if (t.type === 'paren' && t.value === '(') {
      consume();
      const v = parseExpr();
      const close = consume();
      if (close?.type !== 'paren' || close.value !== ')') {
        throw new Error('Thiếu dấu đóng ngoặc ")".');
      }
      return v;
    }
    if (t.type === 'ident') {
      consume();
      const next = peek();
      if (next?.type === 'paren' && next.value === '(') {
        const fnName = t.value;
        consume();
        const args: number[] = [];
        if (!(peek()?.type === 'paren' && (peek() as { value: string }).value === ')')) {
          args.push(parseExpr());
          while (peek()?.type === 'sep') {
            consume();
            args.push(parseExpr());
          }
        }
        const close = consume();
        if (close?.type !== 'paren' || close.value !== ')') {
          throw new Error(`Thiếu dấu ")" sau hàm ${fnName}().`);
        }
        switch (fnName) {
          case 'PI':
            if (args.length !== 0) throw new Error('Hàm PI() không nhận tham số.');
            return Math.PI;
          case 'SQRT':
            if (args.length !== 1) throw new Error('Hàm SQRT(x) cần 1 tham số.');
            return Math.sqrt(Math.max(0, args[0] ?? 0));
          case 'ABS':
            if (args.length !== 1) throw new Error('Hàm ABS(x) cần 1 tham số.');
            return Math.abs(args[0] ?? 0);
          case 'POW':
            if (args.length !== 2) throw new Error('Hàm POW(a, b) cần 2 tham số.');
            return Math.pow(args[0] ?? 0, args[1] ?? 0);
          case 'ROUND': {
            if (args.length < 1 || args.length > 2) throw new Error('Hàm ROUND(x, n) cần 1–2 tham số.');
            const f = Math.pow(10, Math.trunc(args[1] ?? 0));
            return Math.round((args[0] ?? 0) * f) / f;
          }
          case 'MIN':
            if (args.length === 0) throw new Error('Hàm MIN() cần ít nhất 1 tham số.');
            return Math.min(...args);
          case 'MAX':
            if (args.length === 0) throw new Error('Hàm MAX() cần ít nhất 1 tham số.');
            return Math.max(...args);
          default:
            throw new Error(`Không hỗ trợ hàm ${fnName}(). Dùng PI(), SQRT(), ABS(), POW(), ROUND(), MIN(), MAX().`);
        }
      }
      if (t.value === 'PI') {
        throw new Error('Hãy viết PI() theo kiểu hàm Excel (có dấu ngoặc).');
      }
      const val = resolveVar(t.value);
      if (val === null) {
        missingVar = true;
        return 0;
      }
      return val;
    }
    throw new Error('Công thức không hợp lệ.');
  };

  const result = parseExpr();
  if (pos < tokens.length) throw new Error('Công thức có phần dư không hợp lệ.');
  if (missingVar || !Number.isFinite(result)) return { value: null, missingVar };
  return { value: result, missingVar: false };
}

function normalizeWeightFormulaExpr(raw: string): string {
  return raw
    .trim()
    .replace(/^=/, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/–|−/g, '-')
    .trim();
}

export function validateCustomShapeWeightFormula(
  formula: string,
  allowedFieldLabels: readonly string[]
): string | null {
  const expr = normalizeWeightFormulaExpr(formula);
  if (!expr) return null;
  const allowedVars = new Set(['KLR', ...allowedFieldLabels.map((l) => l.trim().toUpperCase())]);
  try {
    const tokens = tokenizeWeightFormula(expr);
    if (tokens.length === 0) return null;
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok?.type !== 'ident') continue;
      const next = tokens[i + 1];
      const isCall = next?.type === 'paren' && next.value === '(';
      if (isCall) {
        if (!WEIGHT_FORMULA_FUNCS.has(tok.value)) {
          return `Không hỗ trợ hàm ${tok.value}().`;
        }
      } else if (tok.value === 'PI') {
        return 'Hãy viết PI() theo kiểu hàm Excel (có dấu ngoặc).';
      } else if (!allowedVars.has(tok.value)) {
        return `Biến "${tok.value}" chưa khớp với ký hiệu ô kích thước nào (hoặc KLR).`;
      }
    }
    evalWeightFormulaTokens(tokens, () => 1);
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : 'Công thức không hợp lệ.';
  }
}

export function evaluateCustomShapeWeightFormula(
  formula: string,
  dims: Record<string, string>,
  densityInput?: string | number
): number | null {
  const expr = normalizeWeightFormulaExpr(formula);
  if (!expr) return null;
  const dimLookup = new Map<string, number>();
  for (const [k, v] of Object.entries(dims)) {
    const num = parseDimNumber(v);
    if (num !== null) {
      dimLookup.set(k.trim().toUpperCase(), num);
    }
  }
  const klr = parseDimNumber(densityInput);
  try {
    const tokens = tokenizeWeightFormula(expr);
    if (tokens.length === 0) return null;
    const { value, missingVar } = evalWeightFormulaTokens(tokens, (name) => {
      if (name === 'KLR') return klr;
      return dimLookup.get(name) ?? null;
    });
    if (missingVar || value === null || !Number.isFinite(value) || value <= 0) {
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

export function computePieceWeightKg(
  shape?: string,
  dims?: Record<string, string>,
  densityInput?: string | number
): { weightKg: number | null; unit: 'kg/PCS' | 'kg/m' | null } {
  if (!shape || !dims) return { weightKg: null, unit: null };

  // Custom formula saved for this shape runs directly (no implicit KLR / 1,000,000)
  const customFormula = getCustomShapeFormula(shape);
  if (customFormula) {
    const computed = evaluateCustomShapeWeightFormula(customFormula, dims, densityInput);
    return computed !== null
      ? { weightKg: computed, unit: 'kg/PCS' }
      : { weightKg: null, unit: null };
  }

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
      const rawT = dVal('T');
      const ID = dVal('ID');
      const T = rawT ?? (OD && ID && OD > ID ? (OD - ID) / 2 : null);
      const L = dVal('L');
      if (OD && T && L && OD > T) {
        volumeMm3 = Math.PI * (OD - T) * T * L;
      }
      break;
    }
    case 'ong oval (elip)': {
      const A = dVal('A');
      const B = dVal('B');
      const T = dVal('T');
      const L = dVal('L');
      if (A && B && T && L) {
        const aOut = A / 2;
        const bOut = B / 2;
        const aIn = Math.max(0, aOut - T);
        const bIn = Math.max(0, bOut - T);
        volumeMm3 = Math.PI * (aOut * bOut - aIn * bIn) * L;
      }
      break;
    }
    case 'ong oval (vien nhong)': {
      const A = dVal('A');
      const B = dVal('B');
      const T = dVal('T');
      const L = dVal('L');
      if (A && B && T && L) {
        const major = Math.max(A, B);
        const minor = Math.min(A, B);
        const outerRect = (major - minor) * minor;
        const outerCircle = Math.PI * (minor / 2) * (minor / 2);
        const innerMinor = Math.max(0, minor - 2 * T);
        const innerMajor = Math.max(0, major - 2 * T);
        const innerRect = innerMinor > 0 ? (innerMajor - innerMinor) * innerMinor : 0;
        const innerCircle = Math.PI * (innerMinor / 2) * (innerMinor / 2);
        volumeMm3 = (outerRect + outerCircle - (innerRect + innerCircle)) * L;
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

