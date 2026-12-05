import React from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

export default function ConfirmDeleteModal({
  isOpen,
  onClose,
  onConfirm,
  title = 'Confirm Permanent Delete',
  eyebrow = 'Permanent Action',
  tone = 'danger', // 'danger' | 'warning'
  message = 'All data will be permanently deleted from this site and the database.',
  confirmLabel = 'Yes, Delete Permanently'
}) {
  if (!isOpen) return null;
  const isWarning = tone === 'warning';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div
        className={`bg-[#0b1418] border rounded-3xl w-full max-w-md overflow-hidden shadow-2xl p-6 space-y-4 ${
          isWarning ? 'border-amber-500/40' : 'border-rose-500/40'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                isWarning ? 'bg-amber-500/15 text-amber-400' : 'bg-rose-500/15 text-rose-400'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <p
                className={`text-[10px] font-bold uppercase tracking-[0.18em] ${
                  isWarning ? 'text-amber-400' : 'text-rose-400'
                }`}
              >
                {eyebrow}
              </p>
              <h3 className="text-base font-extrabold text-white">{title}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800/60"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed bg-[#060b0e] border border-slate-800 rounded-2xl p-4">
          {message}
        </p>

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-xl text-xs transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`flex-1 py-2.5 font-extrabold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 ${
              isWarning
                ? 'bg-amber-400 hover:bg-amber-300 text-[#060b0e]'
                : 'bg-rose-500 hover:bg-rose-400 text-white'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" /> {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
