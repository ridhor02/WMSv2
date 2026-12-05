import React from 'react';

interface Props {
  cylinderNumber?: string;
  photoType?: string;
  existingPhotoUrl?: string | null;
  transactionId?: string | null;
  onPhotoUploaded?: (downloadUrl: string, metadata: any) => void;
  onPhotoRemoved?: () => void;
  onPreviewPhoto?: (url: string, title: string) => void;
  disabled?: boolean;
  label?: string;
  required?: boolean;
  notes?: string;
}

export const CylinderPhotoUploader: React.FC<Props> = () => {
  return null;
};
