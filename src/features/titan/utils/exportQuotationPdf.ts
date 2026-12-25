import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-');
  return cleaned || 'Bao-gia';
}

function buildPdfFileName(quoteNumber: string): string {
  const cleanQuote = sanitizeFileName(quoteNumber || 'Bao-gia');
  const basePrefix = cleanQuote.toUpperCase().startsWith('BG_') ? cleanQuote : `BG_${cleanQuote}`;
  return `${basePrefix}.pdf`;
}

export interface PdfExportOptions {
  fitToPages?: boolean;
  targetPages?: number;
  /** Custom page break positions in CSS pixels measured from the element top edge */
  pageBreakPositionsPx?: number[];
  /** Rendered CSS height (px) of the captured element matching pageBreakPositionsPx */
  sourceHeightPx?: number;
  /** 1-based page numbers to include (printer-style selection). Omit to export all pages. */
  selectedPages?: number[];
}

export function parsePageRangeInput(
  raw: string,
  totalPages: number
): { pages: number[]; error: string | null } {
  const maxPage = Math.max(1, Math.round(totalPages));
  const cleaned = raw.trim();
  if (!cleaned) {
    return {
      pages: [],
      error: `Vui lòng nhập số trang cần xuất (VD: ${maxPage > 1 ? `1, ${maxPage} hoặc 1-${Math.min(2, maxPage)}` : '1'}).`,
    };
  }

  const parts = cleaned.split(/[,;]+/).map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) {
    return { pages: [], error: 'Vui lòng nhập số trang cần xuất.' };
  }

  const pageSet = new Set<number>();
  for (const part of parts) {
    const rangeMatch = /^(\d+)\s*[-–—]\s*(\d+)$/.exec(part);
    if (rangeMatch) {
      const start = Number.parseInt(rangeMatch[1] ?? '', 10);
      const end = Number.parseInt(rangeMatch[2] ?? '', 10);
      if (start < 1 || end < 1) {
        return { pages: [], error: `Số trang phải từ 1 đến ${maxPage}.` };
      }
      if (start > end) {
        return { pages: [], error: `Khoảng trang "${part}" chưa hợp lệ.` };
      }
      if (end > maxPage) {
        return { pages: [], error: `Trang ${end} vượt quá tổng số trang (1–${maxPage}).` };
      }
      for (let p = start; p <= end; p++) pageSet.add(p);
      continue;
    }

    if (/^\d+$/.test(part)) {
      const num = Number.parseInt(part, 10);
      if (num < 1) {
        return { pages: [], error: `Số trang phải từ 1 đến ${maxPage}.` };
      }
      if (num > maxPage) {
        return { pages: [], error: `Trang ${num} vượt quá tổng số trang (1–${maxPage}).` };
      }
      pageSet.add(num);
      continue;
    }

    return {
      pages: [],
      error: `Định dạng "${part}" chưa hợp lệ (VD: 1, 3 hoặc 1-2).`,
    };
  }

  return { pages: Array.from(pageSet).sort((a, b) => a - b), error: null };
}

function addCustomSlicedPagesToPdf(
  pdf: jsPDF,
  img: HTMLImageElement,
  marginMm: number,
  contentWidthMm: number,
  printableHeightMm: number,
  cssHeightPx: number,
  breaksPx: number[],
  selectedPages?: number[]
) {
  const safeCssHeight = Math.max(1, cssHeightPx);
  const imgPxPerCssPx = img.height / safeCssHeight;

  const validBreaks = Array.from(
    new Set(
      breaksPx
        .map((b) => Math.round(b))
        .filter((b) => Number.isFinite(b) && b > 10 && b < safeCssHeight - 8)
    )
  ).sort((a, b) => a - b);

  const cutPoints = [0, ...validBreaks, safeCssHeight];
  const selectedSet =
    selectedPages && selectedPages.length > 0 ? new Set(selectedPages) : null;
  let addedCount = 0;

  for (let p = 0; p < cutPoints.length - 1; p++) {
    const pageNumber = p + 1;
    if (selectedSet && !selectedSet.has(pageNumber)) continue;

    const startCss = cutPoints[p]!;
    const endCss = cutPoints[p + 1]!;
    const srcY = Math.round(startCss * imgPxPerCssPx);
    const srcH = Math.min(
      img.height - srcY,
      Math.max(1, Math.round((endCss - startCss) * imgPxPerCssPx))
    );
    if (srcH <= 1) continue;

    if (addedCount > 0) pdf.addPage();

    const sliceCanvas = document.createElement('canvas');
    sliceCanvas.width = img.width;
    sliceCanvas.height = srcH;
    const ctx = sliceCanvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
    ctx.drawImage(img, 0, srcY, img.width, srcH, 0, 0, img.width, srcH);

    const sliceNaturalHeightMm = (srcH * contentWidthMm) / img.width;
    const scale =
      sliceNaturalHeightMm > printableHeightMm ? printableHeightMm / sliceNaturalHeightMm : 1;
    const drawWidthMm = contentWidthMm * scale;
    const drawHeightMm = sliceNaturalHeightMm * scale;
    const offsetX = marginMm + (contentWidthMm - drawWidthMm) / 2;

    const sliceUrl = sliceCanvas.toDataURL('image/png');
    pdf.addImage(sliceUrl, 'PNG', offsetX, marginMm, drawWidthMm, drawHeightMm, undefined, 'FAST');
    addedCount++;
  }

  if (addedCount === 0) {
    throw new Error('Không có trang hợp lệ nào được chọn để xuất PDF.');
  }
}

