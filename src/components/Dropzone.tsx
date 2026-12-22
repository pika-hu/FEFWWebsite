import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';

interface DropzoneProps {
  onImageFile: (file: File) => void;
}

export function Dropzone({ onImageFile }: DropzoneProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) onImageFile(file);
          break;
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [onImageFile]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onImageFile(file);
    // Reset value so picking the same file again still triggers onChange
    e.target.value = '';
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onImageFile(file);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => fileInputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          fileInputRef.current?.click();
        }
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition group ${
        isDragging
          ? 'border-amber-400 bg-[#152a32]'
          : 'border-[#2b4c58] hover:border-amber-400/80 bg-[#102026]/70'
      }`}
    >
      <div className="flex flex-col items-center justify-center gap-1.5">
        <p className="text-sm font-medium text-slate-200 group-hover:text-amber-300 transition">
          Paste screenshot (
          <kbd className="px-1.5 py-0.5 bg-[#1b333c] border border-[#325866] rounded text-xs text-amber-200">
            Ctrl+V
          </kbd>
          ), drag &amp; drop, or click to browse
        </p>
        <p className="text-xs text-slate-400">
          Automatically normalizes 720p / 1080p / 4K screenshots and crops the upper unit card
        </p>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  );
}
