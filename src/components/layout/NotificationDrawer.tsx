import { CheckCheck, X } from 'lucide-react';
import { motion } from 'motion/react';
import type { NotificationItem, SectionId } from '../../types/aether';

interface NotificationDrawerProps {
  open: boolean;
  notifications: NotificationItem[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onNavigate: (section: SectionId) => void;
}

const SEVERITY_LABEL: Record<NotificationItem['severity'], { text: string; color: string }> = {
  info: { text: 'Info', color: 'text-sky-700' },
  success: { text: 'Verified', color: 'text-emerald-700' },
  warning: { text: 'Attention', color: 'text-amber-700' },
  error: { text: 'Error', color: 'text-rose-700' },
};

export function NotificationDrawer({
  open,
  notifications,
  onClose,
  onMarkAllRead,
  onNavigate,
}: NotificationDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end p-3 bg-slate-900/20 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.aside
        initial={{ opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md h-full glass-modal rounded-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        aria-label="Notification Centre"
      >
        <div className="h-14 px-5 border-b border-slate-900/[0.08] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Notification Centre</h2>
          <div className="flex items-center gap-2">
            {notifications.some((n) => !n.read) && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1.5 text-xs text-sky-700 hover:text-sky-900 px-2.5 py-1 rounded-lg hover:bg-slate-900/[0.05]"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-950 rounded-lg hover:bg-slate-900/[0.06]"
              aria-label="Close Notification Centre"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-900/[0.07]">
          {notifications.length === 0 ? (
            <div className="px-6 py-16 text-center space-y-2">
              <div className="text-sm font-semibold text-slate-800">No notifications yet</div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Approval prompts, task verification results, and safety events will appear here.
              </p>
            </div>
          ) : (
            notifications.map((n) => {
              const sev = SEVERITY_LABEL[n.severity];
              return (
                <div
                  key={n.id}
                  className={`px-5 py-4 space-y-1.5 transition-colors ${n.read ? 'opacity-75' : 'bg-white/60'}`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-semibold ${sev.color}`}>{sev.text}</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {new Date(n.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">{n.title}</div>
                  <p className="text-xs text-slate-600 leading-relaxed">{n.message}</p>
                  {n.actionSection && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(n.actionSection!);
                        onClose();
                      }}
                      className="text-xs text-sky-700 hover:text-sky-900 font-medium pt-1"
                    >
                      Open {n.actionSection}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </motion.aside>
    </div>
  );
}
