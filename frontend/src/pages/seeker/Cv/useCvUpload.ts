import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ApiError, api } from '@/api/client';
import type { CvOut } from '@/types/cv';

const MAX_BYTES = 5 * 1024 * 1024;
export const carriesFiles = (e: { dataTransfer: DataTransfer | null }) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
const looksLikePdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

/**
 * CV upload from the hidden file input (`fileRef`, opened by `pick`) or a drop: one PDF up to 5 MB, checked here before it is
 * sent. While mounted, a file dropped anywhere else on the page is refused rather than opened by the browser.
 */
export function useCvUpload(onUploaded: (cv: CvOut) => void) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const pick = () => fileRef.current?.click();
  const upload = async (file: File) => {
    setUploadError(null);
    if (file.size > MAX_BYTES) {
      setUploadError(new ApiError(422, 'CV_TOO_LARGE', ''));
      return;
    }
    setUploading(true);
    try {
      onUploaded(await api.uploadCv(file));
    } catch (err) {
      setUploadError(err);
    } finally {
      setUploading(false);
    }
  };
  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void upload(file);
  };
  const onDropFiles = (files: File[]) => {
    if (files.length !== 1) return setUploadError(new ApiError(0, 'CV_ONE_FILE', ''));
    if (!looksLikePdf(files[0])) return setUploadError(new ApiError(422, 'CV_NOT_PDF', ''));
    void upload(files[0]);
  };

  useEffect(() => {
    const onDragOver = (e: globalThis.DragEvent) => {
      if (!carriesFiles(e) || e.defaultPrevented) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
    };
    const onDrop = (e: globalThis.DragEvent) => {
      if (carriesFiles(e) && !e.defaultPrevented) e.preventDefault();
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  return { fileRef, pick, onFile, onDropFiles, uploading, uploadError };
}
