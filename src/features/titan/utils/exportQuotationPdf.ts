import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-');
  return cleaned || 'Bao-gia';
}

function buildPdfFileName(docNumber: string, filePrefix = 'BG_'): string {
  const cleanNum = sanitizeFileName(docNumber || 'Bao-gia');
  const normPrefix = filePrefix.endsWith('_') ? filePrefix : `${filePrefix}_`;
  const upperPrefix = normPrefix.toUpperCase();
  const basePrefix = cleanNum.toUpperCase().startsWith(upperPrefix)
    ? cleanNum
    : `${normPrefix}${cleanNum}`;
  return `${basePrefix}.pdf`;
}

export interface ExportedFilePreview {
  kind: 'pdf' | 'image' | 'preview';
  fileName: string;
  /** Downloadable/viewable URL for the file (PNG data URL or PDF object URL) */
  fileUrl: string;
  /** Optional rendered PNG data URL so multi-platform/iframe previews always render crisply */
  previewImageUrl?: string;
  /** When true, open fitted inside the viewport with no scrolling needed */
  fitScreen?: boolean;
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
  /** Filename prefix (default 'BG_'; pass 'BBGN_' for Biên bản giao nhận) */
  filePrefix?: string;
  /** Optional callback receiving the exported file info for immediate in-app preview */
  onExported?: (preview: ExportedFilePreview) => void;
  /** Optional custom saver (e.g. File System Access API folder save); return false if user cancelled */
  customSave?: (blob: Blob, fileName: string) => Promise<boolean>;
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
    try {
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
    } finally {
      sliceCanvas.width = 0;
      sliceCanvas.height = 0;
    }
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
    try {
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
    } finally {
      sliceCanvas.width = 0;
      sliceCanvas.height = 0;
    }
  }
}

const SAFE_MAX_CANVAS_DIM_PX = 14000;
const SAFE_MAX_CANVAS_AREA_PX = 36_000_000;

function computeSafePixelRatio(
  desiredRatio: number,
  widthCssPx: number,
  heightCssPx: number
): number {
  const safeW = Math.max(1, widthCssPx);
  const safeH = Math.max(1, heightCssPx);
  const byDim = SAFE_MAX_CANVAS_DIM_PX / Math.max(safeW, safeH);
  const byArea = Math.sqrt(SAFE_MAX_CANVAS_AREA_PX / (safeW * safeH));
  return Math.max(0.75, Math.min(desiredRatio, byDim, byArea));
}

