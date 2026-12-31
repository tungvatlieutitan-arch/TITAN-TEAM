import type { HdnDraft, SellerProfile } from '../../types/business';
import { parseAcbSmsList } from '../../utils/acbSmsParser';
import {
  computeHdnDocumentTotals,
  computeHdnLineAmounts,
  formatVnDecimal,
  isHdnItemComplete,
} from '../../utils/hdnGrouping';
import { formatVnd, readVietnameseMoney } from '../../utils/vietnameseMoney';
import type { DocumentTotals } from '../quotation/quotationHelpers';

interface HdnPreviewProps {
  printSheetRef: React.RefObject<HTMLElement | null>;
  draft: HdnDraft;
  seller: SellerProfile;
  totals: DocumentTotals;
}

function splitIsoDateParts(isoDate: string): { dd: string; mm: string; yyyy: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (match) {
    return { dd: match[3] ?? '', mm: match[2] ?? '', yyyy: match[1] ?? '' };
  }
  const now = new Date();
  return {
    dd: String(now.getDate()).padStart(2, '0'),
    mm: String(now.getMonth() + 1).padStart(2, '0'),
    yyyy: String(now.getFullYear()),
  };
}

function getPaymentStampLabel(paymentStatus?: HdnDraft['paymentStatus']): string {
  if (paymentStatus === 'company_transfer') return 'CHUYỂN KHOẢN CTY';
  if (paymentStatus === 'personal_transfer') return 'CHUYỂN KHOẢN CÁ NHÂN';
  if (paymentStatus === 'cash') return 'THANH TOÁN TIỀN MẶT';
  if (paymentStatus === 'debt') return 'CÔNG NỢ';
  return '';
}

/**
 * Official Vietnamese VAT Invoice (Hóa đơn GTGT) draft preview supporting both:
 * - GỬI KHÁCH (default): clean customer invoice with Buyer/Seller signature block
 * - GỬI KẾ TOÁN: shows bold red supplier input invoice notes, large translucent red
 *   payment-status stamp, parsed ACB SMS table, accountant note, and hides signature block.
 */
