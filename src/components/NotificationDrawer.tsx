import React from 'react';
import { Bell, CheckCheck, ExternalLink, FileText, X } from 'lucide-react';
import { JobNotification } from '../types';

interface NotificationDrawerProps {
  open: boolean;
  notifications: JobNotification[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onMarkRead: (id: string) => void;
  onQuickApply: (jobId: string) => void;
  onTailorJob: (jobId: string) => void;
  appliedJobIds: Set<string>;
}

export function NotificationDrawer({
  open,
  notifications,
  onClose,
  onMarkAllRead,
  onMarkRead,
  onQuickApply,
  onTailorJob,
  appliedJobIds,
}: NotificationDrawerProps) {
  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Real-time job match alerts"
    >
      <div className="fixed inset-0 bg-slate-900/35" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-md bg-white h-full border-l border-slate-200 flex flex-col">
        <div className="flex items-center justify-between px-6 h-16 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-slate-700" />
            <h2 className="text-base font-semibold text-slate-900">Real-Time Match Alerts</h2>
            {unreadCount > 0 && (
              <span className="text-xs font-mono tabular-nums text-blue-700 font-semibold">
                {unreadCount} new
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-md hover:bg-slate-100 whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close alerts panel"
              className="p-2 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {notifications.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-900">No matching alerts yet</p>
              <p className="text-sm text-slate-500 mt-1">
                Run a portal scan or adjust your alert thresholds in Profile &amp; Alerts.
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const alreadyApplied = appliedJobIds.has(item.jobId);
              return (
                <div
                  key={item.id}
                  className={`p-5 transition-colors ${item.read ? 'bg-white' : 'bg-blue-50/40'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
                        <span className="font-medium text-slate-700">{item.company}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.portalName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-blue-700 font-semibold">
                          {item.matchScore}% match
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 mt-1 leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 mt-1">{item.reason}</p>
                      <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                        {item.location} · {new Date(item.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
                      </p>
                    </div>
                    {!item.read && (
                      <button
                        type="button"
                        onClick={() => onMarkRead(item.id)}
                        className="text-xs text-blue-700 hover:underline shrink-0 whitespace-nowrap"
                      >
                        Mark read
                      </button>
                    )}
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onQuickApply(item.jobId);
                        onMarkRead(item.id);
                        onClose();
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        alreadyApplied
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-blue-700 text-white hover:bg-blue-800'
                      }`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {alreadyApplied ? 'Confirmed Applied' : 'Detail Apply'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onTailorJob(item.jobId);
                        onMarkRead(item.id);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      AI Tailor CV
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