async function captureElementPng(
  element: HTMLElement,
  captureOptions: {
    pixelRatio: number;
    backgroundColor: string;
    cacheBust: boolean;
    style: Record<string, string>;
  }
): Promise<string> {
  const rawW =
    Number.parseFloat(captureOptions.style['width'] ?? '') ||
    element.offsetWidth ||
    element.clientWidth ||
    794;
  const rawH =
    Number.parseFloat(captureOptions.style['height'] ?? '') ||
    element.scrollHeight ||
    element.clientHeight ||
    1123;
  const safeRatio = computeSafePixelRatio(captureOptions.pixelRatio, rawW, rawH);
  const candidateRatios = Array.from(
    new Set([safeRatio, Math.min(safeRatio, 1.5), Math.min(safeRatio, 1.0), 0.75])
  );

  let lastErr: unknown = null;
  for (const ratio of candidateRatios) {
    const opts = { ...captureOptions, pixelRatio: ratio };
    try {
      return await toPng(element, opts);
    } catch (err) {
      lastErr = err;
      try {
        // Fallback if external font stylesheets block CSS rule inspection
        return await toPng(element, {
          ...opts,
          skipFonts: true,
        });
      } catch (err2) {
        lastErr = err2;
      }
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error('Không thể xuất ảnh PDF do tài liệu quá dài.');
}

async function captureViewportSlicesToPdf(
  pdf: jsPDF,
  element: HTMLElement,
  targetWidthPx: number,
  marginMm: number,
  contentWidthMm: number,
  printableHeightMm: number,
  breaksPx: number[] | null,
  selectedPages: number[] | undefined,
  captureOptions: {
    pixelRatio: number;
    backgroundColor: string;
    cacheBust: boolean;
    style: Record<string, string>;
  }
): Promise<void> {
  const wrapper = document.createElement('div');
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-100000px';
  wrapper.style.top = '0';
  wrapper.style.width = `${targetWidthPx}px`;
  wrapper.style.overflow = 'hidden';
  wrapper.style.pointerEvents = 'none';
  wrapper.style.zIndex = '-1';
  wrapper.style.background = '#ffffff';

  const clone = element.cloneNode(true) as HTMLElement;
  clone.style.boxShadow = 'none';
  clone.style.border = 'none';
  clone.style.borderRadius = '0';
  clone.style.width = `${targetWidthPx}px`;
  clone.style.maxWidth = 'none';
  clone.style.margin = '0';
  stripScrollbarsForCapture(clone);

  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);

  try {
    const imgs = Array.from(clone.querySelectorAll('img'));
    await Promise.all(
      imgs.map((imgEl) =>
        imgEl.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              imgEl.addEventListener('load', () => resolve(), { once: true });
              imgEl.addEventListener('error', () => resolve(), { once: true });
            })
      )
    );

    const totalHeight = Math.max(
      1,
      Math.round(clone.scrollHeight || clone.getBoundingClientRect().height)
    );
    const defaultSliceCssH = Math.max(
      200,
      Math.floor((targetWidthPx * printableHeightMm) / contentWidthMm)
    );

    let cutPoints: number[];
    if (breaksPx && breaksPx.length > 0) {
      const valid = Array.from(
        new Set(
          breaksPx
            .map((b) => Math.round(b))
            .filter((b) => Number.isFinite(b) && b > 10 && b < totalHeight - 8)
        )
      ).sort((a, b) => a - b);
      cutPoints = [0, ...valid, totalHeight];
    } else {
      cutPoints = [0];
      for (let y = defaultSliceCssH; y < totalHeight - 8; y += defaultSliceCssH) {
        cutPoints.push(y);
      }
      cutPoints.push(totalHeight);
    }

    const selectedSet =
      selectedPages && selectedPages.length > 0 ? new Set(selectedPages) : null;
    let addedCount = 0;

    for (let p = 0; p < cutPoints.length - 1; p++) {
      const pageNum = p + 1;
      if (selectedSet && !selectedSet.has(pageNum)) continue;
      const startCss = cutPoints[p]!;
      const endCss = cutPoints[p + 1]!;
      const sliceCssH = Math.max(1, endCss - startCss);

      wrapper.style.height = `${sliceCssH}px`;
      clone.style.transform = `translateY(${-startCss}px)`;

      const sliceRatio = computeSafePixelRatio(
        Math.min(captureOptions.pixelRatio, 1.8),
        targetWidthPx,
        sliceCssH
      );
      const sliceUrl = await captureElementPng(wrapper, {
        ...captureOptions,
        pixelRatio: sliceRatio,
        style: {
          ...captureOptions.style,
          width: `${targetWidthPx}px`,
          height: `${sliceCssH}px`,
          overflow: 'hidden',
          margin: '0',
        },
      });

      if (addedCount > 0) pdf.addPage();
      const naturalSliceMm = (sliceCssH * contentWidthMm) / targetWidthPx;
      const scale =
        naturalSliceMm > printableHeightMm ? printableHeightMm / naturalSliceMm : 1;
      const drawWidthMm = contentWidthMm * scale;
      const drawHeightMm = naturalSliceMm * scale;
      const offsetX = marginMm + (contentWidthMm - drawWidthMm) / 2;
      pdf.addImage(
        sliceUrl,
        'PNG',
        offsetX,
        marginMm,
        drawWidthMm,
        drawHeightMm,
        undefined,
        'FAST'
      );
      addedCount++;
    }

    if (addedCount === 0) {
      throw new Error('Không có trang hợp lệ nào được chọn để xuất PDF.');
    }
  } finally {
    wrapper.remove();
  }
}