export function HdnPreview({ printSheetRef, draft, seller, totals }: HdnPreviewProps) {
  const dateParts = splitIsoDateParts(draft.invoiceDate);
  const signDateLabel = `${dateParts.dd}/${dateParts.mm}/${dateParts.yyyy}`;

  const isAccountantMode = draft.pdfViewMode === 'accountant';
  const paymentStampLabel = getPaymentStampLabel(draft.paymentStatus);
  const parsedSmsList =
    draft.paymentStatus === 'company_transfer' ? parseAcbSmsList(draft.acbSmsRaw ?? '') : [];
  const parsedAmountRows = parsedSmsList.filter((item) => item.amount !== null);
  const totalTransferAmount =
    parsedAmountRows.length > 0
      ? parsedAmountRows.reduce((sum, item) => sum + (item.amount ?? 0), 0)
      : null;

  // Compute PDF footer totals from completed items (incomplete rows stay waiting with STT only)
  const completedItems = draft.items.filter((item) => isHdnItemComplete(item));

  const pdfTotals =
    completedItems.length === draft.items.length
      ? totals
      : computeHdnDocumentTotals(completedItems, draft.vatRate);

  const allItemsComplete =
    draft.items.length > 0 && completedItems.length === draft.items.length;
  const amountDiff =
    totalTransferAmount !== null ? totalTransferAmount - totals.grandTotal : null;
  const isAmountMatched =
    allItemsComplete && amountDiff !== null && Math.abs(amountDiff) <= 1000;

  // Format VAT rate cell matching official invoice format
  const activeVatRows = pdfTotals.vatRows;
  const totalExcludedVatAmount = pdfTotals.vatRows.reduce(
    (sum, r) => (r.hasExcluded ? sum + r.vatAmount : sum),
    0
  );
  const allIncluded =
    activeVatRows.length > 0 && activeVatRows.every((r) => !r.hasExcluded && r.hasIncluded);
  const vatRateDisplay =
    activeVatRows.length === 0
      ? `${draft.vatRate}%`
      : activeVatRows.length === 1
        ? activeVatRows[0]!.hasExcluded
          ? `${activeVatRows[0]!.rate}%`
          : `Đã gồm ${activeVatRows[0]!.rate}%`
        : activeVatRows
            .map((r) => (r.hasExcluded ? `${r.rate}%` : `Đã gồm ${r.rate}%`))
            .join(' / ');

  const bankLine = [seller.bankAccount?.trim() || '', seller.bankName?.trim() || '']
    .filter(Boolean)
    .join(' - ');

  return (
    <div className="relative mx-auto w-[794px] shrink-0">
      <article
        ref={printSheetRef}
        style={{
          fontFamily: "'Times New Roman', Times, Georgia, serif",
          backgroundImage:
            'repeating-linear-gradient(45deg, #d8e6f3 0px, #d8e6f3 2px, #f7fbff 2px, #f7fbff 5px)',
        }}
        className="print-sheet w-full border-[2px] border-[#5B9BD5] p-[7px] text-[#000000] shadow-xs"
      >
        <div className="relative border border-[#5B9BD5] bg-white px-5 py-4">
          {/* Header Block: Logo left + Red Seller Info right */}
          <header className="relative z-10 flex items-start gap-3.5 border-b border-[#000000] pb-2.5">
            <div className="flex w-[124px] shrink-0 items-center justify-start pt-0.5 pl-0.5">
              {seller.logoDataUrl && (
                <img
                  src={seller.logoDataUrl}
                  alt="Logo đơn vị bán hàng"
                  referrerPolicy="no-referrer"
                  className="max-h-[84px] max-w-[116px] w-auto object-contain object-left"
                />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-0.5 text-[12.5px] leading-[1.4]">
              <h3 className="text-[19px] font-bold uppercase tracking-wide text-[#CC0000] leading-tight">
                {seller.companyName || 'TÊN ĐƠN VỊ BÁN HÀNG'}
              </h3>
              <p>
                Mã số thuế <span className="italic">(Tax code)</span>:{' '}
                <span className="font-semibold tracking-wide">{seller.taxCode || ''}</span>
              </p>
              <p className="whitespace-pre-line">
                Địa chỉ <span className="italic">(Address)</span>: {seller.address || ''}
              </p>
              <div className="grid grid-cols-2 gap-x-4">
                <p>
                  Điện thoại <span className="italic">(Tel)</span>: {seller.phone || ''}
                </p>
                <p>Email: {seller.email || ''}</p>
              </div>
              <p>
                Tài khoản <span className="italic">(A/C number)</span>: {bankLine}
              </p>
            </div>
          </header>

          {/* Title & Serial/No. Block */}
          <div className="relative z-10 grid grid-cols-[120px_1fr_195px] items-start pt-3 pb-2.5">
            <div aria-hidden="true" />
            <div className="text-center leading-snug">
              <h2 className="text-[20px] font-bold uppercase tracking-wide text-[#CC0000]">
                HÓA ĐƠN GIÁ TRỊ GIA TĂNG
              </h2>
              <p className="text-[15px] font-bold italic text-[#CC0000]">(VAT INVOICE)</p>
              <p className="mt-1 text-[12.5px] font-bold text-[#000000]">
                Ngày <span className="italic font-semibold">(Date)</span>{' '}
                <span className="inline-block min-w-[24px] text-center font-normal">
                  {dateParts.dd}
                </span>{' '}
                tháng <span className="italic font-semibold">(month)</span>{' '}
                <span className="inline-block min-w-[24px] text-center font-normal">
                  {dateParts.mm}
                </span>{' '}
                năm <span className="italic font-semibold">(year)</span>{' '}
                <span className="inline-block min-w-[38px] text-center font-normal">
                  {dateParts.yyyy}
                </span>
              </p>
            </div>
            <div className="space-y-1 pt-0.5 pl-2 text-[12.5px] leading-snug">
              <p>
                <span className="font-bold">Ký hiệu</span>{' '}
                <span className="italic">(Serial)</span>:{' '}
                <span className="font-bold">{draft.serial || '1C26TYY'}</span>
              </p>
              <p className="leading-snug">
                <span className="font-bold">Số</span> <span className="italic">(No.)</span>:{' '}
                <span
                  className={`font-bold text-[#CC0000] ${
                    (draft.invoiceNumber?.trim().length ?? 0) > 12
                      ? 'text-[12px] tracking-tight break-words'
                      : 'text-[15px] whitespace-nowrap'
                  }`}
                >
                  {draft.invoiceNumber?.trim() || '<Chưa cấp số>'}
                </span>
              </p>
            </div>
          </div>

          {/* Buyer Block */}
          <div className="relative z-10 space-y-1 border-t border-transparent pt-1 pb-2.5 text-[12.5px] leading-[1.45]">
            <p>
              <span className="font-bold">Họ tên người mua hàng</span>{' '}
              <span className="italic">(Buyer)</span>: {draft.buyerName || ''}
            </p>
            <p>
              <span className="font-bold">Tên đơn vị</span>{' '}
              <span className="italic">(Company name)</span>:{' '}
              <span className="font-semibold uppercase">{draft.customerName || ''}</span>
            </p>
            <p>
              <span className="font-bold">Mã số thuế</span>{' '}
              <span className="italic">(Tax code)</span>:{' '}
              <span className="tracking-wide">{draft.customerTaxCode || ''}</span>
            </p>
            <p className="whitespace-pre-line">
              <span className="font-bold">Địa chỉ</span>{' '}
              <span className="italic">(Address)</span>: {draft.customerAddress || ''}
            </p>
            <p>
              <span className="font-bold">Hình thức thanh toán</span>{' '}
              <span className="italic">(Payment method)</span>:{' '}
              <span>{draft.paymentMethod || ''}</span>
            </p>
          </div>

          {/* Main Invoice Table with unclipped centered Watermark Logo */}
          <div className="relative z-10 min-h-[250px]">
            {seller.logoDataUrl && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center py-4"
              >
                <img
                  src={seller.logoDataUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="max-h-[200px] max-w-[340px] w-auto object-contain opacity-[0.14]"
                />
              </div>
            )}

            <table className="relative z-10 w-full border-collapse text-[12px] text-[#000000]">
              <thead>
                <tr className="text-center font-bold">
                  <th className="w-[46px] border border-[#000000] px-1 py-1.5 leading-tight">
                    <div>STT</div>
                    <div className="italic font-normal">(No.)</div>
                  </th>
                  <th className="border border-[#000000] px-2 py-1.5 leading-tight">
                    <div>Tên hàng hóa, dịch vụ</div>
                    <div className="italic font-normal">(Name of goods, services)</div>
                  </th>
                  <th className="w-[74px] border border-[#000000] px-1 py-1.5 leading-tight">
                    <div>Đơn vị tính</div>
                    <div className="italic font-normal">(Unit)</div>
                  </th>
                  <th className="w-[74px] border border-[#000000] px-1 py-1.5 leading-tight">
                    <div>Số lượng</div>
                    <div className="italic font-normal">(Quantity)</div>
                  </th>
                  <th className="w-[100px] border border-[#000000] px-1.5 py-1.5 leading-tight">
                    <div>Đơn giá</div>
                    <div className="italic font-normal">(Unit price)</div>
                  </th>
                  <th className="w-[116px] border border-[#000000] px-1.5 py-1.5 leading-tight">
                    <div>Thành tiền</div>
                    <div className="italic font-normal">(Amount)</div>
                  </th>
                </tr>
                <tr className="text-center text-[11.5px]">
                  <td className="border border-[#000000] px-1 py-0.5">(1)</td>
                  <td className="border border-[#000000] px-1 py-0.5">(2)</td>
                  <td className="border border-[#000000] px-1 py-0.5">(3)</td>
                  <td className="border border-[#000000] px-1 py-0.5">(4)</td>
                  <td className="border border-[#000000] px-1 py-0.5">(5)</td>
                  <td className="border border-[#000000] px-1 py-0.5">(6)=(4)x(5)</td>
                </tr>
              </thead>

              <tbody>
                {draft.items.length > 0 ? (
                  draft.items.map((item, originalIdx) => {
                    const isComplete = isHdnItemComplete(item);
                    const { baseAmount } = computeHdnLineAmounts(item, draft.vatRate);
                    const displayStt =
                      typeof item.hdnGroupNo === 'number' &&
                      Number.isFinite(item.hdnGroupNo) &&
                      item.hdnGroupNo >= 1
                        ? Math.floor(item.hdnGroupNo)
                        : originalIdx + 1;
                    return (
                      <tr key={item.id} className="min-h-[26px]">
                        <td className="h-[26px] border border-[#000000] px-1.5 py-1 text-center tabular-nums">
                          {displayStt}
                        </td>
                        <td className="border border-[#000000] px-2 py-1 text-left">
                          {isComplete ? (
                            <>
                              <div>{item.name || ''}</div>
                              {isAccountantMode && item.hdnInputInvoice?.trim() && (
                                <div className="mt-0.5 text-[12px] font-bold text-[#CC0000]">
                                  {item.hdnInputInvoice.trim()}
                                </div>
                              )}
                            </>
                          ) : (
                            <>&nbsp;</>
                          )}
                        </td>
                        <td className="border border-[#000000] px-1.5 py-1 text-center">
                          {isComplete ? item.unit || '' : <>&nbsp;</>}
                        </td>
                        <td className="border border-[#000000] px-1.5 py-1 text-right tabular-nums">
                          {isComplete ? formatVnDecimal(item.quantity, 4) : <>&nbsp;</>}
                        </td>
                        <td className="border border-[#000000] px-1.5 py-1 text-right tabular-nums">
                          {isComplete ? formatVnDecimal(item.unitPrice, 4) : <>&nbsp;</>}
                        </td>
                        <td className="border border-[#000000] px-1.5 py-1 text-right tabular-nums">
                          {isComplete ? formatVnd(baseAmount) : <>&nbsp;</>}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td className="h-[28px] border border-[#000000] px-1.5 py-0.5">&nbsp;</td>
                    <td className="border border-[#000000] px-2 py-0.5">&nbsp;</td>
                    <td className="border border-[#000000] px-1.5 py-0.5">&nbsp;</td>
                    <td className="border border-[#000000] px-1.5 py-0.5">&nbsp;</td>
                    <td className="border border-[#000000] px-1.5 py-0.5">&nbsp;</td>
                    <td className="border border-[#000000] px-1.5 py-0.5">&nbsp;</td>
                  </tr>
                )}
                {isAccountantMode && (
                  <>
                    {[0, 1].map((blankIdx) => (
                      <tr key={`hdn-acct-blank-${blankIdx}`}>
                        <td className="h-[30px] border border-[#000000] px-1.5 py-0.5">&nbsp;</td>
                        <td className="h-[30px] border border-[#000000] px-2 py-0.5">&nbsp;</td>
                        <td className="h-[30px] border border-[#000000] px-1.5 py-0.5">&nbsp;</td>
                        <td className="h-[30px] border border-[#000000] px-1.5 py-0.5">&nbsp;</td>
                        <td className="h-[30px] border border-[#000000] px-1.5 py-0.5">&nbsp;</td>
                        <td className="h-[30px] border border-[#000000] px-1.5 py-0.5">&nbsp;</td>
                      </tr>
                    ))}
                    {paymentStampLabel && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={6}
                          style={{ height: 0, padding: 0, border: 'none' }}
                          className="relative leading-none"
                        >
                          <div className="pointer-events-none absolute -top-[60px] right-0 left-0 z-20 flex h-[60px] items-center justify-center">
                            <div className="max-w-[96%] border-[4px] border-[#CC0000]/55 bg-white/35 px-5 py-1.5 text-center text-[24px] font-black uppercase tracking-[0.08em] leading-none text-[#CC0000]/60 whitespace-nowrap">
                              {paymentStampLabel}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                )}
              </tbody>

              <tfoot>
                <tr>
                  <td colSpan={5} className="border border-[#000000] px-2.5 py-1 text-right">
                    Cộng tiền hàng <span className="italic">(Sub total)</span>:
                  </td>
                  <td className="border border-[#000000] px-1.5 py-1 text-right font-semibold tabular-nums whitespace-nowrap">
                    {formatVnd(pdfTotals.subtotal)}
                  </td>
                </tr>
                <tr>
                  <td colSpan={3} className="border border-[#000000] px-2.5 py-1 text-left">
                    Thuế suất GTGT <span className="italic">(VAT rate)</span>:{' '}
                    <span className="font-semibold">{vatRateDisplay}</span>
                  </td>
                  <td colSpan={2} className="border border-[#000000] px-2.5 py-1 text-right">
                    Tiền thuế GTGT <span className="italic">(VAT amount)</span>:
                  </td>
                  <td className="border border-[#000000] px-1.5 py-1 text-right font-semibold tabular-nums whitespace-nowrap">
                    {allIncluded ? 'Đã gồm' : formatVnd(totalExcludedVatAmount)}
                  </td>
                </tr>
                <tr>
                  <td colSpan={5} className="border border-[#000000] px-2.5 py-1 text-right">
                    Tổng cộng tiền thanh toán <span className="italic">(Total payment)</span>:
                  </td>
                  <td className="border border-[#000000] px-1.5 py-1 text-right font-bold tabular-nums whitespace-nowrap">
                    {formatVnd(pdfTotals.grandTotal)}
                  </td>
                </tr>
                <tr>
                  <td
                    colSpan={6}
                    className="border border-[#000000] px-2.5 py-1.5 text-left"
                  >
                    Số tiền viết bằng chữ <span className="italic">(Amount in words)</span>:{' '}
                    <span className="font-semibold italic">
                      {readVietnameseMoney(pdfTotals.grandTotal)}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Footer: Signature block (GỬI KHÁCH) OR Reconciliation table & Accountant Note (GỬI KẾ TOÁN) */}
          {!isAccountantMode ? (
            <div className="relative z-10 mt-4 grid grid-cols-2 gap-6 pb-8 text-center text-[12.5px]">
              <div>
                <p className="font-bold">
                  Người mua hàng <span className="italic font-normal">(Buyer)</span>
                </p>
                <div className="h-[88px]" />
              </div>

              <div className="flex flex-col items-center">
                <p className="font-bold">
                  Người bán hàng <span className="italic font-normal">(Seller)</span>
                </p>
                {draft.showSignatureBox ? (
                  <div className="relative mt-2 w-[235px] border border-[#CC0000] bg-white px-2.5 py-2 text-left leading-[1.35]">
                    {/* Faint green checkmark matching Vietnamese e-invoice digital signature */}
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 64 64"
                      className="pointer-events-none absolute top-2.5 left-2 h-11 w-11 opacity-75"
                    >
                      <path
                        d="M8 33 L25 49 L55 14"
                        fill="none"
                        stroke="#7CB342"
                        strokeWidth="9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <div className="relative z-10">
                      <p className="text-[13px] font-bold text-[#000000]">Signature Valid</p>
                      <p className="mt-0.5 text-[10.5px] font-bold uppercase text-[#CC0000]">
                        Ký bởi: {seller.companyName || '—'}
                      </p>
                      <p className="mt-0.5 text-[10.5px] font-bold text-[#CC0000]">
                        Ký ngày: {signDateLabel}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="h-[88px]" />
                )}
              </div>
            </div>
          ) : (
            <div className="relative z-10 mt-3 space-y-3 pb-4 text-[11.5px]">
              {parsedSmsList.length > 0 && (
                <div>
                  <p className="mb-1 text-[12px] font-bold uppercase text-[#CC0000]">
                    NỘI DUNG CHUYỂN KHOẢN (ACB SMS)
                  </p>
                  <table className="w-full border-collapse text-[11px] text-[#000000]">
                    <thead>
                      <tr className="bg-[#FDF2F0] text-center font-bold">
                        <th className="border border-[#000000] px-1.5 py-1 whitespace-nowrap">
                          Ngày chuyển khoản
                        </th>
                        <th className="border border-[#000000] px-1.5 py-1 whitespace-nowrap">
                          Số tài khoản
                        </th>
                        <th className="border border-[#000000] px-1.5 py-1 whitespace-nowrap">
                          Số tiền
                        </th>
                        <th className="border border-[#000000] px-1.5 py-1">
                          Công ty chuyển khoản
                        </th>
                        <th className="border border-[#000000] px-1.5 py-1">
                          Nội dung chuyển khoản
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {parsedSmsList.map((row, idx) => (
                        <tr key={`${row.transferDate}-${row.accountNumber}-${idx}`}>
                          <td className="border border-[#000000] px-1.5 py-1 text-center whitespace-nowrap">
                            {row.transferDate || '—'}
                          </td>
                          <td className="border border-[#000000] px-1.5 py-1 text-center whitespace-nowrap">
                            {row.accountNumber || '—'}
                          </td>
                          <td className="border border-[#000000] px-1.5 py-1 text-right font-bold whitespace-nowrap tabular-nums">
                            {row.amount !== null ? `${formatVnd(row.amount)} đ` : '—'}
                          </td>
                          <td className="border border-[#000000] px-1.5 py-1 text-left">
                            {row.senderCompany || '—'}
                          </td>
                          <td className="border border-[#000000] px-1.5 py-1 text-left">
                            {row.content || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {parsedSmsList.length > 1 && totalTransferAmount !== null && (
                      <tfoot>
                        <tr className="bg-[#FDF2F0] font-bold">
                          <td
                            colSpan={2}
                            className="border border-[#000000] px-1.5 py-1 text-right whitespace-nowrap"
                          >
                            Tổng cộng ({parsedSmsList.length} đợt):
                          </td>
                          <td className="border border-[#000000] px-1.5 py-1 text-right whitespace-nowrap tabular-nums">
                            {formatVnd(totalTransferAmount)} đ
                          </td>
                          <td colSpan={2} className="border border-[#000000] px-1.5 py-1" />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                  {isAmountMatched && (
                    <p className="mt-1 text-[11.5px] font-bold text-[#0C7568]">
                      ✓ Đã khớp số tiền cần thanh toán
                    </p>
                  )}
                  {allItemsComplete && amountDiff !== null && !isAmountMatched && (
                    <p className="mt-1 text-[11.5px] font-bold text-[#CC0000]">
                      Lệch so với tổng thanh toán: {amountDiff > 0 ? '+' : ''}
                      {formatVnd(amountDiff)} đ
                    </p>
                  )}
                </div>
              )}

              {draft.accountantNote?.trim() && (
                <div className="border border-[#CC0000]/50 bg-[#FFFBFB] px-2.5 py-2">
                  <span className="font-bold text-[#CC0000]">Ghi chú dành cho Kế toán: </span>
                  <span className="whitespace-pre-line font-semibold text-[#000000]">
                    {draft.accountantNote.trim()}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </article>
    </div>
  );
}
