import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Info, AlertTriangle, X, XCircle } from 'lucide-react';
import { useWorkspaceStore } from '../stores/useWorkspaceStore';

export function ToastContainer() {
  const toasts = useWorkspaceStore((s) => s.toasts);
  const dismissToast = useWorkspaceStore((s) => s.dismissToast);

  return (
    <div
      className="pointer-events-none fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 w-80 max-w-[calc(100vw-2rem)]"
      aria-live="polite"
    >
      <AnimatePresence>
        {toasts.map((toast) => {
          const tone = toast.tone ?? 'neutral';
          const Icon =
            tone === 'success'
              ? CheckCircle2
              : tone === 'warning'
              ? AlertTriangle
              : tone === 'danger'
              ? XCircle
              : Info;
          const iconClass =
            tone === 'success'
              ? 'text-emerald-500'
              : tone === 'warning'
              ? 'text-amber-500'
              : tone === 'danger'
              ? 'text-red-500'
              : 'text-[#6366F1]';

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto flex items-start gap-3 rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#131720] px-3.5 py-3 shadow-lg"
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconClass}`} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-slate-900 dark:text-[#F1F5F9]">
                  {toast.title}
                </p>
                {toast.description && (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="text-slate-400 hover:text-slate-700 dark:hover:text-[#F1F5F9] transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
