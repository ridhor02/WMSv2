import React, { useEffect, useState } from 'react';
import { AuditLog, UserRole } from '../types';
import { getAuditLogsList } from '../services/cylinderDbService';
import { exportUnifiedExcel } from '../services/excelExportService';
import { useAuth } from '../context/AuthContext';
import {
  Shield,
  Search,
  Calendar,
  User,
  FileText,
  Download,
  Filter,
  ArrowLeft,
  Lock,
  CheckCircle2,
  AlertCircle,
  Eye,
  RefreshCw,
  Layers,
} from 'lucide-react';
import { UnauthorizedPage } from './UnauthorizedPage';

interface Props {
  onBackToDashboard: () => void;
}

export const AuditTrailPage: React.FC<Props> = ({ onBackToDashboard }) => {
  const { currentRole, userProfile } = useAuth();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedAction, setSelectedAction] = useState<string>('ALL');
  const [selectedModule, setSelectedModule] = useState<string>('ALL');
  const [selectedLogDetail, setSelectedLogDetail] = useState<AuditLog | null>(null);

  // RBAC Enforcement: Only ADMIN and SUPERVISOR can access Audit Trail
  const isAuthorized = currentRole === 'ADMIN' || currentRole === 'SUPERVISOR';

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const records = await getAuditLogsList(500);
      setLogs(records);
    } catch (err) {
      console.error('Failed to load audit logs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isAuthorized) return;
    fetchLogs();
  }, [isAuthorized]);

  if (!isAuthorized) {
    return (
      <UnauthorizedPage
        onBackToDashboard={onBackToDashboard}
        requiredRole="ADMIN atau SUPERVISOR"
        attemptedAction="Akses Modul Forensik Audit Trail"
      />
    );
  }

  const actionsList = [
    'ALL',
    'LOGIN',
    'LOGOUT',
    'CREATE CYLINDER',
    'EDIT CYLINDER',
    'RECEIVE',
    'ISSUE',
    'RETURN',
    'TRANSFER',
    'RECEIVE TRANSFER',
    'ADJUSTMENT',
    'UPLOAD PHOTO',
    'APPROVAL',
    'EXPORT REPORT',
  ];

  const modulesList = ['ALL', 'AUTH', 'CYLINDER_MASTER', 'TRANSACTIONS', 'PHOTOS', 'REPORTS'];

  const filteredLogs = logs.filter((log) => {
    if (selectedAction !== 'ALL' && log.action !== selectedAction) return false;
    if (selectedModule !== 'ALL' && log.module !== selectedModule) return false;

    if (!search.trim()) return true;
    const s = search.toLowerCase();
    const matchAction = log.action?.toLowerCase().includes(s);
    const matchRecord = log.recordId?.toLowerCase().includes(s) || log.entityId?.toLowerCase().includes(s);
    const matchUser = (log.userName || log.performedBy || '').toLowerCase().includes(s);
    const matchUserId = (log.userId || log.performedByUid || '').toLowerCase().includes(s);
    const matchDetails = JSON.stringify(log.details || {}).toLowerCase().includes(s);
    const matchOld = JSON.stringify(log.oldValue || {}).toLowerCase().includes(s);
    const matchNew = JSON.stringify(log.newValue || {}).toLowerCase().includes(s);
    return matchAction || matchRecord || matchUser || matchUserId || matchDetails || matchOld || matchNew;
  });

  const handleExportExcel = () => {
    if (filteredLogs.length === 0) return;
    const timestamp = new Date().toISOString().slice(0, 10);
    const headers = ['No', 'Log ID', 'Timestamp', 'Action', 'Module', 'Record ID', 'User ID', 'User Name', 'Role', 'Device'];
    const data = filteredLogs.map((l, idx) => [
      idx + 1,
      l.logId || l.id || '',
      l.timestamp,
      l.action,
      l.module || 'GENERAL',
      l.recordId || l.entityId || '',
      l.userId || l.performedByUid || '',
      l.userName || l.performedBy || '',
      l.role || 'UNKNOWN',
      l.deviceInfo || 'Web Browser',
    ]);

    const summaryRows = [
      ['Total Log Audit', filteredLogs.length],
      ['Keamanan', 'Immutable Audit Trail Engine'],
    ];

    exportUnifiedExcel({
      title: 'LAPORAN AUDIT TRAIL SISTEM & KEAMANAN',
      subtitle: `Tanggal Ekspor: ${new Date().toLocaleString('id-ID')}`,
      filename: `Audit_Trail_Report_${timestamp}.xlsx`,
      sheetName: 'Audit Trail',
      headers,
      data,
      summaryRows,
    });
  };

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* Top Banner Header */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] border border-[#CBD5E1] transition"
            title="Kembali ke Dashboard"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700">
            <Shield className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-[#0F172A] tracking-wide">
                Audit Trail & Security Forensics
              </h1>
              <span className="text-[10px] px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-mono font-bold">
                STRICTLY IMMUTABLE
              </span>
            </div>
            <p className="text-xs text-[#64748B] mt-0.5">
              Pencatatan aktivitas penuh sistem: Login, Transaksi Operasional, Master Data, Foto, Approval, & Export Laporan
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchLogs}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-semibold border border-[#CBD5E1] transition"
            title="Muat ulang data audit"
          >
            <RefreshCw className={`w-4 h-4 text-[#2563EB] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredLogs.length === 0}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-2xs transition"
          >
            <Download className="w-4 h-4" />
            <span>Export Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Security Guarantee Notice */}
      <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 flex items-start gap-3 text-xs text-amber-950 shadow-2xs">
        <Lock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1 leading-relaxed">
          <span className="font-bold text-amber-900 block uppercase tracking-wider text-[11px]">
            Keamanan Tingkat Tinggi (Immutable Audit Trail)
          </span>
          <p className="text-amber-800">
            Log audit dilindungi oleh aturan keamanan Firestore yang melarang penghapusan atau modifikasi data audit oleh peran apa pun (termasuk Storeman dan Administrator). Setiap rekaman mencatat identitas pengguna, peran, modul, waktu presisi, serta perbandingan perubahan nilai lama dan baru.
          </p>
        </div>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-col md:flex-row items-center justify-between gap-3 shadow-xs">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari berdasarkan No Record/Entity, Aksi, Nama Petugas, atau User ID..."
            className="w-full pl-10 pr-4 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs sm:text-sm text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] transition"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          {/* Action Filter */}
          <div className="flex items-center gap-1 bg-[#F8FAFC] border border-[#CBD5E1] px-3 py-1.5 rounded-xl text-xs">
            <Filter className="w-3.5 h-3.5 text-[#2563EB]" />
            <span className="text-[#64748B]">Aksi:</span>
            <select
              value={selectedAction}
              onChange={(e) => setSelectedAction(e.target.value)}
              className="bg-transparent text-[#0F172A] font-semibold focus:outline-none cursor-pointer"
            >
              {actionsList.map((act) => (
                <option key={act} value={act} className="bg-white text-[#0F172A]">
                  {act}
                </option>
              ))}
            </select>
          </div>

          {/* Module Filter */}
          <div className="flex items-center gap-1 bg-[#F8FAFC] border border-[#CBD5E1] px-3 py-1.5 rounded-xl text-xs">
            <Layers className="w-3.5 h-3.5 text-purple-600" />
            <span className="text-[#64748B]">Modul:</span>
            <select
              value={selectedModule}
              onChange={(e) => setSelectedModule(e.target.value)}
              className="bg-transparent text-[#0F172A] font-semibold focus:outline-none cursor-pointer"
            >
              {modulesList.map((mod) => (
                <option key={mod} value={mod} className="bg-white text-[#0F172A]">
                  {mod}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Audit Logs Table / Feed */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-[#E2E8F0] bg-[#F1F5F9] flex items-center justify-between text-xs text-[#64748B]">
          <span className="font-bold text-[#0F172A]">
            Menampilkan <strong className="text-[#2563EB]">{filteredLogs.length}</strong> dari {logs.length} Total Rekaman Audit
          </span>
          <span className="font-mono">Role Anda: <strong className="text-emerald-700">{currentRole}</strong></span>
        </div>

        {loading ? (
          <div className="py-20 text-center space-y-3">
            <div className="w-8 h-8 border-3 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto" />
            <span className="text-xs text-[#64748B]">Memuat basis data audit forensik...</span>
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="py-20 text-center space-y-3">
            <FileText className="w-12 h-12 text-[#94A3B8] mx-auto" />
            <h3 className="text-sm font-bold text-[#0F172A]">Tidak ada catatan audit ditemukan</h3>
            <p className="text-xs text-[#64748B] max-w-sm mx-auto">
              Sesuaikan kata kunci pencarian atau filter aksi dan modul di atas.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F1F5F9] text-[#0F172A] border-b border-[#E2E8F0] font-bold uppercase tracking-wider text-[10px]">
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Aksi (Action)</th>
                  <th className="px-4 py-3">Modul</th>
                  <th className="px-4 py-3">Record / Entity ID</th>
                  <th className="px-4 py-3">Petugas (User)</th>
                  <th className="px-4 py-3">Peran (Role)</th>
                  <th className="px-4 py-3 text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredLogs.map((log) => {
                  const logId = log.logId || log.id || Math.random().toString();
                  const actionName = log.action || 'UNKNOWN';
                  const userName = log.userName || log.performedBy || 'System';
                  const userRole = log.role || 'ADMIN';
                  const recordId = log.recordId || log.entityId || '-';
                  const moduleName = log.module || 'GENERAL';

                  return (
                    <tr
                      key={logId}
                      className="hover:bg-slate-50 transition group"
                    >
                      {/* Timestamp */}
                      <td className="px-4 py-3 font-mono text-[#64748B] whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#94A3B8]" />
                          <span>
                            {new Date(log.timestamp).toLocaleString('id-ID', {
                              dateStyle: 'medium',
                              timeStyle: 'medium',
                            })}
                          </span>
                        </div>
                      </td>

                      {/* Action */}
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-md font-mono font-bold text-[10px] bg-blue-50 text-blue-800 border border-blue-200 inline-block">
                          {actionName}
                        </span>
                      </td>

                      {/* Module */}
                      <td className="px-4 py-3">
                        <span className="text-[11px] font-semibold text-purple-700">
                          {moduleName}
                        </span>
                      </td>

                      {/* Record ID */}
                      <td className="px-4 py-3 font-mono text-[#0F172A] font-semibold">
                        {recordId}
                      </td>

                      {/* User */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 text-[#0F172A] font-medium">
                          <User className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                          <span className="truncate max-w-[160px]" title={userName}>
                            {userName}
                          </span>
                        </div>
                      </td>

                      {/* Role */}
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            userRole === 'ADMIN'
                              ? 'bg-rose-50 text-rose-800 border border-rose-200'
                              : userRole === 'SUPERVISOR'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-blue-50 text-blue-800 border border-blue-200'
                          }`}
                        >
                          {userRole}
                        </span>
                      </td>

                      {/* Details Button */}
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedLogDetail(log)}
                          className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#2563EB] text-xs font-semibold border border-blue-200 transition inline-flex items-center gap-1 shadow-2xs"
                          title="Lihat Perbandingan Old / New Value"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Inspeksi</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Log Detail Inspection Modal */}
      {selectedLogDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-fade-in">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col text-[#0F172A] max-h-[90vh]">
            {/* Modal Header */}
            <div className="p-4 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-50 border border-blue-200 text-[#2563EB]">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-[#0F172A] flex items-center gap-2">
                    <span>Inspeksi Rekaman Audit</span>
                    <span className="font-mono text-xs text-blue-800 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 font-bold">
                      {selectedLogDetail.action}
                    </span>
                  </h3>
                  <p className="text-[11px] text-[#64748B] font-mono">
                    ID: {selectedLogDetail.logId || selectedLogDetail.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLogDetail(null)}
                className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 transition"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-2 gap-3 bg-[#F8FAFC] p-3.5 rounded-xl border border-[#E2E8F0]">
                <div>
                  <span className="text-[#64748B] block text-[10px] uppercase font-semibold">Petugas:</span>
                  <span className="font-bold text-[#0F172A]">{selectedLogDetail.userName || selectedLogDetail.performedBy}</span>
                </div>
                <div>
                  <span className="text-[#64748B] block text-[10px] uppercase font-semibold">User ID / Uid:</span>
                  <span className="font-mono text-[#2563EB] font-bold">{selectedLogDetail.userId || selectedLogDetail.performedByUid}</span>
                </div>
                <div>
                  <span className="text-[#64748B] block text-[10px] uppercase font-semibold">Peran (Role):</span>
                  <span className="font-bold text-purple-700">{selectedLogDetail.role || 'ADMIN'}</span>
                </div>
                <div>
                  <span className="text-[#64748B] block text-[10px] uppercase font-semibold">Waktu Presisi:</span>
                  <span className="font-mono text-[#0F172A]">
                    {new Date(selectedLogDetail.timestamp).toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'long' })}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block text-[10px] uppercase font-semibold">Modul:</span>
                  <span className="font-bold text-emerald-700">{selectedLogDetail.module || 'GENERAL'}</span>
                </div>
                <div>
                  <span className="text-[#64748B] block text-[10px] uppercase font-semibold">Record ID / Entity:</span>
                  <span className="font-mono text-amber-800 font-bold">{selectedLogDetail.recordId || selectedLogDetail.entityId}</span>
                </div>
              </div>

              {/* Device / IP info */}
              {selectedLogDetail.deviceInfo && (
                <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0] space-y-1">
                  <span className="text-[10px] text-[#64748B] uppercase font-semibold">Informasi Perangkat / User Agent:</span>
                  <p className="font-mono text-[11px] text-[#334155] break-all">{selectedLogDetail.deviceInfo}</p>
                </div>
              )}

              {/* Old Value vs New Value Comparison */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider block">
                    Nilai Lama (Old Value)
                  </span>
                  <pre className="p-3 bg-rose-50/50 rounded-xl border border-rose-200 text-[11px] text-rose-900 font-mono overflow-x-auto min-h-[120px]">
                    {selectedLogDetail.oldValue
                      ? typeof selectedLogDetail.oldValue === 'string'
                        ? selectedLogDetail.oldValue
                        : JSON.stringify(selectedLogDetail.oldValue, null, 2)
                      : '(Tidak ada perubahan data lama / Data Baru)'}
                  </pre>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">
                    Nilai Baru (New Value / Details)
                  </span>
                  <pre className="p-3 bg-emerald-50/50 rounded-xl border border-emerald-200 text-[11px] text-emerald-900 font-mono overflow-x-auto min-h-[120px]">
                    {selectedLogDetail.newValue
                      ? typeof selectedLogDetail.newValue === 'string'
                        ? selectedLogDetail.newValue
                        : JSON.stringify(selectedLogDetail.newValue, null, 2)
                      : selectedLogDetail.details
                      ? JSON.stringify(selectedLogDetail.details, null, 2)
                      : '(Tidak ada detail tambahan)'}
                  </pre>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between">
              <span className="text-[11px] text-[#64748B] font-mono">
                Log Rekaman Aman (Immutable)
              </span>
              <button
                type="button"
                onClick={() => setSelectedLogDetail(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-semibold transition"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
