import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle, UploadSimple } from '@phosphor-icons/react';
import {
  defaultPortraitPreset,
  isPortraitPreset,
  portraitAsset,
  portraitPresets,
  type PortraitPresetId,
} from '../../../shared/characterProfile';
import './profile-beta.css';

export type PortraitValue = {
  portraitPresetId?: string;
  portraitStorageId?: string;
  portraitUrl?: string;
};

export type PortraitUploadResult = {
  portraitStorageId: string;
  portraitUrl: string;
};

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_ZOOM = 3;

const presetSrc = (id: PortraitPresetId) =>
  `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}${portraitAsset(id)}`;

type CropDraft = {
  file: File;
  objectUrl: string;
  naturalWidth: number;
  naturalHeight: number;
};

function decodeImageSize(
  objectUrl: string,
): Promise<{ naturalWidth: number; naturalHeight: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () =>
      resolve({ naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight });
    img.onerror = () => reject(new Error('image decode failed'));
    img.src = objectUrl;
  });
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function PortraitPicker({
  value,
  onChange,
  onUpload,
  wizard = false,
  onDraftChange,
}: {
  wizard?: boolean;
  onDraftChange?: (pending: boolean) => void;
  value: PortraitValue;
  onChange: (value: PortraitValue) => void;
  onUpload: (
    bytes: ArrayBuffer,
    crop: { x: number; y: number; size: number },
  ) => Promise<PortraitUploadResult>;
}) {
  const { i18n } = useTranslation();
  const en = (i18n.resolvedLanguage ?? 'en').startsWith('en');
  const c = (zh: string, enText: string) => (en ? enText : zh);

  const uploadedSelected = Boolean(value.portraitStorageId);
  const selectedPreset: PortraitPresetId = isPortraitPreset(value.portraitPresetId)
    ? value.portraitPresetId
    : defaultPortraitPreset;
  const presetName = (preset: (typeof portraitPresets)[number]) =>
    en ? preset.nameEn : preset.nameZh;

  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState<CropDraft | null>(null);
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef<CropDraft | null>(null);
  draftRef.current = draft;
  useEffect(() => {
    onDraftChange?.(Boolean(draft) || busy);
  }, [draft, busy, onDraftChange]);

  useEffect(() => {
    return () => {
      if (draftRef.current) URL.revokeObjectURL(draftRef.current.objectUrl);
    };
  }, []);

  function clearDraft() {
    if (draftRef.current) URL.revokeObjectURL(draftRef.current.objectUrl);
    setDraft(null);
    setZoom(1);
    setPanX(0);
    setPanY(0);
  }

  const currentSrc =
    uploadedSelected && value.portraitUrl ? value.portraitUrl : presetSrc(selectedPreset);
  const currentLabel = uploadedSelected
    ? c('已上传的头像', 'Uploaded portrait')
    : presetName(portraitPresets.find((p) => p.id === selectedPreset)!);

  const cropPx = draft ? Math.min(draft.naturalWidth, draft.naturalHeight) / zoom : 0;
  const maxOffsetX = draft ? Math.max(draft.naturalWidth - cropPx, 0) : 0;
  const maxOffsetY = draft ? Math.max(draft.naturalHeight - cropPx, 0) : 0;
  const offsetX = draft ? clamp(panX, 0, maxOffsetX) : 0;
  const offsetY = draft ? clamp(panY, 0, maxOffsetY) : 0;

  async function handleFilePicked(file: File | undefined) {
    if (!file) return;
    setError('');
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError(
        c('仅支持 JPEG、PNG 或 WebP 图片。', 'Only JPEG, PNG, or WebP images are supported.'),
      );
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(c('图片不能超过 5MB。', 'The image must be 5MB or smaller.'));
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    try {
      const size = await decodeImageSize(objectUrl);
      if (!size.naturalWidth || !size.naturalHeight) throw new Error('empty image');
      if (draftRef.current) URL.revokeObjectURL(draftRef.current.objectUrl);
      setDraft({ file, objectUrl, ...size });
      setZoom(1);
      setPanX((size.naturalWidth - Math.min(size.naturalWidth, size.naturalHeight)) / 2);
      setPanY((size.naturalHeight - Math.min(size.naturalWidth, size.naturalHeight)) / 2);
      setExpanded(true);
    } catch {
      URL.revokeObjectURL(objectUrl);
      setError(
        c('无法读取这张图片，请换一张试试。', 'Could not read this image. Please try another one.'),
      );
    }
  }

  async function handleUpload() {
    if (!draft || busy) return;
    setBusy(true);
    setError('');
    try {
      const denom = Math.max(draft.naturalWidth, draft.naturalHeight);
      const bytes = await draft.file.arrayBuffer();
      const result = await onUpload(bytes, {
        x: offsetX / denom,
        y: offsetY / denom,
        size: cropPx / denom,
      });
      onChange({
        portraitStorageId: result.portraitStorageId,
        portraitUrl: result.portraitUrl,
      });
      clearDraft();
    } catch {
      setError(
        c(
          '上传失败，你之前的头像保持不变，可以再试一次。',
          'Upload failed. Your previous portrait was kept. Please try again.',
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`pb-portrait${wizard ? ' cw-portrait' : ''}`} data-testid="portrait-picker">
      {(!wizard || uploadedSelected) && (
        <div className="pb-portrait-head">
          <span className="pb-portrait-label" id="pb-portrait-heading">
            {c('头像', 'Portrait')}
          </span>
          <img
            className="pb-portrait-preview"
            src={currentSrc}
            alt={currentLabel}
            width={72}
            height={72}
          />
          <button
            type="button"
            className="pb-link-button"
            aria-expanded={expanded}
            aria-controls="pb-portrait-options"
            onClick={() => setExpanded((old) => !old)}
          >
            {expanded
              ? c('收起头像选项', 'Hide portrait options')
              : c('更换头像（8 款预设或上传）', 'Change portrait (8 presets or upload)')}
          </button>
        </div>
      )}
      {(expanded || wizard) && (
        <div className="pb-portrait-options" id="pb-portrait-options">
          <div
            className="pb-portrait-grid"
            role="group"
            aria-label={c('头像', 'Portrait')}
            data-testid="portrait-preset-grid"
          >
            {portraitPresets.map((preset) => {
              const isSelected = !uploadedSelected && selectedPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`pb-portrait-preset${isSelected ? ' pb-selected' : ''}`}
                  aria-pressed={isSelected}
                  aria-label={`${c('头像', 'Portrait')} ${presetName(preset)}`}
                  disabled={busy}
                  onClick={() => {
                    onChange({ portraitPresetId: preset.id });
                    if (draft) clearDraft();
                    setError('');
                  }}
                >
                  <img src={presetSrc(preset.id)} alt="" width={56} height={56} />
                  <span>{presetName(preset)}</span>
                  {wizard && isSelected && (
                    <CheckCircle className="cw-selected-icon" size={25} weight="fill" aria-hidden />
                  )}
                </button>
              );
            })}
          </div>
          <div className="pb-portrait-upload">
            <label className="pb-file-label" htmlFor="pb-portrait-file">
              {c('上传照片（JPEG / PNG / WebP，≤5MB）', 'Upload a photo (JPEG / PNG / WebP, ≤5MB)')}
            </label>
            <input
              ref={fileInputRef}
              id="pb-portrait-file"
              className="pb-file-input"
              type="file"
              accept={ACCEPTED_TYPES.join(',')}
              aria-label={c('上传头像照片', 'Upload portrait photo')}
              disabled={busy}
              hidden
              onChange={(e) => {
                void handleFilePicked(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="pb-button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              {wizard && <UploadSimple size={21} aria-hidden />}
              {wizard
                ? c('上传头像', 'Upload portrait')
                : c('上传头像照片', 'Upload portrait photo')}
            </button>
          </div>
          {draft && (
            <div className="pb-crop" data-testid="portrait-crop-editor">
              <p className="pb-crop-title">{c('调整方形裁剪范围', 'Adjust the square crop')}</p>
              <div className="pb-crop-frame" role="img" aria-label={c('裁剪预览', 'Crop preview')}>
                <img
                  src={draft.objectUrl}
                  alt=""
                  style={{
                    width: `${(draft.naturalWidth / cropPx) * 100}%`,
                    height: `${(draft.naturalHeight / cropPx) * 100}%`,
                    left: `${(-offsetX / cropPx) * 100}%`,
                    top: `${(-offsetY / cropPx) * 100}%`,
                  }}
                />
              </div>
              <label className="pb-slider-label" htmlFor="pb-crop-zoom">
                {c('缩放', 'Zoom')}
                <input
                  id="pb-crop-zoom"
                  type="range"
                  min={1}
                  max={MAX_ZOOM}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => {
                    const nextZoom = Number(e.target.value);
                    setZoom(nextZoom);
                    const nextCrop = Math.min(draft.naturalWidth, draft.naturalHeight) / nextZoom;
                    setPanX((old) => clamp(old, 0, Math.max(draft.naturalWidth - nextCrop, 0)));
                    setPanY((old) => clamp(old, 0, Math.max(draft.naturalHeight - nextCrop, 0)));
                  }}
                />
              </label>
              <label className="pb-slider-label" htmlFor="pb-crop-x">
                {c('水平位置', 'Horizontal position')}
                <input
                  id="pb-crop-x"
                  type="range"
                  min={0}
                  max={Math.max(maxOffsetX, 0)}
                  step={1}
                  value={offsetX}
                  disabled={maxOffsetX <= 0}
                  onChange={(e) => setPanX(Number(e.target.value))}
                />
              </label>
              <label className="pb-slider-label" htmlFor="pb-crop-y">
                {c('垂直位置', 'Vertical position')}
                <input
                  id="pb-crop-y"
                  type="range"
                  min={0}
                  max={Math.max(maxOffsetY, 0)}
                  step={1}
                  value={offsetY}
                  disabled={maxOffsetY <= 0}
                  onChange={(e) => setPanY(Number(e.target.value))}
                />
              </label>
              <div className="pb-crop-actions">
                <button
                  type="button"
                  className="pb-button-primary"
                  disabled={busy}
                  onClick={() => void handleUpload()}
                >
                  {busy ? c('上传中…', 'Uploading…') : c('使用这张照片', 'Use this photo')}
                </button>
                <button type="button" className="pb-button" disabled={busy} onClick={clearDraft}>
                  {c('取消', 'Cancel')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {error && (
        <p className="pb-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
