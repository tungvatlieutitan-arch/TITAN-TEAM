import { X } from 'lucide-react';
import { normalizeSearchText, type BusinessSearchMatch } from '../../services/taxLookup';
import type { SavedCustomer } from '../../types/business';
import { isSameTaxCode } from '../../utils/vietnameseMoney';

interface NameMatchesListProps {
  matches: BusinessSearchMatch[];
  lastSearchedName: string;
  customers: SavedCustomer[];
  isLookingUp: boolean;
  onSelect: (item: BusinessSearchMatch) => void;
  onClose: () => void;
}

function renderHighlightedName(companyName: string, query: string) {
  const target = normalizeSearchText(query);
  if (!target) return companyName;

  const chars = Array.from(companyName.normalize('NFC'));
  const normChars: string[] = [];
  const origIdx: number[] = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i] ?? '';
    const stripped = normalizeSearchText(ch);
    if (stripped) {
      normChars.push(stripped);
      origIdx.push(i);
    } else if (/\s/.test(ch)) {
      const last = normChars[normChars.length - 1];
      if (last !== ' ') {
        normChars.push(' ');
        origIdx.push(i);
      }
    }
  }
  const normStr = normChars.join('');
  const pos = normStr.indexOf(target);
  if (pos === -1) return companyName;

  const startOrig = origIdx[pos] ?? 0;
  const lastMatchIdx = pos + target.length - 1;
  const endOrig = (origIdx[lastMatchIdx] ?? startOrig) + 1;
  return (
    <>
      {chars.slice(0, startOrig).join('')}
      <mark className="rounded bg-[#E2F4F1] px-0.5 text-[#0A6E62]">
        {chars.slice(startOrig, endOrig).join('')}
      </mark>
      {chars.slice(endOrig).join('')}
    </>
  );
}

export function NameMatchesList({
  matches,
  lastSearchedName,
  customers,
  isLookingUp,
  onSelect,
  onClose,
}: NameMatchesListProps) {
  if (matches.length === 0) return null;

  return (
    <section
      className="border-b border-[#DCE6EA] py-6"
      aria-labelledby="name-matches-heading"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold tracking-wide text-[#0F8C7D]">
            Tìm theo tên doanh nghiệp
          </p>
          <h2 id="name-matches-heading" className="mt-0.5 text-lg font-semibold text-[#16232E]">
            Kết quả cho “{lastSearchedName}” ({matches.length})
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCE6EA] bg-white px-2.5 text-xs font-medium text-[#556877] hover:bg-[#EFF5F7] hover:text-[#16232E]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Đóng</span>
        </button>
      </div>
      <div className="divide-y divide-[#EFF5F7] overflow-hidden rounded-xl border border-[#DCE6EA] bg-white">
        {matches.map((item) => {
          const savedMatch =
            item.fromSaved || customers.some((c) => isSameTaxCode(c.taxCode, item.taxCode));
          return (
            <div
              key={`${item.taxCode}-${item.id}`}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[#F6FAFB]"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[#16232E]">
                    {renderHighlightedName(item.companyName, lastSearchedName)}
                  </span>
                  {savedMatch && (
                    <span className="rounded bg-[#FEF7E6] px-1.5 py-0.5 text-[11px] font-medium text-[#8C5300]">
                      Đã có trong danh sách{item.rowNumber ? ` · #${item.rowNumber}` : ''}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#556877]">
                  <span className="font-mono font-semibold text-[#0F8C7D] tabular-nums">
                    MST: {item.taxCode}
                  </span>
                  {item.address && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{item.address}</span>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={isLookingUp}
                onClick={() => onSelect(item)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F8C7D] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <span>Chọn</span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
