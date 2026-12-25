import { createFileRoute } from '@tanstack/react-router';

export interface SearchBusinessItem {
  id: string;
  taxCode: string;
  companyName: string;
  address?: string;
}

const DKKD_HOME_URL = 'https://dangkykinhdoanh.gov.vn/vn/Pages/Trangchu.aspx';
const DKKD_SEARCH_URL =
  'https://dangkykinhdoanh.gov.vn/_layouts/15/NCS.Control.QTDKDN/Ajax/SorlSearchEnterpriseName.ashx';
const TRACUUMST_SEARCH_URL = 'https://tracuumst.com/tim-kiem';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const TOKEN_TTL_MS = 5 * 60 * 1000;
let cachedToken: { value: string; expiresAt: number } | null = null;

const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const searchCache = new Map<string, { items: SearchBusinessItem[]; expiresAt: number; source: string }>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripVietnameseDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code: string) => {
      const num = Number.parseInt(code, 10);
      return Number.isFinite(num) ? String.fromCharCode(num) : '';
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function toWordList(s: string): string[] {
  return stripVietnameseDiacritics(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function toAccentedNorm(s: string): string {
  return s
    .normalize('NFC')
    .toLocaleLowerCase('vi')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const LEGAL_PREFIX_PATTERNS: RegExp[] = [
  /^(chi nhánh|văn phòng đại diện|địa điểm kinh doanh)\s+/i,
  /^(công ty\s+trách nhiệm hữu hạn\s+một thành viên|công ty\s+tnhh\s+một thành viên|công ty\s+tnhh\s+mtv|cty\s+tnhh\s+một thành viên|cty\s+tnhh\s+mtv)\s+/i,
  /^(công ty\s+trách nhiệm hữu hạn|công ty\s+tnhh|cty\s+tnhh|công ty\s+cổ phần|công ty\s+cp|cty\s+cp|doanh nghiệp tư nhân|dntn|hộ kinh doanh|hợp tác xã)\s+/i,
  /^(công ty|cty|tnhh|mtv|cp)\s+/i,
];

function stripLegalPrefix(input: string): string {
  let out = input.normalize('NFC').replace(/\s+/g, ' ').trim();
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const re of LEGAL_PREFIX_PATTERNS) {
      const next = out.replace(re, '').trim();
      if (next !== out && next.length >= 2) {
        out = next;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return out;
}

function buildSearchCandidates(rawQuery: string, coreQuery: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (val: string) => {
    const cleaned = val.normalize('NFC').replace(/\s+/g, ' ').trim();
    if (cleaned.length < 2) return;
    const key = cleaned.toLocaleLowerCase('vi');
    if (seen.has(key)) return;
    seen.add(key);
    out.push(cleaned);
  };

  const coreWords = coreQuery.split(/\s+/).filter(Boolean);

  // Best-precision candidates first: core name without legal boilerplate, then shorter trailing phrases.
  push(coreQuery);
  if (coreWords.length > 6) {
    push(coreWords.slice(-6).join(' '));
  }
  if (coreWords.length > 4) {
    push(coreWords.slice(-4).join(' '));
  }
  if (rawQuery !== coreQuery) {
    push(rawQuery);
  }
  if (coreWords.length > 3) {
    push(coreWords.slice(-3).join(' '));
  }
  if (coreWords.length > 2) {
    push(coreWords.slice(-2).join(' '));
  }

  return out;
}

function getCachedSearch(
  key: string
): { items: SearchBusinessItem[]; source: string } | null {
  const entry = searchCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    searchCache.delete(key);
    return null;
  }
  return { items: entry.items, source: entry.source };
}

function setCachedSearch(key: string, items: SearchBusinessItem[], source: string): void {
  if (searchCache.size > 120) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey !== undefined) searchCache.delete(oldestKey);
  }
  searchCache.set(key, { items, source, expiresAt: Date.now() + SEARCH_CACHE_TTL_MS });
}

function parseTracuuMstHtml(html: string): SearchBusinessItem[] {
  const results: SearchBusinessItem[] = [];
  const seen = new Set<string>();

  // Case 1: Search results page — strictly parse inside <div class="tc-list">...</div>
  // so unrelated sidebar items are never mixed in.
  const isSearchPage = /Kết quả tìm kiếm/i.test(html);
  if (isSearchPage) {
    const listStart = html.indexOf('<div class="tc-list">');
    if (listStart === -1) return [];
    const listSlice = html.slice(listStart);
    const items = listSlice.split('<div class="tc-item">').slice(1);

    for (const block of items) {
      // Stop if we hit sidebar/footer container markers
      const safeBlock = block.split('</aside>')[0]?.split('<aside')[0] ?? block;

      const taxMatch = /<strong>\s*([0-9]{10}(?:-[0-9]{3})?)\s*<\/strong>/i.exec(safeBlock);
      const taxCode = taxMatch?.[1]?.trim() ?? '';
      if (!taxCode || seen.has(taxCode)) continue;

      const nameMatch = /<div class="tc-item__name">\s*<a[^>]*>([\s\S]*?)<\/a>/i.exec(safeBlock);
      const companyName = stripTags(nameMatch?.[1] ?? '');
      if (!companyName) continue;

      const addrMatch = /tc-ic--pin[\s\S]{0,160}?<span>\s*Địa chỉ:\s*([\s\S]*?)<\/span>/i.exec(
        safeBlock
      );
      const address = addrMatch?.[1] ? stripTags(addrMatch[1]) : '';

      seen.add(taxCode);
      results.push({
        id: `tc-${taxCode}`,
        taxCode,
        companyName,
        ...(address ? { address } : {}),
      });

      // Only collect items belonging to the primary tc-list block (stop when list closes)
      if (block.includes('</div>                </div>')) break;
    }
    return results;
  }

  // Case 2: Redirected directly to a single company detail page
  const titleMatch = /<h1 class="tc-title">\s*([0-9]{10}(?:-[0-9]{3})?)\s*-\s*([\s\S]*?)<\/h1>/i.exec(
    html
  );
  if (titleMatch?.[1] && titleMatch[2]) {
    const taxCode = titleMatch[1].trim();
    const companyName = stripTags(titleMatch[2]);
    if (companyName) {
      const descMatch = /<meta\s+name="description"\s+content="([^"]*)"/i.exec(html);
      const desc = decodeHtmlEntities(descMatch?.[1] ?? '');
      const addrInDesc = /Địa chỉ:\s*(.+?)(?:\.\s*Người đại diện|\.\s*Ngành nghề|$)/i.exec(desc);
      const address = addrInDesc?.[1]?.trim() ?? '';
      results.push({
        id: `tc-${taxCode}`,
        taxCode,
        companyName,
        ...(address ? { address } : {}),
      });
    }
  }

  return results;
}

