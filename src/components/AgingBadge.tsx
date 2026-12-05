import React from 'react';
import { calculateAging } from '../types';
import { Clock, AlertTriangle, ShieldAlert } from 'lucide-react';

interface Props {
  statusChangedAt?: string | undefined;
  startDate?: string | undefined;
  size?: 'sm' | 'md';
  showRemaining?: boolean;
}

export const AgingBadge: React.FC<Props> = ({
  statusChangedAt,
  startDate,
  size = 'md',
  showRemaining = false,
}) => {
  const aging = calculateAging(startDate || statusChangedAt);

  const getIcon = () => {
    if (aging.category === 'OVERDUE') {
      return (
        <ShieldAlert
          className={
            size === 'sm'
              ? 'w-3 h-3 text-red-600 animate-pulse'
              : 'w-3.5 h-3.5 text-red-600 animate-pulse'
          }
        />
      );
    }
    if (aging.category === 'WARNING' || aging.willReach90Soon) {
      return (
        <AlertTriangle
          className={
            size === 'sm'
              ? 'w-3 h-3 text-amber-600'
              : 'w-3.5 h-3.5 text-amber-600'
          }
        />
      );
    }
    return <Clock className={size === 'sm' ? 'w-3 h-3 text-[#64748B]' : 'w-3.5 h-3.5 text-[#64748B]'} />;
  };

  const sizeClasses = size === 'sm' ? 'text-[11px] px-2 py-0.5' : 'text-xs px-2.5 py-1';

  // Light theme badge classes
  const getLightBadgeClass = (cat: string) => {
    switch (cat) {
      case 'OVERDUE':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'WARNING':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'MONITOR':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap">
      <span
        title={`Holding/Aging: ${aging.days} hari. Kategori: ${aging.category}`}
        className={`inline-flex items-center gap-1.5 font-semibold rounded-md border ${getLightBadgeClass(aging.category)} ${sizeClasses} shadow-2xs`}
      >
        {getIcon()}
        <span>{aging.label}</span>
      </span>

      {/* Approaching 90 days badge within 7 days */}
      {(showRemaining || aging.willReach90Soon) && aging.category !== 'OVERDUE' && aging.willReach90Soon && (
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-300 animate-pulse">
          Sisa: {aging.remainingDaysTo90} hari ke 90
        </span>
      )}

      {/* Warning merah jika > 90 hari */}
      {aging.isOverdue && (
        <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-red-100 text-red-800 border border-red-300 uppercase tracking-wider animate-pulse">
          OVERDUE &gt;90 HARI
        </span>
      )}
    </div>
  );
};
