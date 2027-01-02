import { AlertTriangle, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  loadCustomShapeEditorData,
  type CustomShapeEditorData,
} from '../../utils/materialCatalog';

export interface CustomGradeModalState {
  itemId: string;
  name: string;
  displayName: string;
  density: string;
  error: string;
}

export interface CustomShapeModalState {
  itemId: string;
  name: string;
  displayName: string;
  defaultUnit: string;
  weightFormula: string;
  fields: Array<{ id: string; label: string; title: string; displayName: string }>;
  error: string;
}

export interface CustomUnitModalState {
  itemId: string;
  name: string;
  error: string;
}

interface CustomCatalogModalsProps {
  customGradeModal: CustomGradeModalState | null;
  customShapeModal: CustomShapeModalState | null;
  customUnitModal: CustomUnitModalState | null;
  materialGrades?: string[];
  materialShapes?: string[];
  editableCustomShapes?: string[];
  materialUnits?: string[];
  missingLinksWarning?: string | null;
  onChangeGradeModal: (
    updater: (prev: CustomGradeModalState | null) => CustomGradeModalState | null
  ) => void;
  onSaveGradeModal: () => void;
  onDeleteGrade?: (grade: string) => void;
  onCloseGradeModal: () => void;
  onChangeShapeModal: (
    updater: (prev: CustomShapeModalState | null) => CustomShapeModalState | null
  ) => void;
  onAddShapeFieldRow: () => void;
  onSaveShapeModal: () => void;
  onSaveEditedShape?: (data: CustomShapeEditorData) => string | null;
  onDeleteShape?: (shape: string) => void;
  onCloseShapeModal: () => void;
  onChangeUnitModal: (
    updater: (prev: CustomUnitModalState | null) => CustomUnitModalState | null
  ) => void;
  onSaveUnitModal: () => void;
  onCloseUnitModal: () => void;
}