async function queryTracuuMst(
  query: string
): Promise<{ ok: boolean; rateLimited?: boolean; items: SearchBusinessItem[] }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `${TRACUUMST_SEARCH_URL}?q=${encodeURIComponent(query)}&page=1`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
    });
    if (res.status === 429) return { ok: false, rateLimited: true, items: [] };
    if (!res.ok) return { ok: false, items: [] };
    const html = await res.text();
    return { ok: true, items: parseTracuuMstHtml(html) };
  } catch {
    return { ok: false, items: [] };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchDkkdToken(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh && cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.value;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(DKKD_HOME_URL, {
      headers: { 'User-Agent': USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const html = await res.text();
    const match = /SorlSearchEnterpriseName\.ashx[\s\S]{0,250}h:\s*"([^"]+)"/.exec(html);
    if (!match?.[1]) return null;
    cachedToken = { value: match[1], expiresAt: Date.now() + TOKEN_TTL_MS };
    return match[1];
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function parseDkkdPayload(raw: string): SearchBusinessItem[] {
  const startIdx = raw.indexOf('[');
  const endIdx = raw.lastIndexOf(']');
  if (startIdx === -1 || endIdx <= startIdx) return [];

  const arrayText = raw.slice(startIdx, endIdx + 1);
  const entryRegex = /\{\s*Id\s*:\s*'([^']*)'\s*,\s*Name\s*:\s*'((?:\\'|[^'])*)'\s*\}/g;

  const seen = new Set<string>();
  const results: SearchBusinessItem[] = [];
  let match: RegExpExecArray | null;

  while ((match = entryRegex.exec(arrayText)) !== null) {
    const id = (match[1] ?? '').trim();
    const nameHtml = (match[2] ?? '').replace(/\\'/g, "'");

    const msdnMatch = /MSDN\s*:\s*([0-9]{10}(?:-[0-9]{3})?)\b/i.exec(nameHtml);
    const taxCode = msdnMatch?.[1]?.trim() ?? '';
    if (!taxCode || seen.has(taxCode)) continue;

    const boldMatch = /<b>([\s\S]*?)<\/b>/i.exec(nameHtml);
    const companyName = stripTags(boldMatch?.[1] ?? nameHtml.split(/<br\s*\/?>/i)[0] ?? '');
    if (!companyName) continue;

    seen.add(taxCode);
    results.push({ id, taxCode, companyName });
  }

  return results;
}

async function queryDkkdOnce(
  searchField: string,
  token: string
): Promise<{ items: SearchBusinessItem[]; needsReload: boolean; ok: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const body = new URLSearchParams({
      searchField,
      h: token,
      lang: 'vn',
    });
    const res = await fetch(DKKD_SEARCH_URL, {
      method: 'POST',
      headers: {
        'User-Agent': USER_AGENT,
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Referer: DKKD_HOME_URL,
        Origin: 'https://dangkykinhdoanh.gov.vn',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: body.toString(),
      signal: controller.signal,
    });
    if (!res.ok) return { items: [], needsReload: false, ok: false };
    const text = (await res.text()).trim();
    const items = parseDkkdPayload(text);
    const needsReload = text === 'RELOAD' || (text.startsWith('RELOAD') && items.length === 0);
    return { items, needsReload, ok: !needsReload };
  } catch {
    return { items: [], needsReload: false, ok: false };
  } finally {
    clearTimeout(timer);
  }
}

async function queryDkkd(query: string): Promise<{ ok: boolean; items: SearchBusinessItem[] }> {
  let token = await fetchDkkdToken(false);
  if (!token) return { ok: false, items: [] };

  const upper = query.toLocaleUpperCase('vi');
  const retryDelays = [0, 300];
  let gotOk = false;

  for (let i = 0; i < retryDelays.length; i++) {
    const delay = retryDelays[i] ?? 0;
    if (delay > 0) await sleep(delay);

    let res = await queryDkkdOnce(upper, token);
    if (res.needsReload) {
      const refreshed = await fetchDkkdToken(true);
      if (refreshed) {
        token = refreshed;
        res = await queryDkkdOnce(upper, token);
      }
    }
    if (res.ok) gotOk = true;
    if (res.items.length > 0) {
      return { ok: true, items: res.items };
    }
  }

  return { ok: gotOk, items: [] };
}

function mergeItems(target: Map<string, SearchBusinessItem>, incoming: SearchBusinessItem[]): void {
  for (const item of incoming) {
    const existing = target.get(item.taxCode);
    if (!existing) {
      target.set(item.taxCode, item);
    } else if (!existing.address && item.address) {
      target.set(item.taxCode, { ...existing, address: item.address });
    }
  }
}

function scoreAndFilterItems(
  allItems: SearchBusinessItem[],
  rawQuery: string,
  coreQuery: string
): SearchBusinessItem[] {
  const rawWords = toWordList(rawQuery);
  const coreWords = toWordList(coreQuery);
  const rawPhrase = rawWords.join(' ');
  const corePhrase = coreWords.join(' ');
  const rawAccentedPhrase = toAccentedNorm(rawQuery);
  const coreAccentedPhrase = toAccentedNorm(coreQuery);

  const uniqueCoreWords = Array.from(new Set(coreWords));

  const analyze = (item: SearchBusinessItem) => {
    const normWords = toWordList(item.companyName);
    const normName = normWords.join(' ');
    const wordSet = new Set(normWords);
    const accentedName = toAccentedNorm(item.companyName);

    const isExactFullName =
      (Boolean(rawPhrase) && normName === rawPhrase) ||
      (Boolean(corePhrase) && normName === corePhrase);
    const isExactAccentedFullName =
      (Boolean(rawAccentedPhrase) && accentedName === rawAccentedPhrase) ||
      (Boolean(coreAccentedPhrase) && accentedName === coreAccentedPhrase);
    const hasRawPhrase = Boolean(rawPhrase) && ` ${normName} `.includes(` ${rawPhrase} `);
    const hasCorePhrase = Boolean(corePhrase) && ` ${normName} `.includes(` ${corePhrase} `);
    const hasAccentedPhrase =
      (Boolean(rawAccentedPhrase) && ` ${accentedName} `.includes(` ${rawAccentedPhrase} `)) ||
      (Boolean(coreAccentedPhrase) && ` ${accentedName} `.includes(` ${coreAccentedPhrase} `));
    const endsWithCore =
      Boolean(corePhrase) && (normName === corePhrase || normName.endsWith(` ${corePhrase}`));
    const endsWithRaw =
      Boolean(rawPhrase) && (normName === rawPhrase || normName.endsWith(` ${rawPhrase}`));

    let matchedCoreCount = 0;
    for (const w of uniqueCoreWords) {
      if (wordSet.has(w)) matchedCoreCount++;
    }
    const coreRatio =
      uniqueCoreWords.length > 0 ? matchedCoreCount / uniqueCoreWords.length : 0;
    const allCoreMatched =
      uniqueCoreWords.length > 0 && matchedCoreCount === uniqueCoreWords.length;

    const isBranch = item.taxCode.includes('-');

    return {
      item,
      isExactFullName,
      isExactAccentedFullName,
      hasRawPhrase,
      hasCorePhrase,
      hasAccentedPhrase,
      endsWithCore: endsWithCore || endsWithRaw,
      allCoreMatched,
      matchedCoreCount,
      coreRatio,
      isBranch,
    };
  };

  const analyzed = allItems.map(analyze);

  // Strict tier selection:
  // 0. Exact full company name with matching Vietnamese accents (plus branches of those exact companies)
  // 1. Exact contiguous accented phrase (so "HUE" does not drown under "Huệ Lân", "Huê My"...)
  // 2. Exact contiguous unaccented phrase
  // 3. All core words matched
  // 4. Strong partial overlap (>= 60% of core words, minimum 2 words for multi-word queries)
  const exactAccentedFull = analyzed.filter((a) => a.isExactAccentedFullName);
  let chosen: typeof analyzed;

  if (exactAccentedFull.length > 0) {
    const exactRoots = new Set(exactAccentedFull.map((a) => a.item.taxCode.split('-')[0]));
    chosen = analyzed.filter(
      (a) => a.isExactAccentedFullName || exactRoots.has(a.item.taxCode.split('-')[0])
    );
  } else {
    const exactAccentedPhrase = analyzed.filter((a) => a.hasAccentedPhrase);
    if (exactAccentedPhrase.length > 0) {
      chosen = exactAccentedPhrase;
    } else {
      const exactPhrase = analyzed.filter((a) => a.hasRawPhrase || a.hasCorePhrase);
      if (exactPhrase.length > 0) {
        chosen = exactPhrase;
      } else {
        const allWords = analyzed.filter((a) => a.allCoreMatched);
        if (allWords.length > 0) {
          chosen = allWords;
        } else if (uniqueCoreWords.length >= 4) {
          // Only allow partial overlap for longer queries (>= 4 words) to avoid returning
          // unrelated shorter names (e.g. "ĐẠI LỘC" when user specifically typed "ĐIỆN ĐẠI LỘC").
          const minCount = Math.ceil(uniqueCoreWords.length * 0.7);
          chosen = analyzed.filter((a) => a.matchedCoreCount >= minCount);
        } else {
          chosen = [];
        }
      }
    }
  }

  chosen.sort((a, b) => {
    // 1. Main company (10-digit MST) before branches (-001, -002)
    if (a.isBranch !== b.isBranch) return a.isBranch ? 1 : -1;

    // 2. Exact full name match first
    if (a.isExactAccentedFullName !== b.isExactAccentedFullName) {
      return a.isExactAccentedFullName ? -1 : 1;
    }
    if (a.isExactFullName !== b.isExactFullName) return a.isExactFullName ? -1 : 1;

    // 3. Exact Vietnamese diacritic phrase match first
    if (a.hasAccentedPhrase !== b.hasAccentedPhrase) return a.hasAccentedPhrase ? -1 : 1;

    // 4. Exact unaccented phrase match first
    const aExact = a.hasRawPhrase || a.hasCorePhrase;
    const bExact = b.hasRawPhrase || b.hasCorePhrase;
    if (aExact !== bExact) return aExact ? -1 : 1;

    // 5. Higher core-word overlap ratio first
    if (Math.abs(a.coreRatio - b.coreRatio) > 0.001) return b.coreRatio - a.coreRatio;

    // 6. Name ending with the exact searched core phrase first
    //    (e.g. "... ĐIỆN ĐẠI LỘC" before "... ĐIỆN ĐẠI LỘC PHÁT")
    if (a.endsWithCore !== b.endsWithCore) return a.endsWithCore ? -1 : 1;

    // 7. Shorter company name first
    return a.item.companyName.length - b.item.companyName.length;
  });

  return chosen.slice(0, 20).map((a) => a.item);
}

export const Route = createFileRoute('/api/search-business')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const rawQuery = (url.searchParams.get('q') ?? '')
          .normalize('NFC')
          .replace(/\s+/g, ' ')
          .trim();

        if (rawQuery.length < 2) {
          return Response.json(
            {
              ok: false,
              error: 'Vui lòng nhập ít nhất 2 ký tự để tìm theo tên doanh nghiệp.',
              items: [],
            },
            { status: 400 }
          );
        }
        if (rawQuery.length > 200) {
          return Response.json(
            {
              ok: false,
              error: 'Từ khóa tìm kiếm quá dài (tối đa 200 ký tự).',
              items: [],
            },
            { status: 400 }
          );
        }

        const cacheKey = rawQuery.toLocaleLowerCase('vi');
        const cached = getCachedSearch(cacheKey);
        if (cached) {
          return Response.json({
            ok: true,
            source: cached.source,
            items: cached.items,
          });
        }

        const coreQuery = stripLegalPrefix(rawQuery);
        const candidates = buildSearchCandidates(rawQuery, coreQuery);

        const pool = new Map<string, SearchBusinessItem>();
        let anySourceOk = false;
        let usedTracuu = false;
        let usedDkkd = false;
        let tracuuRateLimited = false;

        // First wave: 1 quoted exact-phrase request to TracuuMST + 1 request to DKKD in parallel
        // (avoids triggering TracuuMST's 429 burst rate limit).
        await Promise.all([
          queryTracuuMst(`"${rawQuery}"`).then((res) => {
            if (res.rateLimited) tracuuRateLimited = true;
            if (res.ok) anySourceOk = true;
            if (res.items.length > 0) {
              usedTracuu = true;
              mergeItems(pool, res.items);
            }
          }),
          queryDkkd(coreQuery).then((res) => {
            if (res.ok) anySourceOk = true;
            if (res.items.length > 0) {
              usedDkkd = true;
              mergeItems(pool, res.items);
            }
          }),
        ]);

        let ranked = scoreAndFilterItems(Array.from(pool.values()), rawQuery, coreQuery);

        const rawAccNorm = toAccentedNorm(rawQuery);
        const coreAccNorm = toAccentedNorm(coreQuery);
        const coreWordCount = coreQuery.split(/\s+/).filter(Boolean).length;
        const hasStrongStopMatch = (list: SearchBusinessItem[]) =>
          list.some((it) => {
            const acc = toAccentedNorm(it.companyName);
            return (
              acc === rawAccNorm ||
              acc === coreAccNorm ||
              (coreWordCount <= 4 && ` ${acc} `.includes(` ${coreAccNorm} `))
            );
          });

        // Second wave (sequential, gentle on rate limits): if wave 1 didn't produce a strong match,
        // try the most useful unquoted candidate(s) (e.g. trailing 6 words for long names like Minh Tường).
        const fallbackCandidates = candidates.filter((c) => {
          const wc = c.split(/\s+/).filter(Boolean).length;
          // Prefer unquoted trailing 6 words, coreQuery, or trailing 4 words.
          return wc >= 2 && c !== rawQuery;
        });
        if (coreQuery !== rawQuery) {
          fallbackCandidates.unshift(coreQuery);
        }
        const uniqueFallbacks = Array.from(new Set(fallbackCandidates));

        // Put the trailing 6-word query right at the front when the core name is very long (>5 words),
        // because TracuuMST handles ~5-6 words best without quoting.
        if (coreWordCount > 5) {
          const trailing6 = coreQuery.split(/\s+/).slice(-6).join(' ');
          const idx = uniqueFallbacks.indexOf(trailing6);
          if (idx > 0) {
            uniqueFallbacks.splice(idx, 1);
            uniqueFallbacks.unshift(trailing6);
          }
        }

        let tracuuCalls = 1;
        for (const cand of uniqueFallbacks.slice(0, 3)) {
          if (hasStrongStopMatch(ranked)) break;

          const promises: Array<Promise<void>> = [
            queryDkkd(cand).then((res) => {
              if (res.ok) anySourceOk = true;
              if (res.items.length > 0) {
                usedDkkd = true;
                mergeItems(pool, res.items);
              }
            }),
          ];

          if (!tracuuRateLimited && tracuuCalls < 3) {
            tracuuCalls++;
            promises.push(
              queryTracuuMst(cand).then((res) => {
                if (res.rateLimited) tracuuRateLimited = true;
                if (res.ok) anySourceOk = true;
                if (res.items.length > 0) {
                  usedTracuu = true;
                  mergeItems(pool, res.items);
                }
              })
            );
          }

          await Promise.all(promises);
          ranked = scoreAndFilterItems(Array.from(pool.values()), rawQuery, coreQuery);
        }

        if (ranked.length === 0 && !anySourceOk) {
          return Response.json(
            {
              ok: false,
              error:
                'Nguồn tra cứu doanh nghiệp tạm thời không phản hồi. Bạn hãy bấm Tra cứu lại sau vài giây.',
              items: [],
            },
            { status: 502 }
          );
        }

        const source =
          usedDkkd && usedTracuu
            ? 'Cổng thông tin quốc gia về ĐKDN & TracuuMST'
            : usedDkkd
              ? 'Cổng thông tin quốc gia về ĐKDN'
              : 'TracuuMST';

        if (ranked.length > 0) {
          setCachedSearch(cacheKey, ranked, source);
        }

        return Response.json({
          ok: true,
          source,
          items: ranked,
        });
      },
    },
  },
});
