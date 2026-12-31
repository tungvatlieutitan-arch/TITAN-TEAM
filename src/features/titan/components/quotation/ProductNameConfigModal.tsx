import { RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  buildAutoProductName,
  buildShapeDimDisplayKey,
  deleteMaterialGrade,
  deleteMaterialShape,
  getDimensionFieldsForShape,
  loadDimDisplayNamesMap,
  loadGradeDisplayNamesMap,
  loadMaterialGrades,
  loadMaterialShapes,
  loadMaterialUnits,
  loadShapeDefaultUnitsMap,
  loadShapeDisplayNamesMap,
  normalizeDimKey,
  normalizeGradeKey,
  normalizeShapeKey,
  saveDimDisplayNamesMap,
  saveGradeDisplayNamesMap,
  saveShapeDefaultUnitsMap,
  saveShapeDisplayNamesMap,
} from '../../utils/materialCatalog';

type ConfigTab = 'grades' | 'shapes' | 'sizes';

interface ProductNameConfigModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export function ProductNameConfigModal({ open, onClose, onSaved }: ProductNameConfigModalProps) {
  const [activeTab, setActiveTab] = useState<ConfigTab>('grades');
  const [searchQuery, setSearchQuery] = useState('');

  const [grades, setGrades] = useState<string[]>([]);
  const [shapes, setShapes] = useState<string[]>([]);
  const [units, setUnits] = useState<string[]>([]);

  const [gradeDisplayNames, setGradeDisplayNames] = useState<Record<string, string>>({});
  const [shapeDisplayNames, setShapeDisplayNames] = useState<Record<string, string>>({});
  const [shapeDefaultUnits, setShapeDefaultUnits] = useState<Record<string, string>>({});
  const [dimDisplayNames, setDimDisplayNames] = useState<Record<string, string>>({});

