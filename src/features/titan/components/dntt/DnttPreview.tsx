import type { DnttDraft, SellerProfile } from '../../types/business';
import { formatVnd, readVietnameseMoney } from '../../utils/vietnameseMoney';

interface DnttPreviewProps {
  printSheetRef: React.RefObject<HTMLElement | null>;
  draft: DnttDraft;
  seller: SellerProfile;
}

/**
 * Official A4 payment request notice ("THÔNG BÁO ĐỀ NGHỊ THANH TOÁN") mirroring the
 * attached template PDF while reusing the exact BBGN/Quotation seller header and an
 * independent company stamp toggle.
 */
export function DnttPreview({ printSheetRef, draft, seller }: DnttPreviewProps) {
  const sellerName = seller.companyName?.trim() || 'CÔNG TY TNHH MTV VẬT LIỆU TITAN';
  const customerName = draft.customerName.trim();
  const invoiceNo = draft.invoiceNumber.trim();
  const quoteNo = draft.quoteNumber.trim();
  const actionText = draft.actionText.trim() || 'cắt và giao hàng cho bên mua';
  const amount = Math.max(0, Number(draft.paymentAmount) || 0);
  const amountFormatted = amount > 0 ? formatVnd(amount) : '—';
  const amountInWords = amount > 0 ? readVietnameseMoney(amount) : '';

  const bankOwnerDisplay = seller.bankOwner?.trim() || sellerName;
  const bankInfoDisplay = [seller.bankAccount?.trim() || '', seller.bankName?.trim() || '']
    .filter(Boolean)
    .join(' - ');

  return (
    <div className="relative mx-auto w-[794px] shrink-0">
      <article
        ref={printSheetRef}
        className="print-sheet w-full rounded-xl border border-[#DCE6EA] bg-white px-10 py-8 text-[#16232E] shadow-xs"
      >
        {/* Seller Header — identical to BbgnPreview / QuotationPreview */}
        <header className="flex items-start justify-between gap-4 pb-3">
          <div className="flex items-start gap-3.5">
            {seller.logoDataUrl && (
              <img
                src={seller.logoDataUrl}
                alt="Logo công ty"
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
                {seller.companyName || 'TÊN ĐƠN VỊ BÁN HÀNG'}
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

        <div className="mb-8 border-t border-[#DCE6EA]" />

        {/* Document Body matching attached GIẤY ĐỀ NGHỊ THANH TOÁN PDF */}
        <div
          style={{ fontFamily: "'Times New Roman', Times, Georgia, serif" }}
          className="px-4 text-[16px] leading-[1.65] text-[#000000]"
        >
          <div className="mb-7 text-center">
            <h2 className="text-[24px] font-bold uppercase tracking-wide">
              THÔNG BÁO ĐỀ NGHỊ THANH TOÁN
            </h2>
            <p className="mt-0.5 text-[16px] font-bold italic">(V/v: Thanh toán)</p>
          </div>

          <div className="mb-6">
            <p className="font-bold underline">Kính gửi:</p>
            <div className="mt-1 space-y-0.5 pl-6">
              <p>
                - &nbsp;Ban Giám Đốc{' '}
                <span className="font-bold">{customerName || '........................................'}</span>
              </p>
              <p>- &nbsp;Phòng Tài chính kế toán Công ty</p>
            </div>
          </div>

          <div className="mb-6">
            <p className="font-bold">Thưa Quý Công ty</p>
            <p className="mt-1 pl-6 text-justify">
              - &nbsp;Thực hiện theo{' '}
              {invoiceNo ? (
                <>
                  Hóa đơn số <span className="font-semibold">{invoiceNo}</span>
                </>
              ) : (
                <>
                  báo giá số{' '}
                  <span className="font-semibold">{quoteNo || '..................'}</span>
                </>
              )}{' '}
              giữa <span className="font-semibold">{sellerName}</span> và{' '}
              <span className="font-semibold">
                {customerName || '........................................'}
              </span>
              .
            </p>
            <p className="mt-2 text-justify">
              Nay chúng tôi làm công văn này thông báo đến Quý Công ty, kính đề nghị Quý Công ty
              thanh toán số tiền:{' '}
              <span className="font-bold tabular-nums">{amountFormatted} VNĐ</span>{' '}
              {amountInWords ? (
                <span className="font-bold italic">(Bằng chữ: {amountInWords})</span>
              ) : (
                <span className="font-bold italic">(Bằng chữ: ........................)</span>
              )}{' '}
              để bên Bán tiến hành {actionText}.
            </p>
          </div>

          <div className="mb-6 space-y-1">
            <p>Rất mong Quý Công ty thanh toán số tiền trên theo STK bên dưới:</p>
            <p>
              Tên TK: <span className="font-semibold">{bankOwnerDisplay || '—'}</span>
            </p>
            <p>
              Số TK: <span className="font-semibold">{bankInfoDisplay || '—'}</span>
            </p>
          </div>

          <p className="mb-8">Chúng tôi xin trân trọng cảm ơn!</p>

          {/* Right-aligned Seller Signature & Independent Stamp */}
          <div className="ml-auto flex w-fit min-w-[340px] max-w-full flex-col items-center text-center">
            <p className="whitespace-nowrap text-[16px] font-bold uppercase">{sellerName}</p>
            {draft.showStamp ? (
              <div className="flex min-h-[120px] w-full items-center justify-center py-2">
                {seller.stampDataUrl ? (
                  <img
                    src={seller.stampDataUrl}
                    alt="Mộc công ty"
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
                  <div className="h-24" />
                )}
              </div>
            ) : (
              <div className="h-[120px]" />
            )}
          </div>
        </div>
      </article>
    </div>
  );
}