function collectBreakAnchorNodes(root: HTMLElement): HTMLElement[] {
  const anchors: HTMLElement[] = [];
  for (const child of Array.from(root.children)) {
    if (!(child instanceof HTMLElement)) continue;
    const tbody = child.querySelector('tbody');
    if (tbody) {
      const theadRow = child.querySelector('thead tr');
      if (theadRow instanceof HTMLElement) anchors.push(theadRow);
      for (const tr of Array.from(tbody.querySelectorAll('tr'))) {
        if (tr instanceof HTMLElement) anchors.push(tr);
      }
      const tfootRow = child.querySelector('tfoot tr');
      if (tfootRow instanceof HTMLElement) anchors.push(tfootRow);
    } else {
      anchors.push(child);
    }
  }
  return anchors;
}

interface BreakMapping {
  anchorIdx: number;
  /** Fraction [0, 1] inside the anchor if break falls deep within a tall block, or 0 for exact top boundary */
  offsetRatio: number;
}

function mapBreaksToAnchors(
  liveRoot: HTMLElement,
  breaksPx: number[]
): BreakMapping[] {
  const anchors = collectBreakAnchorNodes(liveRoot);
  if (anchors.length === 0 || breaksPx.length === 0) return [];
  const rootRect = liveRoot.getBoundingClientRect();
  const rootTop = rootRect.top;
  const unscaledW = liveRoot.offsetWidth || liveRoot.clientWidth;
  const renderScale =
    unscaledW > 0 && rootRect.width > 0 ? rootRect.width / unscaledW : 1;
  const safeScale = renderScale > 0.05 ? renderScale : 1;
  const rects = anchors.map((el) => {
    const r = el.getBoundingClientRect();
    return {
      top: (r.top - rootTop) / safeScale,
      height: Math.max(1, r.height / safeScale),
      bottom: (r.bottom - rootTop) / safeScale,
    };
  });

  return breaksPx.map((b) => {
    // Prefer snapping cleanly to the top boundary of a row/block if break is near its edge
    let bestEdgeIdx = -1;
    let bestEdgeDist = Infinity;
    for (let i = 0; i < rects.length; i++) {
      const dist = Math.abs(rects[i]!.top - b);
      if (dist < bestEdgeDist) {
        bestEdgeDist = dist;
        bestEdgeIdx = i;
      }
    }
    if (bestEdgeIdx >= 0 && bestEdgeDist <= 22) {
      return { anchorIdx: bestEdgeIdx, offsetRatio: 0 };
    }

    // Otherwise check if break falls inside a block (e.g. a very tall notes section)
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i]!;
      if (b >= r.top && b < r.bottom) {
        return {
          anchorIdx: i,
          offsetRatio: Math.max(0, Math.min(1, (b - r.top) / r.height)),
        };
      }
    }

    // Fallback: first anchor starting after break
    for (let i = 0; i < rects.length; i++) {
      if (rects[i]!.top >= b) return { anchorIdx: i, offsetRatio: 0 };
    }
    return { anchorIdx: rects.length - 1, offsetRatio: 1 };
  });
}

function computeMaxSliceHeight(totalHeight: number, breaksPx: number[]): number {
  const cutPoints = [0, ...breaksPx.filter((b) => b > 10 && b < totalHeight - 8), totalHeight];
  let maxH = 0;
  for (let i = 0; i < cutPoints.length - 1; i++) {
    maxH = Math.max(maxH, cutPoints[i + 1]! - cutPoints[i]!);
  }
  return maxH;
}

