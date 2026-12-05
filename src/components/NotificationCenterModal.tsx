import React, { useState } from 'react';
import { NotificationItem, NotificationSeverity, NotificationStatus } from '../types';
import {
  Bell,
  AlertTriangle,
  AlertCircle,
  Info,
  CheckCircle2,
  X,
  Search,
  ExternalLink,
  CheckCheck,
  Filter,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  onMarkAsRead: (notificationId: string) => void;
  onMarkAllAsRead: () => void;
  onSelectCylinder?: (cylinderId: string) => void;
}

export const NotificationCenterModal: React.FC<Props> = ({
  isOpen,
  onClose,
  notifications,
  onMarkAsRead,
  onMarkAllAsRead,
  onSelectCylinder,
}) => {
  const [severityFilter, setSeverityFilter] = useState<'ALL' | NotificationSeverity>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNREAD' | 'READ'>('UNREAD');
  const [searchTerm, setSearchTerm] = useState('');

  if (!isOpen) return null;

  const filteredNotifications = notifications.filter((item) => {
    if (severityFilter !== 'ALL' && item.severity !== severityFilter) return false;
    if (statusFilter === 'UNREAD' && item.status !== 'UNREAD') return false;
    if (statusFilter === 'READ' && item.status !== 'READ') return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      const matchMsg = item.message.toLowerCase().includes(q);
      const matchCyl = item.cylinderNumber?.toLowerCase().includes(q) || false;
      const matchType = item.type.toLowerCase().includes(q);
      return matchMsg || matchCyl || matchType;
    }
    return true;
  });

  const unreadCount = notifications.filter((n) => n.status === 'UNREAD').length;
  const criticalCount = notifications.filter((n) => n.severity === 'CRITICAL' && n.status === 'UNREAD').length;
  const warningCount = notifications.filter((n) => n.severity === 'WARNING' && n.status === 'UNREAD').length;
  const infoCount = notifications.filter((n) => n.severity === 'INFO' && n.status === 'UNREAD').length;

  const getSeverityBadge = (severity: NotificationSeverity) => {
    switch (severity) {
      case 'CRITICAL':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-800 border border-red-200">
            <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse"></span>
            Critical
          </span>
        );
      case 'WARNING':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
            <span className="w-2 h-2 rounded-full bg-amber-500"></span>
            Warning
          </span>
        );
      case 'INFO':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-200">
            <span className="w-2 h-2 rounded-full bg-blue-500"></span>
            Information
          </span>
        );
    }
  };

  const getSeverityIcon = (severity: NotificationSeverity) => {
    switch (severity) {
      case 'CRITICAL':
        return <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />;
      case 'WARNING':
        return <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />;
      case 'INFO':
        return <Info className="w-5 h-5 text-blue-600 shrink-0" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto animate-fade-in">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between bg-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center text-[#2563EB]">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-[#0F172A]">
                  Notification Center
                </h2>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-600 text-white animate-pulse">
                    {unreadCount} Unread
                  </span>
                )}
              </div>
              <p className="text-xs text-[#64748B]">
                Pusat peringatan real-time aging tabung, status transfer, kerusakan, & anomali data
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                onClick={onMarkAllAsRead}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-semibold rounded-lg transition"
                title="Tandai semua notifikasi sebagai telah dibaca"
              >
                <CheckCheck className="w-4 h-4 text-[#2563EB]" />
                <span>Mark All Read</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Severity Summary Bar */}
        <div className="grid grid-cols-3 gap-2 px-6 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs">
          <div className="flex items-center justify-between p-2 rounded-xl bg-white border border-red-200 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-red-600"></span>
              <span className="font-semibold text-red-900">Critical</span>
            </div>
            <span className="font-bold text-red-700">{criticalCount}</span>
          </div>
          <div className="flex items-center justify-between p-2 rounded-xl bg-white border border-amber-200 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-amber-500"></span>
              <span className="font-semibold text-amber-900">Warning</span>
            </div>
            <span className="font-bold text-amber-700">{warningCount}</span>
          </div>
          <div className="flex items-center justify-between p-2 rounded-xl bg-white border border-blue-200 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-blue-500"></span>
              <span className="font-semibold text-blue-900">Information</span>
            </div>
            <span className="font-bold text-blue-700">{infoCount}</span>
          </div>
        </div>

        {/* Filters and Search */}
        <div className="px-6 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 bg-white">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[#64748B] flex items-center gap-1">
              <Filter className="w-3.5 h-3.5" /> Severity:
            </span>
            {(['ALL', 'CRITICAL', 'WARNING', 'INFO'] as const).map((sev) => (
              <button
                key={sev}
                onClick={() => setSeverityFilter(sev)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  severityFilter === sev
                    ? 'bg-[#2563EB] text-white shadow-2xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-[#475569]'
                }`}
              >
                {sev === 'ALL' ? 'Semua Severity' : sev}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex bg-[#F1F5F9] p-0.5 rounded-lg text-xs border border-[#E2E8F0]">
              {(['ALL', 'UNREAD', 'READ'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition ${
                    statusFilter === st
                      ? 'bg-white text-[#0F172A] shadow-2xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#64748B] absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Cari notifikasi / tabung..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] w-48 sm:w-60"
              />
            </div>
          </div>
        </div>

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3 bg-[#F8FAFC]">
          {filteredNotifications.length === 0 ? (
            <div className="text-center py-16 text-[#64748B]">
              <Bell className="w-12 h-12 mx-auto mb-3 opacity-30 text-[#94A3B8]" />
              <p className="text-sm font-medium text-[#0F172A]">Tidak ada notifikasi yang sesuai filter.</p>
              <p className="text-xs text-[#64748B] mt-1">Sistem dalam kondisi normal / semua peringatan telah dibaca.</p>
            </div>
          ) : (
            filteredNotifications.map((item) => (
              <div
                key={item.notificationId}
                className={`p-4 rounded-xl border transition flex items-start gap-3.5 shadow-2xs ${
                  item.status === 'UNREAD'
                    ? 'bg-white border-blue-300'
                    : 'bg-white/80 border-[#E2E8F0] opacity-80'
                }`}
              >
                {getSeverityIcon(item.severity)}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {getSeverityBadge(item.severity)}
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-[#475569] border border-slate-200">
                        {item.type}
                      </span>
                      {item.cylinderNumber && (
                        <span className="text-xs font-bold text-[#2563EB] font-mono">
                          #{item.cylinderNumber}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-[#64748B]">
                      {new Date(item.createdAt).toLocaleString('id-ID', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#0F172A] leading-relaxed mb-2 font-medium">
                    {item.message}
                  </p>
                  <div className="flex items-center justify-between pt-2 border-t border-[#E2E8F0] text-xs">
                    <span className="text-[11px] text-[#64748B]">
                      Recipient: <strong className="text-[#0F172A]">{item.recipient || 'ALL'}</strong>
                    </span>
                    <div className="flex items-center gap-2">
                      {item.cylinderId && onSelectCylinder && (
                        <button
                          onClick={() => {
                            onMarkAsRead(item.notificationId);
                            onSelectCylinder(item.cylinderId!);
                            onClose();
                          }}
                          className="flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-[#2563EB] rounded-lg font-semibold transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Buka Tabung</span>
                        </button>
                      )}
                      {item.status === 'UNREAD' ? (
                        <button
                          onClick={() => onMarkAsRead(item.notificationId)}
                          className="flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-[#0F172A] rounded-lg font-semibold transition"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#2563EB]" />
                          <span>Tandai Dibaca</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-emerald-700 font-medium flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Dibaca
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-white border-t border-[#E2E8F0] flex items-center justify-between text-xs text-[#64748B]">
          <span>Total Notifikasi Aktif: <strong className="text-[#0F172A]">{notifications.length}</strong></span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-[#0F172A] rounded-lg font-semibold transition"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
