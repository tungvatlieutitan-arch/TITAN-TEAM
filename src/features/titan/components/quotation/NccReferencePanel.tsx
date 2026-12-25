import type { QuotationDraft } from '../../types/business';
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
    const isCollapsed = Boolean(item.supplierCollapsed);
    const rawUnitPriceText = (item.unitPriceInput ?? '').trim();
    const sellingPriceText = rawUnitPriceText
      ? rawUnitPriceText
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
      formulaText: (item.supplierPriceInput ?? '').trim(),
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
      className="no-print w-full shrink-0 text-xs text-[#16232E] xl:relative xl:w-[545px]"
    >
      {/* Desktop: row-aligned straight across from A4 quotation table */}
      {metrics.header && (
        <div className="hidden xl:block">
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
            className="absolute inset-x-0 grid grid-cols-[90px_minmax(74px,1.2fr)_40px_50px_70px_54px_82px] items-center border-y border-l border-dashed border-y-[#16232E]/20 border-l-[#B9CBD3] bg-[#EFF5F7]/85 px-2 text-[11px] font-semibold text-[#16232E]"
          >
            <div className="border-r border-dashed border-[#B9CBD3] pr-1.5 text-right text-[#0C7568]">
              Giá bán
            </div>
            <div className="pl-1.5 pr-1.5">NCC</div>
            <div className="pr-1 text-right">SL</div>
            <div className="pr-1 text-right">TL/PCS</div>
            <div className="pr-1.5 text-right">Đơn giá</div>
            <div className="px-1 text-right">Thuế</div>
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
                className="absolute inset-x-0 grid grid-cols-[90px_minmax(74px,1.2fr)_40px_50px_70px_54px_82px] items-center border-b border-l border-dashed border-b-[#DCE6EA] border-l-[#B9CBD3] bg-[#FBFDFE] px-2 text-[11px]"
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
                    <div className="truncate pl-1.5 pr-1.5 text-[#16232E]" title={row.supplierName}>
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
                          ? 'Đang tính giá theo Kg'
                          : 'Đang tính giá theo PCS (không nhân trọng lượng)'
                      }
                    >
                      {row.mode === 'kg' ? formatVnd(row.weight) : '—'}
                    </div>
                    <div className="pr-1.5 text-right font-mono tabular-nums leading-tight">
                      {row.error ? (
                        <span className="text-[10px] text-[#C93B2B]">Lỗi hàm</span>
                      ) : row.hasPrice ? (
                        <>
                          <div className="text-[#16232E]">{formatVnd(row.supplierUnit)}</div>
                          {row.isFormula && (
                            <div
                              title={row.formulaText}
                              className="truncate text-[10px] text-[#8496A4]"
                            >
                              {row.formulaText}
                            </div>
                          )}
                        </>
                      ) : (
                        <span className="text-[#8496A4]">—</span>
                      )}
                    </div>
                    <div className="px-1 text-right leading-tight text-[#556877]">
                      {row.vatIncluded ? (
                        <span className="text-[10px] font-medium text-[#0F8C7D]">
                          Gồm {row.vatRate}%
                        </span>
                      ) : (
                        <div className="font-mono tabular-nums text-right">
                          <div className="text-[#16232E]">{row.vatRate}%</div>
                          {row.hasPrice && (
                            <div
                              title="Thuế tính trên 1 đơn giá NCC"
                              className="truncate text-[10px] text-[#8496A4]"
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

      {/* Mobile / Tablet fallback (< xl) */}
      <div className="rounded-xl border border-dashed border-[#C7D3D9] bg-[#FBFDFE] p-4 xl:hidden">
        <div className="border-b border-[#DCE6EA] pb-2 font-semibold text-[#16232E]">
          Tham khảo NCC (không xuất PDF)
        </div>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-y border-[#16232E]/20 bg-[#EFF5F7] text-left font-semibold text-[#16232E]">
                <th className="border-r border-dashed border-[#B9CBD3] px-2 py-2 text-right text-[#0C7568]">
                  Giá bán
                </th>
                <th className="px-2 py-2">NCC</th>
                <th className="px-2 py-2 text-right">SL</th>
                <th className="px-2 py-2 text-right">TL/PCS</th>
                <th className="px-2 py-2 text-right">Đơn giá</th>
                <th className="px-2 py-2 text-right">Thuế</th>
                <th className="px-2 py-2 text-right">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {supplierRows.map((row) => (
                <tr key={row.id} className="border-b border-[#DCE6EA]">
                  <td
                    title={row.sellingPriceText}
                    className="whitespace-nowrap border-r border-dashed border-[#B9CBD3] px-2 py-2 text-right font-mono font-semibold tabular-nums text-[#0C7568]"
                  >
                    {row.sellingPriceText}
                  </td>
                  {row.isCollapsed ? (
                    <td colSpan={6} className="px-2 py-2 text-[11px] italic text-[#8496A4]" />
                  ) : (
                    <>
                      <td className="px-2 py-2 text-[#16232E]">{row.supplierName || '—'}</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">
                        {formatVnd(row.qty)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">
                        {row.mode === 'kg' ? formatVnd(row.weight) : '—'}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">
                        {row.error ? (
                          <span className="text-[#C93B2B]">Lỗi hàm</span>
                        ) : row.hasPrice ? (
                          formatVnd(row.supplierUnit)
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-2 py-2 text-right text-[#556877]">
                        {row.vatIncluded ? (
                          <span className="text-[11px] font-medium text-[#0F8C7D]">
                            Gồm {row.vatRate}%
                          </span>
                        ) : (
                          <div className="font-mono leading-tight tabular-nums text-right">
                            <div className="text-[#16232E]">{row.vatRate}%</div>
                            {row.hasPrice && (
                              <div className="text-[10px] text-[#8496A4]">
                                {formatVnd(row.unitVatAmount)}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td
                        title={buildFormulaTooltip(row)}
                        className="px-2 py-2 text-right font-mono font-semibold tabular-nums"
                      >
                        {row.hasPrice ? formatVnd(row.supplierLineTotal) : '—'}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {anySupplierData && (
          <div className="mt-3 space-y-1 border-t border-[#DCE6EA] pt-2.5 text-xs">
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
    </aside>
  );
}
