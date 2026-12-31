import { GripHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DEFAULT_BBGN_DEFAULTS, DEFAULT_BBGN_LOCATION } from '../../services/taxLookup';
import type { BbgnDraft, SellerProfile } from '../../types/business';
import { buildAutoProductNameParts } from '../../utils/materialCatalog';
import { formatVnd } from '../../utils/vietnameseMoney';
import {
  computeLineAmounts,
  formatViDateFromIso,
  type DocumentTotals,
} from '../quotation/quotationHelpers';

interface BbgnPreviewProps {
  printSheetRef: React.RefObject<HTMLElement | null>;
  draft: BbgnDraft;
  seller: SellerProfile;
  totals: DocumentTotals;
  pageBreakPositions: number[];
  defaultPageHeightPx: number;
  sheetHeightPx: number;
  previewScale?: number;
  onDragPageBreak?: (index: number, nextTopPx: number) => void;
}

export function BbgnPreview({
  printSheetRef,
  draft,
  seller,
  totals,
  pageBreakPositions,
  defaultPageHeightPx,
  sheetHeightPx,
  previewScale = 1,
  onDragPageBreak,
}: BbgnPreviewProps) {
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

  const displayLocation = draft.deliveryLocation.trim()
    ? draft.deliveryLocation
    : DEFAULT_BBGN_LOCATION;
  const hideSpecs = Boolean(draft.hideSpecs);

  return (
    <div className="relative mx-auto w-[794px] shrink-0">
      <article
        ref={printSheetRef}
        className="print-sheet w-full rounded-xl border border-[#DCE6EA] bg-white p-7 text-[#16232E] shadow-xs"
      >
        {/* Seller Header — identical to QuotationPreview */}
        <header className="flex items-start justify-between gap-4 pb-3">
          <div className="flex items-start gap-3.5">
            {seller.logoDataUrl && (
              <img
                src={seller.logoDataUrl}
                alt="Logo đơn vị giao hàng"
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
                {seller.companyName || 'TÊN ĐƠN VỊ GIAO HÀNG'}
              </h3>
              <p className="text-xs text-[#556877]">
                MST: <span className="font-mono tabular-nums">{seller.taxCode || '—'}</span>
              </p>
              <p className="whitespace-pre-line text-xs text-[#556877]">
                Địa chỉ: {seller.address || '—'}
              </p>
              {seller.warehouseAddress?.trim() && (
                <p
                  className="whitespace-pre-wrap text-xs"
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
                <p className="text-xs" style={{ color: seller.phoneColor || '#556877' }}>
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

        {/* Subtle divider matching Báo giá */}
        <div className="mb-4 border-t border-[#DCE6EA]" />

        {/* Document Title & Code (no Hiệu lực) */}
        <div className="py-2 pb-5 text-center">
          <h2 className="text-xl font-bold uppercase tracking-tight text-[#16232E]">
            {draft.documentTitle?.trim() || DEFAULT_BBGN_DEFAULTS.documentTitle}
          </h2>
          <p className="mt-1 text-xs text-[#556877]">
            Số:{' '}
            <span className="font-mono font-semibold text-[#16232E]">
              {draft.bbgnNumber || '—'}
            </span>
            <span aria-hidden="true"> · </span>
            Ngày:{' '}
            <span className="font-mono tabular-nums">
              {formatViDateFromIso(draft.bbgnDate)}
            </span>
          </p>
        </div>

        {/* Receiving Unit (Party B) */}
        <div className="mb-4 space-y-0.5 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] p-3.5 text-xs leading-relaxed text-[#556877]">
          <div className="font-semibold text-[#16232E]">
            ĐƠN VỊ NHẬN HÀNG:{' '}
            <span className="uppercase">{draft.customerName || '—'}</span>
          </div>
          <div>
            Mã số thuế:{' '}
            <span className="font-mono font-medium text-[#16232E] tabular-nums">
              {draft.customerTaxCode || '—'}
            </span>
          </div>
          <div>
            Địa chỉ: <span className="text-[#16232E]">{draft.customerAddress || '—'}</span>
          </div>
          <div>
            Đại diện:{' '}
            <span className="text-[#16232E]">{draft.customerContact?.trim() || '—'}</span>
          </div>
          <div>
            SĐT:{' '}
            <span className="font-mono text-[#16232E] tabular-nums">
              {draft.customerPhone?.trim() || '—'}
            </span>
          </div>
        </div>

        <div className="space-y-1 text-xs text-[#16232E]">
          <p>
            Bên A đã giao hàng cho Bên B theo sự chỉ định của Bên B với quy cách và địa điểm như
            sau:
          </p>
          <p className="pt-1 font-semibold">1. Quy cách hàng giao:</p>
        </div>

        {/* Delivery Items Table */}
        <div className="mt-2 overflow-visible">
          <table className="w-full border-collapse text-xs text-[#16232E]">
            <thead>
              <tr className="border border-[#16232E]/25 bg-[#EFF5F7] font-semibold text-[#16232E]">
                <th className="w-[34px] border border-[#16232E]/25 px-1.5 py-2 text-center">STT</th>
                <th
                  className={`${
                    hideSpecs ? 'min-w-[275px]' : 'w-[125px]'
                  } border border-[#16232E]/25 px-2 py-2 text-center`}
                >
                  Tên hàng hóa
                </th>
                {!hideSpecs && (
                  <th className="min-w-[150px] border border-[#16232E]/25 px-2 py-2 text-center">
                    Kích thước
                  </th>
                )}
                <th className="w-[48px] border border-[#16232E]/25 px-1 py-2 text-center">SL</th>
                <th className="w-[46px] border border-[#16232E]/25 px-1 py-2 text-center">ĐVT</th>
                <th className="w-[74px] border border-[#16232E]/25 px-1.5 py-2 text-center">
                  Đơn giá
                </th>
                <th className="w-[82px] border border-[#16232E]/25 px-1.5 py-2 text-center">
                  Thuế VAT
                </th>
                <th className="w-[84px] border border-[#16232E]/25 px-1.5 py-2 text-center">
                  Thành tiền
                </th>
                <th className="w-[76px] border border-[#16232E]/25 px-1.5 py-2 text-center">
                  Ghi chú
                </th>
              </tr>
            </thead>
            <tbody>
              {draft.items.map((item, idx) => {
                const { baseAmount, vatRate, vatIncluded } = computeLineAmounts(
                  item,
                  draft.vatRate
                );
                const autoParts = buildAutoProductNameParts({
                  shape: item.materialShape,
                  grade: item.materialGrade,
                  dims: item.materialDims,
                });
                const displayTitle =
                  item.bbgnTitle !== undefined
                    ? item.bbgnTitle
                    : autoParts.headerText || item.materialGrade?.trim() || '';
                const displaySize =
                  item.bbgnSize !== undefined ? item.bbgnSize : autoParts.sizeText || '';
                return (
                  <tr key={item.id}>
                    <td className="border border-[#DCE6EA] px-1.5 py-2 text-center font-mono text-[#556877] tabular-nums">
                      {idx + 1}
                    </td>
                    <td
                      className={`border border-[#DCE6EA] px-2 py-2 font-medium text-[#16232E] ${
                        hideSpecs ? 'text-left' : 'text-center'
                      }`}
                    >
                      {displayTitle}
                    </td>
                    {!hideSpecs && (
                      <td className="border border-[#DCE6EA] px-2 py-2 text-left text-[#16232E]">
                        {displaySize}
                      </td>
                    )}
                    <td className="border border-[#DCE6EA] px-1 py-2 text-center font-mono tabular-nums">
                      {item.quantity > 0 || item.quantityInput?.trim()
                        ? formatVnd(item.quantity)
                        : ''}
                    </td>
                    <td className="border border-[#DCE6EA] px-1 py-2 text-center text-[#556877]">
                      {item.unit?.trim() || ''}
                    </td>
                    <td className="border border-[#DCE6EA] px-1.5 py-2 text-right font-mono tabular-nums">
                      {draft.hideUnitPrice ? '' : formatVnd(item.unitPrice)}
                    </td>
                    <td className="border border-[#DCE6EA] px-1.5 py-2 text-center leading-tight whitespace-nowrap">
                      {vatIncluded ? (
                        <span className="text-[11px] font-medium text-[#0F8C7D]">
                          Đã gồm VAT {vatRate}%
                        </span>
                      ) : (
                        <span className="font-mono font-medium tabular-nums">{vatRate}%</span>
                      )}
                    </td>
                    <td className="border border-[#DCE6EA] px-1.5 py-2 text-right font-mono font-semibold tabular-nums">
                      {draft.hideUnitPrice ? '' : formatVnd(baseAmount)}
                    </td>
                    <td className="whitespace-pre-line border border-[#DCE6EA] px-1.5 py-2 text-center text-[11px] text-[#556877]">
                      {item.itemNote?.trim() || ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              {!draft.hideUnitPrice && (
                <>
                  <tr className="bg-[#F6FAFB] text-xs font-medium text-[#556877]">
                    <td
                      colSpan={hideSpecs ? 6 : 7}
                      className="border border-[#16232E]/25 px-2 py-1.5 text-right"
                    >
                      Cộng tiền hàng (chưa VAT):
                    </td>
                    <td className="border border-[#16232E]/25 px-1.5 py-1.5 text-right font-mono font-semibold text-[#16232E] whitespace-nowrap tabular-nums">
                      {formatVnd(totals.subtotal)}
                    </td>
                    <td className="border border-[#16232E]/25 px-1.5 py-1.5" />
                  </tr>
                  {totals.vatRows.map((row) => (
                    <tr key={row.rate} className="bg-[#F6FAFB] text-xs font-medium text-[#556877]">
                      <td
                        colSpan={hideSpecs ? 6 : 7}
                        className="border border-[#16232E]/25 px-2 py-1.5 text-right"
                      >
                        Thuế GTGT ({row.rate}%):
                      </td>
                      <td className="border border-[#16232E]/25 px-1.5 py-1.5 text-right font-mono text-[#16232E] whitespace-nowrap tabular-nums">
                        {row.hasExcluded ? (
                          <>
                            {formatVnd(row.vatAmount)}
                            {row.hasIncluded && (
                              <span className="ml-1 font-sans text-[10px] font-normal text-[#0F8C7D]">
                                (có mục đã gồm)
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="font-sans font-medium text-[#0F8C7D]">Đã gồm</span>
                        )}
                      </td>
                      <td className="border border-[#16232E]/25 px-1.5 py-1.5" />
                    </tr>
                  ))}
                </>
              )}
              <tr className="bg-[#F6FAFB] text-sm font-bold text-[#0F8C7D]">
                <td
                  colSpan={hideSpecs ? 6 : 7}
                  className="border border-[#16232E]/25 px-2 py-2.5 text-right"
                >
                  Tổng thanh toán:
                </td>
                <td
                  className={`border border-[#16232E]/25 px-1.5 py-2.5 whitespace-nowrap ${
                    draft.hideUnitPrice
                      ? 'text-center font-sans text-xs font-semibold'
                      : 'text-right font-mono tabular-nums'
                  }`}
                >
                  {draft.hideUnitPrice
                    ? draft.hidePricePaymentStatus === 'paid'
                      ? 'Đã thanh toán'
                      : draft.hidePricePaymentStatus === 'debt'
                        ? 'Công nợ'
                        : ''
                    : formatVnd(totals.grandTotal)}
                </td>
                <td className="border border-[#16232E]/25 px-1.5 py-2.5" />
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Section 2: Delivery Location & Contact */}
        <div className="mt-4 space-y-1.5 border-t border-[#DCE6EA] pt-3 text-xs leading-relaxed text-[#16232E]">
          <p className="font-semibold">Địa điểm giao hàng:</p>
          <p className="whitespace-pre-wrap pl-3 text-[#16232E]">{displayLocation}</p>
          {draft.deliveryContact?.trim() && (
            <p className="whitespace-pre-wrap pl-3">
              <span className="font-semibold">Liên hệ: </span>
              <span>{draft.deliveryContact.trim()}</span>
            </p>
          )}
        </div>

        {/* Signatures matching reference PDF */}
        <div className="mt-8 grid grid-cols-2 gap-6 text-center text-xs text-[#16232E]">
          <div>
            <p className="font-semibold uppercase">ĐẠI DIỆN NHẬN HÀNG</p>
            <p className="mt-0.5 font-bold uppercase">
              {draft.customerName?.trim() || 'TÊN CỦA CÔNG TY BÊN NHẬN HÀNG'}
            </p>
            <div className="h-24" />
          </div>

          <div className="flex flex-col items-center">
            <p className="font-semibold uppercase">ĐẠI DIỆN GIAO HÀNG</p>
            <p className="mt-0.5 font-bold uppercase">
              {seller.companyName?.trim() || 'TÊN CỦA CÔNG TY BÊN GIAO HÀNG'}
            </p>
            {(() => {
              const effectiveShowStamp =
                draft.showStamp !== undefined ? draft.showStamp : Boolean(seller.bbgnShowStamp);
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
                    <p className="font-semibold">{effectiveSignerTitle.trim()}</p>
                  )}
                  {effectiveSignerName?.trim() && (
                    <p className="mt-0.5 font-semibold">{effectiveSignerName.trim()}</p>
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
            key={`bbgn-break-${idx}`}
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
