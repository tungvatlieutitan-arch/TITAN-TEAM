import type { QuotationDraft } from '../../types/business';
import { formatFormulaInput } from '../../utils/priceFormula';
import { formatVnd } from '../../utils/vietnameseMoney';
import { computeSupplierAmounts } from './quotationHelpers';

export interface NccTableMetrics {
  header: { top: number; height: number } | null;
  rows: Record<string, { top: number; height: number }>;
  tableBottom: number;
}

interface NccReferencePanelProps {
  draft: QuotationDraft;
  grandTotal: number;
  metrics: NccTableMetrics;
}

function formatMarginPct(diffTotal: number, grandTotal: number): string | null {
  if (grandTotal <= 0) return null;
  const pct = (diffTotal / grandTotal) * 100;
  if (!Number.isFinite(pct)) return null;
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

export function NccReferencePanel({ draft, grandTotal, metrics }: NccReferencePanelProps) {
  const supplierRows = draft.items.map((item, idx) => {
    const calc = computeSupplierAmounts(item, draft.vatRate);
    const isCollapsed = item.supplierCollapsed !== false;
    const rawUnitPriceText = (item.unitPriceInput ?? '').trim();
    const sellingPriceText = rawUnitPriceText
      ? formatFormulaInput(rawUnitPriceText)
      : item.unitPrice > 0
        ? formatVnd(item.unitPrice)
        : '—';
    return {
      id: item.id,
      index: idx + 1,
      isCollapsed,
      supplierName: (item.supplierName ?? '').trim(),
      hasPrice: !isCollapsed && calc.hasPrice,
      supplierUnit: calc.unitPrice,
      supplierLineTotal: isCollapsed ? 0 : calc.lineTotal,
      isFormula: calc.evaluated.isFormula,
      formulaText: formatFormulaInput((item.supplierPriceInput ?? '').trim()),
      error: isCollapsed ? null : calc.evaluated.error,
      qty: calc.qty,
      weight: calc.weight,
      mode: calc.mode,
      vatRate: calc.vatRate,
      vatIncluded: calc.vatIncluded,
      unitVatAmount: calc.unitVatAmount,
      sellingPriceText,
    };
  });

  const totalSupplier = supplierRows.reduce((sum, r) => sum + r.supplierLineTotal, 0);
  const anySupplierData = supplierRows.some(
    (r) => !r.isCollapsed && (r.supplierName || r.hasPrice || r.error)
  );
  const diffTotal = grandTotal - totalSupplier;
  const marginPct = totalSupplier > 0 ? formatMarginPct(diffTotal, grandTotal) : null;

  function buildFormulaTooltip(row: (typeof supplierRows)[number]): string | undefined {
    if (!row.hasPrice) return undefined;
    const vatText = row.vatIncluded
      ? ` (đã gồm VAT ${row.vatRate}%)`
      : ` + VAT ${row.vatRate}% (${formatVnd(row.unitVatAmount)}/đv)`;
    if (row.mode === 'kg') {
      return `Theo Kg: ${formatVnd(row.supplierUnit)} × ${row.weight} kg × ${row.qty}${vatText}`;
    }
    return `Theo PCS: ${formatVnd(row.supplierUnit)} × ${row.qty}${vatText}`;
  }

  return (
    <aside
      aria-label="So sánh giá Nhà cung cấp (chỉ tham khảo)"
      className="no-print relative w-[440px] shrink-0 text-xs text-[#16232E]"
    >
      {metrics.header && (
        <div>
          <div
            style={{ top: `${metrics.header.top - 22}px` }}
            className="absolute inset-x-0 flex items-center justify-between px-2 text-[11px] font-semibold text-[#556877]"
          >
            <span>Tham khảo NCC (không xuất PDF)</span>
          </div>

          <div
            style={{
              top: `${metrics.header.top}px`,
              height: `${metrics.header.height}px`,
            }}
            className="absolute inset-x-0 grid grid-cols-[78px_minmax(60px,1fr)_34px_42px_62px_46px_74px] items-center border-y border-l border-dashed border-y-[#16232E]/20 border-l-[#B9CBD3] bg-[#EFF5F7]/85 px-2 text-[10.5px] font-semibold text-[#16232E]"
          >
            <div className="border-r border-dashed border-[#B9CBD3] pr-1.5 text-right text-[#0C7568]">
              Giá bán
            </div>
            <div className="pl-1.5 pr-1">NCC</div>
            <div className="pr-1 text-right">SL</div>
            <div className="pr-1 text-right">TL</div>
            <div className="pr-1 text-right">Đơn giá</div>
            <div className="px-0.5 text-right">Thuế</div>
            <div className="text-right">Thành tiền</div>
          </div>

          {supplierRows.map((row) => {
            const box = metrics.rows[row.id];
            if (!box) return null;
            return (
              <div
                key={row.id}
                style={{
                  top: `${box.top}px`,
                  height: `${box.height}px`,
                }}
                className="absolute inset-x-0 grid grid-cols-[78px_minmax(60px,1fr)_34px_42px_62px_46px_74px] items-center border-b border-l border-dashed border-b-[#DCE6EA] border-l-[#B9CBD3] bg-[#FBFDFE] px-2 text-[10.5px]"
              >
                <div
                  title={row.sellingPriceText}
                  className="truncate border-r border-dashed border-[#B9CBD3] pr-1.5 text-right font-mono font-semibold tabular-nums text-[#0C7568]"
                >
                  {row.sellingPriceText}
                </div>
                {row.isCollapsed ? (
                  <div className="col-span-6 pl-2 text-[10px] italic text-[#8496A4]" />
                ) : (
                  <>
                    <div className="truncate pl-1.5 pr-1 text-[#16232E]" title={row.supplierName}>
                      {row.supplierName || <span className="text-[#8496A4]">—</span>}
                    </div>
                    <div className="pr-1 text-right font-mono tabular-nums text-[#16232E]">
                      {formatVnd(row.qty)}
                    </div>
                    <div
                      className={`pr-1 text-right font-mono tabular-nums ${
                        row.mode === 'kg' ? 'text-[#16232E]' : 'text-[#8496A4]'
                      }`}
                      title={
                        row.mode === 'kg'
                          ? 'Đang tính giá theo Kg (TL/PCS)'
                          : 'Đang tính giá theo PCS (không nhân trọng lượng)'
                      }
                    >
                      {row.mode === 'kg' ? formatVnd(row.weight) : '—'}
                    </div>
                    <div className="pr-1 text-right font-mono tabular-nums leading-tight">
                      {row.error ? (
                        <span className="text-[10px] text-[#C93B2B]">Lỗi hàm</span>
                      ) : row.hasPrice ? (
                        <>
                          <div className="text-[#16232E]">{formatVnd(row.supplierUnit)}</div>
                          {row.isFormula && (
                            <div
                              title={row.formulaText}
                              className="truncate text-[9.5px] text-[#8496A4]"
                            >
                              {row.formulaText}
                            </div>
                          )}
                        </>
                      ) : (
                        <span className="text-[#8496A4]">—</span>
                      )}
                    </div>
                    <div className="px-0.5 text-right leading-tight text-[#556877]">
                      {row.vatIncluded ? (
                        <span className="text-[9.5px] font-medium text-[#0F8C7D]">
                          Gồm {row.vatRate}%
                        </span>
                      ) : (
                        <div className="font-mono tabular-nums text-right">
                          <div className="text-[#16232E]">{row.vatRate}%</div>
                          {row.hasPrice && (
                            <div
                              title="Thuế tính trên 1 đơn giá NCC"
                              className="truncate text-[9.5px] text-[#8496A4]"
                            >
                              {formatVnd(row.unitVatAmount)}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <div
                      title={buildFormulaTooltip(row)}
                      className="text-right font-mono font-semibold tabular-nums leading-tight text-[#16232E]"
                    >
                      {row.hasPrice ? formatVnd(row.supplierLineTotal) : '—'}
                    </div>
                  </>
                )}
              </div>
            );
          })}

          {anySupplierData && (
            <div
              style={{ top: `${metrics.tableBottom + 12}px` }}
              className="absolute inset-x-0 space-y-1.5 rounded-lg border border-dashed border-[#C7D3D9] bg-[#FBFDFE] px-3 py-2.5 text-xs"
            >
              <div className="flex justify-between text-[#556877]">
                <span>Tổng tiền NCC:</span>
                <span className="font-mono font-semibold text-[#16232E] tabular-nums">
                  {formatVnd(totalSupplier)} đ
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[#556877]">
                <span>Chênh lệch (Bán − NCC):</span>
                <span
                  title="Tỷ suất lợi nhuận gộp tính trên tổng giá bán"
                  className={`font-mono font-semibold tabular-nums ${
                    diffTotal >= 0 ? 'text-[#0F8C7D]' : 'text-[#C93B2B]'
                  }`}
                >
                  {diffTotal >= 0 ? '+' : ''}
                  {formatVnd(diffTotal)} đ
                  {marginPct ? ` (${marginPct})` : ''}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
