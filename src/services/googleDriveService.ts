import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  query,
  where,
  limit,
} from 'firebase/firestore';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { db, auth } from '../lib/firebase';
import { CylinderPhotoMetadata, PhotoType, UserRole } from '../types';

let cachedAccessToken: string | null = null;

export function getDriveAccessToken(): string | null {
  if (cachedAccessToken) return cachedAccessToken;
  if (typeof window !== 'undefined') {
    const local = localStorage.getItem('cylinder_gdrive_access_token');
    if (local) {
      cachedAccessToken = local;
      return local;
    }
  }
  return null;
}

export async function getOrFetchDriveAccessToken(): Promise<string | null> {
  const localToken = getDriveAccessToken();
  if (localToken) return localToken;

  // Attempt to load system-wide or previous token from Firestore app_settings
  try {
    const snap = await getDoc(doc(db, 'app_settings', 'google_drive'));
    if (snap.exists()) {
      const data = snap.data();
      if (data?.accessToken && typeof data.accessToken === 'string') {
        cachedAccessToken = data.accessToken;
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem('cylinder_gdrive_access_token', data.accessToken);
          } catch {}
        }
        return data.accessToken;
      }
    }
  } catch (err) {
    console.warn('Could not read Google Drive token from app_settings:', err);
  }

  return null;
}

export function setDriveAccessToken(token: string, connectedBy?: string) {
  cachedAccessToken = token;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('cylinder_gdrive_access_token', token);
    } catch (e) {
      console.warn('Could not save Drive token to localStorage:', e);
    }
  }

  // Persist to Firestore app_settings so user doesn't have to reconnect across reloads or tabs
  try {
    setDoc(
      doc(db, 'app_settings', 'google_drive'),
      {
        accessToken: token,
        connectedAt: new Date().toISOString(),
        connectedBy: connectedBy || 'ADMIN',
      },
      { merge: true }
    ).catch((err) => {
      console.warn('Could not save Drive token to Firestore app_settings:', err);
    });
  } catch (err) {
    console.warn('Error setting Drive token doc:', err);
  }
}

export function clearDriveAccessToken() {
  cachedAccessToken = null;
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem('cylinder_gdrive_access_token');
    } catch {
      // ignore
    }
  }
  try {
    setDoc(
      doc(db, 'app_settings', 'google_drive'),
      {
        accessToken: null,
        disconnectedAt: new Date().toISOString(),
      },
      { merge: true }
    ).catch(() => {});
  } catch {}
}

/**
 * Initiates Google OAuth popup to connect Google Drive once and store access token
 */
export async function connectGoogleDrive(connectedBy?: string): Promise<string> {
  // Check if we already have an active token from memory, localStorage, or Firestore
  const existing = await getOrFetchDriveAccessToken();
  if (existing) {
    return existing;
  }

  const provider = new GoogleAuthProvider();
  provider.addScope('https://www.googleapis.com/auth/drive.file');

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Gagal mengontentikasi dengan Google Drive. Pastikan Anda mengizinkan akses Google Drive.');
  }

  setDriveAccessToken(credential.accessToken, connectedBy);
  return credential.accessToken;
}


export interface UploadDrivePhotoOptions {
  cylinderNumber: string;
  cylinderId?: string;
  photoType: PhotoType;
  transactionId?: string | null;
  notes?: string;
  user: {
    uid: string;
    email: string;
    displayName?: string;
    role: UserRole;
  };
  accessToken?: string | null;
  onProgress?: (progressPercentage: number) => void;
}

export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
];

/**
 * Validates image file before upload
 */
export function validateImageFile(file: File) {
  if (!file) {
    return { isValid: false, error: 'File foto tidak ditemukan atau belum dipilih.' };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    const sizeInMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      isValid: false,
      error: `Ukuran file foto (${sizeInMb} MB) melebihi batas maksimal 5 MB! Pilih foto lain.`,
    };
  }
  if (file.size === 0) {
    return { isValid: false, error: 'File foto kosong (0 bytes).' };
  }
  const mimeType = file.type.toLowerCase();
  const fileExt = file.name.split('.').pop()?.toLowerCase();
  const validExts = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'];

  const isMimeValid = ALLOWED_MIME_TYPES.includes(mimeType);
  const isExtValid = fileExt ? validExts.includes(fileExt) : false;

  if (!isMimeValid && !isExtValid) {
    return {
      isValid: false,
      error: `Format file "${file.type || fileExt}" tidak didukung. Harap gunakan format gambar JPG, PNG, atau WEBP.`,
    };
  }

  return { isValid: true };
}

