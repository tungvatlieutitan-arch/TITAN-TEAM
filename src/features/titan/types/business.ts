export type LookupSource = 'VietQR' | 'Nhập tay' | 'Mẫu sẵn';

export interface BusinessRecord {
  taxCode: string;
  companyName: string;
  companyCode?: string;
  internationalName?: string;
  shortName?: string;
  address: string;
  phone: string;
  email: string;
  customerFolder?: string;
  status: string;
  source: LookupSource;
}

export interface SavedCustomer {
  id: string;
  rowNumber: number;
  dateAdded: string;
  addedBy: string;
  taxCode: string;
  companyName: string;
  companyCode?: string;
  address: string;
  phone: string;
  email: string;
  customerFolder?: string;
  status?: string;
  bbgnDeliveryInfo?: string;
  firstBbgnDate?: string;
}

export interface SellerProfile {
  companyName: string;
  taxCode: string;
  address: string;
  warehouseAddress?: string;
  warehouseAddressColor?: string;
  salespersonName?: string;
  phone: string;
  phoneColor?: string;
  email: string;
  website?: string;
  bankName: string;
  bankNameColor?: string;
  bankAccount: string;
  bankAccountColor?: string;
  bankOwner: string;
  logoDataUrl: string;
  stampDataUrl: string;
  showStamp: boolean;
  bbgnShowStamp?: boolean;
  stampScale: number;
  stampOffsetX?: number;
  stampOffsetY?: number;
  logoScale?: number;
  logoOffsetX?: number;
  logoOffsetY?: number;
  signerTitle: string;
  signerName: string;
  signerTopGap?: number;
}

export interface QuotationItem {
  id: string;
  name: string;
  nameManual?: boolean;
  unit: string;
  quantity: number;
  quantityInput?: string;
  unitPrice: number;
  unitPriceInput?: string;
  vatRate: 0 | 8 | 10;
  vatIncluded: boolean;
  materialGrade?: string;
  materialShape?: string;
  materialDims?: Record<string, string>;
  materialDensity?: string;
  supplierName?: string;
  supplierPriceInput?: string;
  supplierQty?: string;
  supplierWeight?: string;
  supplierWeightManual?: boolean;
  supplierVatRate?: 0 | 8 | 10;
  supplierVatIncluded?: boolean;
  supplierCollapsed?: boolean;
  supplierPriceMode?: 'pcs' | 'kg';
  itemNote?: string;
  bbgnTitle?: string;
  bbgnTitleManual?: boolean;
  bbgnSize?: string;
  bbgnSizeManual?: boolean;
  hdnGroupNo?: number;
  hdnTargetAmount?: number;
  hdnInputInvoice?: string;
}

export interface QuotationHistoryRecord {
  id: string;
  rowNumber: number;
  quoteDate: string;
  quoteNumber: string;
  customerTaxCode: string;
  customerName: string;
  itemName: string;
  materialGrade: string;
  materialShape: string;
  dimensions: string;
  unit: string;
  quantity: string;
  unitPrice: number;
  vatLabel: string;
  lineTotal: number;
  supplierName?: string;
  supplierQty?: string;
  supplierWeight?: string;
  supplierPriceMode?: 'pcs' | 'kg';
  supplierUnitPrice?: number;
  dimsMap?: Record<string, string>;
}

export interface QuotationDefaults {
  documentTitle: string;
  deliveryTime: string;
  deliveryLocation: string;
  origin: string;
  paymentMethod: string;
  paymentTerm: string;
  highlightNotes?: string;
  notes: string;
}

export interface QuotationDraft {
  documentTitle?: string;
  quoteNumber: string;
  quoteDate: string;
  validDays: number;
  vatRate: 0 | 8 | 10;
  highlightNotes?: string;
  notes: string;
  customerId: string | null;
  customerName: string;
  customerTaxCode: string;
  customerAddress: string;
  customerContact: string;
  customerPhone: string;
  customerEmail: string;
  deliveryTime?: string;
  deliveryLocation: string;
  origin: string;
  paymentMethod: string;
  paymentTerm: string;
  showStamp?: boolean;
  signerTitle?: string;
  signerName?: string;
  signerTopGap?: number;
  linkedStandaloneBbgnId?: string;
  linkedStandaloneBbgnSheetUrl?: string;
  items: QuotationItem[];
}

export interface QueuedQuotation {
  id: string;
  queuedAt: string;
  draft: QuotationDraft;
}

export interface ArchivedQuotation {
  id: string;
  rowNumber?: number;
  sourceSheetUrl?: string;
  sourceStoreTab?: string;
  updatedAt: string;
  quoteNumber: string;
  quoteDate: string;
  customerName: string;
  customerTaxCode: string;
  itemCount: number;
  totalAmount: number;
  draft?: QuotationDraft;
  recordType?: 'quote' | 'bbgn' | 'hdn';
  hasBbgn?: boolean;
  bbgnNumber?: string;
  bbgnDate?: string;
  bbgnHideUnitPrice?: boolean;
  bbgnItemCount?: number;
  bbgnTotalAmount?: number;
  bbgnUpdatedAt?: string;
  bbgnCount?: number;
  bbgnCompleted?: boolean;
  bbgnDraft?: BbgnDraft;
  bbgnDrafts?: BbgnDraft[];
  hasHdn?: boolean;
  hdnSerial?: string;
  hdnNumber?: string;
  hdnDate?: string;
  hdnUpdatedAt?: string;
  hdnCount?: number;
  hdnTotalAmount?: number;
  hdnCompleted?: boolean;
  hdnPrimaryRowId?: string;
  hdnPointer?: HdnPointerMeta;
  hdnDraft?: HdnDraft;
  hdnDrafts?: HdnDraft[];
  isCorrupted?: boolean;
  corruptReason?: string;
}

