import { auth } from '../lib/firebase';
import { Cylinder, TransferRecord, VendorModel, WarehouseModel, UserProfile } from '../types';
import { getCylinderAging } from '../types';

export interface AIAnalysisResult {
  answer: string;
  sources: string[];
  isAiPowered: boolean;
  timestamp: string;
}

interface OldestCylinderInfo {
  cylinderNumber: string;
  days: number;
  gasType: string;
}

/**
 * AI Cylinder Analyst Service powered by server-side Gemini (/api/ai-analyst) with deterministic analytics fallback
 */
export async function analyzeCylinderData(
  query: string,
  cylinders: Cylinder[],
  transfers: TransferRecord[],
  vendors: VendorModel[],
  warehouses: WarehouseModel[],
  userProfile: UserProfile | null
): Promise<AIAnalysisResult> {
  const now = new Date().toISOString();
  const role = userProfile?.role || 'STOREMAN';
  const assignedWh = userProfile?.assignedWarehouse || 'ALL';

  // 1. Filter cylinders based on user permission
  let accessibleCylinders = cylinders;
  if (role === 'STOREMAN' && assignedWh !== 'ALL') {
    accessibleCylinders = cylinders.filter((c) => c.currentWarehouse === assignedWh);
  }

  // 2. Prepare precise statistical aggregations for context
  const totalCylinders = accessibleCylinders.length;
  const inUseCount = accessibleCylinders.filter((c) => c.status === 'IN_USE').length;
  const availableCount = accessibleCylinders.filter((c) => c.status === 'AVAILABLE').length;
  const damagedCount = accessibleCylinders.filter((c) => c.status === 'DAMAGED').length;
  const transferCount = accessibleCylinders.filter((c) => c.status === 'TRANSFER').length;

  // Overdue >90 days
  const overdueCylinders = accessibleCylinders.filter((c) => getCylinderAging(c).isOverdue);

  // Vendor breakdown for overdue
  const vendorOverdueMap: Record<string, { name: string; count: number }> = {};
  overdueCylinders.forEach((c) => {
    const vId = c.vendorId || 'UNKNOWN';
    const vObj = vendors.find((v) => v.vendorId === vId);
    const vName = vObj?.vendorName || c.vendorName || vId;
    if (!vendorOverdueMap[vId]) {
      vendorOverdueMap[vId] = { name: vName, count: 0 };
    }
    vendorOverdueMap[vId].count++;
  });

  // Oldest in IDMG
  const idmgCylinders = accessibleCylinders.filter((c) => c.currentWarehouse === 'IDMG');
  let oldestIDMG = null as OldestCylinderInfo | null;
  idmgCylinders.forEach((c) => {
    const aging = getCylinderAging(c);
    const curDays = aging.days;
    if (!oldestIDMG || curDays > oldestIDMG.days) {
      oldestIDMG = {
        cylinderNumber: c.cylinderNumber || c.id || '',
        days: curDays,
        gasType: c.gasType || 'Unknown',
      };
    }
  });

  // O2 stock in LBCT
  const o2LBCT = accessibleCylinders.filter(
    (c) => c.currentWarehouse === 'LBCT' && c.gasType?.toUpperCase().includes('O2') && c.status === 'AVAILABLE'
  ).length;

  // Pending transfers
  const pendingTransfers = transfers.filter((t) => t.status === 'PENDING' || t.status === 'IN_TRANSIT');

  // Specific cylinder lookup if query mentions cylinder number
  const queryUpper = query.toUpperCase();
  const matchedCylinder = accessibleCylinders.find(
    (c) => queryUpper.includes((c.cylinderNumber || '').toUpperCase()) || queryUpper.includes((c.id || '').toUpperCase())
  );

  // Vendor specific query check
  const matchedVendor = vendors.find((v) => queryUpper.includes(v.vendorName.toUpperCase()) || queryUpper.includes(v.vendorId.toUpperCase()));
  let vendorOutstandingCount = 0;
  if (matchedVendor) {
    vendorOutstandingCount = accessibleCylinders.filter(
      (c) => c.vendorId === matchedVendor.vendorId && c.status !== 'RETURNED' && c.status !== 'RETIRED'
    ).length;
  }

  let aiAnswer = '';
  let isAiPowered = false;

  const oldestInfo = oldestIDMG;
  const oldestText = oldestInfo ? `${oldestInfo.cylinderNumber} (${oldestInfo.days} hari)` : 'Tidak ada';

  const systemPrompt = `Anda adalah AI Cylinder Analyst untuk Sistem Manajemen Inventaris Tabung Gas Multi-Warehouse (IDMG, LBCT, SPCT).
Aturan Ketat:
1. Anda HANYA membaca data yang diizinkan dan memberikan analisis. Anda TIDAK BOLEH memodifikasi database.
2. Gunakan data aktual yang disediakan. Jangan mengarang angka (hallucination).
3. Sebutkan sumber data internal yang digunakan (misal: [Sumber: Master Cylinder DB, Transfer Ledger]).
4. Jika data tidak cukup atau tidak ditemukan, katakan data tidak cukup.
5. Ikuti permission user (Peran: ${role}, Gudang: ${assignedWh}).
6. Selalu tambahkan disclaimer di akhir bahwa AI hanya membantu analisis dan bukan source of truth mutlak.

Ringkasan Data Aktual:
- Total Tabung Diakses: ${totalCylinders}
- Status: AVAILABLE (${availableCount}), IN_USE (${inUseCount}), DAMAGED (${damagedCount}), TRANSFER (${transferCount})
- Overdue >90 Hari: ${overdueCylinders.length} tabung
- Stock O2 di LBCT (Available): ${o2LBCT} tabung
- Transfer Belum Diterima: ${pendingTransfers.length} transfer
- Daftar Vendor: ${JSON.stringify(vendors.map((v) => ({ id: v.vendorId, name: v.vendorName })))}
- Tabung Tertua di IDMG: ${oldestText}

Pertanyaan Pengguna: "${query}"`;

  // 3. Call server-side Gemini endpoint securely
  try {
    const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => '') : '';

    if (idToken) {
      const res = await fetch('/api/ai-analyst', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          prompt: systemPrompt,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as { answer?: string; isAiPowered?: boolean };
        if (data.answer) {
          aiAnswer = data.answer;
          isAiPowered = Boolean(data.isAiPowered);
        }
      }
    }
  } catch (err) {
    console.warn('Server AI analyst request failed, falling back to deterministic engine:', err);
  }

  // 4. Fallback / Deterministic Precision Analytics Engine if Gemini didn't answer
  if (!aiAnswer) {
    const qLower = query.toLowerCase();

    if (qLower.includes('vendor') && (qLower.includes('90') || qLower.includes('lebih'))) {
      const topVendor = Object.values(vendorOverdueMap).sort((a, b) => b.count - a.count)[0];
      aiAnswer = topVendor
        ? `Vendor dengan tabung >90 hari terbanyak adalah **${topVendor.name}** dengan total **${topVendor.count} tabung** overdue.`
        : `Tidak ada tabung yang melewati batas aging >90 hari dalam cakupan data Anda.`;
    } else if (matchedVendor && (qLower.includes('vendor') || qLower.includes('outstanding'))) {
      aiAnswer = `Vendor **${matchedVendor.vendorName}** (${matchedVendor.vendorId}) saat ini memiliki **${vendorOutstandingCount} tabung** outstanding/aktif dalam inventaris.`;
    } else if (qLower.includes('idmg') && (qLower.includes('lama') || qLower.includes('paling'))) {
      const oldest = oldestIDMG;
      aiAnswer = oldest
        ? `Tabung yang paling lama berada di gudang IDMG adalah **${oldest.cylinderNumber}** (${oldest.gasType}) dengan durasi holding selama **${oldest.days} hari**.`
        : `Tidak ada tabung tercatat di gudang IDMG.`;
    } else if (qLower.includes('o2') && qLower.includes('lbct')) {
      aiAnswer = `Jumlah stock gas O2 (Oxygen) yang berstatus **AVAILABLE** di gudang **LBCT** adalah **${o2LBCT} tabung**.`;
    } else if (matchedCylinder) {
      aiAnswer = `Tabung nomor **${matchedCylinder.cylinderNumber}** (${matchedCylinder.gasType}) terakhir tercatat berada di gudang **${matchedCylinder.currentWarehouse}** dengan status **${matchedCylinder.status}** (Vendor: ${matchedCylinder.vendorName || matchedCylinder.vendorId}, PIC: ${matchedCylinder.currentPIC || '-'}).`;
    } else if (qLower.includes('in use') || qLower.includes('sedang digunakan')) {
      aiAnswer = `Terdapat total **${inUseCount} tabung** yang sedang berstatus **IN_USE** (digunakan) dalam sistem.`;
    } else if (qLower.includes('transfer') || qLower.includes('belum diterima')) {
      aiAnswer = `Terdapat **${pendingTransfers.length} transfer/mutasi** antar-gudang yang belum diterima (*Pending/In-Transit*).`;
    } else if (qLower.includes('summary') || qLower.includes('kondisi') || qLower.includes('minggu')) {
      aiAnswer = `**Summary Kondisi Cylinder Minggu Ini:**\n- Total Tabung: ${totalCylinders}\n- Available: ${availableCount}\n- In Use: ${inUseCount}\n- Damaged: ${damagedCount} (🔴 Critical)\n- Transfer Pending: ${pendingTransfers.length}\n- Overdue >90 Hari: ${overdueCylinders.length} tabung.`;
    } else {
      aiAnswer = `Berdasarkan data aktual dalam sistem untuk peran **${role}** (Gudang: ${assignedWh}):\n- Total Tabung: ${totalCylinders}\n- Available: ${availableCount}, In Use: ${inUseCount}, Damaged: ${damagedCount}\n- Overdue >90 Hari: ${overdueCylinders.length} tabung\n- Transfer Belum Diterima: ${pendingTransfers.length}\n\n*Jika Anda memerlukan analisis spesifik mengenai vendor, aging, stock per gas, atau tabung tertentu, silakan ajukan pertanyaan lebih rinci.*`;
    }
  }

  const disclaimer = `\n\n*(Disclaimer: AI Cylinder Analyst hanya membantu menganalisis data internal sistem dan bukan merupakan source of truth mutlak. Seluruh transaksi dan mutasi tetap tunduk pada validasi sistem dan otorisasi RBAC).*`;

  return {
    answer: aiAnswer + disclaimer,
    sources: ['Master Cylinder Database', 'Transfer Ledger', 'Aging Engine', 'Vendor Records'],
    isAiPowered,
    timestamp: now,
  };
}
