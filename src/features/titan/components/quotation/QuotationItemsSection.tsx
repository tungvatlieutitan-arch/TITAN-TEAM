import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  History,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  QuotationDraft,
  QuotationHistoryRecord,
  QuotationItem,
} from '../../types/business';
import {
  buildAutoProductName,
  computePieceWeightKg,
  formatDotsInteger,
  getDefaultDensityForGrade,
  getDefaultUnitForShape,
  getDimensionFieldsForShape,
  parseDecimalInput,
} from '../../utils/materialCatalog';
import {
  evaluatePriceFormula,
  hasFormulaSyntax,
} from '../../utils/priceFormula';
import { buildQuotationCode, formatVnd } from '../../utils/vietnameseMoney';
import { FormulaInput } from '../FormulaInput';
import {
  buildQuotationHistoryIndex,
  CUSTOM_OPTION_VALUE,
  computeLineAmounts,
  computeSupplierAmounts,
  findMatchingHistory,
  formatAutoWeightInput,
  parseVatLabel,
} from './quotationHelpers';

interface QuotationItemsSectionProps {
  draft: QuotationDraft;
  isManualQuoteCode: boolean;
  materialGrades: string[];
  materialShapes: string[];
  materialUnits: string[];
  quotationHistory: QuotationHistoryRecord[];
  showMaterialAndNcc?: boolean;
  getNextQuoteSeq: (isoDate: string, customerName: string, customerTaxCode?: string) => number;
  onSetManualQuoteCode: (manual: boolean) => void;
  onUpdateDraft: (updater: (prev: QuotationDraft) => QuotationDraft) => void;
  onUpdateItem: (id: string, patch: Partial<QuotationItem>) => void;
  onUpdateItemDimension: (itemId: string, dimKey: string, value: string) => void;
  onUpdateGradeDensity?: (grade: string, densityValue: string) => void;
  onOpenProductNameConfig?: () => void;
  onNewQuoteNumber?: () => void;
  onAddItem: () => void;
  onRemoveItem: (id: string) => void;
  onOpenCustomGradeModal: (itemId: string) => void;
  onOpenCustomShapeModal: (itemId: string) => void;
  onOpenCustomUnitModal: (itemId: string) => void;
}