function stripScrollbarsForCapture(root: HTMLElement) {
  const applyVisible = (el: HTMLElement) => {
    el.style.overflow = 'visible';
    el.style.overflowX = 'visible';
    el.style.overflowY = 'visible';
    el.style.maxHeight = 'none';
  };
  applyVisible(root);
  for (const node of Array.from(root.querySelectorAll('*'))) {
    if (node instanceof HTMLElement) {
      const cls = typeof node.className === 'string' ? node.className : '';
      if (
        cls.includes('overflow-') ||
        node.style.overflow ||
        node.style.overflowX ||
        node.style.overflowY ||
        node.scrollWidth > node.clientWidth + 1 ||
        node.scrollHeight > node.clientHeight + 1
      ) {
        applyVisible(node);
      }
    }
  }
}

async function captureWidenedElementForBreaks(
  element: HTMLElement,
  breaksPx: number[],
  liveHeightPx: number,
  maxAspectRatio: number,
  captureOptions: {
    pixelRatio: number;
    backgroundColor: string;
    cacheBust: boolean;
    style: Record<string, string>;
  }
): Promise<{ dataUrl: string; cssHeight: number; mappedBreaksPx: number[] } | null> {
  if (typeof document === 'undefined' || !document.body) return null;

  const baseWidth = Math.max(
    794,
    Math.round(element.offsetWidth || element.clientWidth || 794)
  );
  const maxLiveSliceH = computeMaxSliceHeight(liveHeightPx, breaksPx);
  if (maxLiveSliceH / baseWidth <= maxAspectRatio + 0.005) return null;

  const breakMappings = mapBreaksToAnchors(element, breaksPx);

  const wrapper = document.createElement('div');
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-100000px';
  wrapper.style.top = '0';
  wrapper.style.pointerEvents = 'none';
  wrapper.style.zIndex = '-1';
  wrapper.style.background = '#ffffff';

  const clone = element.cloneNode(true) as HTMLElement;
  clone.style.boxShadow = 'none';
  clone.style.border = 'none';
  clone.style.borderRadius = '0';
  clone.style.maxWidth = 'none';
  clone.style.margin = '0';
  stripScrollbarsForCapture(clone);

  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);

  try {
    const imgs = Array.from(clone.querySelectorAll('img'));
    await Promise.all(
      imgs.map((imgEl) =>
        imgEl.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              imgEl.addEventListener('load', () => resolve(), { once: true });
              imgEl.addEventListener('error', () => resolve(), { once: true });
            })
      )
    );

    const cloneAnchors = collectBreakAnchorNodes(clone);

    const measureAtWidth = (
      widthPx: number
    ): { totalHeight: number; nextBreaks: number[]; maxSliceHeight: number } => {
      wrapper.style.width = `${widthPx}px`;
      clone.style.width = `${widthPx}px`;
      const rootRect = clone.getBoundingClientRect();
      const totalHeight = Math.max(1, Math.round(clone.scrollHeight || rootRect.height));
      const nextBreaks = breakMappings
        .map((m) => {
          const anchorEl = cloneAnchors[m.anchorIdx];
          if (!anchorEl) return -1;
          const r = anchorEl.getBoundingClientRect();
          return Math.round(r.top - rootRect.top + r.height * m.offsetRatio);
        })
        .filter((b) => b > 10 && b < totalHeight - 8)
        .sort((a, b) => a - b);
      const uniqueBreaks = Array.from(new Set(nextBreaks));
      return {
        totalHeight,
        nextBreaks: uniqueBreaks,
        maxSliceHeight: computeMaxSliceHeight(totalHeight, uniqueBreaks),
      };
    };

    const maxWidth = Math.round(baseWidth * 2.0);
    let low = baseWidth;
    let high = Math.min(
      maxWidth,
      Math.max(baseWidth + 1, Math.ceil((maxLiveSliceH / maxAspectRatio) * 1.05))
    );
    let bestWidth = high;
    let bestMeasure = measureAtWidth(high);

    if (bestMeasure.maxSliceHeight / high > maxAspectRatio && high < maxWidth) {
      high = maxWidth;
      bestWidth = high;
      bestMeasure = measureAtWidth(high);
    }

    if (bestMeasure.maxSliceHeight / bestWidth <= maxAspectRatio) {
      // Binary search the smallest widened width where EVERY page slice fits A4 aspect ratio naturally
      for (let i = 0; i < 6 && high - low > 8; i++) {
        const mid = Math.round((low + high) / 2);
        const m = measureAtWidth(mid);
        if (m.maxSliceHeight / mid <= maxAspectRatio) {
          bestWidth = mid;
          bestMeasure = m;
          high = mid;
        } else {
          low = mid;
        }
      }
      bestMeasure = measureAtWidth(bestWidth);
    }

    const dataUrl = await captureElementPng(clone, {
      ...captureOptions,
      style: {
        ...captureOptions.style,
        width: `${bestWidth}px`,
        maxWidth: 'none',
        margin: '0',
      },
    });
    return {
      dataUrl,
      cssHeight: bestMeasure.totalHeight,
      mappedBreaksPx: bestMeasure.nextBreaks,
    };
  } finally {
    wrapper.remove();
  }
}

