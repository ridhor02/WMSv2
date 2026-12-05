import { Cylinder, Transaction, TransferRecord, AgingCategory, calculateAging } from '../types';

export interface MultiStageAging {
  // Rule 1: Aging Receive (Receive s/d Today atau s/d In Use Submit)
  holdingDays: number;
  holdingCategory: AgingCategory;
  holdingStartDate?: string;
  holdingEndDate?: string;
  isHoldingCompleted: boolean; // True if status changed to IN_USE

  // Rule 2: Aging Issue (Issue s/d Today atau s/d Empty/Return)
  issueUsageDays: number;
  hasIssueHistory: boolean;
  issueDate?: string;
  returnDate?: string;
  isCurrentlyInUse: boolean;
  completedIssueCount: number;

  // Rule 3: Return Vendor (Empty/Return s/d Return to Vendor)
  vendorReturnIdleDays: number;
  hasVendorReturnHistory: boolean;
  idleStartDate?: string;
  vendorReturnDate?: string;
  isWaitingForVendorReturn: boolean;
  completedVendorReturnCount: number;

  // Rule 4: Transfer (Transfer dibuat s/d Diterima di WH tujuan)
  transferTransitDays: number;
  hasTransferHistory: boolean;
  lastTransferDate?: string;
  lastReceiveTransferDate?: string;
  isCurrentlyInTransit: boolean;
  completedTransferCount: number;

  // Rule 5: Total Lifecycle Aging (First Receive -> Today)
  totalLifecycleDays: number;
  firstReceiveDate?: string;
}

/**
 * Calculates complete 5-stage lifecycle aging metrics according to the exact rules:
 * 1. Aging Receive: Terima -> Today (jika tidak berubah) / Terima -> Tanggal In Use Submit (jika berubah ke In Use)
 * 2. Aging Issue: Issue -> Today (jika tidak berubah) / Issue -> Tanggal Empty/Return
 * 3. Return Vendor: Status Empty (Tanggal Return) -> Tanggal dikembalikan ke Vendor
 * 4. Transfer: Transfer dibuat -> Diterima di WH tujuan
 * 5. Total Asset Age: First Receive -> Today
 */
