import { Clock, Loader2, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { QueuedBbgn } from '../../types/business';
import { ConfirmModal } from '../ConfirmModal';
import type { QueuedQuoteSaveStatus, SaveQueuedQuoteResult } from '../quotation/QuotationQueueBar';

interface BbgnQueueBarProps {
  bbgnQueue: QueuedBbgn[];
  onResume: (queueId: string) => void;
  onDelete: (queueId: string) => void;
  onCheckSaveStatus: (entry: QueuedBbgn) => Promise<QueuedQuoteSaveStatus>;
  onSaveQueuedBbgn: (entry: QueuedBbgn) => Promise<SaveQueuedQuoteResult>;
}

export function BbgnQueueBar({
  bbgnQueue,
  onResume,
  onDelete,
  onCheckSaveStatus,
  onSaveQueuedBbgn,
}: BbgnQueueBarProps) {
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [warnTarget, setWarnTarget] = useState<{
    entry: QueuedBbgn;
    status: 'unsaved' | 'modified';
  } | null>(null);
  const [isSavingQueued, setIsSavingQueued] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (bbgnQueue.length === 0) return null;

  async function handleRequestDelete(entry: QueuedBbgn) {
    setSaveError(null);
    setCheckingId(entry.id);
    try {
      const status = await onCheckSaveStatus(entry);
      if (status === 'saved') {
        onDelete(entry.id);
      } else {
        setWarnTarget({ entry, status });
      }
    } finally {
      setCheckingId(null);
    }
  }

  async function handleSaveThenDelete() {
    if (!warnTarget) return;
    setSaveError(null);
    setIsSavingQueued(true);
    try {
      const res = await onSaveQueuedBbgn(warnTarget.entry);
      if (res.ok) {
        const targetId = warnTarget.entry.id;
        setWarnTarget(null);
        onDelete(targetId);
      } else {
        setSaveError(
          res.error || 'Chưa lưu được BBGN. Vui lòng kiểm tra lại thông tin trước khi xóa.'
        );
      }
    } finally {
      setIsSavingQueued(false);
    }
  }

  return (
    <section
      aria-label="Hàng chờ BBGN"
      className="no-print mt-4 rounded-xl border border-[#E6DBBA] bg-[#FBF8EE] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#57431F]">
          <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Hàng chờ BBGN ({bbgnQueue.length})</span>
        </div>
        <span className="text-xs text-[#57431F]/80">
          Chọn &ldquo;Tiếp tục&rdquo; để mở lại làm tiếp (BBGN đang mở nếu có dữ liệu sẽ tự được cất vào hàng chờ).
        </span>
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {bbgnQueue.map((entry) => {
          const itemCount = entry.draft.items.filter(
            (it) =>
              it.name.trim().length > 0 ||
              (it.materialGrade ?? '').trim().length > 0 ||
              (it.materialShape ?? '').trim().length > 0 ||
              Number(it.unitPrice) > 0
          ).length;
          const isChecking = checkingId === entry.id;

          return (
            <div
              key={entry.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-[#E6DBBA] bg-white px-3 py-2.5"
            >
              <div className="min-w-0">
                <div className="truncate font-mono text-xs font-semibold text-[#16232E]">
                  {entry.draft.bbgnNumber || 'Chưa đặt số BBGN'}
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
                  disabled={checkingId !== null}
                  onClick={() => onResume(entry.id)}
                  className="inline-flex h-8 items-center gap-1 rounded-md bg-[#0F8C7D] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#0C7568] disabled:opacity-60"
                >
                  <Play className="h-3 w-3" aria-hidden="true" />
                  <span>Tiếp tục</span>
                </button>
                <button
                  type="button"
                  disabled={checkingId !== null}
                  aria-label={`Xóa BBGN ${entry.draft.bbgnNumber} khỏi hàng chờ`}
                  onClick={() => void handleRequestDelete(entry)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DCE6EA] text-[#556877] transition-colors hover:bg-[#FDF2F0] hover:text-[#C93B2B] disabled:opacity-60"
                >
                  {isChecking ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <ConfirmModal
        open={Boolean(warnTarget)}
        wide
        busy={isSavingQueued}
        title={
          warnTarget?.status === 'modified'
            ? 'BBGN đã chỉnh sửa nhưng chưa lưu'
            : 'BBGN mới chưa được lưu'
        }
        description={
          warnTarget
            ? warnTarget.status === 'modified'
              ? `BBGN "${warnTarget.entry.draft.bbgnNumber || 'Chưa đặt số BBGN'}" (${
                  warnTarget.entry.draft.customerName || 'Chưa nhập tên khách hàng'
                }) đã lưu trước đó nhưng có nội dung mới chỉnh sửa. Bạn có muốn lưu lại trước khi xóa khỏi hàng chờ không?`
              : `BBGN "${warnTarget.entry.draft.bbgnNumber || 'Chưa đặt số BBGN'}" (${
                  warnTarget.entry.draft.customerName || 'Chưa nhập tên khách hàng'
                }) là bản mới chưa từng lưu. Bạn có muốn lưu trước khi xóa khỏi hàng chờ không?`
            : ''
        }
        errorText={saveError}
        confirmLabel="Lưu BBGN rồi xóa khỏi hàng chờ"
        secondaryActionLabel="Xóa không cần lưu"
        onCancel={() => {
          setWarnTarget(null);
          setSaveError(null);
        }}
        onSecondaryAction={() => {
          if (!warnTarget) return;
          const targetId = warnTarget.entry.id;
          setWarnTarget(null);
          setSaveError(null);
          onDelete(targetId);
        }}
        onConfirm={() => void handleSaveThenDelete()}
      />
    </section>
  );
}
