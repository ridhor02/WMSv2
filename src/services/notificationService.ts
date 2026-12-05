import { Cylinder, TransferRecord, NotificationItem, CylinderInspection } from '../types';
import { getCylinderAging } from '../types';

/**
 * Generates notification list from current application state without duplicates.
 * Rules:
 * 1. Cylinder > 90 days -> CRITICAL
 * 2. Cylinder will reach 90 days (83-90 days) -> WARNING
 * 3. Transfer pending / in transit -> WARNING / INFO
 * 4. Cylinder damaged -> CRITICAL
 * 5. Data anomaly (missing gasType or cylinderNumber) -> CRITICAL
 * 6. Pending approval / transactions -> INFO
 * 7. AI Safety Inspection HOLD / Review Required -> CRITICAL / WARNING
 */
export function generateSystemNotifications(
  cylinders: Cylinder[],
  transfers: TransferRecord[] = [],
  inspections: CylinderInspection[] = []
): NotificationItem[] {
  const map = new Map<string, NotificationItem>();
  const now = new Date().toISOString();

  // 1. Scan Cylinders
  cylinders.forEach((cyl) => {
    const aging = getCylinderAging(cyl);
    const cylNum = cyl.cylinderNumber || cyl.id;
    const wh = cyl.currentWarehouse || 'IDMG';

    // 0. Safety HOLD from Live AI Inspection -> CRITICAL
    if (cyl.safetyHold) {
      const id = `SAFETY_HOLD_${cyl.id}`;
      if (!map.has(id)) {
        map.set(id, {
          notificationId: id,
          type: 'SAFETY_HOLD',
          severity: 'CRITICAL',
          cylinderId: cyl.id,
          cylinderNumber: cylNum,
          message: `SAFETY HOLD AKTIF pada tabung ${cylNum} (${wh}): ${cyl.safetyHoldReason || 'Temuan risiko HIGH/CRITICAL dari Live AI Inspection. Perlu pemeriksaan fisik Supervisor.'}`,
          createdAt: cyl.safetyHoldTriggeredAt || cyl.latestInspectionAt || now,
          status: 'UNREAD',
          recipient: 'SUPERVISOR',
          module: 'LIVE_INSPECTION',
        });
      }
    }

    // A. Cylinder > 90 days (Overdue) -> CRITICAL
    if (aging.isOverdue) {
      const id = `AGING_OVER_90_${cyl.id}`;
      if (!map.has(id)) {
        map.set(id, {
          notificationId: id,
          type: 'AGING_OVER_90',
          severity: 'CRITICAL',
          cylinderId: cyl.id,
          cylinderNumber: cylNum,
          message: `Tabung ${cylNum} (${cyl.gasType || 'Unknown Gas'}) telah melewati batas aging 90 hari (${aging.days} hari di gudang ${wh}).`,
          createdAt: cyl.statusChangedAt || cyl.createdAt || now,
          status: 'UNREAD',
          recipient: 'ALL',
          module: 'AGING',
        });
      }
    }

    // B. Cylinder will reach 90 days (83-90 days) -> WARNING
    else if (aging.willReach90Soon) {
      const id = `AGING_APPROACHING_90_${cyl.id}`;
      if (!map.has(id)) {
        map.set(id, {
          notificationId: id,
          type: 'AGING_APPROACHING_90',
          severity: 'WARNING',
          cylinderId: cyl.id,
          cylinderNumber: cylNum,
          message: `Tabung ${cylNum} akan mencapai batas aging 90 hari dalam ${aging.remainingDaysTo90} hari (${aging.days} hari di gudang ${wh}).`,
          createdAt: now,
          status: 'UNREAD',
          recipient: 'ALL',
          module: 'AGING',
        });
      }
    }

    // C. Cylinder Damaged -> CRITICAL
    if (cyl.status === 'DAMAGED') {
      const id = `CYLINDER_DAMAGED_${cyl.id}`;
      if (!map.has(id)) {
        map.set(id, {
          notificationId: id,
          type: 'CYLINDER_DAMAGED',
          severity: 'CRITICAL',
          cylinderId: cyl.id,
          cylinderNumber: cylNum,
          message: `Tabung ${cylNum} dilaporkan DALAM KONDISI RUSAK (DAMAGED) di gudang ${wh}.`,
          createdAt: cyl.statusChangedAt || now,
          status: 'UNREAD',
          recipient: 'ALL',
          module: 'DAMAGED',
        });
      }
    }

    // D. Data Anomaly -> CRITICAL (e.g. missing gasType or vendor)
    if (!cyl.gasType || !cyl.cylinderNumber || !cyl.vendorId) {
      const id = `DATA_ANOMALY_${cyl.id}`;
      if (!map.has(id)) {
        map.set(id, {
          notificationId: id,
          type: 'DATA_ANOMALY',
          severity: 'CRITICAL',
          cylinderId: cyl.id,
          cylinderNumber: cylNum,
          message: `Anomali Data terdeteksi pada tabung ID ${cyl.id}: kelengkapan atribut (Nomor Tabung, Jenis Gas, atau Vendor) tidak lengkap.`,
          createdAt: cyl.createdAt || now,
          status: 'UNREAD',
          recipient: 'ADMIN',
          module: 'MASTER',
        });
      }
    }
  });

  // 2. Scan Transfers (Transfer belum diterima)
  transfers.forEach((tr) => {
    if (tr.status === 'PENDING' || tr.status === 'IN_TRANSIT') {
      const id = `TRANSFER_PENDING_${tr.transferId}`;
      if (!map.has(id)) {
        map.set(id, {
          notificationId: id,
          type: 'TRANSFER_PENDING',
          severity: 'WARNING',
          cylinderId: tr.cylinderId,
          cylinderNumber: tr.cylinderNumber,
          transferId: tr.transferId,
          message: `Mutasi/Transfer tabung ${tr.cylinderNumber} dari ${tr.sourceWarehouse} ke ${tr.destinationWarehouse} belum diterima di gudang tujuan (Dokumen: ${tr.documentNumber}).`,
          createdAt: tr.transferDate || now,
          status: 'UNREAD',
          recipient: 'ALL',
          module: 'TRANSFER',
        });
      }
    }
  });

  // 3. Scan Live AI Inspection reports awaiting Supervisor review
  inspections.forEach((insp) => {
    if (insp.reviewStatus === 'HOLD_ACTIVE' || insp.reviewStatus === 'PENDING_SUPERVISOR_REVIEW') {
      const id = `INSPECTION_REVIEW_${insp.inspectionId}`;
      if (!map.has(id)) {
        map.set(id, {
          notificationId: id,
          type: insp.safetyHoldTriggered ? 'SAFETY_HOLD' : 'INSPECTION_REVIEW_REQUIRED',
          severity: insp.safetyHoldTriggered ? 'CRITICAL' : 'WARNING',
          cylinderId: insp.cylinderId,
          cylinderNumber: insp.cylinderNumber,
          message: `${insp.safetyHoldTriggered ? '[SAFETY HOLD] ' : ''}Laporan Live AI Inspection ${insp.cylinderNumber} (Risk: ${insp.riskLevel}, ${insp.completionPercentage}% area) memerlukan verifikasi fisik Supervisor.`,
          createdAt: insp.inspectionTimestamp || insp.createdAt || now,
          status: 'UNREAD',
          recipient: 'SUPERVISOR',
          module: 'LIVE_INSPECTION',
        });
      }
    }
  });

  // 4. Pending Approvals / Adjustments
  const pendingApprovalId = 'PENDING_APPROVAL_GENERAL';
  if (!map.has(pendingApprovalId) && cylinders.some((c) => c.status === 'TRANSFER')) {
    map.set(pendingApprovalId, {
      notificationId: pendingApprovalId,
      type: 'PENDING_APPROVAL',
      severity: 'INFO',
      message: 'Terdapat beberapa transaksi atau mutasi tabung yang memerlukan verifikasi/approval supervisor.',
      createdAt: now,
      status: 'UNREAD',
      recipient: 'SUPERVISOR',
      module: 'APPROVAL',
    });
  }

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}