export function calculateMultiStageAging(
  cylinder: Cylinder,
  transactions: Transaction[] = [],
  transfers: TransferRecord[] = []
): MultiStageAging {
  const cylId = (cylinder.id || cylinder.cylinderId || '').trim();
  const cylNum = (cylinder.cylinderNumber || '').trim().toUpperCase();

  // Helper date parser
  const parseDate = (val?: string | Date | null): Date | null => {
    if (!val) return null;
    const d = typeof val === 'string' ? new Date(val) : val;
    return isNaN(d.getTime()) ? null : d;
  };

  const now = new Date();

  // Filter transactions for this cylinder
  const cTrx = transactions
    .filter((t) => {
      const tCylId = (t.cylinderId || '').trim();
      const tCylNum = (t.cylinderNumber || '').trim().toUpperCase();
      const tNotes = (t.notes || '').toUpperCase();
      return (
        (cylId && tCylId === cylId) ||
        (cylNum && tCylNum === cylNum) ||
        (cylNum && tNotes.includes(cylNum))
      );
    })
    .sort((a, b) => {
      const dA = parseDate(a.transactionDate || a.createdAt)?.getTime() || 0;
      const dB = parseDate(b.transactionDate || b.createdAt)?.getTime() || 0;
      return dA - dB;
    });

  // Filter transfers for this cylinder
  const cTransfers = transfers
    .filter((tr) => {
      const trCylId = (tr.cylinderId || '').trim();
      const trCylNum = (tr.cylinderNumber || '').trim().toUpperCase();
      const trNotes = (tr.notes || '').toUpperCase();
      return (
        (cylId && trCylId === cylId) ||
        (cylNum && trCylNum === cylNum) ||
        (cylNum && trNotes.includes(cylNum))
      );
    })
    .sort((a, b) => {
      const dA = parseDate(a.transferDate || a.createdAt)?.getTime() || 0;
      const dB = parseDate(b.transferDate || b.createdAt)?.getTime() || 0;
      return dA - dB;
    });

  const currentStatus = (cylinder.currentStatus || cylinder.status || '').toUpperCase();

  // ----------------------------------------------------
  // RULE 1: Aging Receive
  // Dari Tanggal Terima sampai hari ini jika status tidak berubah.
  // Namun jika status berubah in use maka hitungan aging sampai tanggal in use submit.
  // ----------------------------------------------------
  const firstReceiveTx = cTrx.find((t) => t.transactionType === 'RECEIVE');
  const holdingStartStr = cylinder.holdingStartDate || 
    (firstReceiveTx ? firstReceiveTx.transactionDate || firstReceiveTx.createdAt : undefined) || 
    cylinder.createdAt;
  
  const receiveDateObj = parseDate(holdingStartStr) || now;

  let isHoldingCompleted = false;
  let holdingEndDateObj: Date = now;
  let holdingEndDateStr: string | undefined = undefined;

  // Check if status changed to IN_USE
  const issueTxAfterReceive = cTrx.find((t) => {
    if (t.transactionType !== 'ISSUE') return false;
    const d = parseDate(t.transactionDate || t.createdAt);
    return d && d.getTime() >= receiveDateObj.getTime();
  });

  if (issueTxAfterReceive) {
    const issueD = parseDate(issueTxAfterReceive.transactionDate || issueTxAfterReceive.createdAt);
    if (issueD) {
      isHoldingCompleted = true;
      holdingEndDateObj = issueD;
      holdingEndDateStr = issueTxAfterReceive.transactionDate || issueTxAfterReceive.createdAt;
    }
  } else if (currentStatus === 'IN_USE' && cylinder.statusChangedAt) {
    const issueD = parseDate(cylinder.statusChangedAt);
    if (issueD) {
      isHoldingCompleted = true;
      holdingEndDateObj = issueD;
      holdingEndDateStr = cylinder.statusChangedAt;
    }
  }

  const holdingDays = Math.max(0, Math.floor((holdingEndDateObj.getTime() - receiveDateObj.getTime()) / (1000 * 60 * 60 * 24)));
  const holdingCalc = calculateAging(holdingStartStr);
  const holdingCategory = holdingCalc.category;

  // ----------------------------------------------------
  // RULE 5: Total Lifecycle Aging (First Receive -> Today)
  // ----------------------------------------------------
  const firstReceiveDateStr = firstReceiveTx
    ? firstReceiveTx.transactionDate || firstReceiveTx.createdAt
    : cylinder.createdAt || holdingStartStr;

  let totalLifecycleDays = holdingDays;
  const firstDateObj = parseDate(firstReceiveDateStr);
  if (firstDateObj) {
    totalLifecycleDays = Math.max(holdingDays, Math.floor((now.getTime() - firstDateObj.getTime()) / (1000 * 60 * 60 * 24)));
  }

  // ----------------------------------------------------
  // RULE 2: Aging Issue
  // Dari Tanggal Issue sampai hari ini jika status tidak berubah.
  // Namun jika status berubah empty atau return dari user itu lah tanggal selesai agingnya.
  // ----------------------------------------------------
  let isCurrentlyInUse = currentStatus === 'IN_USE';
  let issueUsageDays = 0;
  let hasIssueHistory = false;
  let completedIssueCount = 0;
  let issueDateStr: string | undefined = undefined;
  let returnDateStr: string | undefined = undefined;

  const issueTxList = cTrx.filter((t) => t.transactionType === 'ISSUE');

  if (issueTxList.length > 0) {
    hasIssueHistory = true;
    let accumulatedUsageDays = 0;

    issueTxList.forEach((iTx) => {
      const iDate = parseDate(iTx.transactionDate || iTx.createdAt);
      if (!iDate) return;

      issueDateStr = iTx.transactionDate || iTx.createdAt;

      // Find RETURN or status change to EMPTY/RETURN after this issue
      const rTx = cTrx.find((t) => {
        const isRet = t.transactionType === 'RETURN' || 
                      t.newStatus === 'EMPTY' || 
                      t.newStatus === 'RETURNED' || 
                      (t.notes && (t.notes.toUpperCase().includes('RETURN') || t.notes.toUpperCase().includes('EMPTY')));
        if (!isRet) return false;
        const rDate = parseDate(t.transactionDate || t.createdAt);
        return rDate && rDate.getTime() >= iDate.getTime();
      });

      if (rTx) {
        const rDate = parseDate(rTx.transactionDate || rTx.createdAt)!;
        returnDateStr = rTx.transactionDate || rTx.createdAt;
        const diff = Math.max(0, Math.floor((rDate.getTime() - iDate.getTime()) / (1000 * 60 * 60 * 24)));
        accumulatedUsageDays += diff;
        completedIssueCount++;
      } else {
        // Still in use -> calculate until today (hari ini)
        const diff = Math.max(0, Math.floor((now.getTime() - iDate.getTime()) / (1000 * 60 * 60 * 24)));
        accumulatedUsageDays += diff;
      }
    });

    issueUsageDays = accumulatedUsageDays;
  } else if (isCurrentlyInUse || cylinder.currentPIC || cylinder.currentUser) {
    hasIssueHistory = true;
    const iDate = parseDate(cylinder.statusChangedAt || cylinder.lastMovementDate) || now;
    issueUsageDays = Math.max(0, Math.floor((now.getTime() - iDate.getTime()) / (1000 * 60 * 60 * 24)));
    issueDateStr = cylinder.statusChangedAt || cylinder.lastMovementDate;
  }

  // ----------------------------------------------------
  // RULE 3: Return Vendor
  // Dari status empty (tanggal return dari user) sampai tanggal di kembalikan ke vendor.
  // ----------------------------------------------------
  let isWaitingForVendorReturn = currentStatus === 'EMPTY' || currentStatus === 'VENDOR' || Boolean(cylinder.returnToVendorId);
  let vendorReturnIdleDays = 0;
  let hasVendorReturnHistory = false;
  let completedVendorReturnCount = 0;
  let idleStartDateStr: string | undefined = undefined;
  let vendorReturnDateStr: string | undefined = undefined;

  const emptyReturnTxList = cTrx.filter((t) => {
    return t.transactionType === 'RETURN' || 
           t.newStatus === 'EMPTY' || 
           (t.notes && t.notes.toUpperCase().includes('RETURN'));
  });

  if (emptyReturnTxList.length > 0) {
    hasVendorReturnHistory = true;
    let accumulatedIdleDays = 0;

    emptyReturnTxList.forEach((eTx) => {
      const eDate = parseDate(eTx.transactionDate || eTx.createdAt);
      if (!eDate) return;

      idleStartDateStr = eTx.transactionDate || eTx.createdAt;

      // Find RETURN_TO_VENDOR transaction after this empty return date
      const rtvTx = cTrx.find((t) => {
        const isRtv = t.transactionType === 'RETURN_TO_VENDOR' || 
                      t.purpose === 'VENDOR' || 
                      t.newStatus === 'VENDOR' || 
                      Boolean(t.returnDocumentNumber);
        if (!isRtv) return false;
        const vDate = parseDate(t.transactionDate || t.createdAt);
        return vDate && vDate.getTime() >= eDate.getTime();
      });

      if (rtvTx) {
        const vDate = parseDate(rtvTx.transactionDate || rtvTx.createdAt)!;
        vendorReturnDateStr = rtvTx.transactionDate || rtvTx.createdAt;
        const diff = Math.max(0, Math.floor((vDate.getTime() - eDate.getTime()) / (1000 * 60 * 60 * 24)));
        accumulatedIdleDays += diff;
        completedVendorReturnCount++;
      } else {
        // Still waiting as empty -> calculate until today (hari ini)
        const diff = Math.max(0, Math.floor((now.getTime() - eDate.getTime()) / (1000 * 60 * 60 * 24)));
        accumulatedIdleDays += diff;
      }
    });

    vendorReturnIdleDays = accumulatedIdleDays;
  } else if (isWaitingForVendorReturn || cylinder.returnToVendorDate) {
    hasVendorReturnHistory = true;
    const eDate = parseDate(cylinder.returnToVendorDate || cylinder.statusChangedAt || cylinder.lastMovementDate) || now;
    vendorReturnIdleDays = Math.max(0, Math.floor((now.getTime() - eDate.getTime()) / (1000 * 60 * 60 * 24)));
    idleStartDateStr = cylinder.returnToVendorDate || cylinder.statusChangedAt;
  }

  // ----------------------------------------------------
  // RULE 4: Transfer
  // Di hitung dari Transfer di buat sampai diterima di wh tujuan.
  // ----------------------------------------------------
  let isCurrentlyInTransit = currentStatus === 'TRANSFER';
  let transferTransitDays = 0;
  let hasTransferHistory = false;
  let completedTransferCount = 0;
  let lastTransferDateStr: string | undefined = undefined;
  let lastReceiveTransferDateStr: string | undefined = undefined;

  if (cTransfers.length > 0) {
    hasTransferHistory = true;
    let accumulatedTransitDays = 0;

    cTransfers.forEach((tr) => {
      const trDate = parseDate(tr.transferDate || tr.createdAt);
      if (!trDate) return;

      lastTransferDateStr = tr.transferDate || tr.createdAt;

      if (tr.status === 'RECEIVED' || tr.receivedAt) {
        const recDate = parseDate(tr.receivedAt || tr.updatedAt) || trDate;
        lastReceiveTransferDateStr = tr.receivedAt || tr.updatedAt;
        const diff = Math.max(0, Math.floor((recDate.getTime() - trDate.getTime()) / (1000 * 60 * 60 * 24)));
        accumulatedTransitDays += diff;
        completedTransferCount++;
      } else {
        // Still in transit -> calculate until today (hari ini)
        const diff = Math.max(0, Math.floor((now.getTime() - trDate.getTime()) / (1000 * 60 * 60 * 24)));
        accumulatedTransitDays += diff;
      }
    });

    transferTransitDays = accumulatedTransitDays;
  } else {
    // Check transaction ledger for TRANSFER / RECEIVE_TRANSFER
    const trfTxList = cTrx.filter((t) => t.transactionType === 'TRANSFER');

    if (trfTxList.length > 0) {
      hasTransferHistory = true;
      let accumulatedTransitDays = 0;

      trfTxList.forEach((trfTx) => {
        const tDate = parseDate(trfTx.transactionDate || trfTx.createdAt);
        if (!tDate) return;

        lastTransferDateStr = trfTx.transactionDate || trfTx.createdAt;

        const recTrfTx = cTrx.find((t) => {
          if (t.transactionType !== 'RECEIVE_TRANSFER') return false;
          const rDate = parseDate(t.transactionDate || t.createdAt);
          return rDate && rDate.getTime() >= tDate.getTime();
        });

        if (recTrfTx) {
          const rDate = parseDate(recTrfTx.transactionDate || recTrfTx.createdAt)!;
          lastReceiveTransferDateStr = recTrfTx.transactionDate || recTrfTx.createdAt;
          const diff = Math.max(0, Math.floor((rDate.getTime() - tDate.getTime()) / (1000 * 60 * 60 * 24)));
          accumulatedTransitDays += diff;
          completedTransferCount++;
        } else {
          const diff = Math.max(0, Math.floor((now.getTime() - tDate.getTime()) / (1000 * 60 * 60 * 24)));
          accumulatedTransitDays += diff;
        }
      });

      transferTransitDays = accumulatedTransitDays;
    } else if (isCurrentlyInTransit) {
      hasTransferHistory = true;
      const tDate = parseDate(cylinder.statusChangedAt || cylinder.lastMovementDate) || now;
      transferTransitDays = Math.max(0, Math.floor((now.getTime() - tDate.getTime()) / (1000 * 60 * 60 * 24)));
      lastTransferDateStr = cylinder.statusChangedAt || cylinder.lastMovementDate;
    }
  }

  return {
    holdingDays,
    holdingCategory,
    holdingStartDate: holdingStartStr,
    holdingEndDate: holdingEndDateStr,
    isHoldingCompleted,

    issueUsageDays,
    hasIssueHistory,
    issueDate: issueDateStr,
    returnDate: returnDateStr,
    isCurrentlyInUse,
    completedIssueCount,

    vendorReturnIdleDays,
    hasVendorReturnHistory,
    idleStartDate: idleStartDateStr,
    vendorReturnDate: vendorReturnDateStr,
    isWaitingForVendorReturn,
    completedVendorReturnCount,

    transferTransitDays,
    hasTransferHistory,
    lastTransferDate: lastTransferDateStr,
    lastReceiveTransferDate: lastReceiveTransferDateStr,
    isCurrentlyInTransit,
    completedTransferCount,

    totalLifecycleDays,
    firstReceiveDate: firstReceiveDateStr,
  };
}
