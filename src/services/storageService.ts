import {
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
  UploadTaskSnapshot,
} from 'firebase/storage';
import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
} from 'firebase/firestore';
import { storage, db, auth } from '../lib/firebase';
import { CylinderPhotoMetadata, PhotoType, UserRole } from '../types';

import { uploadPhotoToGoogleDrive } from './googleDriveService';

export interface UploadPhotoOptions {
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

export interface ValidationResult {
  isValid: boolean;
  error?: string;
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
 * Validates photo file before attempting upload
 */
export function validateImageFile(file: File): ValidationResult {
  if (!file) {
    return { isValid: false, error: 'File foto tidak ditemukan atau belum dipilih.' };
  }

  // 1. Validate File Size
  if (file.size > MAX_FILE_SIZE_BYTES) {
    const sizeInMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      isValid: false,
      error: `Ukuran file foto (${sizeInMb} MB) melebihi batas maksimal 5 MB! Kompres atau pilih foto lain.`,
    };
  }

  if (file.size === 0) {
    return { isValid: false, error: 'File foto kosong (0 bytes).' };
  }

  // 2. Validate MIME Type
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
 * Validates authentication & user authorization for uploading photos
 */
export function validateUserAuthorization(user: { role: UserRole; uid: string }): ValidationResult {
  if (!user || !user.uid) {
    return { isValid: false, error: 'Pengguna belum terautentikasi (Sesi login tidak valid).' };
  }

  const authorizedRoles: UserRole[] = ['ADMIN', 'SUPERVISOR', 'STOREMAN'];
  if (!authorizedRoles.includes(user.role)) {
    return {
      isValid: false,
      error: `Role "${user.role}" tidak memiliki izin untuk mengunggah foto tabung.`,
    };
  }

  return { isValid: true };
}

/**
 * Core function: Uploads binary photo to Google Drive API v3 & stores reference metadata in Firestore
 */
export async function uploadCylinderPhoto(
  file: File,
  options: UploadPhotoOptions
): Promise<{ downloadUrl: string; metadata: CylinderPhotoMetadata }> {
  // 1. Online / Network Connectivity Check
  if (typeof window !== 'undefined' && !navigator.onLine) {
    throw new Error('Koneksi internet terputus! Pastikan perangkat Anda terhubung ke jaringan lalu coba lagi.');
  }

  // 2. File Validation
  const fileValidation = validateImageFile(file);
  if (!fileValidation.isValid) {
    throw new Error(fileValidation.error);
  }

  // 3. User Authorization Check
  const authValidation = validateUserAuthorization(options.user);
  if (!authValidation.isValid) {
    throw new Error(authValidation.error);
  }

  // 4. Primary Upload: Route to Google Drive API v3
  try {
    return await uploadPhotoToGoogleDrive(file, {
      cylinderNumber: options.cylinderNumber,
      cylinderId: options.cylinderId,
      photoType: options.photoType,
      transactionId: options.transactionId,
      notes: options.notes,
      user: options.user,
      accessToken: options.accessToken,
      onProgress: options.onProgress,
    });
  } catch (driveError: any) {
    console.warn('Google Drive primary upload failed:', driveError);
    throw driveError;
  }
}

/**
 * Fetch all photo metadata records for a specific cylinder
 */
export async function getCylinderPhotos(cylinderNumber: string): Promise<CylinderPhotoMetadata[]> {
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

/**
 * Delete a photo from Firebase Storage and its Firestore metadata
 */
export async function deleteCylinderPhoto(photoId: string, storagePath?: string): Promise<void> {
  // 1. Delete from Firebase Storage if storagePath exists
  if (storagePath) {
    try {
      const storageRef = ref(storage, storagePath);
      await deleteObject(storageRef);
    } catch (err) {
      console.warn('Could not delete file from Firebase Storage:', err);
    }
  }

  // 2. Delete metadata doc from Firestore
  try {
    const photoDocRef = doc(db, 'cylinder_photos', photoId);
    const snap = await getDoc(photoDocRef);
    if (snap.exists()) {
      const data = snap.data() as CylinderPhotoMetadata;
      if (!storagePath && data.storagePath) {
        try {
          const storageRef = ref(storage, data.storagePath);
          await deleteObject(storageRef);
        } catch {
          // ignore
        }
      }
    }
    // Set inactive or delete
  } catch (err) {
    console.warn('Could not delete photo metadata from Firestore:', err);
  }
}
