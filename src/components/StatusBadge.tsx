import React from 'react';
import { CylinderStatus } from '../types';
import { CheckCircle2, PlayCircle, ArrowRightLeft, Building2, RotateCcw, AlertTriangle, HelpCircle, Ban, ShieldAlert, Boxes } from 'lucide-react';

interface Props {
  status: CylinderStatus;
  size?: 'sm' | 'md';
  underlyingStatus?: CylinderStatus | null;
  cylinder?: any;
}

export const StatusBadge: React.FC<Props> = ({ status, size = 'md', underlyingStatus, cylinder }) => {
  const effUnderlying = underlyingStatus || cylinder?.underlyingStatus || cylinder?.previousStatus;
  const isTransfer = (status || '').trim().toUpperCase() === 'TRANSFER';

  if (isTransfer) {
    const isEmp = (effUnderlying || '').trim().toUpperCase() === 'EMPTY';
    const label = isEmp ? 'IN TRANSFER (Kosong)' : 'IN TRANSFER (Berisi)';
    const bg = isEmp ? 'bg-orange-50' : 'bg-indigo-50';
    const text = isEmp ? 'text-orange-800' : 'text-indigo-700';
    const border = isEmp ? 'border-orange-300' : 'border-indigo-200';
    const Icon = isEmp ? Boxes : ArrowRightLeft;
    const sizeClasses = size === 'sm' ? 'text-xs px-2 py-0.5' : 'text-xs px-2.5 py-1';

    return (
      <span
        className={`inline-flex items-center gap-1.5 font-semibold rounded-full border ${bg} ${text} ${border} ${sizeClasses} shadow-2xs`}
      >
        <Icon className={size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        {label}
      </span>
    );
  }

  const configs: Record<CylinderStatus, { label: string; bg: string; text: string; border: string; icon: any }> = {
    AVAILABLE: {
      label: 'AVAILABLE (Berisi)',
      bg: 'bg-emerald-50',
      text: 'text-emerald-700',
      border: 'border-emerald-200',
      icon: CheckCircle2,
    },
    EMPTY: {
      label: 'EMPTY (Kosong)',
      bg: 'bg-amber-50',
      text: 'text-amber-800',
      border: 'border-amber-200',
      icon: Boxes,
    },
    IN_USE: {
      label: 'IN USE',
      bg: 'bg-blue-50',
      text: 'text-blue-700',
      border: 'border-blue-200',
      icon: PlayCircle,
    },
    TRANSFER: {
      label: 'IN TRANSFER',
      bg: 'bg-indigo-50',
      text: 'text-indigo-700',
      border: 'border-indigo-200',
      icon: ArrowRightLeft,
    },
    VENDOR: {
      label: 'AT VENDOR',
      bg: 'bg-purple-50',
      text: 'text-purple-700',
      border: 'border-purple-200',
      icon: Building2,
    },
    RETURNED: {
      label: 'RETURNED',
      bg: 'bg-teal-50',
      text: 'text-teal-700',
      border: 'border-teal-200',
      icon: RotateCcw,
    },
    RETURNED_TO_VENDOR: {
      label: 'RETURNED TO VENDOR',
      bg: 'bg-purple-50',
      text: 'text-purple-700',
      border: 'border-purple-200',
      icon: RotateCcw,
    },
    DAMAGED: {
      label: 'DAMAGED',
      bg: 'bg-rose-50',
      text: 'text-rose-700',
      border: 'border-rose-200',
      icon: AlertTriangle,
    },
    INSPECTION: {
      label: 'INSPECTION',
      bg: 'bg-amber-50',
      text: 'text-amber-700',
      border: 'border-amber-200',
      icon: ShieldAlert,
    },
    LOST: {
      label: 'LOST',
      bg: 'bg-slate-100',
      text: 'text-slate-700',
      border: 'border-slate-300',
      icon: HelpCircle,
    },
    RETIRED: {
      label: 'RETIRED',
      bg: 'bg-zinc-100',
      text: 'text-zinc-700',
      border: 'border-zinc-300',
      icon: Ban,
    },
    SCRAP: {
      label: 'SCRAP',
      bg: 'bg-red-50',
      text: 'text-red-800',
      border: 'border-red-300',
      icon: Ban,
    },
    MAINTENANCE: {
      label: 'MAINTENANCE',
      bg: 'bg-cyan-50',
      text: 'text-cyan-800',
      border: 'border-cyan-300',
      icon: ShieldAlert,
    },
  };

  const config = configs[status] || configs.AVAILABLE;
  const Icon = config.icon;
  const sizeClasses = size === 'sm' ? 'text-xs px-2 py-0.5' : 'text-xs px-2.5 py-1';
  const isSafetyHold = status === 'INSPECTION' && Boolean(cylinder?.safetyHold);

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold rounded-full border ${
        isSafetyHold
          ? 'bg-rose-50 text-rose-700 border-rose-300'
          : `${config.bg} ${config.text} ${config.border}`
      } ${sizeClasses} shadow-2xs`}
    >
      <Icon className={size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
      {isSafetyHold ? 'SAFETY HOLD (INSPECTION)' : config.label}
    </span>
  );
};
