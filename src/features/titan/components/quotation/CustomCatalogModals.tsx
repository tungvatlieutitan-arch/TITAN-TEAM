import { Plus, Trash2, X } from 'lucide-react';

export interface CustomGradeModalState {
  itemId: string;
  name: string;
  density: string;
  error: string;
}

export interface CustomShapeModalState {
  itemId: string;
  name: string;
  fields: Array<{ id: string; label: string; title: string }>;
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
  onChangeGradeModal: (
    updater: (prev: CustomGradeModalState | null) => CustomGradeModalState | null
  ) => void;
  onSaveGradeModal: () => void;
  onCloseGradeModal: () => void;
  onChangeShapeModal: (
    updater: (prev: CustomShapeModalState | null) => CustomShapeModalState | null
  ) => void;
  onAddShapeFieldRow: () => void;
  onSaveShapeModal: () => void;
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
  onChangeGradeModal,
  onSaveGradeModal,
  onCloseGradeModal,
  onChangeShapeModal,
  onAddShapeFieldRow,
  onSaveShapeModal,
  onCloseShapeModal,
  onChangeUnitModal,
  onSaveUnitModal,
  onCloseUnitModal,
}: CustomCatalogModalsProps) {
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
                Thêm Mác vật liệu mới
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
            <form
              onSubmit={(e) => {
                e.preventDefault();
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
                  className="h-9 rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white hover:bg-[#0C7568]"
                >
                  Lưu Mác vật liệu
                </button>
              </div>
            </form>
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
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-xl border border-[#DCE6EA] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#DCE6EA] px-5 py-3.5">
              <h3
                id="custom-shape-modal-title"
                className="text-base font-semibold text-[#16232E]"
              >
                Thêm Dạng vật liệu mới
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
            <form
              onSubmit={(e) => {
                e.preventDefault();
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
                      <div className="grid grid-cols-[minmax(96px,1fr)_minmax(120px,1.4fr)_32px] gap-2 px-0.5 text-[11px] font-medium text-[#556877]">
                        <span>Tên cột / Ký hiệu *</span>
                        <span>Mô tả (không bắt buộc)</span>
                        <span />
                      </div>
                      {customShapeModal.fields.map((field) => (
                        <div
                          key={field.id}
                          className="grid grid-cols-[minmax(96px,1fr)_minmax(120px,1.4fr)_32px] items-center gap-2"
                        >
                          <input
                            type="text"
                            placeholder="VD: OD, ID, T…"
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
                        Các ô kích thước này sẽ hiển thị khi chọn dạng này và tự động làm cột kích
                        thước khi lưu lên Google Sheet.
                      </p>
                    </div>
                  )}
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
                  className="h-9 rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white hover:bg-[#0C7568]"
                >
                  Lưu Dạng vật liệu
                </button>
              </div>
            </form>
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
            <form
              onSubmit={(e) => {
                e.preventDefault();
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
                  className="h-9 rounded-lg bg-[#0F8C7D] px-4 text-sm font-semibold text-white hover:bg-[#0C7568]"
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
