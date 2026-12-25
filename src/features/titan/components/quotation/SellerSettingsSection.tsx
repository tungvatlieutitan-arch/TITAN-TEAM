import { Building2, ChevronDown, ChevronUp, Crosshair, ImagePlus, Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { DEFAULT_SELLER_LOGO } from '../../services/taxLookup';
import type { SellerProfile } from '../../types/business';
import { resizeImageToDataUrl } from './quotationHelpers';

interface SellerSettingsSectionProps {
  seller: SellerProfile;
  onUpdateSeller: (next: SellerProfile) => void;
}

export function SellerSettingsSection({
  seller,
  onUpdateSeller,
}: SellerSettingsSectionProps) {
  const logoInputRef = useRef<HTMLInputElement>(null);
  const stampInputRef = useRef<HTMLInputElement>(null);
  const [sellerOpen, setSellerOpen] = useState(false);
  const [isProcessingLogo, setIsProcessingLogo] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [isProcessingStamp, setIsProcessingStamp] = useState(false);
  const [stampError, setStampError] = useState<string | null>(null);

  // Relative slider baselines so the stamp's current size/position stays at the center of each track
  const [stampScaleBase, setStampScaleBase] = useState<number>(() => seller.stampScale ?? 100);
  const [stampOffsetXBase, setStampOffsetXBase] = useState<number>(() => seller.stampOffsetX ?? 18);
  const [stampOffsetYBase, setStampOffsetYBase] = useState<number>(() => seller.stampOffsetY ?? 0);

  const currentStampScale = seller.stampScale ?? 100;
  const currentStampOffsetX = seller.stampOffsetX ?? 18;
  const currentStampOffsetY = seller.stampOffsetY ?? 0;

  const stampScaleDelta = Math.max(-100, Math.min(100, currentStampScale - stampScaleBase));
  const stampOffsetXDelta = Math.max(-120, Math.min(120, currentStampOffsetX - stampOffsetXBase));
  const stampOffsetYDelta = Math.max(-120, Math.min(120, currentStampOffsetY - stampOffsetYBase));
  const isAnyStampSliderOffCenter =
    stampScaleDelta !== 0 || stampOffsetXDelta !== 0 || stampOffsetYDelta !== 0;

  function recenterStampSliders() {
    setStampScaleBase(currentStampScale);
    setStampOffsetXBase(currentStampOffsetX);
    setStampOffsetYBase(currentStampOffsetY);
  }

  // Relative slider baselines so the logo's current size/position stays at the center of each track
  const [logoScaleBase, setLogoScaleBase] = useState<number>(() => seller.logoScale ?? 100);
  const [logoOffsetXBase, setLogoOffsetXBase] = useState<number>(() => seller.logoOffsetX ?? 0);
  const [logoOffsetYBase, setLogoOffsetYBase] = useState<number>(() => seller.logoOffsetY ?? 0);

  const currentLogoScale = seller.logoScale ?? 100;
  const currentLogoOffsetX = seller.logoOffsetX ?? 0;
  const currentLogoOffsetY = seller.logoOffsetY ?? 0;

  const logoScaleDelta = Math.max(-100, Math.min(100, currentLogoScale - logoScaleBase));
  const logoOffsetXDelta = Math.max(-120, Math.min(120, currentLogoOffsetX - logoOffsetXBase));
  const logoOffsetYDelta = Math.max(-120, Math.min(120, currentLogoOffsetY - logoOffsetYBase));
  const isAnyLogoSliderOffCenter =
    logoScaleDelta !== 0 || logoOffsetXDelta !== 0 || logoOffsetYDelta !== 0;

  function recenterLogoSliders() {
    setLogoScaleBase(currentLogoScale);
    setLogoOffsetXBase(currentLogoOffsetX);
    setLogoOffsetYBase(currentLogoOffsetY);
  }

  function updateSellerField<K extends keyof SellerProfile>(key: K, value: SellerProfile[K]) {
    onUpdateSeller({ ...seller, [key]: value });
  }

  async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError(null);
    if (file.size > 10 * 1024 * 1024) {
      setLogoError('Ảnh logo vượt quá 10 MB. Vui lòng chọn ảnh nhỏ hơn.');
      return;
    }
    setIsProcessingLogo(true);
    try {
      const resized = await resizeImageToDataUrl(file);
      updateSellerField('logoDataUrl', resized);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Không xử lý được ảnh logo.');
    } finally {
      setIsProcessingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  }

  async function handleStampChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setStampError(null);
    if (file.size > 10 * 1024 * 1024) {
      setStampError('Ảnh mộc công ty vượt quá 10 MB. Vui lòng chọn ảnh nhỏ hơn.');
      return;
    }
    setIsProcessingStamp(true);
    try {
      const resized = await resizeImageToDataUrl(file);
      updateSellerField('stampDataUrl', resized);
    } catch (err) {
      setStampError(err instanceof Error ? err.message : 'Không xử lý được ảnh mộc công ty.');
    } finally {
      setIsProcessingStamp(false);
      if (stampInputRef.current) stampInputRef.current.value = '';
    }
  }

  return (
    <section
      className="border-y border-[#DCE6EA] py-5"
      aria-labelledby="quotation-setup-heading"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wide text-[#556877]">Cài đặt riêng</p>
          <h2
            id="quotation-setup-heading"
            className="mt-1 text-lg font-semibold text-[#16232E]"
          >
            Thông tin bên báo giá
          </h2>
          <p className="mt-1 text-xs leading-5 text-[#556877]">
            Tự lưu trên trình duyệt này ({seller.companyName || 'Chưa đặt tên'}).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSellerOpen((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
        >
          <Building2 className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
          <span>{sellerOpen ? 'Thu gọn' : 'Chỉnh sửa'}</span>
          {sellerOpen ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {sellerOpen && (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="seller-companyName" className="block text-xs font-medium text-[#556877]">
              Tên bên báo giá
            </label>
            <input
              id="seller-companyName"
              type="text"
              value={seller.companyName}
              onChange={(e) => updateSellerField('companyName', e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="seller-taxCode" className="block text-xs font-medium text-[#556877]">
              Mã số thuế bên báo giá
            </label>
            <input
              id="seller-taxCode"
              type="text"
              value={seller.taxCode}
              onChange={(e) => updateSellerField('taxCode', e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="seller-address" className="block text-xs font-medium text-[#556877]">
              Địa chỉ
            </label>
            <textarea
              id="seller-address"
              rows={2}
              value={seller.address}
              onChange={(e) => updateSellerField('address', e.target.value)}
              className="mt-1.5 w-full rounded-md border border-[#DCE6EA] bg-white px-3 py-2 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="seller-phone" className="block text-xs font-medium text-[#556877]">
              Điện thoại
            </label>
            <input
              id="seller-phone"
              type="text"
              value={seller.phone}
              onChange={(e) => updateSellerField('phone', e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="seller-email" className="block text-xs font-medium text-[#556877]">
              Email
            </label>
            <input
              id="seller-email"
              type="email"
              value={seller.email}
              onChange={(e) => updateSellerField('email', e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="seller-website" className="block text-xs font-medium text-[#556877]">
              Website
            </label>
            <input
              id="seller-website"
              type="text"
              placeholder="VD: https://vatlieutitan.com"
              value={seller.website || ''}
              onChange={(e) => updateSellerField('website', e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="seller-bankName" className="block text-xs font-medium text-[#556877]">
              Ngân hàng / chi nhánh
            </label>
            <input
              id="seller-bankName"
              type="text"
              value={seller.bankName}
              onChange={(e) => updateSellerField('bankName', e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="seller-bankAccount" className="block text-xs font-medium text-[#556877]">
              Số tài khoản
            </label>
            <input
              id="seller-bankAccount"
              type="text"
              value={seller.bankAccount}
              onChange={(e) => updateSellerField('bankAccount', e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm text-[#16232E] tabular-nums focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="seller-bankOwner" className="block text-xs font-medium text-[#556877]">
              Chủ tài khoản
            </label>
            <input
              id="seller-bankOwner"
              type="text"
              value={seller.bankOwner}
              onChange={(e) => updateSellerField('bankOwner', e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="seller-logo" className="block text-xs font-medium text-[#556877]">
              Logo bên báo giá
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <input
                ref={logoInputRef}
                id="seller-logo"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoChange}
                className="sr-only"
              />
              <button
                type="button"
                disabled={isProcessingLogo}
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3.5 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
              >
                {isProcessingLogo ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ImagePlus className="h-4 w-4 text-[#0F8C7D]" aria-hidden="true" />
                )}
                <span>{isProcessingLogo ? 'Đang xử lý logo…' : 'Tải logo lên'}</span>
              </button>

              {seller.logoDataUrl ? (
                <>
                  <img
                    src={seller.logoDataUrl}
                    alt="Logo bên báo giá"
                    referrerPolicy="no-referrer"
                    className="h-11 max-w-32 rounded border border-[#DCE6EA] bg-white object-contain p-1"
                  />
                  <button
                    type="button"
                    onClick={() => updateSellerField('logoDataUrl', '')}
                    className="h-9 rounded-md px-3 text-xs font-medium text-[#C93B2B] hover:bg-[#FDF2F0]"
                  >
                    Xóa logo
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => updateSellerField('logoDataUrl', DEFAULT_SELLER_LOGO)}
                    className="h-9 rounded-md border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#0F8C7D] hover:bg-[#EBF7F5]"
                  >
                    Dùng logo Titan
                  </button>
                  <span className="text-xs text-[#556877]">
                    PNG, JPG hoặc WebP, tối đa 10 MB; ảnh được thu nhỏ tự động.
                  </span>
                </>
              )}
            </div>
            {logoError && <p className="mt-2 text-xs text-[#C93B2B]">{logoError}</p>}

            {seller.logoDataUrl && (
              <div className="mt-4 space-y-3 border-t border-[#EFF5F7] pt-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  <label
                    htmlFor="seller-logoScale"
                    className="w-48 text-xs font-medium text-[#556877] whitespace-nowrap"
                  >
                    Kích thước logo công ty:
                  </label>
                  <div className="relative flex items-center">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-1/2 top-1/2 h-3.5 w-px -translate-x-1/2 -translate-y-1/2 bg-[#9FB0BC]"
                    />
                    <input
                      id="seller-logoScale"
                      type="range"
                      min={-100}
                      max={100}
                      step={5}
                      value={logoScaleDelta}
                      onChange={(e) => {
                        const nextScale = Math.max(20, logoScaleBase + Number(e.target.value));
                        updateSellerField('logoScale', nextScale);
                      }}
                      className="relative z-10 h-2 w-56 cursor-pointer accent-[#0F8C7D]"
                    />
                  </div>
                  <span className="min-w-14 rounded bg-[#EFF5F7] px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                    {currentLogoScale}%
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label
                    htmlFor="seller-logoOffsetX"
                    className="w-48 text-xs font-medium text-[#556877] whitespace-nowrap"
                  >
                    Căn ngang logo (trái / phải):
                  </label>
                  <div className="relative flex items-center">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-1/2 top-1/2 h-3.5 w-px -translate-x-1/2 -translate-y-1/2 bg-[#9FB0BC]"
                    />
                    <input
                      id="seller-logoOffsetX"
                      type="range"
                      min={-120}
                      max={120}
                      step={2}
                      value={logoOffsetXDelta}
                      onChange={(e) =>
                        updateSellerField(
                          'logoOffsetX',
                          logoOffsetXBase + Number(e.target.value)
                        )
                      }
                      className="relative z-10 h-2 w-56 cursor-pointer accent-[#0F8C7D]"
                    />
                  </div>
                  <span className="min-w-14 rounded bg-[#EFF5F7] px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                    {currentLogoOffsetX >= 0 ? '+' : ''}
                    {currentLogoOffsetX}px
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label
                    htmlFor="seller-logoOffsetY"
                    className="w-48 text-xs font-medium text-[#556877] whitespace-nowrap"
                  >
                    Căn dọc logo (trên / dưới):
                  </label>
                  <div className="relative flex items-center">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-1/2 top-1/2 h-3.5 w-px -translate-x-1/2 -translate-y-1/2 bg-[#9FB0BC]"
                    />
                    <input
                      id="seller-logoOffsetY"
                      type="range"
                      min={-120}
                      max={120}
                      step={2}
                      value={logoOffsetYDelta}
                      onChange={(e) =>
                        updateSellerField(
                          'logoOffsetY',
                          logoOffsetYBase + Number(e.target.value)
                        )
                      }
                      className="relative z-10 h-2 w-56 cursor-pointer accent-[#0F8C7D]"
                    />
                  </div>
                  <span className="min-w-14 rounded bg-[#EFF5F7] px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                    {currentLogoOffsetY >= 0 ? '+' : ''}
                    {currentLogoOffsetY}px
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={!isAnyLogoSliderOffCenter}
                    onClick={recenterLogoSliders}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap"
                  >
                    <Crosshair className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                    <span>Đưa thanh trượt về giữa (giữ nguyên logo)</span>
                  </button>
                  <span className="text-[11px] text-[#556877]">
                    Đưa cả 3 thanh về chính giữa mà không làm thay đổi kích thước hay vị trí logo hiện tại.
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="sm:col-span-2 mt-2 border-t border-[#DCE6EA] pt-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold tracking-wide text-[#556877]">
                  Chữ ký &amp; dấu mộc
                </p>
                <h3 className="mt-0.5 text-sm font-semibold text-[#16232E]">
                  Logo mộc công ty &amp; người đại diện
                </h3>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 py-2 text-xs font-semibold text-[#16232E] hover:bg-[#EFF5F7]">
                <input
                  type="checkbox"
                  checked={Boolean(seller.showStamp)}
                  onChange={(e) => updateSellerField('showStamp', e.target.checked)}
                  className="h-4 w-4 rounded border-[#DCE6EA] accent-[#0F8C7D]"
                />
                <span>Đóng mộc công ty</span>
              </label>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div>
                <span className="block text-xs font-medium text-[#556877]">
                  Logo mộc công ty
                </span>
                <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                  <input
                    ref={stampInputRef}
                    id="seller-stamp"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleStampChange}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    disabled={isProcessingStamp}
                    onClick={() => stampInputRef.current?.click()}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
                  >
                    {isProcessingStamp ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <ImagePlus className="h-4 w-4 text-[#0F8C7D]" aria-hidden="true" />
                    )}
                    <span>{isProcessingStamp ? 'Đang xử lý…' : 'Tải mộc công ty'}</span>
                  </button>

                  {seller.stampDataUrl && (
                    <>
                      <img
                        src={seller.stampDataUrl}
                        alt="Logo mộc công ty"
                        referrerPolicy="no-referrer"
                        className="h-12 max-w-24 rounded border border-[#DCE6EA] bg-white object-contain p-0.5"
                      />
                      <button
                        type="button"
                        onClick={() => updateSellerField('stampDataUrl', '')}
                        className="h-8 rounded-md px-2 text-xs font-medium text-[#C93B2B] hover:bg-[#FDF2F0]"
                      >
                        Xóa
                      </button>
                    </>
                  )}
                </div>
                {stampError && <p className="mt-1.5 text-xs text-[#C93B2B]">{stampError}</p>}
              </div>

              <div>
                <label
                  htmlFor="seller-signerTitle"
                  className="block text-xs font-medium text-[#556877]"
                >
                  Chức vụ
                </label>
                <input
                  id="seller-signerTitle"
                  type="text"
                  placeholder="VD: GIÁM ĐỐC"
                  value={seller.signerTitle || ''}
                  onChange={(e) => updateSellerField('signerTitle', e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="seller-signerName"
                  className="block text-xs font-medium text-[#556877]"
                >
                  Tên
                </label>
                <input
                  id="seller-signerName"
                  type="text"
                  placeholder="VD: Nguyễn Văn Tùng"
                  value={seller.signerName || ''}
                  onChange={(e) => updateSellerField('signerName', e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>
            </div>

            {seller.showStamp ? (
              <div className="mt-4 space-y-3 border-t border-[#EFF5F7] pt-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  <label
                    htmlFor="seller-stampScale"
                    className="w-48 text-xs font-medium text-[#556877] whitespace-nowrap"
                  >
                    Kích thước mộc công ty:
                  </label>
                  <div className="relative flex items-center">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-1/2 top-1/2 h-3.5 w-px -translate-x-1/2 -translate-y-1/2 bg-[#9FB0BC]"
                    />
                    <input
                      id="seller-stampScale"
                      type="range"
                      min={-100}
                      max={100}
                      step={5}
                      value={stampScaleDelta}
                      onChange={(e) => {
                        const nextScale = Math.max(20, stampScaleBase + Number(e.target.value));
                        updateSellerField('stampScale', nextScale);
                      }}
                      className="relative z-10 h-2 w-56 cursor-pointer accent-[#0F8C7D]"
                    />
                  </div>
                  <span className="min-w-14 rounded bg-[#EFF5F7] px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                    {currentStampScale}%
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label
                    htmlFor="seller-stampOffsetX"
                    className="w-48 text-xs font-medium text-[#556877] whitespace-nowrap"
                  >
                    Căn ngang mộc (trái / phải):
                  </label>
                  <div className="relative flex items-center">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-1/2 top-1/2 h-3.5 w-px -translate-x-1/2 -translate-y-1/2 bg-[#9FB0BC]"
                    />
                    <input
                      id="seller-stampOffsetX"
                      type="range"
                      min={-120}
                      max={120}
                      step={2}
                      value={stampOffsetXDelta}
                      onChange={(e) =>
                        updateSellerField(
                          'stampOffsetX',
                          stampOffsetXBase + Number(e.target.value)
                        )
                      }
                      className="relative z-10 h-2 w-56 cursor-pointer accent-[#0F8C7D]"
                    />
                  </div>
                  <span className="min-w-14 rounded bg-[#EFF5F7] px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                    {currentStampOffsetX >= 0 ? '+' : ''}
                    {currentStampOffsetX}px
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label
                    htmlFor="seller-stampOffsetY"
                    className="w-48 text-xs font-medium text-[#556877] whitespace-nowrap"
                  >
                    Căn dọc mộc (trên / dưới):
                  </label>
                  <div className="relative flex items-center">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-1/2 top-1/2 h-3.5 w-px -translate-x-1/2 -translate-y-1/2 bg-[#9FB0BC]"
                    />
                    <input
                      id="seller-stampOffsetY"
                      type="range"
                      min={-120}
                      max={120}
                      step={2}
                      value={stampOffsetYDelta}
                      onChange={(e) =>
                        updateSellerField(
                          'stampOffsetY',
                          stampOffsetYBase + Number(e.target.value)
                        )
                      }
                      className="relative z-10 h-2 w-56 cursor-pointer accent-[#0F8C7D]"
                    />
                  </div>
                  <span className="min-w-14 rounded bg-[#EFF5F7] px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                    {currentStampOffsetY >= 0 ? '+' : ''}
                    {currentStampOffsetY}px
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={!isAnyStampSliderOffCenter}
                    onClick={recenterStampSliders}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-[#F6FAFB] px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap"
                  >
                    <Crosshair className="h-3.5 w-3.5 text-[#0F8C7D]" aria-hidden="true" />
                    <span>Đưa thanh trượt về giữa (giữ nguyên mộc)</span>
                  </button>
                  <span className="text-[11px] text-[#556877]">
                    Đưa cả 3 thanh về chính giữa mà không làm thay đổi kích thước hay vị trí mộc hiện tại.
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3 border-t border-[#EFF5F7] pt-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  <label
                    htmlFor="seller-signerTopGap"
                    className="w-44 text-xs font-medium text-[#556877] whitespace-nowrap"
                  >
                    Khoảng trống Chức vụ &amp; Tên:
                  </label>
                  <input
                    id="seller-signerTopGap"
                    type="range"
                    min={0}
                    max={96}
                    step={2}
                    value={seller.signerTopGap ?? 48}
                    onChange={(e) => updateSellerField('signerTopGap', Number(e.target.value))}
                    className="h-2 w-56 cursor-pointer accent-[#0F8C7D]"
                  />
                  <span className="min-w-12 rounded bg-[#EFF5F7] px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                    {seller.signerTopGap ?? 48}px
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