export function CustomCatalogModals({
  customGradeModal,
  customShapeModal,
  customUnitModal,
  materialGrades = [],
  materialShapes = [],
  editableCustomShapes = [],
  materialUnits = [],
  missingLinksWarning = null,
  onChangeGradeModal,
  onSaveGradeModal,
  onDeleteGrade,
  onCloseGradeModal,
  onChangeShapeModal,
  onAddShapeFieldRow,
  onSaveShapeModal,
  onSaveEditedShape,
  onDeleteShape,
  onCloseShapeModal,
  onChangeUnitModal,
  onSaveUnitModal,
  onCloseUnitModal,
}: CustomCatalogModalsProps) {
  const [gradeMode, setGradeMode] = useState<'add' | 'delete'>('add');
  const [selectedGradeToDelete, setSelectedGradeToDelete] = useState('');
  const [shapeMode, setShapeMode] = useState<'add' | 'edit' | 'delete'>('add');
  const [selectedShapeToDelete, setSelectedShapeToDelete] = useState('');
  const [selectedShapeToEdit, setSelectedShapeToEdit] = useState('');
  const [editShapeData, setEditShapeData] = useState<CustomShapeEditorData | null>(null);
  const [editShapeError, setEditShapeError] = useState('');
  const isBlockedByMissingLinks = Boolean(missingLinksWarning);

  useEffect(() => {
    if (customGradeModal) {
      setGradeMode('add');
      setSelectedGradeToDelete(materialGrades[0] ?? '');
    }
  }, [customGradeModal?.itemId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (customShapeModal) {
      setShapeMode('add');
      setSelectedShapeToDelete(materialShapes[0] ?? '');
      const firstEditable = editableCustomShapes[0] ?? '';
      setSelectedShapeToEdit(firstEditable);
      setEditShapeData(firstEditable ? loadCustomShapeEditorData(firstEditable) : null);
      setEditShapeError('');
    }
  }, [customShapeModal?.itemId]); // eslint-disable-line react-hooks/exhaustive-deps

  const renderMissingLinksBanner = () =>
    missingLinksWarning ? (
      <div className="mx-5 mt-3 flex items-start gap-2 rounded-lg border border-[#F3D1CD] bg-[#FDF2F0] px-3 py-2 text-xs font-medium text-[#A22B1E]">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{missingLinksWarning}</span>
      </div>
    ) : null;

  return (
    <>
      {customGradeModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-grade-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseGradeModal();
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-xl border border-[#DCE6EA] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#DCE6EA] px-5 py-3.5">
              <h3
                id="custom-grade-modal-title"
                className="text-base font-semibold text-[#16232E]"
              >
                Quản lý Mác vật liệu
              </h3>
              <button
                type="button"
                onClick={onCloseGradeModal}
                aria-label="Đóng cửa sổ"
                className="rounded-md p-1 text-[#556877] hover:bg-[#F6FAFB] hover:text-[#16232E]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {onDeleteGrade && (
              <div className="border-b border-[#EFF5F7] bg-[#F6FAFB] px-5 py-2">
                <div className="inline-flex rounded-lg bg-[#EFF5F7] p-0.5">
                  <button
                    type="button"
                    onClick={() => setGradeMode('add')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      gradeMode === 'add'
                        ? 'bg-white text-[#0C7568] shadow-xs'
                        : 'text-[#556877] hover:text-[#16232E]'
                    }`}
                  >
                    Thêm mới
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGradeMode('delete');
                      setSelectedGradeToDelete((prev) =>
                        prev && materialGrades.includes(prev) ? prev : (materialGrades[0] ?? '')
                      );
                    }}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      gradeMode === 'delete'
                        ? 'bg-white text-[#C93B2B] shadow-xs'
                        : 'text-[#556877] hover:text-[#16232E]'
                    }`}
                  >
                    Xóa mục đã có ({materialGrades.length})
                  </button>
                </div>
              </div>
            )}

            {renderMissingLinksBanner()}

            {gradeMode === 'add' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (isBlockedByMissingLinks) return;
                  onSaveGradeModal();
                }}
                className="space-y-4 px-5 py-4"
              >
                <div>
                  <label
                    htmlFor="custom-grade-name-input"
                    className="block text-xs font-medium text-[#556877]"
                  >
                    Tên Mác vật liệu <span className="text-[#C93B2B]">*</span>
                  </label>
                  <input
                    id="custom-grade-name-input"
                    type="text"
                    autoFocus
                    placeholder="VD: 316L, Inconel 625…"
                    value={customGradeModal.name}
                    onChange={(e) =>
                      onChangeGradeModal((prev) =>
                        prev ? { ...prev, name: e.target.value, error: '' } : prev
                      )
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-grade-display-name-input"
                    className="block text-xs font-medium text-[#556877]"
                  >
                    Tên đầy đủ (tự điền vào Tên sản phẩm) — không bắt buộc
                  </label>
                  <input
                    id="custom-grade-display-name-input"
                    type="text"
                    placeholder="VD: Inox 316L, Hợp kim Inconel 625…"
                    value={customGradeModal.displayName}
                    onChange={(e) =>
                      onChangeGradeModal((prev) =>
                        prev ? { ...prev, displayName: e.target.value, error: '' } : prev
                      )
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="custom-grade-density-input"
                    className="block text-xs font-medium text-[#556877]"
                  >
                    KLR mặc định (g/cm³) — không bắt buộc
                  </label>
                  <input
                    id="custom-grade-density-input"
                    type="text"
                    inputMode="decimal"
                    placeholder="VD: 7.98"
                    value={customGradeModal.density}
                    onChange={(e) =>
                      onChangeGradeModal((prev) =>
                        prev ? { ...prev, density: e.target.value, error: '' } : prev
                      )
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 font-mono text-sm text-[#16232E] placeholder:font-sans focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                  />
                </div>
                {customGradeModal.error && (
                  <p className="rounded-md bg-[#FDECEC] px-3 py-2 text-xs font-medium text-[#C93B2B]">
                    {customGradeModal.error}
                  </p>
                )}
                <div className="flex items-center justify-end gap-2 border-t border-[#EFF5F7] pt-3">
                  <button
                    type="button"
                    onClick={onCloseGradeModal}
                    className="h-9 rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#556877] hover:bg-[#F6FAFB]"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={isBlockedByMissingLinks}
                    className="h-9 rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white hover:bg-[#0C7568] disabled:opacity-50"
                  >
                    Lưu Mác vật liệu
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4 px-5 py-4">
                <div>
                  <label
                    htmlFor="delete-grade-select"
                    className="block text-xs font-medium text-[#556877]"
                  >
                    Chọn Mác vật liệu cần xóa
                  </label>
                  <select
                    id="delete-grade-select"
                    value={selectedGradeToDelete}
                    onChange={(e) => setSelectedGradeToDelete(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#C93B2B] focus:bg-white focus:outline-none"
                  >
                    {materialGrades.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="rounded-md border border-[#F3D1CD] bg-[#FDF2F0] px-3 py-2 text-xs text-[#A22B1E]">
                  Khi xóa Mác vật liệu này, phần đặt tên đầy đủ và KLR riêng đi kèm cũng sẽ tự động
                  bị xóa.
                </p>
                <div className="flex items-center justify-end gap-2 border-t border-[#EFF5F7] pt-3">
                  <button
                    type="button"
                    onClick={onCloseGradeModal}
                    className="h-9 rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#556877] hover:bg-[#F6FAFB]"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    disabled={!selectedGradeToDelete || isBlockedByMissingLinks}
                    onClick={() => {
                      if (!selectedGradeToDelete || !onDeleteGrade || isBlockedByMissingLinks) return;
                      onDeleteGrade(selectedGradeToDelete);
                      onCloseGradeModal();
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#C93B2B] px-4 text-sm font-semibold text-white hover:bg-[#AD2F21] disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>Xóa Mác vật liệu</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {customShapeModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-shape-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseShapeModal();
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 p-4 backdrop-blur-[1px]"
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-[#DCE6EA] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#DCE6EA] px-5 py-3.5">
              <h3
                id="custom-shape-modal-title"
                className="text-base font-semibold text-[#16232E]"
              >
                Quản lý Dạng vật liệu
              </h3>
              <button
                type="button"
                onClick={onCloseShapeModal}
                aria-label="Đóng cửa sổ"
                className="rounded-md p-1 text-[#556877] hover:bg-[#F6FAFB] hover:text-[#16232E]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {(onDeleteShape || onSaveEditedShape) && (
              <div className="border-b border-[#EFF5F7] bg-[#F6FAFB] px-5 py-2">
                <div className="inline-flex flex-wrap rounded-lg bg-[#EFF5F7] p-0.5">
                  <button
                    type="button"
                    onClick={() => setShapeMode('add')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      shapeMode === 'add'
                        ? 'bg-white text-[#0C7568] shadow-xs'
                        : 'text-[#556877] hover:text-[#16232E]'
                    }`}
                  >
                    Thêm mới
                  </button>
                  {onSaveEditedShape && (
                    <button
                      type="button"
                      onClick={() => {
                        setShapeMode('edit');
                        setEditShapeError('');
                        const nextSel =
                          selectedShapeToEdit && editableCustomShapes.includes(selectedShapeToEdit)
                            ? selectedShapeToEdit
                            : (editableCustomShapes[0] ?? '');
                        setSelectedShapeToEdit(nextSel);
                        setEditShapeData(nextSel ? loadCustomShapeEditorData(nextSel) : null);
                      }}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        shapeMode === 'edit'
                          ? 'bg-white text-[#0C7568] shadow-xs'
                          : 'text-[#556877] hover:text-[#16232E]'
                      }`}
                    >
                      Sửa dạng đã thêm ({editableCustomShapes.length})
                    </button>
                  )}
                  {onDeleteShape && (
                    <button
                      type="button"
                      onClick={() => {
                        setShapeMode('delete');
                        setSelectedShapeToDelete((prev) =>
                          prev && materialShapes.includes(prev) ? prev : (materialShapes[0] ?? '')
                        );
                      }}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        shapeMode === 'delete'
                          ? 'bg-white text-[#C93B2B] shadow-xs'
                          : 'text-[#556877] hover:text-[#16232E]'
                      }`}
                    >
                      Xóa mục đã có ({materialShapes.length})
                    </button>
                  )}
                </div>
              </div>
            )}

            {renderMissingLinksBanner()}

            {shapeMode === 'add' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (isBlockedByMissingLinks) return;
                  onSaveShapeModal();
                }}
                className="flex flex-1 flex-col overflow-hidden"
              >
                <div className="space-y-4 overflow-y-auto px-5 py-4">
                  <div>
                    <label
                      htmlFor="custom-shape-name-input"
                      className="block text-xs font-medium text-[#556877]"
                    >
                      Tên Dạng vật liệu <span className="text-[#C93B2B]">*</span>
                    </label>
                    <input
                      id="custom-shape-name-input"
                      type="text"
                      autoFocus
                      placeholder="VD: Mặt bích, Bích mù, Co hàn…"
                      value={customShapeModal.name}
                      onChange={(e) =>
                        onChangeShapeModal((prev) =>
                          prev ? { ...prev, name: e.target.value, error: '' } : prev
                        )
                      }
                      className="mt-1 h-10 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_150px]">
                    <div>
                      <label
                        htmlFor="custom-shape-display-name-input"
                        className="block text-xs font-medium text-[#556877]"
                      >
                        Tên đầy đủ (tự điền vào Tên SP)
                      </label>
                      <input
                        id="custom-shape-display-name-input"
                        type="text"
                        placeholder="VD: Mặt bích hàn trượt…"
                        value={customShapeModal.displayName}
                        onChange={(e) =>
                          onChangeShapeModal((prev) =>
                            prev ? { ...prev, displayName: e.target.value, error: '' } : prev
                          )
                        }
                        className="mt-1 h-10 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="custom-shape-default-unit-input"
                        className="block text-xs font-medium text-[#556877]"
                      >
                        ĐVT tự động
                      </label>
                      <input
                        id="custom-shape-default-unit-input"
                        type="text"
                        list="custom-shape-default-units-list"
                        placeholder="VD: Cái, Bộ…"
                        value={customShapeModal.defaultUnit}
                        onChange={(e) =>
                          onChangeShapeModal((prev) =>
                            prev ? { ...prev, defaultUnit: e.target.value, error: '' } : prev
                          )
                        }
                        className="mt-1 h-10 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                      />
                      <datalist id="custom-shape-default-units-list">
                        {materialUnits.map((u) => (
                          <option key={u} value={u} />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  <div className="rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#16232E]">
                        Ô kích thước (không bắt buộc)
                      </span>
                      <button
                        type="button"
                        onClick={onAddShapeFieldRow}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[#0F8C7D] bg-white px-2.5 text-xs font-semibold text-[#0F8C7D] hover:bg-[#EBF6F4]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Thêm ô kích thước
                      </button>
                    </div>

                    {customShapeModal.fields.length === 0 ? (
                      <p className="mt-2.5 text-xs leading-relaxed text-[#556877]">
                        Nếu không thêm ô kích thước, dạng vật liệu này sẽ được hiểu là không cần nhập
                        kích thước.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        <div className="grid grid-cols-[minmax(76px,0.9fr)_minmax(110px,1.25fr)_minmax(110px,1.15fr)_32px] gap-2 px-0.5 text-[11px] font-medium text-[#556877]">
                          <span>Ký hiệu *</span>
                          <span>Mô tả</span>
                          <span>Tên Size theo dạng</span>
                          <span />
                        </div>
                        {customShapeModal.fields.map((field) => (
                          <div
                            key={field.id}
                            className="grid grid-cols-[minmax(76px,0.9fr)_minmax(110px,1.25fr)_minmax(110px,1.15fr)_32px] items-center gap-2"
                          >
                            <input
                              type="text"
                              placeholder="VD: OD, A…"
                              value={field.label}
                              onChange={(e) => {
                                const val = e.target.value;
                                onChangeShapeModal((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        error: '',
                                        fields: prev.fields.map((f) =>
                                          f.id === field.id ? { ...f, label: val } : f
                                        ),
                                      }
                                    : prev
                                );
                              }}
                              className="h-9 w-full rounded border border-[#DCE6EA] bg-white px-2.5 font-mono text-sm text-[#16232E] placeholder:font-sans focus:border-[#0F8C7D] focus:outline-none"
                            />
                            <input
                              type="text"
                              placeholder="VD: Đường kính ngoài"
                              value={field.title}
                              onChange={(e) => {
                                const val = e.target.value;
                                onChangeShapeModal((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        fields: prev.fields.map((f) =>
                                          f.id === field.id ? { ...f, title: val } : f
                                        ),
                                      }
                                    : prev
                                );
                              }}
                              className="h-9 w-full rounded border border-[#DCE6EA] bg-white px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                            />
                            <input
                              type="text"
                              placeholder="VD: Phi , x, OD…"
                              value={field.displayName}
                              onChange={(e) => {
                                const val = e.target.value;
                                onChangeShapeModal((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        fields: prev.fields.map((f) =>
                                          f.id === field.id ? { ...f, displayName: val } : f
                                        ),
                                      }
                                    : prev
                                );
                              }}
                              className="h-9 w-full rounded border border-[#DCE6EA] bg-white px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                            />
                            <button
                              type="button"
                              title="Xóa ô kích thước"
                              onClick={() =>
                                onChangeShapeModal((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        error: '',
                                        fields: prev.fields.filter((f) => f.id !== field.id),
                                      }
                                    : prev
                                )
                              }
                              className="inline-flex h-8 w-8 items-center justify-center rounded text-[#8496A4] hover:bg-[#FDECEC] hover:text-[#C93B2B]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                        <p className="pt-1 text-[11px] text-[#556877]">
                          Các ô kích thước này sẽ hiển thị khi chọn dạng này, tự ghép vào Tên sản
                          phẩm theo cột <strong>Tên Size theo dạng</strong> và tự động làm cột kích
                          thước khi lưu lên Google Sheet.
                        </p>
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="custom-shape-formula-input"
                      className="block text-xs font-medium text-[#556877]"
                    >
                      Công thức tính khối lượng (kg/PCS)
                    </label>
                    <input
                      id="custom-shape-formula-input"
                      type="text"
                      placeholder="Không bắt buộc"
                      value={customShapeModal.weightFormula}
                      onChange={(e) =>
                        onChangeShapeModal((prev) =>
                          prev ? { ...prev, weightFormula: e.target.value, error: '' } : prev
                        )
                      }
                      className="mt-1 h-10 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 font-mono text-sm text-[#16232E] placeholder:font-sans placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                    />
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[#556877]">
                      Dùng đúng ký hiệu các ô kích thước đã đặt, <code className="font-semibold">KLR</code>,
                      hàm <code className="font-semibold">PI()</code> (kiểu Excel) và các phép toán{' '}
                      <code>+ - * / ^ ( )</code>. Hệ thống tính trực tiếp theo công thức bạn nhập. VD: Ống →{' '}
                      <code className="text-[#0C7568]">PI() * (OD - T) * T * L * KLR / 1000000</code>
                    </p>
                  </div>

                  {customShapeModal.error && (
                    <p className="rounded-md bg-[#FDECEC] px-3 py-2 text-xs font-medium text-[#C93B2B]">
                      {customShapeModal.error}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-[#DCE6EA] bg-white px-5 py-3.5">
                  <button
                    type="button"
                    onClick={onCloseShapeModal}
                    className="h-9 rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#556877] hover:bg-[#F6FAFB]"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={isBlockedByMissingLinks}
                    className="h-9 rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white hover:bg-[#0C7568] disabled:opacity-50"
                  >
                    Lưu Dạng vật liệu
                  </button>
                </div>
              </form>
            ) : shapeMode === 'edit' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!editShapeData || !onSaveEditedShape || isBlockedByMissingLinks) return;
                  const err = onSaveEditedShape(editShapeData);
                  if (err) {
                    setEditShapeError(err);
                    return;
                  }
                  setEditShapeError('');
                  onCloseShapeModal();
                }}
                className="flex flex-1 flex-col overflow-hidden"
              >
                <div className="space-y-4 overflow-y-auto px-5 py-4">
                  {editableCustomShapes.length === 0 ? (
                    <p className="rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-4 py-6 text-center text-xs text-[#556877]">
                      Chưa có dạng vật liệu tự thêm hoặc có công thức riêng nào để sửa. Hãy chuyển
                      sang tab <strong>Thêm mới</strong> để tạo dạng mới.
                    </p>
                  ) : (
                    <>
                      <div>
                        <label
                          htmlFor="edit-shape-select"
                          className="block text-xs font-medium text-[#556877]"
                        >
                          Chọn Dạng vật liệu cần sửa
                        </label>
                        <select
                          id="edit-shape-select"
                          value={selectedShapeToEdit}
                          onChange={(e) => {
                            const next = e.target.value;
                            setSelectedShapeToEdit(next);
                            setEditShapeData(next ? loadCustomShapeEditorData(next) : null);
                            setEditShapeError('');
                          }}
                          className="mt-1 h-10 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                        >
                          {editableCustomShapes.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>

                      {editShapeData && (
                        <>
                          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_150px]">
                            <div>
                              <label
                                htmlFor="edit-shape-display-name"
                                className="block text-xs font-medium text-[#556877]"
                              >
                                Tên đầy đủ (tự điền vào Tên SP)
                              </label>
                              <input
                                id="edit-shape-display-name"
                                type="text"
                                value={editShapeData.displayName}
                                onChange={(e) =>
                                  setEditShapeData((prev) =>
                                    prev ? { ...prev, displayName: e.target.value } : prev
                                  )
                                }
                                className="mt-1 h-10 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor="edit-shape-default-unit"
                                className="block text-xs font-medium text-[#556877]"
                              >
                                ĐVT tự động
                              </label>
                              <input
                                id="edit-shape-default-unit"
                                type="text"
                                list="custom-shape-edit-units-list"
                                value={editShapeData.defaultUnit}
                                onChange={(e) =>
                                  setEditShapeData((prev) =>
                                    prev ? { ...prev, defaultUnit: e.target.value } : prev
                                  )
                                }
                                className="mt-1 h-10 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                              />
                              <datalist id="custom-shape-edit-units-list">
                                {materialUnits.map((u) => (
                                  <option key={u} value={u} />
                                ))}
                              </datalist>
                            </div>
                          </div>

                          <div className="rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] p-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#16232E]">
                                Ký hiệu &amp; ô kích thước
                              </span>
                              {!editShapeData.isBuiltIn && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditShapeData((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            fields: [
                                              ...prev.fields,
                                              {
                                                id: `edit-field-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                                label: '',
                                                title: '',
                                                displayName: '',
                                              },
                                            ],
                                          }
                                        : prev
                                    )
                                  }
                                  className="inline-flex h-8 items-center gap-1 rounded-md border border-[#0F8C7D] bg-white px-2.5 text-xs font-semibold text-[#0F8C7D] hover:bg-[#EBF6F4]"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  Thêm ô kích thước
                                </button>
                              )}
                            </div>

                            {editShapeData.fields.length === 0 ? (
                              <p className="mt-2.5 text-xs text-[#556877]">
                                Dạng vật liệu này chưa có ô kích thước nào.
                              </p>
                            ) : (
                              <div className="mt-3 space-y-2">
                                <div className="grid grid-cols-[minmax(76px,0.9fr)_minmax(110px,1.25fr)_minmax(110px,1.15fr)_32px] gap-2 px-0.5 text-[11px] font-medium text-[#556877]">
                                  <span>Ký hiệu *</span>
                                  <span>Mô tả</span>
                                  <span>Tên Size theo dạng</span>
                                  <span />
                                </div>
                                {editShapeData.fields.map((field) => (
                                  <div
                                    key={field.id}
                                    className="grid grid-cols-[minmax(76px,0.9fr)_minmax(110px,1.25fr)_minmax(110px,1.15fr)_32px] items-center gap-2"
                                  >
                                    <input
                                      type="text"
                                      disabled={editShapeData.isBuiltIn}
                                      placeholder="VD: OD, A…"
                                      value={field.label}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setEditShapeError('');
                                        setEditShapeData((prev) =>
                                          prev
                                            ? {
                                                ...prev,
                                                fields: prev.fields.map((f) =>
                                                  f.id === field.id ? { ...f, label: val } : f
                                                ),
                                              }
                                            : prev
                                        );
                                      }}
                                      className="h-9 w-full rounded border border-[#DCE6EA] bg-white px-2.5 font-mono text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none disabled:bg-[#EFF5F7] disabled:text-[#556877]"
                                    />
                                    <input
                                      type="text"
                                      disabled={editShapeData.isBuiltIn}
                                      placeholder="VD: Đường kính ngoài"
                                      value={field.title}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setEditShapeData((prev) =>
                                          prev
                                            ? {
                                                ...prev,
                                                fields: prev.fields.map((f) =>
                                                  f.id === field.id ? { ...f, title: val } : f
                                                ),
                                              }
                                            : prev
                                        );
                                      }}
                                      className="h-9 w-full rounded border border-[#DCE6EA] bg-white px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none disabled:bg-[#EFF5F7] disabled:text-[#556877]"
                                    />
                                    <input
                                      type="text"
                                      disabled={editShapeData.isBuiltIn}
                                      placeholder="VD: Phi , x, OD…"
                                      value={field.displayName}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setEditShapeData((prev) =>
                                          prev
                                            ? {
                                                ...prev,
                                                fields: prev.fields.map((f) =>
                                                  f.id === field.id ? { ...f, displayName: val } : f
                                                ),
                                              }
                                            : prev
                                        );
                                      }}
                                      className="h-9 w-full rounded border border-[#DCE6EA] bg-white px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none disabled:bg-[#EFF5F7] disabled:text-[#556877]"
                                    />
                                    {!editShapeData.isBuiltIn ? (
                                      <button
                                        type="button"
                                        title="Xóa ô kích thước"
                                        onClick={() => {
                                          setEditShapeError('');
                                          setEditShapeData((prev) =>
                                            prev
                                              ? {
                                                  ...prev,
                                                  fields: prev.fields.filter(
                                                    (f) => f.id !== field.id
                                                  ),
                                                }
                                              : prev
                                          );
                                        }}
                                        className="inline-flex h-8 w-8 items-center justify-center rounded text-[#8496A4] hover:bg-[#FDECEC] hover:text-[#C93B2B]"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </button>
                                    ) : (
                                      <span />
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div>
                            <label
                              htmlFor="edit-shape-formula-input"
                              className="block text-xs font-medium text-[#556877]"
                            >
                              Công thức tính khối lượng (kg/PCS)
                            </label>
                            <input
                              id="edit-shape-formula-input"
                              type="text"
                              placeholder="Không bắt buộc"
                              value={editShapeData.weightFormula}
                              onChange={(e) => {
                                setEditShapeError('');
                                setEditShapeData((prev) =>
                                  prev ? { ...prev, weightFormula: e.target.value } : prev
                                );
                              }}
                              className="mt-1 h-10 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 font-mono text-sm text-[#16232E] placeholder:font-sans placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                            />
                            <p className="mt-1.5 text-[11px] leading-relaxed text-[#556877]">
                              Dùng đúng ký hiệu các ô kích thước đã đặt,{' '}
                              <code className="font-semibold">KLR</code>, hàm{' '}
                              <code className="font-semibold">PI()</code> (kiểu Excel) và các phép
                              toán <code>+ - * / ^ ( )</code>. Hệ thống tính trực tiếp theo công
                              thức bạn nhập.
                            </p>
                          </div>
                        </>
                      )}

                      {editShapeError && (
                        <p className="rounded-md bg-[#FDECEC] px-3 py-2 text-xs font-medium text-[#C93B2B]">
                          {editShapeError}
                        </p>
                      )}
                    </>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-[#DCE6EA] bg-white px-5 py-3.5">
                  <button
                    type="button"
                    onClick={onCloseShapeModal}
                    className="h-9 rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#556877] hover:bg-[#F6FAFB]"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={!editShapeData || editableCustomShapes.length === 0 || isBlockedByMissingLinks}
                    className="h-9 rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white hover:bg-[#0C7568] disabled:opacity-50"
                  >
                    Lưu thay đổi
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4 px-5 py-4">
                <div>
                  <label
                    htmlFor="delete-shape-select"
                    className="block text-xs font-medium text-[#556877]"
                  >
                    Chọn Dạng vật liệu cần xóa
                  </label>
                  <select
                    id="delete-shape-select"
                    value={selectedShapeToDelete}
                    onChange={(e) => setSelectedShapeToDelete(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#C93B2B] focus:bg-white focus:outline-none"
                  >
                    {materialShapes.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="rounded-md border border-[#F3D1CD] bg-[#FDF2F0] px-3 py-2 text-xs text-[#A22B1E]">
                  Khi xóa Dạng vật liệu này, phần đặt tên đầy đủ, ĐVT tự động, công thức tính khối
                  lượng và toàn bộ cấu hình size đi kèm dạng này cũng sẽ tự động bị xóa.
                </p>
                <div className="flex items-center justify-end gap-2 border-t border-[#EFF5F7] pt-3">
                  <button
                    type="button"
                    onClick={onCloseShapeModal}
                    className="h-9 rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#556877] hover:bg-[#F6FAFB]"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    disabled={!selectedShapeToDelete || isBlockedByMissingLinks}
                    onClick={() => {
                      if (!selectedShapeToDelete || !onDeleteShape || isBlockedByMissingLinks) return;
                      onDeleteShape(selectedShapeToDelete);
                      onCloseShapeModal();
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#C93B2B] px-4 text-sm font-semibold text-white hover:bg-[#AD2F21] disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>Xóa Dạng vật liệu</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {customUnitModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-unit-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseUnitModal();
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-xl border border-[#DCE6EA] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#DCE6EA] px-5 py-3.5">
              <h3
                id="custom-unit-modal-title"
                className="text-base font-semibold text-[#16232E]"
              >
                Thêm đơn vị tính (ĐVT) mới
              </h3>
              <button
                type="button"
                onClick={onCloseUnitModal}
                aria-label="Đóng cửa sổ"
                className="rounded-md p-1 text-[#556877] hover:bg-[#F6FAFB] hover:text-[#16232E]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderMissingLinksBanner()}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (isBlockedByMissingLinks) return;
                onSaveUnitModal();
              }}
              className="space-y-4 px-5 py-4"
            >
              <div>
                <label
                  htmlFor="custom-unit-name-input"
                  className="block text-xs font-medium text-[#556877]"
                >
                  Tên ĐVT <span className="text-[#C93B2B]">*</span>
                </label>
                <input
                  id="custom-unit-name-input"
                  type="text"
                  autoFocus
                  placeholder="VD: Cuộn, Mét, Hộp, Lô…"
                  value={customUnitModal.name}
                  onChange={(e) =>
                    onChangeUnitModal((prev) =>
                      prev ? { ...prev, name: e.target.value, error: '' } : prev
                    )
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                />
              </div>
              {customUnitModal.error && (
                <p className="rounded-md bg-[#FDECEC] px-3 py-2 text-xs font-medium text-[#C93B2B]">
                  {customUnitModal.error}
                </p>
              )}
              <div className="flex items-center justify-end gap-2 border-t border-[#EFF5F7] pt-3">
                <button
                  type="button"
                  onClick={onCloseUnitModal}
                  className="h-9 rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#556877] hover:bg-[#F6FAFB]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isBlockedByMissingLinks}
                  className="h-9 rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white hover:bg-[#0C7568] disabled:opacity-50"
                >
                  Lưu ĐVT
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
