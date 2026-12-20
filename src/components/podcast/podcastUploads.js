import { base44 } from '@/api/base44Client';

export async function uploadPodcastFile(file, kind) {
  const extension = kind === 'audio' ? /\.(mp3|wav|m4a|aac|ogg|opus|flac|webm|mp4)$/i : /\.(png|jpe?g|webp|gif|avif|bmp|heic)$/i;
  if (!file.size || !(file.type.startsWith(`${kind}/`) || extension.test(file.name))) {
    throw new Error(`Choose a non-empty ${kind} file.`);
  }
  let result;
  try {
    result = await base44.integrations.Core.UploadFile({ file });
  } catch {
    throw new Error(`Could not upload ${kind}. Try again.`);
  }
  if (!result?.file_url) throw new Error(`Could not upload ${kind}. Try again.`);
  return result.file_url;
}

export function readAudioDuration(file) {
  return new Promise(resolve => {
    const audio = document.createElement('audio');
    const source = URL.createObjectURL(file);
    const finish = duration => {
      clearTimeout(timeout);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(source);
      resolve(Number.isFinite(duration) ? Math.round(duration) : 0);
    };
    const timeout = setTimeout(() => finish(0), 3000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => finish(audio.duration);
    audio.onerror = () => finish(0);
    audio.src = source;
  });
}
