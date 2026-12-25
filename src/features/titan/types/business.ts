export type LookupSource = 'VietQR' | 'Nhập tay' | 'Mẫu sẵn';

export interface BusinessRecord {
  taxCode: string;
  companyName: string;
  internationalName?: string;
  shortName?: string;
  address: string;
  phone: string;
  email: string;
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
  address: string;
  phone: string;
  email: string;
  status?: string;
}

export interface SellerProfile {
  companyName: string;
  taxCode: string;
  address: string;
  phone: string;
  email: string;
  website?: string;
  bankName: string;
  bankAccount: string;
  bankOwner: string;
  logoDataUrl: string;
  stampDataUrl: string;
  showStamp: boolean;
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
  notes: string;
}

export interface QuotationDraft {
  documentTitle?: string;
  quoteNumber: string;
  quoteDate: string;
  validDays: number;
  vatRate: 0 | 8 | 10;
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
  updatedAt: string;
  quoteNumber: string;
  quoteDate: string;
  customerName: string;
  customerTaxCode: string;
  itemCount: number;
  totalAmount: number;
  draft?: QuotationDraft;
}