async function captureUnscaledElementPng(
  element: HTMLElement,
  targetWidthPx: number,
  captureOptions: {
    pixelRatio: number;
    backgroundColor: string;
    cacheBust: boolean;
    style: Record<string, string>;
  }
): Promise<{ dataUrl: string; cssHeight: number }> {
  const wrapper = document.createElement('div');
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-100000px';
  wrapper.style.top = '0';
  wrapper.style.width = `${targetWidthPx}px`;
  wrapper.style.pointerEvents = 'none';
  wrapper.style.zIndex = '-1';
  wrapper.style.background = '#ffffff';

  const clone = element.cloneNode(true) as HTMLElement;
  clone.style.boxShadow = 'none';
  clone.style.border = 'none';
  clone.style.borderRadius = '0';
  clone.style.width = `${targetWidthPx}px`;
  clone.style.maxWidth = 'none';
  clone.style.margin = '0';
  clone.style.transform = 'none';
  stripScrollbarsForCapture(clone);

  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);

  try {
    const imgs = Array.from(clone.querySelectorAll('img'));
    await Promise.all(
      imgs.map((imgEl) =>
        imgEl.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              imgEl.addEventListener('load', () => resolve(), { once: true });
              imgEl.addEventListener('error', () => resolve(), { once: true });
            })
      )
    );
    const cssHeight = Math.max(
      1,
      Math.round(clone.scrollHeight || clone.getBoundingClientRect().height)
    );
    const dataUrl = await captureElementPng(clone, {
      ...captureOptions,
      style: {
        ...captureOptions.style,
        width: `${targetWidthPx}px`,
        maxWidth: 'none',
        margin: '0',
        transform: 'none',
      },
    });
    return { dataUrl, cssHeight };
  } finally {
    wrapper.remove();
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
  const maxPageAspectRatio = printableHeightMm / contentWidthMm;

  const validCustomBreaks =
    options?.pageBreakPositionsPx !== undefined
      ? Array.from(
          new Set(
            options.pageBreakPositionsPx
              .map((b) => Math.round(b))
              .filter((b) => Number.isFinite(b) && b > 10 && b < Math.max(1, measuredCssHeight) - 8)
          )
        ).sort((a, b) => a - b)
      : null;

  const isSinglePageFitExport =
    options?.pageBreakPositionsPx === undefined &&
    Boolean(options?.fitToPages) &&
    Math.max(1, Math.round(options?.targetPages ?? 1)) === 1;

  const unscaledOffsetWidth = Math.round(element.offsetWidth || element.clientWidth || 0);
  const unscaledTargetWidth = Math.max(794, unscaledOffsetWidth || 794);

  const captureLiveOrUnscaled = async () => {
    if (typeof document !== 'undefined' && document.body) {
      return await captureUnscaledElementPng(element, unscaledTargetWidth, captureOptions);
    }
    return {
      dataUrl: await captureElementPng(element, captureOptions),
      cssHeight: measuredCssHeight,
    };
  };

  // For very tall documents (>= ~8-10 pages), capture page-by-page inside safe canvas windows
  // so mobile/Safari/Chrome never hit canvas height or memory limits and render blank pages.
  const canUsePerPageFallback =
    typeof document !== 'undefined' &&
    document.body &&
    !isSinglePageFitExport &&
    !options?.fitToPages;
  const estimatedLiveHeight = Math.max(
    measuredCssHeight,
    Math.round(element.scrollHeight || measuredCssHeight)
  );
  if (
    canUsePerPageFallback &&
    estimatedLiveHeight > Math.floor(SAFE_MAX_CANVAS_DIM_PX / 1.5)
  ) {
    await captureViewportSlicesToPdf(
      pdf,
      element,
      unscaledTargetWidth,
      marginMm,
      contentWidthMm,
      printableHeightMm,
      validCustomBreaks,
      options?.selectedPages,
      captureOptions
    );
    const fileName = buildPdfFileName(quoteNumber, options?.filePrefix);
    const pdfBlob = pdf.output('blob');
    if (options?.customSave) {
      const saved = await options.customSave(pdfBlob, fileName);
      if (!saved) {
        throw new Error('Đã hủy lưu file.');
      }
    } else {
      pdf.save(fileName);
    }
    if (options?.onExported) {
      options.onExported({
        kind: 'pdf',
        fileName,
        fileUrl: URL.createObjectURL(pdfBlob),
      });
    }
    return fileName;
  }

  let dataUrl: string;
  let effectiveHeightPx = measuredCssHeight;
  let effectiveBreaksPx = validCustomBreaks;
  let usedWidenedSingleFit = false;

  try {
    if (validCustomBreaks !== null) {
      const widened = await captureWidenedElementForBreaks(
        element,
        validCustomBreaks,
        Math.max(1, Math.round(element.scrollHeight || measuredCssHeight)),
        maxPageAspectRatio,
        captureOptions
      );
      if (widened) {
        dataUrl = widened.dataUrl;
        effectiveHeightPx = widened.cssHeight;
        effectiveBreaksPx = widened.mappedBreaksPx;
      } else {
        const captured = await captureLiveOrUnscaled();
        dataUrl = captured.dataUrl;
        effectiveHeightPx = captured.cssHeight;
      }
    } else if (isSinglePageFitExport) {
      const widened = await captureWidenedElementForBreaks(
        element,
        [],
        Math.max(1, Math.round(element.scrollHeight || measuredCssHeight)),
        maxPageAspectRatio,
        captureOptions
      );
      if (widened) {
        dataUrl = widened.dataUrl;
        effectiveHeightPx = widened.cssHeight;
        usedWidenedSingleFit = true;
      } else {
        const captured = await captureLiveOrUnscaled();
        dataUrl = captured.dataUrl;
        effectiveHeightPx = captured.cssHeight;
      }
    } else {
      const captured = await captureLiveOrUnscaled();
      dataUrl = captured.dataUrl;
      effectiveHeightPx = captured.cssHeight;
    }
  } catch (err) {
    if (!canUsePerPageFallback) throw err;
    await captureViewportSlicesToPdf(
      pdf,
      element,
      unscaledTargetWidth,
      marginMm,
      contentWidthMm,
      printableHeightMm,
      validCustomBreaks,
      options?.selectedPages,
      captureOptions
    );
    const fileName = buildPdfFileName(quoteNumber, options?.filePrefix);
    const pdfBlob = pdf.output('blob');
    if (options?.customSave) {
      const saved = await options.customSave(pdfBlob, fileName);
      if (!saved) {
        throw new Error('Đã hủy lưu file.');
      }
    } else {
      pdf.save(fileName);
    }
    if (options?.onExported) {
      options.onExported({
        kind: 'pdf',
        fileName,
        fileUrl: URL.createObjectURL(pdfBlob),
      });
    }
    return fileName;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Không thể tạo ảnh cho trang báo giá.'));
    image.src = dataUrl;
  });

  const naturalHeightMm = (img.height * contentWidthMm) / img.width;

  if (usedWidenedSingleFit) {
    const scale =
      naturalHeightMm > printableHeightMm ? printableHeightMm / naturalHeightMm : 1;
    const drawWidthMm = contentWidthMm * scale;
    const drawHeightMm = naturalHeightMm * scale;
    const offsetX = marginMm + (contentWidthMm - drawWidthMm) / 2;
    pdf.addImage(img, 'PNG', offsetX, marginMm, drawWidthMm, drawHeightMm, undefined, 'FAST');
  } else if (effectiveBreaksPx !== null) {
    addCustomSlicedPagesToPdf(
      pdf,
      img,
      marginMm,
      contentWidthMm,
      printableHeightMm,
      effectiveHeightPx,
      effectiveBreaksPx,
      options?.selectedPages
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

  const fileName = buildPdfFileName(quoteNumber, options?.filePrefix);
  const pdfBlob = pdf.output('blob');
  if (options?.customSave) {
    const saved = await options.customSave(pdfBlob, fileName);
    if (!saved) {
      throw new Error('Đã hủy lưu file.');
    }
  } else {
    pdf.save(fileName);
  }
  if (options?.onExported) {
    options.onExported({
      kind: 'pdf',
      fileName,
      fileUrl: URL.createObjectURL(pdfBlob),
      previewImageUrl: dataUrl,
    });
  }
  return fileName;
}

export async function captureElementPngDataUrl(
  element: HTMLElement,
  docNumber: string,
  options?: {
    filePrefix?: string;
    pixelRatio?: number;
  }
): Promise<{ fileName: string; dataUrl: string }> {
  const captureOptions = {
    pixelRatio: options?.pixelRatio ?? 2.5,
    backgroundColor: '#ffffff',
    cacheBust: false,
    style: {
      boxShadow: 'none',
      border: 'none',
      borderRadius: '0',
    },
  };

  const unscaledOffsetWidth = Math.round(element.offsetWidth || element.clientWidth || 0);
  const unscaledTargetWidth = Math.max(794, unscaledOffsetWidth || 794);
  const dataUrl =
    typeof document !== 'undefined' && document.body
      ? (await captureUnscaledElementPng(element, unscaledTargetWidth, captureOptions)).dataUrl
      : await captureElementPng(element, captureOptions);

  const filePrefix = options?.filePrefix ?? 'HDN_';
  const cleanNum = sanitizeFileName(docNumber || 'nhap');
  const normPrefix = filePrefix.endsWith('_') ? filePrefix : `${filePrefix}_`;
  const upperPrefix = normPrefix.toUpperCase();
  const baseName = cleanNum.toUpperCase().startsWith(upperPrefix)
    ? cleanNum
    : `${normPrefix}${cleanNum}`;
  const fileName = `${baseName}.png`;

  return { fileName, dataUrl };
}

export async function exportElementToPngImage(
  element: HTMLElement,
  docNumber: string,
  options?: {
    filePrefix?: string;
    pixelRatio?: number;
    onExported?: (preview: ExportedFilePreview) => void;
    customSave?: (blob: Blob, fileName: string) => Promise<boolean>;
  }
): Promise<string> {
  const { fileName, dataUrl } = await captureElementPngDataUrl(element, docNumber, options);

  if (options?.customSave) {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const saved = await options.customSave(blob, fileName);
    if (!saved) {
      throw new Error('Đã hủy lưu file.');
    }
  } else {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  if (options?.onExported) {
    options.onExported({
      kind: 'image',
      fileName,
      fileUrl: dataUrl,
      previewImageUrl: dataUrl,
    });
  }

  return fileName;
}


