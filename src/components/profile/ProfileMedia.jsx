import React, { useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ImagePlus, Images, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { COVER_STYLES, GALLERY_LIMIT, PHOTO_ALT_LIMIT, PHOTO_BYTES, PHOTO_EDGE } from './profileMedia.mjs';
import { useChangeProfileMedia } from './useProfileMedia';

const accept = 'image/jpeg,image/png,image/webp';
const sourceLimit = 12 * 1024 * 1024;
const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300';
const control = `inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-40 ${focus}`;

export async function prepareProfilePhoto(file) {
  if (!accept.split(',').includes(file.type) || !file.size) throw new Error('Choose a JPEG, PNG, or WebP photo.');
  if (file.size > sourceLimit) throw new Error('Choose a photo no larger than 12 MiB.');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, PHOTO_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#161216';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    if (blob?.type === 'image/jpeg' && blob.size <= PHOTO_BYTES) return blob;
  } catch {
    throw new Error('This photo could not be opened. Try a different image.');
  } finally {
    bitmap?.close();
  }
  throw new Error('This photo could not be reduced to 2 MiB. Try a smaller image.');
}

function CustomCoverImage({ url, fallback }) {
  const [failed, setFailed] = useState(false);
  const source = failed ? fallback : url;
  return source ? <img src={source} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} /> : null;
}

export function ProfileCover({ banner, coverStyle, customCover }) {
  const style = Object.hasOwn(COVER_STYLES, coverStyle) ? coverStyle : 'original';
  const fallback = style === 'original' ? banner : null;
  return <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: COVER_STYLES[style].background }}>
    {customCover?.url
      ? <CustomCoverImage key={customCover.id} url={customCover.url} fallback={fallback} />
      : fallback && <img src={fallback} alt="" className="h-full w-full object-cover" />}
    <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-black/20" />
  </div>;
}