function addSlicedPagesToPdf(
  pdf: jsPDF,
  img: HTMLImageElement,
  marginMm: number,
  contentWidthMm: number,
  printableHeightMm: number,
  drawWidthMm: number,
  drawHeightMm: number,
  maxPages?: number
) {
  const offsetX = marginMm + (contentWidthMm - drawWidthMm) / 2;

  if (drawHeightMm <= printableHeightMm + 0.5 || maxPages === 1) {
    pdf.addImage(img, 'PNG', offsetX, marginMm, drawWidthMm, drawHeightMm, undefined, 'FAST');
    return;
  }

  const pxPerMm = img.height / drawHeightMm;
  const pageCount = maxPages
    ? Math.max(1, Math.min(maxPages, Math.ceil(drawHeightMm / printableHeightMm - 0.01)))
    : Math.max(1, Math.ceil(drawHeightMm / printableHeightMm - 0.01));

  for (let p = 0; p < pageCount; p++) {
    if (p > 0) pdf.addPage();
    const startMm = p * printableHeightMm;
    const sliceHeightMm = Math.min(printableHeightMm, drawHeightMm - startMm);
    if (sliceHeightMm <= 0.5) break;

    const srcY = Math.round(startMm * pxPerMm);
    const srcH = Math.min(img.height - srcY, Math.max(1, Math.round(sliceHeightMm * pxPerMm)));
    if (srcH <= 0) break;

    const sliceCanvas = document.createElement('canvas');
    sliceCanvas.width = img.width;
    sliceCanvas.height = srcH;
    const ctx = sliceCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      ctx.drawImage(img, 0, srcY, img.width, srcH, 0, 0, img.width, srcH);
      const sliceUrl = sliceCanvas.toDataURL('image/png');
      const actualSliceHeightMm = srcH / pxPerMm;
      pdf.addImage(
        sliceUrl,
        'PNG',
        offsetX,
        marginMm,
        drawWidthMm,
        actualSliceHeightMm,
        undefined,
        'FAST'
      );
    }
  }
}

export async function exportElementToA4Pdf(
  element: HTMLElement,
  quoteNumber: string,
  options?: PdfExportOptions
): Promise<string> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font readiness errors
    }
  }

  const measuredCssHeight =
    options?.sourceHeightPx && options.sourceHeightPx > 0
      ? options.sourceHeightPx
      : element.clientHeight || element.scrollHeight;

  const captureOptions = {
    pixelRatio: 2.5,
    backgroundColor: '#ffffff',
    cacheBust: false,
    style: {
      boxShadow: 'none',
      border: 'none',
      borderRadius: '0',
    },
  };

  let dataUrl: string;
  try {
    dataUrl = await toPng(element, captureOptions);
  } catch {
    // Fallback if external font stylesheets block CSS rule inspection
    dataUrl = await toPng(element, {
      ...captureOptions,
      skipFonts: true,
    });
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Không thể tạo ảnh cho trang báo giá.'));
    image.src = dataUrl;
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidthMm = pdf.internal.pageSize.getWidth();
  const pageHeightMm = pdf.internal.pageSize.getHeight();
  const marginMm = 10;
  const contentWidthMm = pageWidthMm - marginMm * 2;
  const printableHeightMm = pageHeightMm - marginMm * 2;

  const naturalHeightMm = (img.height * contentWidthMm) / img.width;

  if (options?.pageBreakPositionsPx !== undefined) {
    addCustomSlicedPagesToPdf(
      pdf,
      img,
      marginMm,
      contentWidthMm,
      printableHeightMm,
      measuredCssHeight,
      options.pageBreakPositionsPx,
      options.selectedPages
    );
  } else if (options?.fitToPages) {
    const targetPages = Math.max(1, Math.min(50, Math.round(options.targetPages ?? 1)));
    const maxTotalHeightMm = printableHeightMm * targetPages;
    const scale = naturalHeightMm > maxTotalHeightMm ? maxTotalHeightMm / naturalHeightMm : 1;
    const drawWidthMm = contentWidthMm * scale;
    const drawHeightMm = naturalHeightMm * scale;
    addSlicedPagesToPdf(
      pdf,
      img,
      marginMm,
      contentWidthMm,
      printableHeightMm,
      drawWidthMm,
      drawHeightMm,
      targetPages
    );
  } else {
    addSlicedPagesToPdf(
      pdf,
      img,
      marginMm,
      contentWidthMm,
      printableHeightMm,
      contentWidthMm,
      naturalHeightMm
    );
  }

  const fileName = buildPdfFileName(quoteNumber);
  pdf.save(fileName);
  return fileName;
}

