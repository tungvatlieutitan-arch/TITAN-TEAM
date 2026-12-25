import { Clock, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { QueuedQuotation } from '../../types/business';
import { ConfirmModal } from '../ConfirmModal';

interface QuotationQueueBarProps {
  quotationQueue: QueuedQuotation[];
  onResume: (queueId: string) => void;
  onDelete: (queueId: string) => void;
}

export function QuotationQueueBar({
  quotationQueue,
  onResume,
  onDelete,
}: QuotationQueueBarProps) {
  const [deleteTarget, setDeleteTarget] = useState<QueuedQuotation | null>(null);

  if (quotationQueue.length === 0) return null;

  return (
    <section
      aria-label="Hàng chờ báo giá"
      className="no-print mt-4 rounded-xl border border-[#E6DBBA] bg-[#FBF8EE] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#57431F]">
          <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Hàng chờ báo giá ({quotationQueue.length})</span>
        </div>
        <span className="text-xs text-[#57431F]/80">
          Chọn &ldquo;Tiếp tục&rdquo; để mở lại làm tiếp (báo giá đang mở nếu có dữ liệu sẽ tự được cất vào hàng chờ).
        </span>
      </div>
      <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {quotationQueue.map((entry) => {
          const itemCount = entry.draft.items.filter(
            (it) =>
              it.name.trim().length > 0 ||
              (it.materialGrade ?? '').trim().length > 0 ||
              (it.materialShape ?? '').trim().length > 0 ||
              Number(it.unitPrice) > 0
          ).length;
          return (
            <div
              key={entry.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-[#E6DBBA] bg-white px-3 py-2.5"
            >
              <div className="min-w-0">
                <div className="truncate font-mono text-xs font-semibold text-[#16232E]">
                  {entry.draft.quoteNumber || 'Chưa đặt số BG'}
                </div>
                <div className="truncate text-xs text-[#556877]">
                  {entry.draft.customerName || 'Chưa nhập tên khách hàng'}
                </div>
                <div className="mt-0.5 text-[11px] text-[#8496A4]">
                  {itemCount} hạng mục · {entry.queuedAt}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onResume(entry.id)}
                  className="inline-flex h-8 items-center gap-1 rounded-md bg-[#0F8C7D] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568]"
                >
                  <Play className="h-3 w-3" aria-hidden="true" />
                  <span>Tiếp tục</span>
                </button>
                <button
                  type="button"
                  aria-label={`Xóa báo giá ${entry.draft.quoteNumber} khỏi hàng chờ`}
                  onClick={() => setDeleteTarget(entry)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DCE6EA] text-[#556877] transition-colors hover:bg-[#FDF2F0] hover:text-[#C93B2B]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        variant="danger"
        title="Xóa báo giá khỏi hàng chờ"
        description={
          deleteTarget
            ? `Bạn có chắc muốn xóa báo giá "${deleteTarget.draft.quoteNumber || 'Chưa đặt số BG'}" (${
                deleteTarget.draft.customerName || 'Chưa nhập tên khách hàng'
              }) khỏi hàng chờ? Thao tác này không thể hoàn tác.`
            : ''
        }
        confirmLabel="Xóa khỏi hàng chờ"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          onDelete(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </section>
  );
}