export function QuotationItemsSection({
  draft,
  isManualQuoteCode,
  materialGrades,
  materialShapes,
  materialUnits,
  quotationHistory,
  showMaterialAndNcc = true,
  getNextQuoteSeq,
  onSetManualQuoteCode,
  onUpdateDraft,
  onUpdateItem,
  onUpdateItemDimension,
  onUpdateGradeDensity,
  onOpenProductNameConfig,
  onNewQuoteNumber,
  onAddItem,
  onRemoveItem,
  onOpenCustomGradeModal,
  onOpenCustomShapeModal,
  onOpenCustomUnitModal,
}: QuotationItemsSectionProps) {
  const [collapsedItems, setCollapsedItems] = useState<Record<string, boolean>>({});
  const [notesOpen, setNotesOpen] = useState(false);
  const [duplicateModal, setDuplicateModal] = useState<{
    itemId: string;
    itemIndex: number;
    page: number;
  } | null>(null);

  useEffect(() => {
    if (!duplicateModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDuplicateModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [duplicateModal]);

  const historyIndex = useMemo(
    () => (showMaterialAndNcc ? buildQuotationHistoryIndex(quotationHistory) : undefined),
    [showMaterialAndNcc, quotationHistory]
  );

  function toggleItemCollapsed(itemId: string) {
    setCollapsedItems((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  }

  return (
    <section className="space-y-5" aria-labelledby="quotation-items-heading">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-semibold tracking-wide text-[#556877]">
            02. Sản phẩm &amp; điều khoản
          </p>
          <h2 id="quotation-items-heading" className="mt-1 text-lg font-semibold text-[#16232E]">
            Chi tiết hạng mục báo giá
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onNewQuoteNumber && (
            <button
              type="button"
              onClick={() => {
                onSetManualQuoteCode(false);
                onNewQuoteNumber();
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#556877]" aria-hidden="true" />
              <span>Số báo giá mới</span>
            </button>
          )}
          {showMaterialAndNcc && onOpenProductNameConfig && (
            <button
              type="button"
              onClick={onOpenProductNameConfig}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
            >
              <Settings2 className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
              <span>Thiết lập tên sản phẩm</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="quote-number" className="block text-xs font-medium text-[#556877]">
            Số báo giá (Tên khách_3 số cuối MST/SĐT - YYMMDD - STT)
          </label>
          <input
            id="quote-number"
            type="text"
            value={draft.quoteNumber}
            onChange={(e) => {
              onSetManualQuoteCode(true);
              onUpdateDraft((prev) => ({ ...prev, quoteNumber: e.target.value }));
            }}
            className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="quote-date" className="block text-xs font-medium text-[#556877]">
            Ngày báo giá
          </label>
          <input
            id="quote-date"
            type="date"
            value={draft.quoteDate}
            onChange={(e) => {
              const nextDate = e.target.value;
              onUpdateDraft((prev) => {
                if (isManualQuoteCode) {
                  return { ...prev, quoteDate: nextDate };
                }
                const seq = getNextQuoteSeq(nextDate, prev.customerName, prev.customerTaxCode);
                return {
                  ...prev,
                  quoteDate: nextDate,
                  quoteNumber: buildQuotationCode(
                    prev.customerName,
                    nextDate,
                    seq,
                    prev.customerTaxCode,
                    prev.customerPhone
                  ),
                };
              });
            }}
            className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="quote-valid" className="block text-xs font-medium text-[#556877]">
            Hiệu lực (ngày)
          </label>
          <input
            id="quote-valid"
            type="number"
            min={1}
            max={365}
            value={draft.validDays}
            onChange={(e) =>
              onUpdateDraft((prev) => ({
                ...prev,
                validDays: Math.max(1, Number(e.target.value) || 3),
              }))
            }
            className="mt-1 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:outline-none"
          />
        </div>
      </div>

      {/* Line Items */}
      <div className="space-y-4">
        {draft.items.map((item, idx) => {
          const { vatRate, vatIncluded, lineTotal } = computeLineAmounts(item, draft.vatRate);
          const dimensionFields = getDimensionFieldsForShape(item.materialShape);
          const historyMatches = showMaterialAndNcc
            ? findMatchingHistory(item, quotationHistory, historyIndex)
            : [];
          const supplierCalc = computeSupplierAmounts(item, draft.vatRate);
          const supplierEval = supplierCalc.evaluated;
          const isItemCollapsed = Boolean(collapsedItems[item.id]);
          const isSupplierCollapsed = item.supplierCollapsed !== false;
          const autoProductName = buildAutoProductName({
            shape: item.materialShape,
            grade: item.materialGrade,
            dims: item.materialDims,
          });

          const rawUnitPriceInput = item.unitPriceInput ?? '';
          const isUnitPriceFormulaCheck = hasFormulaSyntax(rawUnitPriceInput);
          const unitPriceEval =
            rawUnitPriceInput.trim() && isUnitPriceFormulaCheck
              ? evaluatePriceFormula(rawUnitPriceInput)
              : null;
          const isUnitPriceFormula = Boolean(unitPriceEval?.isFormula);
          const unitPriceDisplayValue = rawUnitPriceInput
            ? rawUnitPriceInput
            : formatDotsInteger(item.unitPrice);

          const rawQtyInput = item.quantityInput ?? '';
          const isQtyFormulaCheck = hasFormulaSyntax(rawQtyInput);
          const qtyEval =
            rawQtyInput.trim() && isQtyFormulaCheck
              ? evaluatePriceFormula(rawQtyInput)
              : null;
          const isQtyFormula = Boolean(qtyEval?.isFormula);
          const qtyDisplayValue = rawQtyInput
            ? rawQtyInput
            : formatDotsInteger(item.quantity);

          const rawSupplierQtyInput = item.supplierQty ?? '';
          const isSupplierQtyFormulaCheck = hasFormulaSyntax(rawSupplierQtyInput);
          const supplierQtyDisplayValue = rawSupplierQtyInput;
          const supplierQtyEval = supplierCalc.qtyEval;

          const rawSupplierPriceInput = item.supplierPriceInput ?? '';
          const isSupplierPriceFormulaCheck = hasFormulaSyntax(rawSupplierPriceInput);
          const supplierPriceDisplayValue = rawSupplierPriceInput;

          const weightInfo =
            dimensionFields.length > 0
              ? computePieceWeightKg(
                  item.materialShape,
                  item.materialDims,
                  item.materialDensity
                )
              : { weightKg: null, unit: null };

          const hasUnitInList =
            !item.unit ||
            materialUnits.some(
              (u) => u.toLocaleLowerCase('vi') === item.unit.toLocaleLowerCase('vi')
            );
          const unitOptions = hasUnitInList
            ? materialUnits
            : [item.unit, ...materialUnits];
          const selectedUnitValue =
            unitOptions.find(
              (u) => u.toLocaleLowerCase('vi') === (item.unit ?? '').toLocaleLowerCase('vi')
            ) ?? item.unit;

          const gradeOptions =
            item.materialGrade &&
            !materialGrades.some(
              (g) => g.toLocaleLowerCase('vi') === item.materialGrade!.toLocaleLowerCase('vi')
            )
              ? [item.materialGrade, ...materialGrades]
              : materialGrades;
          const shapeOptions =
            item.materialShape &&
            !materialShapes.some(
              (s) => s.toLocaleLowerCase('vi') === item.materialShape!.toLocaleLowerCase('vi')
            )
              ? [item.materialShape, ...materialShapes]
              : materialShapes;

          const hasDuplicates = showMaterialAndNcc && historyMatches.length > 0;

          return (
            <div
              key={item.id}
              className={`overflow-hidden rounded-lg border bg-white shadow-2xs ${
                hasDuplicates ? 'border-[#E6DBBA]' : 'border-[#C6D5DC]'
              }`}
            >
              {/* Prominent Item Header Bar */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2.5 transition-colors ${
                  hasDuplicates
                    ? 'border-[#E6DBBA] bg-[#F7F2E3]'
                    : 'border-[#DCE6EA] bg-[#EFF5F7]'
                }`}
              >
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center rounded-md bg-[#0F8C7D] px-2.5 py-1 text-xs font-bold tracking-wide text-white shadow-2xs whitespace-nowrap">
                    Hạng mục #{idx + 1}
                  </span>
                  {isItemCollapsed && (
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#556877]">
                      <span className="truncate font-semibold text-[#16232E]">
                        {item.name || 'Chưa nhập tên hạng mục'}
                      </span>
                      <span className="font-mono tabular-nums">
                        · {formatVnd(item.quantity)} {item.unit || ''}
                      </span>
                      <span className="font-mono tabular-nums">
                        · Đơn giá: {formatVnd(item.unitPrice)}
                      </span>
                      <span className="font-mono font-semibold text-[#0C7568] tabular-nums">
                        · Thành tiền: {formatVnd(lineTotal)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {hasDuplicates && (
                    <button
                      type="button"
                      onClick={() =>
                        setDuplicateModal({ itemId: item.id, itemIndex: idx, page: 1 })
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#D8C592] bg-white px-2.5 text-xs font-semibold text-[#6E4F16] shadow-2xs transition-colors hover:bg-[#FFFBF0] whitespace-nowrap"
                    >
                      <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Phát hiện trùng đơn ({historyMatches.length})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleItemCollapsed(item.id)}
                    className={`inline-flex h-8 items-center gap-1 rounded-md border bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#F6FAFB] whitespace-nowrap ${
                      hasDuplicates ? 'border-[#D8C592]' : 'border-[#CBD8DE]'
                    }`}
                  >
                    <span>{isItemCollapsed ? 'Chỉnh sửa' : 'Thu gọn'}</span>
                    {isItemCollapsed ? (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={draft.items.length <= 1}
                    onClick={() => onRemoveItem(item.id)}
                    aria-label={`Xóa dòng ${idx + 1}`}
                    title={`Xóa Hạng mục #${idx + 1}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-transparent text-[#556877] transition-colors hover:bg-[#FDF2F0] hover:text-[#C93B2B] disabled:opacity-35"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {!isItemCollapsed && (
                <div className="space-y-3 p-3.5">
                  {/* Row 1: Material Shape BEFORE Grade + Dimensions + KLR (above product name row) */}
                  {showMaterialAndNcc && (
                    <div className="flex flex-wrap items-end gap-2.5 border-b border-[#EFF5F7] pb-3">
                      <div className="w-full sm:w-44">
                        <label className="block text-[11px] font-medium text-[#556877]">
                          Dạng vật liệu
                        </label>
                        <select
                          value={item.materialShape ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === CUSTOM_OPTION_VALUE) {
                              onOpenCustomShapeModal(item.id);
                            } else {
                              const nextDims =
                                val === item.materialShape ? (item.materialDims ?? {}) : {};
                              const defaultUnit = getDefaultUnitForShape(val);
                              const nextAutoName = !item.nameManual
                                ? buildAutoProductName({
                                    shape: val,
                                    grade: item.materialGrade,
                                    dims: nextDims,
                                  })
                                : item.name;
                              onUpdateItem(item.id, {
                                materialShape: val,
                                materialDims: nextDims,
                                ...(defaultUnit ? { unit: defaultUnit } : {}),
                                ...(!item.nameManual ? { name: nextAutoName } : {}),
                              });
                            }
                          }}
                          className="mt-1 h-9 w-full rounded border border-[#DCE6EA] bg-white px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                        >
                          <option value="">-- Chọn Dạng vật liệu --</option>
                          {shapeOptions.map((shape) => (
                            <option key={shape} value={shape}>
                              {shape}
                            </option>
                          ))}
                          <option value={CUSTOM_OPTION_VALUE}>Khác</option>
                        </select>
                      </div>

                      <div className="w-full sm:w-44">
                        <label className="block text-[11px] font-medium text-[#556877]">
                          Mác vật liệu
                        </label>
                        <select
                          value={item.materialGrade ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === CUSTOM_OPTION_VALUE) {
                              onOpenCustomGradeModal(item.id);
                            } else {
                              const defaultDensity = getDefaultDensityForGrade(val);
                              const nextAutoName = !item.nameManual
                                ? buildAutoProductName({
                                    shape: item.materialShape,
                                    grade: val,
                                    dims: item.materialDims,
                                  })
                                : item.name;
                              onUpdateItem(item.id, {
                                materialGrade: val,
                                ...(defaultDensity !== null
                                  ? { materialDensity: String(defaultDensity) }
                                  : val === ''
                                    ? { materialDensity: '' }
                                    : {}),
                                ...(!item.nameManual ? { name: nextAutoName } : {}),
                              });
                            }
                          }}
                          className="mt-1 h-9 w-full rounded border border-[#DCE6EA] bg-white px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
                        >
                          <option value="">-- Chọn Mác vật liệu --</option>
                          {gradeOptions.map((grade) => (
                            <option key={grade} value={grade}>
                              {grade}
                            </option>
                          ))}
                          <option value={CUSTOM_OPTION_VALUE}>Khác</option>
                        </select>
                      </div>

                      {dimensionFields.map((field) => (
                        <div key={field.key} className="min-w-28 flex-1 sm:max-w-44">
                          <label
                            title={field.title}
                            className="block truncate text-[11px] font-medium text-[#556877]"
                          >
                            <span className="font-semibold text-[#16232E]">{field.label}</span>
                            {field.title && field.title !== field.label && (
                              <span> · {field.title}</span>
                            )}
                          </label>
                          <input
                            type="text"
                            placeholder={field.title}
                            value={item.materialDims?.[field.key] ?? ''}
                            onChange={(e) =>
                              onUpdateItemDimension(item.id, field.key, e.target.value)
                            }
                            className="mt-1 h-9 w-full rounded border border-[#DCE6EA] bg-[#F6FAFB] px-2.5 font-mono text-sm text-[#16232E] placeholder:font-sans placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                          />
                        </div>
                      ))}

                      {dimensionFields.length > 0 && (
                        <>
                          <div className="w-28 shrink-0">
                            <label
                              title="Khối lượng riêng (g/cm³) — tự cập nhật vào cấu hình khi sửa tay"
                              className="block truncate text-[11px] font-medium text-[#556877]"
                            >
                              KLR (g/cm³)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="VD: 7.93"
                              value={item.materialDensity ?? ''}
                              onChange={(e) =>
                                onUpdateItem(item.id, { materialDensity: e.target.value })
                              }
                              onBlur={(e) => {
                                const grade = (item.materialGrade ?? '').trim();
                                const val = e.target.value.trim();
                                if (grade && val) {
                                  onUpdateGradeDensity?.(grade, val);
                                }
                              }}
                              className="mt-1 h-9 w-full rounded border border-[#DCE6EA] bg-[#F6FAFB] px-2.5 font-mono text-sm text-[#16232E] tabular-nums placeholder:font-sans placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                            />
                          </div>

                          {weightInfo.weightKg !== null &&
                            (() => {
                              const unitLabel = (item.unit ?? '').trim();
                              const isUnitKg = unitLabel.toLocaleLowerCase('vi') === 'kg';
                              const hasQty =
                                Number.isFinite(item.quantity) && item.quantity > 0;
                              const totalWeightKg =
                                !isUnitKg && hasQty
                                  ? weightInfo.weightKg * item.quantity
                                  : null;
                              const formatKg = (val: number) =>
                                val.toLocaleString('vi-VN', { maximumFractionDigits: 3 });

                              return (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <div className="flex h-9 shrink-0 items-center rounded border border-[#CBE7E2] bg-[#EFFAF8] px-2.5 font-mono text-xs font-semibold text-[#0F8C7D] tabular-nums whitespace-nowrap">
                                    {weightInfo.unit === 'kg/m' ? 'KL / 1m: ' : 'KL / 1 PCS: '}
                                    {formatKg(weightInfo.weightKg)} kg
                                  </div>
                                  {totalWeightKg !== null && (
                                    <div
                                      title="Tổng khối lượng tương ứng theo số lượng hạng mục"
                                      className="flex h-9 shrink-0 items-center rounded border border-[#CBE7E2] bg-white px-2.5 font-mono text-xs font-semibold text-[#0C7568] tabular-nums whitespace-nowrap"
                                    >
                                      {formatKg(totalWeightKg)} kg /{' '}
                                      {formatKg(item.quantity)}
                                      {unitLabel ? ` ${unitLabel}` : ''}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                        </>
                      )}
                    </div>
                  )}

                  {/* Row 2: Product Name / Specs + Qty + Unit + Price + VAT + Note */}
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(150px,2fr)_124px_84px_156px_200px_minmax(120px,1.2fr)]">
                    <div className="sm:col-span-2 lg:col-span-1">
                      <label className="block text-[11px] font-medium text-[#556877]">
                        Tên sản phẩm / quy cách
                      </label>
                      <input
                        type="text"
                        placeholder={autoProductName || 'Tên sản phẩm / quy cách'}
                        value={item.name}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          if (!nextVal) {
                            onUpdateItem(item.id, { name: '', nameManual: false });
                          } else {
                            onUpdateItem(item.id, { name: nextVal, nameManual: true });
                          }
                        }}
                        onBlur={() => {
                          if (!item.name.trim() && autoProductName) {
                            onUpdateItem(item.id, { name: autoProductName, nameManual: false });
                          }
                        }}
                        className="mt-1 h-9 w-full rounded border border-[#DCE6EA] px-2.5 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#556877]">
                        SL (số hoặc hàm)
                      </label>
                      <FormulaInput
                        placeholder="0 hoặc =10*2"
                        value={qtyDisplayValue}
                        onClear={() => onUpdateItem(item.id, { quantityInput: '', quantity: 0 })}
                        onChangeValue={(next, isFormula) => {
                          if (isFormula) {
                            const evalRes = evaluatePriceFormula(next);
                            onUpdateItem(item.id, {
                              quantityInput: next,
                              quantity:
                                evalRes.value !== null
                                  ? Math.max(0, Math.round(evalRes.value * 100) / 100)
                                  : item.quantity,
                            });
                          } else {
                            const parsed = parseDecimalInput(next);
                            onUpdateItem(item.id, {
                              quantityInput: next,
                              quantity: Math.max(0, parsed),
                            });
                          }
                        }}
                        className={`mt-1 h-9 w-full rounded border px-2 text-right font-mono text-sm text-[#16232E] tabular-nums focus:outline-none ${
                          qtyEval?.error
                            ? 'border-[#C93B2B] bg-[#FDF2F0]'
                            : 'border-[#DCE6EA] focus:border-[#0F8C7D]'
                        }`}
                      />
                      {qtyEval?.error ? (
                        <p className="mt-1 text-[11px] text-[#C93B2B]">{qtyEval.error}</p>
                      ) : qtyEval && isQtyFormula && qtyEval.value !== null ? (
                        <p className="mt-1 text-right font-mono text-[11px] text-[#0F8C7D] tabular-nums">
                          = {formatVnd(qtyEval.value)}
                        </p>
                      ) : null}
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#556877]">ĐVT</label>
                      <select
                        value={selectedUnitValue}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === CUSTOM_OPTION_VALUE) {
                            onOpenCustomUnitModal(item.id);
                          } else {
                            onUpdateItem(item.id, { unit: val });
                          }
                        }}
                        className="mt-1 h-9 w-full rounded border border-[#DCE6EA] bg-white px-2 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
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
                      <label className="block text-[11px] font-medium text-[#556877]">
                        Đơn giá (số hoặc hàm)
                      </label>
                      <FormulaInput
                        placeholder="0 hoặc =100*5"
                        value={unitPriceDisplayValue}
                        onClear={() =>
                          onUpdateItem(item.id, { unitPriceInput: '', unitPrice: 0 })
                        }
                        onChangeValue={(next, isFormula) => {
                          if (isFormula) {
                            const evalRes = evaluatePriceFormula(next);
                            onUpdateItem(item.id, {
                              unitPriceInput: next,
                              unitPrice:
                                evalRes.value !== null
                                  ? Math.round(evalRes.value * 100) / 100
                                  : item.unitPrice,
                            });
                          } else {
                            const parsed = parseDecimalInput(next);
                            onUpdateItem(item.id, {
                              unitPriceInput: next,
                              unitPrice: Math.max(0, parsed),
                            });
                          }
                        }}
                        className={`mt-1 h-9 w-full rounded border px-2 text-right font-mono text-sm text-[#16232E] tabular-nums focus:outline-none ${
                          unitPriceEval?.error
                            ? 'border-[#C93B2B] bg-[#FDF2F0]'
                            : 'border-[#DCE6EA] focus:border-[#0F8C7D]'
                        }`}
                      />
                      {unitPriceEval?.error ? (
                        <p className="mt-1 text-[11px] text-[#C93B2B]">{unitPriceEval.error}</p>
                      ) : unitPriceEval && isUnitPriceFormula && unitPriceEval.value !== null ? (
                        <p className="mt-1 text-right font-mono text-[11px] text-[#0F8C7D] tabular-nums">
                          = {formatVnd(unitPriceEval.value)}
                        </p>
                      ) : null}
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-[#556877]">
                        Thuế (0% - 8% - 10%)
                      </span>
                      <div className="mt-1 flex items-center gap-1.5">
                        <div className="grid h-9 flex-1 grid-cols-3 gap-0.5 rounded-md bg-[#EFF5F7] p-0.5">
                          {([0, 8, 10] as const).map((rate) => (
                            <button
                              key={rate}
                              type="button"
                              onClick={() => onUpdateItem(item.id, { vatRate: rate })}
                              className={`rounded text-xs font-medium transition-colors whitespace-nowrap ${
                                vatRate === rate
                                  ? 'bg-white text-[#16232E] shadow-xs'
                                  : 'text-[#556877] hover:text-[#16232E]'
                              }`}
                            >
                              {rate}%
                            </button>
                          ))}
                        </div>
                        <label className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md border border-[#DCE6EA] bg-[#F6FAFB] px-1.5 text-[11px] font-medium text-[#16232E] whitespace-nowrap shrink-0">
                          <input
                            type="checkbox"
                            checked={vatIncluded}
                            onChange={(e) =>
                              onUpdateItem(item.id, { vatIncluded: e.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-[#0F8C7D]"
                          />
                          <span>Đã gồm</span>
                        </label>
                      </div>
                    </div>

                    <div className="sm:col-span-2 lg:col-span-1">
                      <label className="block text-[11px] font-medium text-[#556877]">
                        Ghi chú
                      </label>
                      <input
                        type="text"
                        placeholder="Ghi chú in trên báo giá"
                        value={item.itemNote ?? ''}
                        onChange={(e) => onUpdateItem(item.id, { itemNote: e.target.value })}
                        className="mt-1 h-9 w-full rounded border border-[#DCE6EA] bg-white px-2.5 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Supplier (NCC) — hidden when structured sheet is not connected */}
                  {showMaterialAndNcc && (
                  <div className="border-t border-dashed border-[#DCE6EA] pt-3">
                    {/* Supplier inputs (collapsible + PCS/Kg pricing mode) */}
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="text-[11px] font-semibold text-[#556877]">
                            Nhà cung cấp (NCC)
                          </span>
                          {!isSupplierCollapsed && (
                            <div
                              role="group"
                              aria-label="Cách tính giá NCC"
                              className="inline-flex rounded-md bg-[#EFF5F7] p-0.5"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateItem(item.id, { supplierPriceMode: 'pcs' })
                                }
                                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                  supplierCalc.mode === 'pcs'
                                    ? 'bg-white text-[#0C7568] shadow-xs'
                                    : 'text-[#556877] hover:text-[#16232E]'
                                }`}
                              >
                                Giá theo PCS
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateItem(item.id, { supplierPriceMode: 'kg' })
                                }
                                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                  supplierCalc.mode === 'kg'
                                    ? 'bg-white text-[#0C7568] shadow-xs'
                                    : 'text-[#556877] hover:text-[#16232E]'
                                }`}
                              >
                                Giá theo Kg
                              </button>
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            onUpdateItem(item.id, { supplierCollapsed: !isSupplierCollapsed })
                          }
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-[#DCE6EA] bg-[#F6FAFB] px-2 text-[11px] font-medium text-[#556877] transition-colors hover:bg-[#EFF5F7] hover:text-[#16232E] whitespace-nowrap"
                        >
                          <span>{isSupplierCollapsed ? 'Chỉnh sửa' : 'Thu gọn'}</span>
                          {isSupplierCollapsed ? (
                            <ChevronDown className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <ChevronUp className="h-3 w-3" aria-hidden="true" />
                          )}
                        </button>
                      </div>

                      {isSupplierCollapsed ? (
                        <p className="text-[11px] italic text-[#8496A4]">
                          Đã thu gọn — thông tin NCC của hạng mục này được ẩn dưới bảng Tham khảo
                          NCC (không xuất PDF).
                        </p>
                      ) : (
                        <>
                          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
                            <div className="lg:col-span-2">
                              <label className="block text-[11px] font-medium text-[#556877]">
                                NCC (Nhà cung cấp)
                              </label>
                              <input
                                type="text"
                                placeholder="Tên nhà cung cấp"
                                value={item.supplierName ?? ''}
                                onChange={(e) =>
                                  onUpdateItem(item.id, { supplierName: e.target.value })
                                }
                                className="mt-1 h-9 w-full rounded border border-[#DCE6EA] bg-[#F6FAFB] px-2.5 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:bg-white focus:outline-none"
                              />
                            </div>

                            <div className="lg:col-span-2">
                              <label className="block text-[11px] font-medium text-[#556877]">
                                Số lượng
                              </label>
                              <FormulaInput
                                placeholder={
                                  item.quantity ? formatDotsInteger(item.quantity) : '0'
                                }
                                value={supplierQtyDisplayValue}
                                onClear={() => onUpdateItem(item.id, { supplierQty: '' })}
                                onChangeValue={(next) =>
                                  onUpdateItem(item.id, { supplierQty: next })
                                }
                                className={`mt-1 h-9 w-full rounded border px-2 text-right font-mono text-sm text-[#16232E] tabular-nums placeholder:text-[#8496A4] focus:bg-white focus:outline-none ${
                                  supplierQtyEval.error
                                    ? 'border-[#C93B2B] bg-[#FDF2F0]'
                                    : 'border-[#DCE6EA] bg-[#F6FAFB] focus:border-[#0F8C7D]'
                                }`}
                              />
                              {supplierQtyEval.error ? (
                                <p className="mt-1 text-[11px] text-[#C93B2B]">
                                  {supplierQtyEval.error}
                                </p>
                              ) : isSupplierQtyFormulaCheck && supplierQtyEval.value !== null ? (
                                <p className="mt-1 text-right font-mono text-[11px] text-[#0F8C7D] tabular-nums">
                                  = {formatVnd(supplierQtyEval.value)}
                                </p>
                              ) : null}
                            </div>

                            <div
                              className={`lg:col-span-2 ${
                                supplierCalc.mode === 'pcs' ? 'opacity-65' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <label
                                  className="block truncate text-[11px] font-medium text-[#556877]"
                                  title={
                                    supplierCalc.mode === 'kg'
                                      ? 'Trọng lượng mỗi PCS dùng để nhân khi tính theo Kg'
                                      : 'Không nhân trọng lượng khi đang chọn Giá theo PCS'
                                  }
                                >
                                  Trọng lượng/PCS
                                </label>
                                {supplierCalc.weightState.isManual &&
                                  supplierCalc.weightState.autoWeightStr && (
                                    <button
                                      type="button"
                                      title="Khôi phục theo khối lượng vật liệu đã tính"
                                      onClick={() =>
                                        onUpdateItem(item.id, {
                                          supplierWeight: '',
                                          supplierWeightManual: false,
                                        })
                                      }
                                      className="shrink-0 text-[10px] font-medium text-[#0F8C7D] hover:underline"
                                    >
                                      Tự động
                                    </button>
                                  )}
                              </div>
                              <FormulaInput
                                placeholder={supplierCalc.weightState.autoWeightStr || 'VD: 2,5 hoặc =1.2*3'}
                                value={supplierCalc.weightState.displayValue}
                                onFocus={() => {
                                  if (!item.supplierWeightManual) {
                                    onUpdateItem(item.id, {
                                      supplierWeight: '',
                                      supplierWeightManual: true,
                                    });
                                  }
                                }}
                                onChangeValue={(nextVal) =>
                                  onUpdateItem(item.id, {
                                    supplierWeight: nextVal,
                                    supplierWeightManual: true,
                                  })
                                }
                                onClear={() =>
                                  onUpdateItem(item.id, {
                                    supplierWeight: '',
                                    supplierWeightManual: true,
                                  })
                                }
                                onBlur={() => {
                                  if (
                                    item.supplierWeightManual &&
                                    !(item.supplierWeight ?? '').trim()
                                  ) {
                                    onUpdateItem(item.id, {
                                      supplierWeight: '',
                                      supplierWeightManual: false,
                                    });
                                  }
                                }}
                                className={`mt-1 h-9 w-full rounded border px-2.5 text-right font-mono text-sm text-[#16232E] tabular-nums placeholder:font-sans placeholder:text-[#8496A4] focus:bg-white focus:outline-none ${
                                  supplierCalc.weightState.formulaEval.error
                                    ? 'border-[#C93B2B] bg-[#FDF2F0]'
                                    : 'border-[#DCE6EA] bg-[#F6FAFB] focus:border-[#0F8C7D]'
                                }`}
                              />
                              {supplierCalc.weightState.formulaEval.error ? (
                                <p className="mt-0.5 text-[10px] font-medium text-[#C93B2B]">
                                  {supplierCalc.weightState.formulaEval.error}
                                </p>
                              ) : (
                                supplierCalc.weightState.formulaEval.isFormula &&
                                supplierCalc.weightState.formulaEval.value !== null && (
                                  <p className="mt-0.5 text-right font-mono text-[10px] font-medium text-[#0F8C7D] tabular-nums">
                                    = {formatAutoWeightInput(supplierCalc.weightState.formulaEval.value)} kg
                                  </p>
                                )
                              )}
                            </div>

                            <div className="lg:col-span-3">
                              <label className="block text-[11px] font-medium text-[#556877]">
                                Đơn giá NCC ({supplierCalc.mode === 'kg' ? 'theo Kg' : 'theo PCS'})
                              </label>
                              <FormulaInput
                                placeholder="VD: 500.000 hoặc =450000*1.1"
                                value={supplierPriceDisplayValue}
                                onClear={() => onUpdateItem(item.id, { supplierPriceInput: '' })}
                                onChangeValue={(next) =>
                                  onUpdateItem(item.id, { supplierPriceInput: next })
                                }
                                className={`mt-1 h-9 w-full rounded border px-2.5 text-right font-mono text-sm text-[#16232E] tabular-nums placeholder:font-sans placeholder:text-[#8496A4] focus:bg-white focus:outline-none ${
                                  supplierEval.error
                                    ? 'border-[#C93B2B] bg-[#FDF2F0]'
                                    : 'border-[#DCE6EA] bg-[#F6FAFB] focus:border-[#0F8C7D]'
                                }`}
                              />
                              {supplierEval.error ? (
                                <p className="mt-1 text-[11px] text-[#C93B2B]">
                                  {supplierEval.error}
                                </p>
                              ) : isSupplierPriceFormulaCheck && supplierEval.value !== null ? (
                                <p className="mt-1 text-right font-mono text-[11px] text-[#0F8C7D] tabular-nums">
                                  = {formatVnd(supplierEval.value)}
                                </p>
                              ) : null}
                            </div>

                            <div className="lg:col-span-3">
                              <span className="block text-[11px] font-medium text-[#556877]">
                                Thuế NCC (0% - 8% - 10%)
                              </span>
                              <div className="mt-1 flex items-center gap-2">
                                <div className="grid h-9 flex-1 grid-cols-3 gap-0.5 rounded-md bg-[#EFF5F7] p-0.5">
                                  {([0, 8, 10] as const).map((rate) => (
                                    <button
                                      key={rate}
                                      type="button"
                                      onClick={() =>
                                        onUpdateItem(item.id, { supplierVatRate: rate })
                                      }
                                      className={`rounded text-xs font-medium transition-colors whitespace-nowrap ${
                                        supplierCalc.vatRate === rate
                                          ? 'bg-white text-[#16232E] shadow-xs'
                                          : 'text-[#556877] hover:text-[#16232E]'
                                      }`}
                                    >
                                      {rate}%
                                    </button>
                                  ))}
                                </div>
                                <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-[#DCE6EA] bg-[#F6FAFB] px-2 text-[11px] font-medium text-[#16232E] whitespace-nowrap shrink-0">
                                  <input
                                    type="checkbox"
                                    checked={supplierCalc.vatIncluded}
                                    onChange={(e) =>
                                      onUpdateItem(item.id, {
                                        supplierVatIncluded: e.target.checked,
                                      })
                                    }
                                    className="h-3.5 w-3.5 accent-[#0F8C7D]"
                                  />
                                  <span>Đã gồm</span>
                                </label>
                              </div>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={onAddItem}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-dashed border-[#B9CBD3] bg-white px-4 text-sm font-medium text-[#0F8C7D] transition-colors hover:border-[#0F8C7D] hover:bg-[#EBF7F5]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Thêm sản phẩm</span>
        </button>
      </div>

      <div className="rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-[#16232E]">
              Ghi chú &amp; điều khoản thanh toán
            </span>
            {!notesOpen && (
              <div className="mt-1 space-y-1 text-xs leading-relaxed text-[#556877]">
                {draft.highlightNotes?.trim() ? (
                  <p className="whitespace-pre-line font-medium text-[#DC2626]">
                    {draft.highlightNotes.trim()}
                  </p>
                ) : null}
                {draft.notes?.trim() ? (
                  <p className="whitespace-pre-line text-[#16232E]">{draft.notes.trim()}</p>
                ) : !draft.highlightNotes?.trim() ? (
                  <p className="text-[#8496A4]">Chưa nhập nội dung</p>
                ) : null}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setNotesOpen((v) => !v)}
            aria-expanded={notesOpen}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap"
          >
            <span>{notesOpen ? 'Thu gọn' : 'Chỉnh sửa'}</span>
            {notesOpen ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {notesOpen && (
          <div className="mt-2.5 space-y-2">
            <textarea
              id="quote-highlight-notes"
              aria-label="Ghi chú tô đỏ trong bản PDF"
              rows={2}
              placeholder="Phần ghi chú trong bảng này sẽ được tô đỏ trong bản PDF"
              value={draft.highlightNotes ?? ''}
              onChange={(e) =>
                onUpdateDraft((prev) => ({ ...prev, highlightNotes: e.target.value }))
              }
              className="w-full rounded-md border border-[#E8B4AE] bg-white px-3 py-2 text-sm text-[#DC2626] placeholder:text-[#C93B2B]/70 focus:border-[#C93B2B] focus:outline-none"
            />
            <textarea
              id="quote-notes"
              aria-label="Ghi chú & điều khoản thanh toán"
              rows={3}
              value={draft.notes}
              onChange={(e) => onUpdateDraft((prev) => ({ ...prev, notes: e.target.value }))}
              className="w-full rounded-md border border-[#DCE6EA] bg-white px-3 py-2 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>
        )}
      </div>

      {showMaterialAndNcc && duplicateModal &&
        (() => {
          const modalItem = draft.items.find((it) => it.id === duplicateModal.itemId);
          const allMatches = modalItem
            ? findMatchingHistory(modalItem, quotationHistory, historyIndex)
            : [];
          const perPage = 5;
          const totalMatches = allMatches.length;
          const totalPages = Math.max(1, Math.ceil(totalMatches / perPage));
          const currentPage = Math.max(1, Math.min(totalPages, duplicateModal.page));
          const startIdx = (currentPage - 1) * perPage;
          const pageItems = allMatches.slice(startIdx, startIdx + perPage);

          return (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="duplicate-orders-modal-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/50 p-4"
              onClick={() => setDuplicateModal(null)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex max-h-[85vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-[#E6DBBA] bg-white shadow-2xl"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6DBBA] bg-[#F7F2E3] px-5 py-3.5">
                  <div className="min-w-0 flex-1">
                    <h3
                      id="duplicate-orders-modal-title"
                      className="flex items-center gap-2 text-sm font-bold text-[#57431F]"
                    >
                      <History className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        Phát hiện trùng đơn — Hạng mục #{duplicateModal.itemIndex + 1}
                      </span>
                    </h3>
                    <p className="mt-0.5 text-xs text-[#6E5629]">
                      {modalItem?.name ? `${modalItem.name} · ` : ''}
                      Tìm thấy <span className="font-mono font-semibold">{totalMatches}</span> đơn
                      tương tự trong lịch sử.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {totalPages > 1 && currentPage !== 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDuplicateModal((prev) => (prev ? { ...prev, page: 1 } : null))
                        }
                        className="inline-flex h-8 items-center rounded-md border border-[#D8C592] bg-white px-2.5 text-xs font-medium text-[#57431F] transition-colors hover:bg-[#FFFBF0]"
                      >
                        5 đơn gần nhất
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDuplicateModal(null)}
                      aria-label="Đóng cửa sổ trùng đơn"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#57431F] transition-colors hover:bg-[#EDE4C8]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto bg-[#FCFBF7] p-4">
                  {pageItems.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[#556877]">
                      Không còn đơn trùng nào phù hợp với hạng mục này.
                    </p>
                  ) : (
                    pageItems.map(({ record }) => (
                      <div
                        key={record.id}
                        className="rounded-lg border border-[#E6DBBA] bg-white p-3 text-xs shadow-2xs"
                      >
                        <div className="space-y-2.5">
                          {/* Row 1: Ngày báo giá | Số báo giá | Tên công ty */}
                          <div className="grid gap-x-5 gap-y-2 sm:grid-cols-[115px_minmax(240px,1fr)_minmax(0,1.7fr)]">
                            <div className="min-w-0">
                              <span className="block text-[10px] font-medium text-[#84724E]">
                                Ngày báo giá
                              </span>
                              <span className="block font-mono font-semibold text-[#16232E] tabular-nums">
                                {record.quoteDate || '—'}
                              </span>
                            </div>
                            <div className="min-w-0">
                              <span className="block text-[10px] font-medium text-[#84724E]">
                                Số báo giá
                              </span>
                              <span className="block break-words font-mono font-semibold text-[#0C7568]">
                                {record.quoteNumber || '—'}
                              </span>
                            </div>
                            <div className="min-w-0">
                              <span className="block text-[10px] font-medium text-[#84724E]">
                                Tên công ty
                              </span>
                              <span className="block break-words font-semibold text-[#16232E]">
                                {record.customerName || '—'}
                              </span>
                            </div>
                          </div>

                          {/* Row 2: Tên hạng mục | Số lượng | ĐVT | Đơn giá | Thuế VAT */}
                          <div className="grid gap-x-5 gap-y-2 border-t border-[#F0E8D2] pt-2 sm:grid-cols-[minmax(0,1fr)_96px_72px_124px_140px]">
                            <div className="min-w-0">
                              <span className="block text-[10px] font-medium text-[#84724E]">
                                Tên hạng mục
                              </span>
                              <span className="font-medium text-[#16232E]">
                                {record.itemName || '—'}
                              </span>
                            </div>
                            <div>
                              <span className="block text-[10px] font-medium text-[#84724E]">
                                Số lượng
                              </span>
                              <span className="font-mono font-semibold text-[#16232E] tabular-nums">
                                {record.quantity || '—'}
                              </span>
                            </div>
                            <div>
                              <span className="block text-[10px] font-medium text-[#84724E]">
                                ĐVT
                              </span>
                              <span className="font-medium text-[#16232E]">
                                {record.unit || '—'}
                              </span>
                            </div>
                            <div>
                              <span className="block text-[10px] font-medium text-[#84724E]">
                                Đơn giá
                              </span>
                              <span className="font-mono font-semibold text-[#0C7568] tabular-nums">
                                {record.unitPrice > 0 ? formatVnd(record.unitPrice) : '—'}
                              </span>
                            </div>
                            <div>
                              <span className="block text-[10px] font-medium text-[#84724E]">
                                Thuế VAT
                              </span>
                              <span className="font-medium text-[#16232E]">
                                {record.vatLabel || '—'}
                              </span>
                            </div>
                          </div>

                          {/* Row 3: NCC | Số lượng | Trọng lượng/PCS | Đơn giá NCC */}
                          <div className="grid gap-x-5 gap-y-2 border-t border-[#F0E8D2] pt-2 sm:grid-cols-[minmax(0,1fr)_104px_132px_200px]">
                            <div className="min-w-0">
                              <span className="block text-[10px] font-medium text-[#84724E]">
                                NCC
                              </span>
                              <span className="font-medium text-[#16232E]">
                                {record.supplierName || '—'}
                              </span>
                            </div>
                            <div>
                              <span className="block text-[10px] font-medium text-[#84724E]">
                                Số lượng
                              </span>
                              <span className="font-mono font-semibold text-[#16232E] tabular-nums">
                                {record.supplierQty || '—'}
                              </span>
                            </div>
                            <div>
                              <span className="block text-[10px] font-medium text-[#84724E]">
                                Trọng lượng/PCS
                              </span>
                              <span className="font-mono font-semibold text-[#16232E] tabular-nums">
                                {record.supplierWeight || '—'}
                              </span>
                            </div>
                            <div>
                              <span className="block text-[10px] font-medium text-[#84724E]">
                                {record.supplierPriceMode === 'kg'
                                  ? 'Đơn giá NCC (theo Kg)'
                                  : record.supplierPriceMode === 'pcs'
                                    ? 'Đơn giá NCC (theo PCS)'
                                    : 'Đơn giá NCC'}
                              </span>
                              <span className="font-mono font-semibold text-[#16232E] tabular-nums">
                                {record.supplierUnitPrice && record.supplierUnitPrice > 0
                                  ? formatVnd(record.supplierUnitPrice)
                                  : '—'}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center justify-end border-t border-[#F0E8D2] pt-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (!modalItem) return;
                                const { vatRate, vatIncluded } = parseVatLabel(
                                  record.vatLabel ?? ''
                                );
                                const rawQty = String(record.quantity ?? '').trim();
                                const parsedQty = rawQty ? parseDecimalInput(rawQty) : 0;
                                const nextQty =
                                  Number.isFinite(parsedQty) && parsedQty > 0
                                    ? parsedQty
                                    : modalItem.quantity;
                                const nextPrice =
                                  Number(record.unitPrice) > 0
                                    ? Number(record.unitPrice)
                                    : modalItem.unitPrice;
                                const nextGrade =
                                  (record.materialGrade ?? '').trim() || modalItem.materialGrade;
                                const nextShape =
                                  (record.materialShape ?? '').trim() || modalItem.materialShape;
                                const nextDims =
                                  record.dimsMap && Object.keys(record.dimsMap).length > 0
                                    ? { ...record.dimsMap }
                                    : modalItem.materialDims
                                      ? { ...modalItem.materialDims }
                                      : {};
                                const defaultDensity = getDefaultDensityForGrade(nextGrade);
                                const nextSupplierPrice =
                                  record.supplierUnitPrice && record.supplierUnitPrice > 0
                                    ? String(record.supplierUnitPrice).replace('.', ',')
                                    : '';
                                onUpdateItem(modalItem.id, {
                                  ...(record.itemName ? { name: record.itemName, nameManual: true } : {}),
                                  ...(record.unit ? { unit: record.unit } : {}),
                                  quantity: nextQty,
                                  quantityInput: '',
                                  unitPrice: nextPrice,
                                  unitPriceInput: '',
                                  vatRate,
                                  vatIncluded,
                                  ...(nextGrade !== undefined ? { materialGrade: nextGrade } : {}),
                                  ...(nextShape !== undefined ? { materialShape: nextShape } : {}),
                                  materialDims: nextDims,
                                  materialDensity:
                                    defaultDensity !== null
                                      ? String(defaultDensity)
                                      : (modalItem.materialDensity ?? ''),
                                  supplierName: record.supplierName ?? '',
                                  supplierQty: record.supplierQty ?? '',
                                  supplierWeight: record.supplierWeight ?? '',
                                  supplierWeightManual: Boolean(record.supplierWeight),
                                  supplierPriceMode: record.supplierPriceMode ?? 'kg',
                                  supplierPriceInput: nextSupplierPrice,
                                  supplierVatRate: vatRate,
                                  supplierVatIncluded: false,
                                });
                                setDuplicateModal(null);
                              }}
                              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#0F8C7D] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568] whitespace-nowrap"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Áp dụng đơn giá này</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6DBBA] bg-white px-5 py-3">
                  <span className="text-xs text-[#556877]">
                    {totalMatches > 0
                      ? `Đang hiện ${startIdx + 1}–${Math.min(startIdx + perPage, totalMatches)} / ${totalMatches} đơn`
                      : '0 đơn'}
                  </span>
                  <div className="flex items-center gap-2">
                    {totalPages > 1 && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={currentPage <= 1}
                          onClick={() =>
                            setDuplicateModal((prev) =>
                              prev ? { ...prev, page: Math.max(1, currentPage - 1) } : null
                            )
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-45"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Trang trước</span>
                        </button>
                        <span className="px-1.5 font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                          {currentPage} / {totalPages}
                        </span>
                        <button
                          type="button"
                          disabled={currentPage >= totalPages}
                          onClick={() =>
                            setDuplicateModal((prev) =>
                              prev
                                ? { ...prev, page: Math.min(totalPages, currentPage + 1) }
                                : null
                            )
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-45"
                        >
                          <span>Trang sau</span>
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setDuplicateModal(null)}
                      className="inline-flex h-8 items-center rounded-md bg-[#0F8C7D] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568]"
                    >
                      Đóng
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
    </section>
  );
}
