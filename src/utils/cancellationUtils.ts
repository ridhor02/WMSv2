import { Transaction } from '../types';

/**
 * Detect whether a Transaction record represents a cancellation activity
 * (Transfer cancel, Receive cancel, Vendor Return cancel, or legacy cancellation notes).
 */
export function isCancellationTransaction(trx?: Partial<Transaction> | null): boolean {
  if (!trx) return false;
  if (trx.isCancellation) return true;
  if (trx.newStatus === 'CANCELLED') return true;
  const txId = (trx.transactionId || trx.id || '').toUpperCase();
  if (txId.startsWith('TRX-CNCL') || txId.startsWith('CANCEL-')) return true;
  const docNo = (trx.documentNumber || '').toUpperCase();
  if (docNo.startsWith('CNCL-')) return true;
  const notes = trx.notes || '';
  if (/pembatalan|cancel receive|dibatalkan/i.test(notes)) return true;
  return false;
}

/**
 * Determine which activity was cancelled for display badges and category mapping.
 */
export function getCancelledActivityType(
  trx?: Partial<Transaction> | null
): 'TRANSFER' | 'RECEIVE' | 'RETURN_TO_VENDOR' | 'ISSUE' | 'RETURN' | 'OTHER' | null {
  if (!isCancellationTransaction(trx)) return null;
  if (trx?.cancelledActivity) return trx.cancelledActivity;

  const txId = (trx?.transactionId || trx?.id || '').toUpperCase();
  const docNo = (trx?.documentNumber || '').toUpperCase();
  const notes = (trx?.notes || '').toLowerCase();

  if (
    txId.startsWith('TRX-CNCL-TRF') ||
    txId.startsWith('CANCEL-TRF') ||
    notes.includes('pembatalan transfer') ||
    notes.includes('transfer dibatalkan') ||
    trx?.previousStatus === 'TRANSFER'
  ) {
    return 'TRANSFER';
  }
  if (
    docNo.startsWith('CNCL-REC') ||
    notes.includes('cancel receive') ||
    notes.includes('pembatalan penerimaan')
  ) {
    return 'RECEIVE';
  }
  if (
    txId.startsWith('TRX-CNCL-RTV') ||
    notes.includes('pembatalan retur vendor') ||
    notes.includes('return vendor')
  ) {
    return 'RETURN_TO_VENDOR';
  }
  if (notes.includes('pembatalan issue')) return 'ISSUE';
  if (notes.includes('pembatalan return')) return 'RETURN';
  return 'OTHER';
}

/**
 * Human-readable Indonesian badge label for cancellation mutations.
 */
export function getCancellationLabel(trx?: Partial<Transaction> | null): string {
  const activity = getCancelledActivityType(trx);
  switch (activity) {
    case 'TRANSFER':
      return 'PEMBATALAN TRANSFER';
    case 'RECEIVE':
      return 'PEMBATALAN PENERIMAAN';
    case 'RETURN_TO_VENDOR':
      return 'PEMBATALAN RETUR VENDOR';
    case 'ISSUE':
      return 'PEMBATALAN ISSUE';
    case 'RETURN':
      return 'PEMBATALAN RETURN';
    default:
      return 'PEMBATALAN TRANSAKSI';
  }
}

/**
 * Extract the clean cancellation reason/explanation text for UI display.
 */
export function getCancellationReason(trx?: Partial<Transaction> | null): string {
  if (!trx) return '';
  if (trx.cancelReason && trx.cancelReason.trim()) {
    return trx.cancelReason.trim();
  }
  if (trx.notes && trx.notes.trim()) {
    return trx.notes.trim();
  }
  return 'Aktivitas pembatalan transaksi tercatat oleh petugas.';
}
