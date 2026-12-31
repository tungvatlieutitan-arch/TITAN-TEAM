import { GripHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DEFAULT_QUOTATION_DEFAULTS } from '../../services/taxLookup';
import type { QuotationDraft, SellerProfile } from '../../types/business';
import { formatVnd } from '../../utils/vietnameseMoney';
import {
  computeLineAmounts,
  formatViDateFromIso,
  type DocumentTotals,
} from './quotationHelpers';

interface QuotationPreviewProps {
  printSheetRef: React.RefObject<HTMLElement | null>;
  quoteHeaderRowRef: React.RefObject<HTMLTableRowElement | null>;
  quoteItemRowRefs: React.RefObject<Record<string, HTMLTableRowElement | null>>;
  draft: QuotationDraft;
  seller: SellerProfile;
  totals: DocumentTotals & { amountInWords: string };
  pageBreakPositions: number[];
  defaultPageHeightPx: number;
  sheetHeightPx: number;
  compactPaired?: boolean;
  previewScale?: number;
  onDragPageBreak?: (index: number, nextTopPx: number) => void;
}

export function QuotationPreview({
  printSheetRef,
  quoteHeaderRowRef,
  quoteItemRowRefs,
  draft,
  seller,
  totals,
  pageBreakPositions,
  defaultPageHeightPx,
  sheetHeightPx,
  compactPaired = false,
  previewScale = 1,
  onDragPageBreak,
}: QuotationPreviewProps) {
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);

  useEffect(() => {
    if (draggingIdx === null) return;
    const handleMove = (e: PointerEvent) => {
      const sheetEl = printSheetRef.current;
      if (!sheetEl) return;
      const top = sheetEl.getBoundingClientRect().top;
      const safeScale = previewScale > 0.1 ? previewScale : 1;
      onDragPageBreak?.(draggingIdx, Math.round((e.clientY - top) / safeScale));
    };
    const handleUp = () => {
      setDraggingIdx(null);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [draggingIdx, onDragPageBreak, previewScale, printSheetRef]);

  const lastBreak = pageBreakPositions[pageBreakPositions.length - 1] ?? 0;
  const hasTrailingPage =
    pageBreakPositions.length === 0 || lastBreak < Math.max(0, sheetHeightPx - 8);
  const totalPages =
    pageBreakPositions.length === 0
      ? 1
      : hasTrailingPage
        ? pageBreakPositions.length + 1
        : pageBreakPositions.length;

  return (
    <div
      className={
        compactPaired
          ? 'relative w-full min-w-[720px] max-w-[794px] flex-1'
          : 'relative mx-auto w-[794px] shrink-0'
      }
    >
      <article
        ref={printSheetRef}
        className="print-sheet w-full rounded-xl border border-[#DCE6EA] bg-white p-6 text-[#16232E] shadow-xs"
      >
        {/* Seller Header */}
        <header className="flex items-start justify-between gap-4 border-b border-[#DCE6EA] pb-4">
          <div className="flex items-start gap-3.5">
            {seller.logoDataUrl && (
              <img
                src={seller.logoDataUrl}
                alt="Logo đơn vị báo giá"
                referrerPolicy="no-referrer"
                style={{
                  height: `${Math.round((64 * (seller.logoScale ?? 100)) / 100)}px`,
                  width: 'auto',
                  maxWidth: 'none',
                  marginLeft: `${seller.logoOffsetX ?? 0}px`,
                  marginTop: `${seller.logoOffsetY ?? 0}px`,
                }}
                className="shrink-0 object-contain"
              />
            )}
            <div className="space-y-0.5">
              <h3 className="text-xl font-bold leading-snug text-[#16232E]">
                {seller.companyName || 'TÊN ĐƠN VỊ BÁO GIÁ'}
              </h3>
              <p className="text-xs text-[#556877]">
                MST: <span className="font-mono tabular-nums">{seller.taxCode || '—'}</span>
              </p>
              <p className="text-xs text-[#556877] whitespace-pre-line">
                Địa chỉ: {seller.address || '—'}
              </p>
              {seller.warehouseAddress?.trim() && (
                <p
                  className="text-xs whitespace-pre-wrap"
                  style={{ color: seller.warehouseAddressColor || '#556877' }}
                >
                  {seller.warehouseAddress}
                </p>
              )}
              {(seller.email || seller.website?.trim()) && (
                <p className="text-xs text-[#556877]">
                  {seller.email ? `Email: ${seller.email}` : null}
                  {seller.email && seller.website?.trim() ? ' · ' : ''}
                  {seller.website?.trim() ? `Website: ${seller.website.trim()}` : null}
                </p>
              )}
              {(seller.salespersonName?.trim() || seller.phone?.trim()) && (
                <p
                  className="text-xs"
                  style={{ color: seller.phoneColor || '#556877' }}
                >
                  {seller.salespersonName?.trim() && seller.phone?.trim() ? (
                    <>
                      <span>{seller.salespersonName.trim()}</span>
                      {' - '}
                      <span className="font-mono">{seller.phone.trim()}</span>
                    </>
                  ) : seller.salespersonName?.trim() ? (
                    <span>{seller.salespersonName.trim()}</span>
                  ) : (
                    <>
                      Tel: <span className="font-mono">{seller.phone.trim()}</span>
                    </>
                  )}
                </p>
              )}
            </div>
          </div>
        </header>

        {/* Title */}
        <div className="py-5 text-center">
          <h2 className="text-xl font-bold tracking-tight text-[#16232E]">
            {draft.documentTitle?.trim() || DEFAULT_QUOTATION_DEFAULTS.documentTitle}
          </h2>
          <p className="mt-1 text-xs text-[#556877]">
            Số: <span className="font-mono font-semibold text-[#16232E]">{draft.quoteNumber}</span>
            <span aria-hidden="true"> · </span>
            Ngày: <span className="font-mono tabular-nums">{formatViDateFromIso(draft.quoteDate)}</span>
            {draft.validDays > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                Hiệu lực {draft.validDays} ngày
              </>
            )}
          </p>
        </div>

        {/* Buyer & Terms Block */}
        <div className="mb-5 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] p-3.5 text-xs">
          <div className="font-semibold text-[#16232E]">
            Kính gửi: {draft.customerName || 'Quý Khách hàng / Đối tác'}
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-x-6 gap-y-1 text-[#556877]">
            <div>
              Mã số thuế:{' '}
              <span className="font-mono font-medium text-[#16232E] tabular-nums">
                {draft.customerTaxCode || '—'}
              </span>
            </div>
            <div>
              Thời gian giao hàng:{' '}
              <span className="text-[#16232E]">{draft.deliveryTime || '—'}</span>
            </div>

            <div>
              Địa chỉ: <span className="text-[#16232E]">{draft.customerAddress || '—'}</span>
            </div>
            <div>
              Địa điểm giao hàng:{' '}
              <span className="text-[#16232E]">{draft.deliveryLocation || '—'}</span>
            </div>

            <div>
              Liên hệ: <span className="text-[#16232E]">{draft.customerContact || '—'}</span>
            </div>
            <div>
              Xuất xứ: <span className="text-[#16232E]">{draft.origin || '—'}</span>
            </div>

            <div>
              SĐT: <span className="text-[#16232E]">{draft.customerPhone || '—'}</span>
            </div>
            <div>
              Phương thức thanh toán:{' '}
              <span className="text-[#16232E]">{draft.paymentMethod || '—'}</span>
            </div>

            <div>
              Email: <span className="text-[#16232E]">{draft.customerEmail || '—'}</span>
            </div>
            <div>
              Thời hạn thanh toán:{' '}
              <span className="text-[#16232E]">{draft.paymentTerm || '—'}</span>
            </div>
          </div>
        </div>

        {/* Items Table */}
        <div className="overflow-visible">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr
                ref={quoteHeaderRowRef}
                className="border-y border-[#16232E]/20 bg-[#EFF5F7] text-left font-semibold text-[#16232E]"
              >
                <th className="w-8 px-1.5 py-2 text-center">STT</th>
                <th className="min-w-[160px] px-1.5 py-2">Tên hàng hóa / Quy cách</th>
                <th className="w-11 px-1 py-2 text-right">SL</th>
                <th className="w-11 px-1 py-2 text-center">ĐVT</th>
                <th className="w-20 px-1.5 py-2 text-right">Đơn giá</th>
                <th className="w-24 px-1.5 py-2 text-right">Thuế VAT</th>
                <th className="w-24 px-1.5 py-2 text-right">Thành tiền</th>
                <th className="w-24 px-1.5 py-2 text-center">Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {draft.items.map((item, idx) => {
                const { baseAmount, vatRate, vatIncluded } = computeLineAmounts(
                  item,
                  draft.vatRate
                );
                return (
                  <tr
                    key={item.id}
                    ref={(el) => {
                      quoteItemRowRefs.current[item.id] = el;
                    }}
                    className="border-b border-[#DCE6EA]"
                  >
                    <td className="px-2 py-2 text-center font-mono text-[#556877] tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-2 py-2 font-medium text-[#16232E]">
                      {item.name || 'Chưa nhập tên hạng mục'}
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums">
                      {formatVnd(item.quantity)}
                    </td>
                    <td className="px-2 py-2 text-center text-[#556877]">
                      {item.unit || '—'}
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums">
                      {formatVnd(item.unitPrice)}
                    </td>
                    <td className="px-2 py-2 text-right text-[#16232E] whitespace-nowrap">
                      {vatIncluded ? (
                        <span className="font-medium text-[#0F8C7D]">
                          Đã gồm VAT {vatRate}%
                        </span>
                      ) : (
                        <span className="font-mono font-medium tabular-nums">{vatRate}%</span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums">
                      {formatVnd(baseAmount)}
                    </td>
                    <td className="px-2 py-2 text-center text-[11px] text-[#556877] whitespace-pre-line">
                      {item.itemNote?.trim() || ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="text-xs font-medium text-[#556877]">
                <td
                  colSpan={6}
                  className="border-t border-[#16232E]/20 px-2 pt-2.5 pb-1 text-right"
                >
                  Cộng tiền hàng (chưa VAT):
                </td>
                <td className="border-t border-[#16232E]/20 px-2 pt-2.5 pb-1 text-right font-mono font-semibold text-[#16232E] tabular-nums whitespace-nowrap">
                  {formatVnd(totals.subtotal)} đ
                </td>
                <td className="border-t border-[#16232E]/20" />
              </tr>
              {totals.vatRows.map((row) => (
                <tr key={row.rate} className="text-xs font-medium text-[#556877]">
                  <td colSpan={6} className="px-2 py-0.5 text-right">
                    Thuế GTGT ({row.rate}%):
                  </td>
                  <td className="px-2 py-0.5 text-right font-mono text-[#16232E] tabular-nums whitespace-nowrap">
                    {row.hasExcluded ? (
                      <>
                        {formatVnd(row.vatAmount)} đ
                        {row.hasIncluded && (
                          <span className="ml-1 font-sans text-[10px] font-normal text-[#0F8C7D]">
                            (một số mục đã gồm)
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="font-sans font-medium text-[#0F8C7D]">Đã gồm</span>
                    )}
                  </td>
                  <td />
                </tr>
              ))}
              <tr className="text-sm font-bold text-[#0F8C7D]">
                <td colSpan={6} className="px-2 pt-1.5 pb-1 text-right">
                  Tổng thanh toán:
                </td>
                <td className="px-2 pt-1.5 pb-1 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatVnd(totals.grandTotal)} đ
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>

        <p className="mt-3 text-xs italic text-[#16232E]">
          <span className="font-semibold not-italic">Bằng chữ: </span>
          {totals.amountInWords}
        </p>

        {/* Bank Info & Notes */}
        <div className="mt-4 space-y-2 border-t border-[#DCE6EA] pt-3 text-xs text-[#556877]">
          {seller.bankAccount &&
            (() => {
              const sharedBankColor = seller.bankNameColor || seller.bankAccountColor || '';
              return (
                <div className="leading-5">
                  <div className="font-semibold text-[#16232E]">Thông tin chuyển khoản:</div>
                  <div
                    className="mt-0.5 space-y-0.5 pl-2"
                    style={sharedBankColor ? { color: sharedBankColor } : undefined}
                  >
                    <div>
                      STK:{' '}
                      <span
                        className="font-mono font-semibold"
                        style={{ color: sharedBankColor || '#16232E' }}
                      >
                        {seller.bankAccount}
                      </span>
                      {seller.bankName ? ` — ${seller.bankName}` : ''}
                    </div>
                    {seller.bankOwner && <div>Chủ TK: {seller.bankOwner}</div>}
                  </div>
                </div>
              );
            })()}
          {(draft.highlightNotes?.trim() || draft.notes?.trim()) && (
            <div className="leading-5">
              <div className="font-semibold text-[#16232E]">Ghi chú:</div>
              {draft.highlightNotes?.trim() && (
                <div className="mt-0.5 whitespace-pre-line font-medium text-[#DC2626]">
                  {draft.highlightNotes}
                </div>
              )}
              {draft.notes?.trim() && (
                <div className="mt-0.5 whitespace-pre-line">{draft.notes}</div>
              )}
            </div>
          )}
        </div>

        {/* Signatures */}
        <div className="mt-7 grid grid-cols-2 gap-4 text-center text-xs">
          <div>
            <p className="font-semibold text-[#16232E]">Xác nhận của Khách hàng</p>
            <p className="mt-0.5 text-[11px] text-[#556877]">(Ký và ghi rõ họ tên)</p>
            <div className="h-24" />
          </div>
          <div className="flex flex-col items-center">
            <p className="font-semibold text-[#16232E]">Đại diện Bên báo giá</p>
            <p className="mt-0.5 text-[11px] text-[#556877]">(Ký, đóng dấu và ghi rõ họ tên)</p>
            {(() => {
              const effectiveShowStamp =
                draft.showStamp !== undefined ? draft.showStamp : Boolean(seller.showStamp);
              const effectiveSignerTopGap =
                draft.signerTopGap !== undefined ? draft.signerTopGap : (seller.signerTopGap ?? 48);
              const effectiveSignerTitle =
                draft.signerTitle !== undefined ? draft.signerTitle : seller.signerTitle;
              const effectiveSignerName =
                draft.signerName !== undefined ? draft.signerName : seller.signerName;
              return effectiveShowStamp ? (
                <div className="flex min-h-24 w-full items-center justify-center py-2">
                  {seller.stampDataUrl ? (
                    <img
                      src={seller.stampDataUrl}
                      alt="Logo mộc công ty"
                      referrerPolicy="no-referrer"
                      style={{
                        height: `${Math.round((96 * (seller.stampScale ?? 100)) / 100)}px`,
                        width: 'auto',
                        maxWidth: 'none',
                        transform: `translate(${seller.stampOffsetX ?? 18}px, ${seller.stampOffsetY ?? 0}px)`,
                      }}
                      className="object-contain"
                    />
                  ) : (
                    <div className="h-20" />
                  )}
                </div>
              ) : (
                <>
                  <div
                    style={{ height: `${Math.max(0, Math.min(96, effectiveSignerTopGap))}px` }}
                  />
                  {effectiveSignerTitle?.trim() && (
                    <p className="font-semibold text-[#16232E]">{effectiveSignerTitle.trim()}</p>
                  )}
                  {effectiveSignerName?.trim() && (
                    <p className="mt-0.5 font-semibold text-[#16232E]">
                      {effectiveSignerName.trim()}
                    </p>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      </article>

      {/* Active page frame highlight while dragging a page break */}
      {draggingIdx !== null && pageBreakPositions[draggingIdx] !== undefined && (
        <div
          style={{
            top: `${draggingIdx === 0 ? 0 : (pageBreakPositions[draggingIdx - 1] ?? 0)}px`,
            height: `${Math.max(
              0,
              pageBreakPositions[draggingIdx]! -
                (draggingIdx === 0 ? 0 : (pageBreakPositions[draggingIdx - 1] ?? 0))
            )}px`,
          }}
          className="no-print pointer-events-none absolute inset-x-0 z-10 rounded border-2 border-[#0F8C7D]/60 bg-[#0F8C7D]/[0.04]"
        />
      )}

      {/* Draggable A4 Page-Break Guides (outside printSheetRef so never captured in PDF) */}
      {pageBreakPositions.map((topPx, idx) => {
        const prevTop = idx === 0 ? 0 : (pageBreakPositions[idx - 1] ?? 0);
        const sliceHeight = Math.max(1, topPx - prevTop);
        const isScaled = defaultPageHeightPx > 0 && sliceHeight > defaultPageHeightPx + 4;
        const scalePct = isScaled
          ? Math.max(10, Math.round((defaultPageHeightPx / sliceHeight) * 100))
          : 100;
        const isDragging = draggingIdx === idx;
        const isAtBottom = topPx >= Math.max(0, sheetHeightPx - 8);

        return (
          <div
            key={`break-${idx}`}
            style={{ top: `${topPx}px` }}
            onPointerDown={(e) => {
              e.preventDefault();
              setDraggingIdx(idx);
            }}
            role="separator"
            aria-orientation="horizontal"
            aria-label={`Kéo để chỉnh ngắt trang ${idx + 1}`}
            title="Kéo lên hoặc xuống để chỉnh vùng in cho trang này"
            className="no-print group absolute inset-x-0 z-20 flex h-6 -translate-y-1/2 cursor-ns-resize touch-none select-none items-center"
          >
            <div
              className={`h-0 w-full transition-colors ${
                isDragging
                  ? 'border-t-2 border-solid border-[#0F8C7D]'
                  : 'border-t-2 border-dashed border-[#E06D53]/85 group-hover:border-[#0F8C7D]'
              }`}
            />
            <span
              className={`absolute right-2 inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] font-semibold shadow-sm ring-1 transition-colors ${
                isDragging
                  ? 'bg-[#0F8C7D] text-white ring-[#0C7568]'
                  : 'bg-[#FFF3F0] text-[#C93B2B] ring-[#F2C7C1] group-hover:bg-[#E6F4F1] group-hover:text-[#0C7568] group-hover:ring-[#0F8C7D]/40'
              }`}
            >
              <GripHorizontal className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>
                {isAtBottom
                  ? `Khung trang ${idx + 1}/${totalPages}`
                  : `Ngắt trang ${idx + 1} · ${idx + 1}/${totalPages}`}
              </span>
              {isScaled && <span className="opacity-90">· tự co {scalePct}%</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}