/**
 * Map photo category to Google Drive folder name
 */
export function getFolderCategoryName(photoType: PhotoType): string {
  switch (photoType) {
    case 'RECEIVE':
      return 'Foto-Transaksi-Masuk';
    case 'ISSUE':
    case 'RETURN':
      return 'Foto-Transaksi-Keluar';
    case 'TRANSFER':
      return 'Foto-Transfer';
    case 'RECONCILIATION':
      return 'Foto-Rekonsiliasi';
    case 'DAMAGED':
      return 'Foto-Kerusakan';
    case 'CYLINDER_MASTER':
    default:
      return 'Foto-Tabung';
  }
}

// Memory cache for folder IDs to prevent redundant API queries
const folderIdCache: Record<string, string> = {};

/**
 * Ensures Google Drive parent and category subfolders exist
 */
export async function getOrCreateDriveFolderId(
  accessToken: string,
  categoryName: string
): Promise<string> {
  if (folderIdCache[categoryName]) {
    return folderIdCache[categoryName];
  }

  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  try {
    // 1. Find or create root folder "Tracking-Tabung"
    let rootFolderId = folderIdCache['Tracking-Tabung'];
    if (!rootFolderId) {
      const qRoot = encodeURIComponent(
        "name = 'Tracking-Tabung' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
      );
      const resRoot = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${qRoot}&fields=files(id,name)`,
        { headers }
      );
      if (resRoot.ok) {
        const dataRoot = await resRoot.json();
        if (dataRoot.files && dataRoot.files.length > 0) {
          rootFolderId = dataRoot.files[0].id;
        }
      }

      if (!rootFolderId) {
        // Create root folder "Tracking-Tabung"
        const createRootRes = await fetch('https://www.googleapis.com/drive/v3/files', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            name: 'Tracking-Tabung',
            mimeType: 'application/vnd.google-apps.folder',
          }),
        });
        if (createRootRes.ok) {
          const newRoot = await createRootRes.json();
          rootFolderId = newRoot.id;
        }
      }
      if (rootFolderId) {
        folderIdCache['Tracking-Tabung'] = rootFolderId;
      }
    }

    // 2. Find or create category subfolder under "Tracking-Tabung"
    const parentQuery = rootFolderId ? ` and '${rootFolderId}' in parents` : '';
    const qSub = encodeURIComponent(
      `name = '${categoryName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false${parentQuery}`
    );
    const resSub = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${qSub}&fields=files(id,name)`,
      { headers }
    );

    let subFolderId: string | null = null;
    if (resSub.ok) {
      const dataSub = await resSub.json();
      if (dataSub.files && dataSub.files.length > 0) {
        subFolderId = dataSub.files[0].id;
      }
    }

    if (!subFolderId) {
      const createSubRes = await fetch('https://www.googleapis.com/drive/v3/files', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: categoryName,
          mimeType: 'application/vnd.google-apps.folder',
          parents: rootFolderId ? [rootFolderId] : [],
        }),
      });
      if (createSubRes.ok) {
        const newSub = await createSubRes.json();
        subFolderId = newSub.id;
      }
    }

    const finalFolderId = subFolderId || rootFolderId || 'root';
    folderIdCache[categoryName] = finalFolderId;
    return finalFolderId;
  } catch (err) {
    console.warn('Google Drive folder lookup error:', err);
    return 'root';
  }
}

/**
 * Uploads a photo file directly to Google Drive API v3
 */
export async function uploadPhotoToGoogleDrive(
  file: File,
  options: UploadDrivePhotoOptions
): Promise<{ downloadUrl: string; metadata: CylinderPhotoMetadata }> {
  // 1. Validation
  const valRes = validateImageFile(file);
  if (!valRes.isValid) {
    throw new Error(valRes.error);
  }

  const token = options.accessToken || getDriveAccessToken();
  if (!token) {
    throw new Error('OAuth Token Google Drive tidak ditemukan. Silakan hubungkan akun Google Drive Anda.');
  }

  const cleanCylNum = options.cylinderNumber.trim().toUpperCase() || 'GENERAL';
  const cleanCylId = options.cylinderId || cleanCylNum.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const now = new Date();
  const timestamp = now.getTime();
  const dateStr = now.toISOString();

  // Date format YYYYMMDD_HHMMSS
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const shortRand = Math.random().toString(36).substring(2, 6);
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';

  // File naming: TAB-0001_TRANSFER_20261009_143000_a83f.jpg
  const uniqueFileName = `${cleanCylNum}_${options.photoType}_${yyyy}${mm}${dd}_${hh}${min}${ss}_${shortRand}.${ext}`;
  const safeOriginalName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const categoryFolderName = getFolderCategoryName(options.photoType);
  const photoId = `PHOTO-${timestamp}-${shortRand.toUpperCase()}`;

  if (options.onProgress) options.onProgress(20);

  // 2. Get Google Drive Folder ID
  const folderId = await getOrCreateDriveFolderId(token, categoryFolderName);
  if (options.onProgress) options.onProgress(40);

  // 3. Perform Multipart Upload to Google Drive API v3
  const metadataJSON = {
    name: uniqueFileName,
    parents: [folderId],
    mimeType: file.type || 'image/jpeg',
    description: `Cylinder: ${cleanCylNum} | Type: ${options.photoType} | Uploaded by: ${options.user.email}`,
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
    `Content-Type: ${file.type || 'image/jpeg'}\r\n`,
    'Content-Transfer-Encoding: base64\r\n\r\n',
    arrayBufferToBase64(fileArrayBuffer),
    closeDelimiter,
  ], { type: `multipart/related; boundary=${boundary}` });

  if (options.onProgress) options.onProgress(60);

  const uploadRes = await fetch(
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

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    console.error('Google Drive Upload Failed:', errText);
    if (uploadRes.status === 401) {
      clearDriveAccessToken();
      throw new Error('Sesi OAuth Google Drive telah kedaluwarsa (Token 401). Silakan hubungkan akun Google Drive Anda kembali.');
    }
    throw new Error(`Upload foto ke Google Drive gagal (HTTP ${uploadRes.status}): ${errText}`);
  }

  const driveFileData = await uploadRes.json();
  const driveFileId = driveFileData.id;

  if (options.onProgress) options.onProgress(85);

  // Direct CDN view URL format for Google Drive files
  const driveViewUrl = `https://lh3.googleusercontent.com/d/${driveFileId}`;

  // 4. Save metadata to Firestore collection 'cylinder_photos'
  const photoMetadata: CylinderPhotoMetadata = {
    id: photoId,
    photoId,
    fileName: uniqueFileName,
    originalFileName: safeOriginalName,
    downloadUrl: driveViewUrl,
    driveFileId,
    driveViewUrl,
    folderCategory: categoryFolderName,
    cylinderId: cleanCylId,
    cylinderNumber: cleanCylNum,
    transactionId: options.transactionId || null,
    uploadedBy: options.user.displayName || options.user.email,
    uploadedByUid: options.user.uid,
    uploadedAt: dateStr,
    photoType: options.photoType,
    fileSizeBytes: file.size,
    contentType: file.type || 'image/jpeg',
    notes: options.notes?.trim() || '',
  };

  try {
    const photoDocRef = doc(db, 'cylinder_photos', photoId);
    await setDoc(photoDocRef, photoMetadata);
  } catch (firestoreErr) {
    console.warn('Could not save photo metadata to Firestore:', firestoreErr);
  }

  if (options.onProgress) options.onProgress(100);

  return {
    downloadUrl: driveViewUrl,
    metadata: photoMetadata,
  };
}

/**
 * ArrayBuffer to Base64 helper for multipart upload
 */
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Fetch photo records for a cylinder
 */
export async function getCylinderPhotosFromDrive(cylinderNumber: string): Promise<CylinderPhotoMetadata[]> {
  try {
    const cleanNum = cylinderNumber.trim().toUpperCase();
    const q = query(
      collection(db, 'cylinder_photos'),
      where('cylinderNumber', '==', cleanNum),
      limit(50)
    );
    const snap = await getDocs(q);
    const list: CylinderPhotoMetadata[] = [];
    snap.forEach((docSnap) => {
      list.push(docSnap.data() as CylinderPhotoMetadata);
    });

    list.sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
    return list;
  } catch (err) {
    console.warn('Could not fetch cylinder photos metadata:', err);
    return [];
  }
}
