import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { sortImageFilesNaturally } from '../types/batch';

interface DropzoneProps {
  onImageFile: (file: File) => void;
  onImageFiles?: (files: File[]) => void;
  disabled?: boolean;
  pasteEnabled?: boolean;
}

export function Dropzone({
  onImageFile,
  onImageFiles,
  disabled = false,
  pasteEnabled = true,
}: DropzoneProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const emitFiles = (rawFiles: File[]) => {
    if (disabled) return;
    const images = sortImageFilesNaturally(
      rawFiles.filter((f) => f.type.startsWith('image/')),
    );
    if (images.length === 0) return;

    if (images.length > 1 && onImageFiles) {
      onImageFiles(images);
    } else {
      onImageFile(images[0]);
    }
  };

  useEffect(() => {
    if (!pasteEnabled) return;

    const handlePaste = (e: ClipboardEvent) => {
      if (disabled) return;
      const items = e.clipboardData?.items || [];
      const pasted: File[] = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) pasted.push(file);
        }
      }
      if (pasted.length > 1 && onImageFiles) {
        onImageFiles(sortImageFilesNaturally(pasted));
      } else if (pasted.length === 1) {
        onImageFile(pasted[0]);
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [disabled, pasteEnabled, onImageFile, onImageFiles]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    emitFiles(files);
    // Reset value so picking the same file(s) again still triggers onChange
    e.target.value = '';
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!disabled) setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
    emitFiles(files);
  };

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      onClick={() => {
        if (!disabled) fileInputRef.current?.click();
      }}
      onKeyDown={(e) => {
        if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          fileInputRef.current?.click();
        }
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`border-2 border-dashed rounded-xl p-5 text-center transition group ${
        disabled
          ? 'opacity-50 pointer-events-none border-[#233e48] bg-[#102026]/50'
          : isDragging
            ? 'cursor-pointer border-amber-400 bg-[#152a32]'
            : 'cursor-pointer border-[#2b4c58] hover:border-amber-400/80 bg-[#102026]/70'
      }`}
    >
      <div className="flex flex-col items-center justify-center gap-1.5">
        <p className="text-sm font-medium text-slate-200 group-hover:text-amber-300 transition">
          Paste screenshot (
          <kbd className="px-1.5 py-0.5 bg-[#1b333c] border border-[#325866] rounded text-xs text-amber-200">
            Ctrl+V
          </kbd>
          ), drag &amp; drop one or multiple images, or click to browse
        </p>
        <p className="text-xs text-slate-400">
          Drop multiple screenshots to calibrate on Image 1 and batch-process the rest automatically
        </p>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        disabled={disabled}
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  );
}
