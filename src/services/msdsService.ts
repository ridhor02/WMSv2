import {
  collection,
  doc,
  setDoc,
  getDocs,
  deleteDoc,
  query,
  limit,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  getDriveAccessToken,
  getOrFetchDriveAccessToken,
  connectGoogleDrive,
  getOrCreateDriveFolderId,
  clearDriveAccessToken,
} from './googleDriveService';

export interface MsdsDocumentModel {
  id: string;
  gasType: string;
  documentNumber: string;
  revisionNumber: string;
  effectiveDate: string;
  fileName: string;
  fileSizeBytes: number;
  contentType: string;
  driveFileId: string;
  webViewLink: string;
  downloadUrl: string;
  uploadedAt: string;
  uploadedBy: string;
  notes?: string;
}

export async function uploadMsdsToGoogleDrive(
  file: File,
  meta: {
    gasType: string;
    documentNumber: string;
    revisionNumber: string;
    effectiveDate: string;
    notes?: string;
    user: { email: string; displayName?: string };
  }
): Promise<MsdsDocumentModel> {
  let token = await getOrFetchDriveAccessToken();
  if (!token) {
    token = await connectGoogleDrive(meta.user.email);
  }
  if (!token) {
    throw new Error('Koneksi Google Drive belum aktif. Silakan hubungkan Google Drive sekali saja.');
  }

  const categoryFolderName = 'MSDS-Documents';
  let folderId: string;
  try {
    folderId = await getOrCreateDriveFolderId(token, categoryFolderName);
  } catch (err: any) {
    if (err?.message?.includes('401') || err?.message?.includes('Invalid Credentials')) {
      clearDriveAccessToken();
      token = await connectGoogleDrive(meta.user.email);
      folderId = await getOrCreateDriveFolderId(token, categoryFolderName);
    } else {
      throw err;
    }
  }

  const timestamp = Date.now();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const uniqueFileName = `MSDS_${meta.gasType.replace(/[^a-zA-Z0-9]/g, '_')}_${meta.documentNumber}_${timestamp}_${safeName}`;

  const metadataJSON = {
    name: uniqueFileName,
    parents: [folderId],
    mimeType: file.type || 'application/pdf',
    description: `MSDS Document for Gas: ${meta.gasType} | Doc#: ${meta.documentNumber} | Effective: ${meta.effectiveDate}`,
  };

  const boundary = '-------314159265358979323846';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;
  const fileArrayBuffer = await file.arrayBuffer();

  const multipartRequestBody = new Blob([
    delimiter,
    'Content-Type: application/json; charset=UTF-8\r\n\r\n',
    JSON.stringify(metadataJSON),
    delimiter,
    `Content-Type: ${file.type || 'application/pdf'}\r\n`,
    'Content-Transfer-Encoding: base64\r\n\r\n',
    arrayBufferToBase64(fileArrayBuffer),
    closeDelimiter,
  ], { type: `multipart/related; boundary=${boundary}` });

  let uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink,webContentLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartRequestBody,
    }
  );

  // If token expired, auto-refresh once without disturbing user
  if (uploadRes.status === 401) {
    clearDriveAccessToken();
    token = await connectGoogleDrive(meta.user.email);
    uploadRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink,webContentLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartRequestBody,
      }
    );
  }

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`Google Drive MSDS upload failed (HTTP ${uploadRes.status}): ${errText}`);
  }

  const driveData = await uploadRes.json();
  const driveFileId = driveData.id;
  const webViewLink = driveData.webViewLink || `https://drive.google.com/file/d/${driveFileId}/view`;
  const downloadUrl = `https://lh3.googleusercontent.com/d/${driveFileId}`;

  const msdsId = `MSDS-${timestamp}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
  const record: MsdsDocumentModel = {
    id: msdsId,
    gasType: meta.gasType,
    documentNumber: meta.documentNumber,
    revisionNumber: meta.revisionNumber || 'Rev.0',
    effectiveDate: meta.effectiveDate,
    fileName: file.name,
    fileSizeBytes: file.size,
    contentType: file.type || 'application/pdf',
    driveFileId,
    webViewLink,
    downloadUrl,
    uploadedAt: new Date().toISOString(),
    uploadedBy: meta.user.displayName || meta.user.email,
    notes: meta.notes || '',
  };

  const docRef = doc(db, 'msds_documents', msdsId);
  await setDoc(docRef, record);

  return record;
}

export async function fetchMsdsDocuments(): Promise<MsdsDocumentModel[]> {
  try {
    const q = query(collection(db, 'msds_documents'), limit(100));
    const snap = await getDocs(q);
    const list: MsdsDocumentModel[] = [];
    snap.forEach((d) => list.push(d.data() as MsdsDocumentModel));
    list.sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
    return list;
  } catch (err) {
    console.warn('Failed to fetch MSDS documents:', err);
    return [];
  }
}

export async function deleteMsdsDocument(msdsId: string, driveFileId?: string): Promise<void> {
  const token = getDriveAccessToken();
  if (token && driveFileId) {
    try {
      await fetch(`https://www.googleapis.com/drive/v3/files/${driveFileId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (e) {
      console.warn('Could not delete file from Google Drive:', e);
    }
  }

  await deleteDoc(doc(db, 'msds_documents', msdsId));
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