function CustomCoverControls({ creatorId, cover }) {
  const hintId = useId();
  const fileId = useId();
  const input = useRef(null);
  const change = useChangeProfileMedia(creatorId);
  const [file, setFile] = useState(null);
  const [preparing, setPreparing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const busy = preparing || change.isPending;

  async function uploadCover(event) {
    event.preventDefault();
    if (!file || busy || confirmRemove) return;
    setPreparing(true);
    setError('');
    setNotice('');
    try {
      const body = await prepareProfilePhoto(file);
      await change.mutateAsync({ method: 'POST', coverId: cover?.id ?? 'new', body, headers: { 'Content-Type': body.type } });
      if (input.current) input.current.value = '';
      setFile(null);
      setNotice('Custom cover saved.');
    } catch (cause) {
      setError(cause.message);
    } finally {
      setPreparing(false);
    }
  }

  async function removeCover() {
    if (!cover || busy) return;
    setError('');
    setNotice('');
    try {
      await change.mutateAsync({ method: 'DELETE', coverId: cover.id });
      setConfirmRemove(false);
      setNotice('Custom cover removed. Your background is visible again.');
      input.current?.focus();
    } catch (cause) {
      setConfirmRemove(false);
      setError(cause.message);
    }
  }

  return <div className="mt-6 rounded-lg border border-white/15 bg-black/20 p-3 sm:p-4">
    <h2 className="text-xs font-semibold uppercase tracking-widest text-amber-200">Custom cover</h2>
    <p id={hintId} className="my-2 text-xs text-white/70">Use a wide JPEG, PNG, or WebP up to 12 MiB. This image is public and crops to fit the profile header.</p>
    <form onSubmit={uploadCover} className="flex flex-wrap items-end gap-3">
      <div className="min-w-0 flex-1 basis-48">
        <label htmlFor={fileId} className="mb-1 block text-sm font-semibold text-white">Choose a cover image</label>
        <input ref={input} id={fileId} type="file" accept={accept} aria-describedby={hintId} disabled={busy || confirmRemove}
          onChange={event => { setFile(event.target.files?.[0] ?? null); setError(''); setNotice(''); }}
          className={`block w-full rounded-md text-sm text-white/80 file:mr-2 file:rounded-md file:border-0 file:bg-amber-200 file:px-2 file:py-1.5 file:font-semibold file:text-stone-950 disabled:opacity-50 ${focus}`} />
      </div>
      <button type="submit" disabled={!file || busy || confirmRemove} className={control}>
        <ImagePlus aria-hidden="true" className="size-4" />{cover ? 'Replace cover' : 'Upload cover'}
      </button>
      {cover && !confirmRemove && <button type="button" disabled={busy} className={control} onClick={() => setConfirmRemove(true)}>
        <Trash2 aria-hidden="true" className="size-4" />Remove custom cover
      </button>}
    </form>
    {confirmRemove && cover && <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-white/85">
      <span>Remove this image and restore your background?</span>
      <button type="button" disabled={busy} className={control} onClick={removeCover}>Confirm cover removal</button>
      <button type="button" disabled={busy} className={control} onClick={() => setConfirmRemove(false)}>Keep cover</button>
    </div>}
    <p role="status" className="mt-1 text-sm text-amber-200">{busy ? confirmRemove ? 'Removing cover…' : 'Saving cover…' : notice}</p>
    {error && <p role="alert" className="mt-1 text-sm text-rose-300">{error}</p>}
  </div>;
}

export function ProfileCoverPicker({ creatorId, selected, cover }) {
  const change = useChangeProfileMedia(creatorId);
  return <>
    <CustomCoverControls creatorId={creatorId} cover={cover} />
    <fieldset disabled={change.isPending} className="mt-4 border-t border-white/10 pt-3">
      <legend className="float-left mb-2 w-full text-xs font-semibold uppercase tracking-widest text-amber-200">{cover ? 'Fallback background' : 'Cover background'}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Cover background styles">
        {Object.entries(COVER_STYLES).map(([value, style]) => (
          <button type="button" key={value} aria-pressed={selected === value} onClick={() => change.mutate({ method: 'PATCH', body: value })}
            className={`rounded-lg border p-1.5 text-left text-xs font-medium text-white hover:bg-white/10 disabled:opacity-60 ${focus} ${selected === value ? 'border-amber-300' : 'border-white/20'}`}>
            <span className="mb-1.5 block h-7 rounded" style={{ background: style.background }} />
            {style.label}{selected === value && <span aria-hidden="true"> ✓</span>}
          </button>
        ))}
      </div>
      <p role="status" className="mt-2 text-xs text-white/65">{change.isPending ? 'Saving background…' : change.isSuccess ? 'Background saved.' : cover ? 'Shown when no custom cover is available.' : 'Visible on your public profile.'}</p>
      {change.isError && <p role="alert" className="mt-1 text-sm text-rose-300">{change.error.message}</p>}
    </fieldset>
  </>;
}

function GalleryImage({ photo, label, enlarged }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="grid aspect-square w-full place-items-center rounded-lg bg-black/40 text-sm text-white/70">Photo unavailable</span>;
  return <img src={photo.url} alt={enlarged ? photo.alt || label : ''} loading={enlarged ? undefined : 'lazy'}
    referrerPolicy="no-referrer" onError={() => setFailed(true)}
    className={enlarged ? 'mx-auto max-h-[65dvh] w-full object-contain' : 'aspect-square w-full object-cover'} />;
}

export function ProfileGallery({ creatorId, media, editable = false }) {
  const titleId = useId();
  const hintId = useId();
  const fileId = useId();
  const altId = useId();
  const fileInput = useRef(null);
  const trigger = useRef(null);
  const heading = useRef(null);
  const [file, setFile] = useState(null);
  const [alt, setAlt] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const upload = useChangeProfileMedia(creatorId);
  const remove = useChangeProfileMedia(creatorId);
  const photos = media.data?.photos ?? [];
  const selected = photos.findIndex(photo => photo.id === selectedId);
  const photo = photos[selected];
  const busy = preparing || upload.isPending;
  const full = photos.length >= GALLERY_LIMIT;

  async function addPhoto(event) {
    event.preventDefault();
    if (!file || busy || full) return;
    setPreparing(true);
    setError('');
    setNotice('');
    try {
      const body = await prepareProfilePhoto(file);
      await upload.mutateAsync({ method: 'POST', body, headers: { 'Content-Type': body.type, 'X-Photo-Alt': encodeURIComponent(alt.trim()) } });
      fileInput.current.value = '';
      setFile(null);
      setAlt('');
      setNotice('Photo added to your public gallery.');
    } catch (cause) {
      setError(cause.message);
    } finally {
      setPreparing(false);
    }
  }

  async function removePhoto() {
    if (!photo || photo.legacy || remove.isPending) return;
    try {
      await remove.mutateAsync({ method: 'DELETE', photoId: photo.id });
      setSelectedId(null);
      setConfirmRemove(false);
      setNotice('Photo removed from your gallery.');
    } catch {
      return;
    }
  }

  function navigate(offset) {
    if (photos.length < 2 || remove.isPending) return;
    setConfirmRemove(false);
    setSelectedId(photos[(selected + offset + photos.length) % photos.length].id);
  }

  return <section aria-labelledby={titleId} className="ll-card mb-6 border border-white/10 bg-[#171517] p-4 sm:p-5">
    <div className="mb-4 flex items-center justify-between gap-3">
      <div>
        <div className="flex items-center gap-2 text-amber-300"><Images aria-hidden="true" className="size-4" /><span className="text-[10px] font-semibold uppercase tracking-[.23em]">Photo collection</span></div>
        <h2 ref={heading} tabIndex={-1} id={titleId} className="ll-heading mt-1 text-xl text-white">Profile gallery</h2>
      </div>
      {!!media.data && <span className="rounded-full border border-white/15 px-3 py-1 text-xs tabular-nums text-white/75" aria-label={`${photos.length} of ${GALLERY_LIMIT} photos`}>{photos.length} / {GALLERY_LIMIT}</span>}
    </div>
    {creatorId && media.isLoading && <p role="status" className="text-sm text-white/70">Loading gallery…</p>}
    {media.isError && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-rose-200">Could not load the gallery. <button type="button" onClick={() => media.refetch()} className={control}>Retry</button></div>}
    {media.data && !photos.length && <p className="rounded-lg border border-dashed border-white/15 px-4 py-6 text-sm text-white/65">{editable ? 'Start your collection with a moment you want people to see.' : 'No photos yet.'}</p>}
    {!creatorId && editable && <p className="text-sm text-white/70">Save your creator profile before adding photos.</p>}
    {photos.length > 0 && <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {photos.map((item, index) => <li key={item.id}>
        <button type="button" aria-haspopup="dialog" aria-label={`View photo ${index + 1}${item.alt ? `: ${item.alt}` : ''}`}
          className={`block w-full overflow-hidden rounded-lg border border-white/15 bg-black/30 hover:border-amber-300 ${focus}`}
          onClick={event => { trigger.current = event.currentTarget; remove.reset(); setSelectedId(item.id); setConfirmRemove(false); }}>
          <GalleryImage photo={item} label={`Photo ${index + 1}`} />
        </button>
      </li>)}
    </ul>}
    {editable && media.data && <form onSubmit={addPhoto} className="mt-4 border-t border-white/10 pt-4">
      <fieldset disabled={busy || full} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="min-w-0 space-y-2">
          <label htmlFor={fileId} className="block text-sm font-semibold text-white">Choose a public photo</label>
          <input ref={fileInput} id={fileId} type="file" accept={accept} aria-describedby={hintId} onChange={event => { setFile(event.target.files?.[0] ?? null); setError(''); setNotice(''); }}
            className={`block w-full rounded-md text-sm text-white/80 file:mr-2 file:rounded-md file:border-0 file:bg-amber-200 file:px-2 file:py-1.5 file:font-semibold file:text-stone-950 disabled:opacity-50 ${focus}`} />
          <label htmlFor={altId} className="block text-xs text-white/80">Photo description (optional, for screen readers)</label>
          <input id={altId} value={alt} onChange={event => setAlt(event.target.value)} maxLength={PHOTO_ALT_LIMIT} className={`w-full rounded-md border border-white/20 bg-black/30 px-3 py-2 text-sm text-white ${focus}`} />
        </div>
        <button type="submit" disabled={!file} className={control}><ImagePlus aria-hidden="true" className="size-4" />{busy ? 'Adding photo…' : 'Add photo'}</button>
      </fieldset>
      <p id={hintId} className="mt-2 text-xs text-white/65">{full ? 'Gallery full. Remove a photo to make room.' : 'JPEG, PNG, or WebP up to 12 MiB. Photos are resized for the gallery.'}</p>
      {photos.some(item => item.legacy) && <p className="mt-1 text-xs text-white/65">Existing photos count toward the limit and can’t be removed here.</p>}
    </form>}
    <p role="status" className="text-sm text-amber-200">{busy ? 'Preparing and uploading your photo…' : notice}</p>
    {error && <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p>}
    <Dialog open={Boolean(photo)} onOpenChange={open => { if (!open) setSelectedId(null); }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-4xl rounded-xl border-white/20 bg-[#151317] text-white"
        onCloseAutoFocus={event => { event.preventDefault(); (trigger.current?.isConnected ? trigger.current : heading.current)?.focus(); }}
        onKeyDown={event => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            navigate(event.key === 'ArrowLeft' ? -1 : 1);
          }
        }}>
        <DialogTitle>Gallery photo</DialogTitle>
        <DialogDescription className="text-white/70" aria-live="polite">{photo ? `Photo ${selected + 1} of ${photos.length}` : ''}</DialogDescription>
        {photo && <GalleryImage key={photo.id} photo={photo} label={`Gallery photo ${selected + 1}`} enlarged />}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            <button type="button" disabled={photos.length < 2 || remove.isPending} className={control} onClick={() => navigate(-1)}><ChevronLeft aria-hidden="true" className="size-4" />Previous</button>
            <button type="button" disabled={photos.length < 2 || remove.isPending} className={control} onClick={() => navigate(1)}>Next<ChevronRight aria-hidden="true" className="size-4" /></button>
          </div>
          {editable && photo && !photo.legacy && !confirmRemove && <button type="button" className={control} onClick={() => { remove.reset(); setConfirmRemove(true); }}><Trash2 aria-hidden="true" className="size-4" />Remove photo</button>}
        </div>
        {confirmRemove && photo && <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Remove this photo from your public gallery?</span>
          <button type="button" disabled={remove.isPending} className={control} onClick={removePhoto}>{remove.isPending ? 'Removing…' : 'Confirm removal'}</button>
          <button type="button" disabled={remove.isPending} className={control} onClick={() => setConfirmRemove(false)}>Cancel</button>
        </div>}
        {remove.isError && <p role="alert" className="text-sm text-rose-300">{remove.error.message}</p>}
      </DialogContent>
    </Dialog>
  </section>;
}