export type BbgnDeliveryType = 'kho_hcm' | 'kho_hn' | 'kho_mua' | 'cpn' | 'chanh_xe' | null;

export interface BbgnDefaults {
  documentTitle: string;
  khoHcm: string;
  khoHn: string;
  cpn: string;
  chanhXe: string;
}

export interface BbgnDraft {
  documentTitle?: string;
  bbgnNumber: string;
  bbgnDate: string;
  vatRate: 0 | 8 | 10;
  customerId: string | null;
  customerName: string;
  customerTaxCode: string;
  customerAddress: string;
  customerContact: string;
  customerPhone: string;
  customerEmail: string;
  deliveryType: BbgnDeliveryType;
  deliveryLocation: string;
  deliveryContact: string;
  hideUnitPrice: boolean;
  hidePricePaymentStatus?: 'blank' | 'paid' | 'debt';
  hideSpecs?: boolean;
  showStamp?: boolean;
  signerTitle?: string;
  signerName?: string;
  signerTopGap?: number;
  bbgnBatchId?: string;
  deliveryBatchNumber?: number;
  isDeliveryComplete?: boolean;
  sourceQuoteKey?: string;
  sourceQuoteNumber?: string;
  sourceArchivedId?: string;
  sourceRowNumber?: number;
  sourceSheetUrl?: string;
  items: QuotationItem[];
}

export interface QueuedBbgn {
  id: string;
  queuedAt: string;
  draft: BbgnDraft;
}

export interface ArchivedBbgn {
  id: string;
  rowNumber?: number;
  sourceSheetUrl?: string;
  updatedAt: string;
  bbgnNumber: string;
  bbgnDate: string;
  customerName: string;
  customerTaxCode: string;
  itemCount: number;
  totalAmount: number;
  hideUnitPrice: boolean;
  batchId?: string;
  batchNumber?: number;
  isDeliveryComplete?: boolean;
  sourceQuoteKey?: string;
  sourceQuoteNumber?: string;
  sourceArchivedId?: string;
  sourceRowNumber?: number;
  isStandalone?: boolean;
  draft?: BbgnDraft;
  isCorrupted?: boolean;
  corruptReason?: string;
}

export interface HdnDefaults {
  serial: string;
  paymentMethod: string;
  showSignatureBox: boolean;
  minRows: number;
}

export interface HdnSourceQuoteLink {
  sourceArchivedId?: string;
  sourceQuoteKey: string;
  sourceQuoteNumber: string;
  sourceType?: 'quote' | 'bbgn';
  quoteDate?: string;
  sourceRowNumber?: number;
  sourceSheetUrl?: string;
  isPrimary?: boolean;
  customerName?: string;
  customerTaxCode?: string;
  sourceBbgnBatchId?: string;
  sourceBbgnNumber?: string;
  referenceItems?: QuotationItem[];
}

export interface HdnPointerMeta {
  primaryRowId: string;
  primarySheetUrl?: string;
  hdnId: string;
  serial: string;
  invoiceNumber: string;
  invoiceDate: string;
  updatedAt: string;
}

export interface HdnDraft {
  serial: string;
  invoiceNumber: string;
  invoiceDate: string;
  vatRate: 0 | 8 | 10;
  buyerName: string;
  customerId: string | null;
  customerName: string;
  customerTaxCode: string;
  customerAddress: string;
  customerPhone?: string;
  customerEmail?: string;
  paymentMethod: string;
  showSignatureBox: boolean;
  minRows?: number;
  sourceQuoteKey?: string;
  sourceQuoteNumber?: string;
  sourceArchivedId?: string;
  sourceRowNumber?: number;
  sourceSheetUrl?: string;
  sourceBbgnBatchId?: string;
  sourceBbgnNumber?: string;
  /** Multi-BG links when one HĐN combines multiple Báo giá (first entry is primary storage row) */
  sourceQuotes?: HdnSourceQuoteLink[];
  /** Read-only snapshot of original Báo giá items for reference while editing invoice lines */
  referenceItems?: QuotationItem[];
  pdfViewMode?: 'customer' | 'accountant';
  paymentStatus?: 'company_transfer' | 'personal_transfer' | 'cash' | 'debt' | null;
  acbSmsRaw?: string;
  accountantNote?: string;
  items: QuotationItem[];
}

export interface QueuedHdn {
  id: string;
  queuedAt: string;
  draft: HdnDraft;
}

export interface ArchivedHdn {
  id: string;
  rowNumber?: number;
  sourceSheetUrl?: string;
  updatedAt: string;
  serial: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string;
  customerTaxCode: string;
  itemCount: number;
  totalAmount: number;
  isStandalone?: boolean;
  primaryRowId?: string;
  sourceQuoteKey?: string;
  sourceQuoteNumber?: string;
  sourceArchivedId?: string;
  sourceBbgnBatchId?: string;
  sourceBbgnNumber?: string;
  sourceQuotes?: HdnSourceQuoteLink[];
  draft?: HdnDraft;
  isCorrupted?: boolean;
  corruptReason?: string;
}

export interface DnttDraft {
  customerId: string | null;
  customerName: string;
  customerTaxCode: string;
  quoteNumber: string;
  invoiceNumber: string;
  paymentAmount: number;
  actionText: string;
  bankOwner: string;
  bankInfo: string;
  showStamp: boolean;
}
