import {
  Building2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  ImagePlus,
  Loader2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { DEFAULT_SELLER_LOGO } from '../../services/taxLookup';
import type { SellerProfile } from '../../types/business';
import { resizeImageToDataUrl } from './quotationHelpers';

const TEXT_COLOR_PRESETS = [
  { value: '#556877', label: 'Xám mặc định' },
  { value: '#16232E', label: 'Đen' },
  { value: '#C93B2B', label: 'Đỏ' },
  { value: '#0F8C7D', label: 'Xanh Titan' },
  { value: '#1D4ED8', label: 'Xanh dương' },
  { value: '#D97706', label: 'Cam' },
] as const;

function TextColorControls({
  inputId,
  value,
  onChange,
}: {
  inputId: string;
  value: string;
  onChange: (nextColor: string) => void;
}) {
  const activeColor = (value || '#556877').toLowerCase();
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] text-[#556877]">Màu chữ:</span>
      {TEXT_COLOR_PRESETS.map((preset) => {
        const isActive = activeColor === preset.value.toLowerCase();
        return (
          <button
            key={preset.value}
            type="button"
            title={preset.label}
            aria-label={`Chọn màu chữ ${preset.label}`}
            aria-pressed={isActive}
            onClick={() => onChange(preset.value)}
            style={{ backgroundColor: preset.value }}
            className={`h-5 w-5 rounded-full border transition-transform ${
              isActive
                ? 'scale-110 border-[#16232E] ring-2 ring-[#0F8C7D]/30'
                : 'border-white ring-1 ring-[#C6D5DC] hover:scale-105'
            }`}
          />
        );
      })}
      <label
        htmlFor={inputId}
        className="ml-1 inline-flex cursor-pointer items-center gap-1 rounded border border-[#DCE6EA] bg-white px-1.5 py-0.5 text-[11px] font-mono text-[#16232E] hover:bg-[#F6FAFB]"
        title="Chọn màu chữ tùy ý"
      >
        <input
          id={inputId}
          type="color"
          value={value || '#556877'}
          onChange={(e) => onChange(e.target.value)}
          className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
        />
        <span>{(value || '#556877').toUpperCase()}</span>
      </label>
    </div>
  );
}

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
      className="mb-5 rounded-xl border border-[#DCE6EA] bg-white p-5"
      aria-labelledby="company-staff-settings-heading"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0F8C7D]" aria-hidden="true" />
          <div>
            <h2
              id="company-staff-settings-heading"
              className="text-base font-semibold text-[#16232E]"
            >
              Thông tin Công ty và Nhân viên
            </h2>
            <p className="mt-0.5 text-xs leading-5 text-[#556877]">
              Tự lưu trên trình duyệt và đồng bộ qua Cấu hình hệ thống (
              {seller.companyName || 'Chưa đặt tên'}).
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSellerOpen((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE6EA] bg-white px-3 text-xs font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] whitespace-nowrap shrink-0"
        >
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
              Địa chỉ văn phòng công ty
            </label>
            <textarea
              id="seller-address"
              rows={3}
              value={seller.address}
              onChange={(e) => updateSellerField('address', e.target.value)}
              className="mt-1.5 w-full rounded-md border border-[#DCE6EA] bg-white px-3 py-2 text-sm text-[#16232E] focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="seller-warehouseAddress"
                className="block text-xs font-medium text-[#556877]"
              >
                Địa chỉ kho
              </label>
              <TextColorControls
                inputId="seller-warehouseAddressColor"
                value={seller.warehouseAddressColor || '#556877'}
                onChange={(color) => updateSellerField('warehouseAddressColor', color)}
              />
            </div>
            <textarea
              id="seller-warehouseAddress"
              rows={3}
              placeholder="Nhập nội dung Địa chỉ kho muốn hiển thị (giữ nguyên xuống hàng)"
              value={seller.warehouseAddress ?? ''}
              onChange={(e) => updateSellerField('warehouseAddress', e.target.value)}
              style={{ color: seller.warehouseAddressColor || '#556877' }}
              className="mt-1.5 w-full rounded-md border border-[#DCE6EA] bg-white px-3 py-2 text-sm placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="seller-salespersonName"
                  className="block text-xs font-medium text-[#556877]"
                >
                  Tên nhân viên bán hàng
                </label>
                <input
                  id="seller-salespersonName"
                  type="text"
                  placeholder="Ms Nguyễn Thị Mỹ Tiên"
                  value={seller.salespersonName ?? ''}
                  onChange={(e) => updateSellerField('salespersonName', e.target.value)}
                  style={{ color: seller.phoneColor || '#16232E' }}
                  className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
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
                  style={{ color: seller.phoneColor || '#16232E' }}
                  className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <TextColorControls
                inputId="seller-phoneColor"
                value={seller.phoneColor || '#556877'}
                onChange={(color) => updateSellerField('phoneColor', color)}
              />
              <span className="text-[11px] text-[#8496A4]">
                (Áp dụng chung cho Tên nhân viên bán hàng &amp; Điện thoại)
              </span>
            </div>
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

          <div>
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
              style={{ color: seller.bankNameColor || seller.bankAccountColor || '#556877' }}
              className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm focus:border-[#0F8C7D] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="seller-bankAccount"
              className="block text-xs font-medium text-[#556877]"
            >
              Số tài khoản
            </label>
            <input
              id="seller-bankAccount"
              type="text"
              value={seller.bankAccount}
              onChange={(e) => updateSellerField('bankAccount', e.target.value)}
              style={{ color: seller.bankNameColor || seller.bankAccountColor || '#16232E' }}
              className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 font-mono text-sm tabular-nums focus:border-[#0F8C7D] focus:outline-none"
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
              style={{ color: seller.bankNameColor || seller.bankAccountColor || '#556877' }}
              className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm focus:border-[#0F8C7D] focus:outline-none"
            />
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <TextColorControls
                inputId="seller-bankColor"
                value={seller.bankNameColor || seller.bankAccountColor || '#556877'}
                onChange={(color) =>
                  onUpdateSeller({
                    ...seller,
                    bankNameColor: color,
                    bankAccountColor: color,
                  })
                }
              />
              <span className="text-[11px] text-[#8496A4]">
                (Áp dụng chung cho Ngân hàng / chi nhánh, Số tài khoản &amp; Chủ tài khoản)
              </span>
            </div>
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
              <div className="mt-4 grid gap-5 border-t border-[#EFF5F7] pt-3.5 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:items-start">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label
                      htmlFor="seller-logoScale"
                      className="w-44 text-xs font-medium text-[#556877] whitespace-nowrap"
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
                        className="relative z-10 h-2 w-48 cursor-pointer accent-[#0F8C7D]"
                      />
                    </div>
                    <span className="min-w-14 rounded bg-[#EFF5F7] px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                      {currentLogoScale}%
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <label
                      htmlFor="seller-logoOffsetX"
                      className="w-44 text-xs font-medium text-[#556877] whitespace-nowrap"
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
                        className="relative z-10 h-2 w-48 cursor-pointer accent-[#0F8C7D]"
                      />
                    </div>
                    <span className="min-w-14 rounded bg-[#EFF5F7] px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                      {currentLogoOffsetX >= 0 ? '+' : ''}
                      {currentLogoOffsetX}px
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <label
                      htmlFor="seller-logoOffsetY"
                      className="w-44 text-xs font-medium text-[#556877] whitespace-nowrap"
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
                        className="relative z-10 h-2 w-48 cursor-pointer accent-[#0F8C7D]"
                      />
                    </div>
                    <span className="min-w-14 rounded bg-[#EFF5F7] px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                      {currentLogoOffsetY >= 0 ? '+' : ''}
                      {currentLogoOffsetY}px
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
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

                {/* Live Logo Header Preview */}
                <div className="order-first overflow-hidden rounded-lg border border-[#DCE6EA] bg-white lg:order-last">
                  <div className="border-b border-[#EFF5F7] bg-[#F6FAFB] px-3 py-1.5 text-[11px] font-medium text-[#556877]">
                    Xem trước đầu trang (tỉ lệ thực)
                  </div>
                  <div className="overflow-x-auto p-4">
                    <div className="flex min-w-0 items-start gap-3.5 border-b border-[#DCE6EA] pb-3">
                      <img
                        src={seller.logoDataUrl}
                        alt="Xem trước logo bên báo giá"
                        referrerPolicy="no-referrer"
                        style={{
                          height: `${Math.round((64 * currentLogoScale) / 100)}px`,
                          width: 'auto',
                          maxWidth: 'none',
                          marginLeft: `${currentLogoOffsetX}px`,
                          marginTop: `${currentLogoOffsetY}px`,
                        }}
                        className="shrink-0 object-contain"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xl font-bold leading-snug text-[#16232E]">
                          {seller.companyName || 'TÊN ĐƠN VỊ BÁO GIÁ'}
                        </div>
                        <p className="text-xs text-[#556877]">
                          MST:{' '}
                          <span className="font-mono tabular-nums">{seller.taxCode || '—'}</span>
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
                  </div>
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
                  placeholder="Ms Nguyễn Thị Mỹ Tiên"
                  value={seller.signerName || ''}
                  onChange={(e) => updateSellerField('signerName', e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-[#DCE6EA] bg-white px-3 text-sm text-[#16232E] placeholder:text-[#8496A4] focus:border-[#0F8C7D] focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-4 grid gap-5 border-t border-[#EFF5F7] pt-3.5 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:items-start">
              {seller.showStamp ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label
                      htmlFor="seller-stampScale"
                      className="w-44 text-xs font-medium text-[#556877] whitespace-nowrap"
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
                        className="relative z-10 h-2 w-48 cursor-pointer accent-[#0F8C7D]"
                      />
                    </div>
                    <span className="min-w-14 rounded bg-[#EFF5F7] px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                      {currentStampScale}%
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <label
                      htmlFor="seller-stampOffsetX"
                      className="w-44 text-xs font-medium text-[#556877] whitespace-nowrap"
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
                        className="relative z-10 h-2 w-48 cursor-pointer accent-[#0F8C7D]"
                      />
                    </div>
                    <span className="min-w-14 rounded bg-[#EFF5F7] px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                      {currentStampOffsetX >= 0 ? '+' : ''}
                      {currentStampOffsetX}px
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <label
                      htmlFor="seller-stampOffsetY"
                      className="w-44 text-xs font-medium text-[#556877] whitespace-nowrap"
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
                        className="relative z-10 h-2 w-48 cursor-pointer accent-[#0F8C7D]"
                      />
                    </div>
                    <span className="min-w-14 rounded bg-[#EFF5F7] px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                      {currentStampOffsetY >= 0 ? '+' : ''}
                      {currentStampOffsetY}px
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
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
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2.5">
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
                      className="h-2 w-48 cursor-pointer accent-[#0F8C7D]"
                    />
                    <span className="min-w-12 rounded bg-[#EFF5F7] px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#16232E] tabular-nums">
                      {seller.signerTopGap ?? 48}px
                    </span>
                  </div>
                </div>
              )}

              {/* Live Stamp / Signature Preview */}
              <div className="order-first overflow-hidden rounded-lg border border-[#DCE6EA] bg-white lg:order-last">
                <div className="border-b border-[#EFF5F7] bg-[#F6FAFB] px-3 py-1.5 text-[11px] font-medium text-[#556877]">
                  Xem trước khung ký tên &amp; mộc (tỉ lệ thực)
                </div>
                <div className="overflow-x-auto p-4">
                  <div className="mx-auto grid min-w-[340px] max-w-[746px] grid-cols-2 gap-4 text-center text-xs">
                    <div>
                      <p className="font-semibold text-[#16232E]">Xác nhận của Khách hàng</p>
                      <p className="mt-0.5 text-[11px] text-[#556877]">(Ký và ghi rõ họ tên)</p>
                      <div className="h-24" />
                    </div>
                    <div className="flex flex-col items-center">
                      <p className="font-semibold text-[#16232E]">Đại diện Bên báo giá</p>
                      <p className="mt-0.5 text-[11px] text-[#556877]">
                        (Ký, đóng dấu và ghi rõ họ tên)
                      </p>
                      {seller.showStamp ? (
                        <div className="flex min-h-24 w-full items-center justify-center py-2">
                          {seller.stampDataUrl ? (
                            <img
                              src={seller.stampDataUrl}
                              alt="Xem trước logo mộc công ty"
                              referrerPolicy="no-referrer"
                              style={{
                                height: `${Math.round((96 * currentStampScale) / 100)}px`,
                                width: 'auto',
                                maxWidth: 'none',
                                transform: `translate(${currentStampOffsetX}px, ${currentStampOffsetY}px)`,
                              }}
                              className="object-contain"
                            />
                          ) : (
                            <div className="flex h-20 items-center text-[11px] text-[#8496A4]">
                              Chưa tải ảnh mộc
                            </div>
                          )}
                        </div>
                      ) : (
                        <>
                          <div
                            style={{
                              height: `${Math.max(0, Math.min(96, seller.signerTopGap ?? 48))}px`,
                            }}
                          />
                          {seller.signerTitle?.trim() && (
                            <p className="font-semibold text-[#16232E]">
                              {seller.signerTitle.trim()}
                            </p>
                          )}
                          {seller.signerName?.trim() && (
                            <p className="mt-0.5 font-semibold text-[#16232E]">
                              {seller.signerName.trim()}
                            </p>
                          )}
                          {!seller.signerTitle?.trim() && !seller.signerName?.trim() && (
                            <p className="text-[11px] text-[#8496A4]">(Chức vụ / Tên người ký)</p>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