  const [deletedGrades, setDeletedGrades] = useState<string[]>([]);
  const [deletedShapes, setDeletedShapes] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setGrades(loadMaterialGrades());
    setShapes(loadMaterialShapes());
    setUnits(loadMaterialUnits());
    setGradeDisplayNames(loadGradeDisplayNamesMap());
    setShapeDisplayNames(loadShapeDisplayNamesMap());
    setShapeDefaultUnits(loadShapeDefaultUnitsMap());
    setDimDisplayNames(loadDimDisplayNamesMap());
    setDeletedGrades([]);
    setDeletedShapes([]);
    setSearchQuery('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const shapeSizeGroups = useMemo(() => {
    return shapes
      .map((shape) => ({
        shape,
        normShape: normalizeShapeKey(shape),
        fields: getDimensionFieldsForShape(shape),
      }))
      .filter((group) => group.fields.length > 0);
  }, [shapes]);

  const normQuery = searchQuery.trim().toLocaleLowerCase('vi');

  const filteredGrades = useMemo(() => {
    if (!normQuery) return grades;
    return grades.filter((g) => {
      const display = gradeDisplayNames[normalizeGradeKey(g)] ?? '';
      return (
        g.toLocaleLowerCase('vi').includes(normQuery) ||
        display.toLocaleLowerCase('vi').includes(normQuery)
      );
    });
  }, [grades, gradeDisplayNames, normQuery]);

  const filteredShapes = useMemo(() => {
    if (!normQuery) return shapes;
    return shapes.filter((s) => {
      const nk = normalizeShapeKey(s);
      const display = shapeDisplayNames[nk] ?? '';
      const unit = shapeDefaultUnits[nk] ?? '';
      return (
        s.toLocaleLowerCase('vi').includes(normQuery) ||
        display.toLocaleLowerCase('vi').includes(normQuery) ||
        unit.toLocaleLowerCase('vi').includes(normQuery)
      );
    });
  }, [shapes, shapeDisplayNames, shapeDefaultUnits, normQuery]);

  const filteredShapeSizeGroups = useMemo(() => {
    if (!normQuery) return shapeSizeGroups;
    return shapeSizeGroups.filter((group) => {
      if (group.shape.toLocaleLowerCase('vi').includes(normQuery)) return true;
      return group.fields.some((f) => {
        const scopedKey = buildShapeDimDisplayKey(group.shape, f.key);
        const display = dimDisplayNames[scopedKey] ?? dimDisplayNames[normalizeDimKey(f.key)] ?? '';
        return (
          f.label.toLocaleLowerCase('vi').includes(normQuery) ||
          f.title.toLocaleLowerCase('vi').includes(normQuery) ||
          display.toLocaleLowerCase('vi').includes(normQuery)
        );
      });
    });
  }, [shapeSizeGroups, dimDisplayNames, normQuery]);

  const previewExample = useMemo(() => {
    const sampleShape = shapeSizeGroups[0]?.shape ?? shapes[0];
    const sampleGrade = grades[0];
    const sampleDims: Record<string, string> = {};
    if (sampleShape) {
      const fields = getDimensionFieldsForShape(sampleShape).slice(0, 3);
      const samples = ['5', '1220', '2440'];
      fields.forEach((f, idx) => {
        sampleDims[f.key] = samples[idx] ?? '100';
      });
    }
    return buildAutoProductName({
      shape: sampleShape,
      grade: sampleGrade,
      dims: sampleDims,
      gradeDisplayNames,
      shapeDisplayNames,
      dimDisplayNames,
    });
  }, [shapeSizeGroups, shapes, grades, gradeDisplayNames, shapeDisplayNames, dimDisplayNames]);

  if (!open) return null;

  function handleMarkDeleteGrade(grade: string) {
    setGrades((prev) => prev.filter((g) => g !== grade));
    setDeletedGrades((prev) => (prev.includes(grade) ? prev : [...prev, grade]));
  }

  function handleMarkDeleteShape(shape: string) {
    setShapes((prev) => prev.filter((s) => s !== shape));
    setDeletedShapes((prev) => (prev.includes(shape) ? prev : [...prev, shape]));
  }

  function handleUndoDeleted() {
    setGrades(loadMaterialGrades());
    setShapes(loadMaterialShapes());
    setDeletedGrades([]);
    setDeletedShapes([]);
  }

  function handleSave() {
    for (const g of deletedGrades) {
      deleteMaterialGrade(g);
    }
    for (const s of deletedShapes) {
      deleteMaterialShape(s);
    }

    const deletedGradeKeys = new Set(deletedGrades.map(normalizeGradeKey));
    const nextGradeNames: Record<string, string> = {};
    for (const [k, v] of Object.entries(gradeDisplayNames)) {
      if (!deletedGradeKeys.has(normalizeGradeKey(k)) && v.trim()) {
        nextGradeNames[k] = v.trim();
      }
    }

    const deletedShapeKeys = new Set(deletedShapes.map(normalizeShapeKey));
    const nextShapeNames: Record<string, string> = {};
    const nextShapeUnits: Record<string, string> = {};
    for (const [k, v] of Object.entries(shapeDisplayNames)) {
      if (!deletedShapeKeys.has(normalizeShapeKey(k)) && v.trim()) {
        nextShapeNames[k] = v.trim();
      }
    }
    for (const [k, v] of Object.entries(shapeDefaultUnits)) {
      if (!deletedShapeKeys.has(normalizeShapeKey(k)) && v.trim()) {
        nextShapeUnits[k] = v.trim();
      }
    }

    const nextDimNames: Record<string, string> = {};
    for (const group of shapeSizeGroups) {
      if (deletedShapeKeys.has(group.normShape)) continue;
      for (const field of group.fields) {
        const scopedKey = buildShapeDimDisplayKey(group.shape, field.key);
        const hasScoped = Object.prototype.hasOwnProperty.call(dimDisplayNames, scopedKey);
        const val = hasScoped
          ? (dimDisplayNames[scopedKey] ?? '')
          : (dimDisplayNames[normalizeDimKey(field.key)] ?? '');
        if (val.length > 0) {
          nextDimNames[scopedKey] = val;
        }
      }
    }

    saveGradeDisplayNamesMap(nextGradeNames);
    saveShapeDisplayNamesMap(nextShapeNames);
    saveShapeDefaultUnitsMap(nextShapeUnits);
    saveDimDisplayNamesMap(nextDimNames);

    onSaved();
    onClose();
  }

  const deletedCount = deletedGrades.length + deletedShapes.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-name-config-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 p-3 backdrop-blur-[1px] sm:p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#DCE6EA] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#DCE6EA] px-5 py-4">
          <div className="min-w-0">
            <h3 id="product-name-config-title" className="text-base font-bold text-[#16232E]">
              Thiết lập tên sản phẩm
            </h3>
            <p className="mt-0.5 text-xs text-[#556877]">
              Tự ghép <span className="font-semibold text-[#16232E]">Tên sản phẩm / Quy cách</span>:
              Dạng vật liệu Mác vật liệu: Size (kết thúc bằng{' '}
              <span className="font-semibold text-[#16232E]">mm</span>).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thiết lập tên sản phẩm"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#556877] hover:bg-[#EFF5F7] hover:text-[#16232E]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs + Search */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#DCE6EA] bg-[#F6FAFB] px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EFF5F7] p-1">
            {(
              [
                { id: 'grades', label: `Mác vật liệu (${grades.length})` },
                { id: 'shapes', label: `Dạng vật liệu (${shapes.length})` },
                { id: 'sizes', label: `Size theo dạng (${shapeSizeGroups.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-white text-[#0C7568] shadow-xs'
                    : 'text-[#556877] hover:text-[#16232E]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-56">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8496A4]"
              aria-hidden="true"
            />
            <input
              type="text"
              placeholder="Tìm nhanh…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-8 w-full rounded-md border border-[#DCE6EA] bg-white pl-8 pr-2.5 text-xs text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>
        </div>

        {/* Content */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {deletedCount > 0 && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6DBBA] bg-[#F7F2E3] px-3 py-2 text-xs text-[#57431F]">
              <span>
                Đang đánh dấu xóa <strong className="font-semibold">{deletedCount}</strong> mục (khi
                bấm Lưu thiết lập sẽ xóa cả phần đặt tên và size đi kèm).
              </span>
              <button
                type="button"
                onClick={handleUndoDeleted}
                className="inline-flex items-center gap-1 rounded border border-[#D8C592] bg-white px-2 py-1 text-[11px] font-semibold text-[#57431F] hover:bg-[#FFFBF0]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Khôi phục mục đã xóa</span>
              </button>
            </div>
          )}

          {activeTab === 'grades' && (
            <div className="space-y-2">
              <div className="hidden grid-cols-[140px_minmax(0,1fr)_40px] gap-3 px-2 text-[11px] font-semibold text-[#556877] sm:grid">
                <span>Mác vật liệu</span>
                <span>Tên đầy đủ (hiện trên Tên sản phẩm / quy cách)</span>
                <span className="text-center">Xóa</span>
              </div>
              {filteredGrades.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#556877]">
                  Không tìm thấy Mác vật liệu phù hợp.
                </p>
              ) : (
                filteredGrades.map((grade) => {
                  const nk = normalizeGradeKey(grade);
                  return (
                    <div
                      key={grade}
                      className="grid items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3 py-2 sm:grid-cols-[140px_minmax(0,1fr)_40px] sm:gap-3"
                    >
                      <div className="flex items-center justify-between sm:block">
                        <span className="text-sm font-semibold text-[#16232E]">{grade}</span>
                        <button
                          type="button"
                          onClick={() => handleMarkDeleteGrade(grade)}
                          aria-label={`Xóa mác ${grade}`}
                          title={`Xóa mác ${grade}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#8496A4] hover:bg-[#FDF2F0] hover:text-[#C93B2B] sm:hidden"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                      <input
                        type="text"
                        placeholder={`Gợi ý: ${grade} (để trống nếu không hiện, VD: Inox ${grade})`}
                        value={gradeDisplayNames[nk] ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setGradeDisplayNames((prev) => ({ ...prev, [nk]: val }));
                        }}
                        className="h-9 w-full rounded border border-[#DCE6EA] bg-[#F6FAFB] px-2.5 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleMarkDeleteGrade(grade)}
                        aria-label={`Xóa mác ${grade}`}
                        title={`Xóa mác ${grade}`}
                        className="hidden h-8 w-8 items-center justify-center rounded-md text-[#8496A4] hover:bg-[#FDF2F0] hover:text-[#C93B2B] sm:inline-flex"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'shapes' && (
            <div className="space-y-2">
              <div className="hidden grid-cols-[120px_minmax(0,1fr)_130px_40px] gap-3 px-2 text-[11px] font-semibold text-[#556877] sm:grid">
                <span>Dạng vật liệu</span>
                <span>Tên đầy đủ (ghép vào Tên SP)</span>
                <span>ĐVT tự động</span>
                <span className="text-center">Xóa</span>
              </div>
              <datalist id="product-name-config-units">
                {units.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
              {filteredShapes.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#556877]">
                  Không tìm thấy Dạng vật liệu phù hợp.
                </p>
              ) : (
                filteredShapes.map((shape) => {
                  const nk = normalizeShapeKey(shape);
                  return (
                    <div
                      key={shape}
                      className="grid items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3 py-2 sm:grid-cols-[120px_minmax(0,1fr)_130px_40px] sm:gap-3"
                    >
                      <div className="flex items-center justify-between sm:block">
                        <span className="text-sm font-semibold text-[#16232E]">{shape}</span>
                        <button
                          type="button"
                          onClick={() => handleMarkDeleteShape(shape)}
                          aria-label={`Xóa dạng ${shape}`}
                          title={`Xóa dạng ${shape}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#8496A4] hover:bg-[#FDF2F0] hover:text-[#C93B2B] sm:hidden"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                      <input
                        type="text"
                        placeholder={`Gợi ý: ${shape} (để trống nếu không hiện)`}
                        value={shapeDisplayNames[nk] ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setShapeDisplayNames((prev) => ({ ...prev, [nk]: val }));
                        }}
                        className="h-9 w-full rounded border border-[#DCE6EA] bg-[#F6FAFB] px-2.5 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                      />
                      <input
                        type="text"
                        list="product-name-config-units"
                        placeholder="VD: Tấm, Cây…"
                        value={shapeDefaultUnits[nk] ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setShapeDefaultUnits((prev) => ({ ...prev, [nk]: val }));
                        }}
                        className="h-9 w-full rounded border border-[#DCE6EA] bg-[#F6FAFB] px-2.5 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleMarkDeleteShape(shape)}
                        aria-label={`Xóa dạng ${shape}`}
                        title={`Xóa dạng ${shape}`}
                        className="hidden h-8 w-8 items-center justify-center rounded-md text-[#8496A4] hover:bg-[#FDF2F0] hover:text-[#C93B2B] sm:inline-flex"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'sizes' && (
            <div className="space-y-4">
              {filteredShapeSizeGroups.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#556877]">
                  Không tìm thấy Dạng / Size vật liệu phù hợp.
                </p>
              ) : (
                filteredShapeSizeGroups.map((group) => {
                  const sampleDims: Record<string, string> = {};
                  const sampleVals = ['5', '100', '200', '3', '6000'];
                  group.fields.forEach((f, idx) => {
                    sampleDims[f.key] = sampleVals[idx] ?? '10';
                  });
                  const shapePreview = buildAutoProductName({
                    shape: group.shape,
                    dims: sampleDims,
                    shapeDisplayNames,
                    dimDisplayNames,
                  });
                  return (
                    <div
                      key={group.shape}
                      className="overflow-hidden rounded-lg border border-[#DCE6EA] bg-white"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE6EA] bg-[#EFF5F7] px-3.5 py-2">
                        <span className="text-sm font-bold text-[#16232E]">
                          {shapeDisplayNames[group.normShape]?.trim()
                            ? `${group.shape} (${shapeDisplayNames[group.normShape]?.trim()})`
                            : group.shape}
                        </span>
                        <span className="text-[11px] text-[#0C7568]">
                          Mẫu: <span className="font-semibold">{shapePreview}</span>
                        </span>
                      </div>
                      <div className="divide-y divide-[#EFF5F7] p-2">
                        {group.fields.map((field) => {
                          const scopedKey = buildShapeDimDisplayKey(group.shape, field.key);
                          const hasScoped = Object.prototype.hasOwnProperty.call(
                            dimDisplayNames,
                            scopedKey
                          );
                          const fallbackVal = dimDisplayNames[normalizeDimKey(field.key)] ?? '';
                          const inputVal = hasScoped ? (dimDisplayNames[scopedKey] ?? '') : fallbackVal;
                          return (
                            <div
                              key={scopedKey}
                              className="grid items-center gap-2 px-1.5 py-1.5 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-3"
                            >
                              <div className="text-sm text-[#16232E]">
                                <span className="font-semibold">{field.label}</span>
                                {field.title && field.title !== field.label ? (
                                  <span className="text-xs text-[#556877]"> · {field.title}</span>
                                ) : null}
                              </div>
                              <input
                                type="text"
                                placeholder={`Gợi ý: ${field.label} (để trống nếu không hiện, VD: Phi , x…)`}
                                value={inputVal}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDimDisplayNames((prev) => ({
                                    ...prev,
                                    [scopedKey]: val,
                                  }));
                                }}
                                className="h-9 w-full rounded border border-[#DCE6EA] bg-[#F6FAFB] px-2.5 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Footer with live example */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DCE6EA] bg-[#F6FAFB] px-5 py-3">
          <div className="min-w-0 flex-1 text-xs text-[#556877]">
            <span>Ví dụ ghép tên: </span>
            <span className="font-semibold text-[#0C7568]">
              {previewExample || 'Chưa có dữ liệu mẫu'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7]"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex h-9 items-center rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0C7568]"
            >
              Lưu thiết lập
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
