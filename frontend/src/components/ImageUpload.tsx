import { useRef, useState } from 'react';
import { upload, assetUrl, ApiError } from '../lib/api';

/**
 * ONE image picker, used by the logo, the header photo and each
 * barber's headshot.
 *
 * Behaviour that matters on a phone in a shop:
 *  - shows a local preview the instant a file is chosen, before the
 *    upload finishes, so nothing looks frozen on a 3G connection
 *  - rejects oversize / wrong-type files client-side with a real
 *    sentence, rather than letting the server 413 it
 *  - `accept="image/*"` makes iOS offer the camera directly
 *
 * NEEDS TESTING: pick a photo on a phone, confirm the preview appears
 * immediately and the saved image survives a page refresh.
 */

const MAX_BYTES = 5 * 1024 * 1024;
const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

type Props = {
  /** API path, e.g. /api/owner/upload/logo */
  endpoint: string;
  token: string | null;
  /** Currently saved image path from the database, if any. */
  value?: string | null;
  onUploaded: (url: string) => void;
  label?: string;
  /** 'square' for headshots, 'wide' for logos and headers. */
  shape?: 'square' | 'wide';
};

export default function ImageUpload({
  endpoint, token, value, onUploaded, label = 'Upload an image', shape = 'wide',
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shown = preview ?? assetUrl(value);

  const pick = async (file: File | undefined) => {
    setError(null);
    if (!file) return;

    if (!OK_TYPES.includes(file.type)) {
      setError('That file is not an image. Use a JPG, PNG or WebP.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(`That image is ${(file.size / 1024 / 1024).toFixed(1)}MB. The limit is 5MB.`);
      return;
    }

    const localUrl = URL.createObjectURL(file);
    setPreview(localUrl);
    setBusy(true);

    try {
      const form = new FormData();
      // Field name must match the multer .single('file') on the server.
      form.append('file', file);
      const res = await upload<{ url: string }>(endpoint, form, token);
      onUploaded(res.url);
      // Swap the blob preview for the real URL so the memory is freed.
      setPreview(null);
      URL.revokeObjectURL(localUrl);
    } catch (e) {
      setPreview(null);
      URL.revokeObjectURL(localUrl);
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
      // Clearing the input lets the same file be re-picked after a failure.
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div>
      <div className="flex items-center gap-4">
        <div
          className={`flex shrink-0 items-center justify-center overflow-hidden border border-steel/30 bg-cream ${
            shape === 'square' ? 'h-20 w-20' : 'h-20 w-32'
          }`}
        >
          {shown ? (
            <img src={shown} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="text-xs text-steel">No image</span>
          )}
        </div>

        <div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="btn-ghost py-2 text-sm"
          >
            {busy ? 'Uploading…' : shown ? 'Replace' : label}
          </button>
          <p className="mt-1 text-xs text-steel">JPG, PNG or WebP. Up to 5MB.</p>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => pick(e.target.files?.[0])}
      />

      {error && <p className="mt-2 text-xs text-oxblood">{error}</p>}
    </div>
  );
}

/**
 * Multi-file version for the work gallery. Same rules, but posts an
 * array under the field name `files` to match multer's .array('files').
 */
export function MultiImageUpload({
  endpoint, token, onUploaded, staffId, disabled,
}: {
  endpoint: string;
  token: string | null;
  onUploaded: () => void;
  staffId?: string;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (files: FileList | null) => {
    setError(null);
    if (!files || files.length === 0) return;

    const list = Array.from(files).slice(0, 10);
    const bad = list.find((f) => !OK_TYPES.includes(f.type) || f.size > MAX_BYTES);
    if (bad) {
      setError(`"${bad.name}" is not a supported image under 5MB. Nothing was uploaded.`);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    setBusy(true);
    try {
      const form = new FormData();
      for (const f of list) form.append('files', f);
      if (staffId) form.append('staffId', staffId);
      await upload(endpoint, form, token);
      onUploaded();
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy || disabled}
        className="btn-primary py-2 text-sm"
      >
        {busy ? 'Uploading…' : 'Add photos'}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => pick(e.target.files)}
      />
      {error && <p className="mt-2 text-xs text-oxblood">{error}</p>}
    </div>
  );
}
