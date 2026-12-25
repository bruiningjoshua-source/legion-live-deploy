export const GALLERY_LIMIT = 20;
export const PHOTO_BYTES = 2 * 1024 * 1024;
export const PHOTO_EDGE = 1600;
export const PHOTO_ALT_LIMIT = 160;
export const PROFILE_MEDIA_URL = '/.netlify/functions/profile-media';

export const COVER_STYLES = {
  original: { label: 'Original', background: 'linear-gradient(115deg, #392b21, #201c20 55%, #51381f)' },
  ember: { label: 'Ember', background: 'repeating-linear-gradient(125deg, transparent 0 24px, #ffc56819 25px 26px), radial-gradient(ellipse at 75% 10%, #965225, #381b25 58%, #161216)' },
  midnight: { label: 'Midnight', background: 'repeating-linear-gradient(125deg, transparent 0 24px, #98aaf819 25px 26px), radial-gradient(ellipse at 75% 10%, #434d92, #25233e 58%, #13131e)' },
  laurel: { label: 'Laurel', background: 'repeating-linear-gradient(125deg, transparent 0 24px, #c8e39719 25px 26px), radial-gradient(ellipse at 75% 10%, #577342, #212f27 58%, #11181b)' },
};

export function profileMediaUrl(creatorId, photoId, coverId) {
  const params = new URLSearchParams({ creator: creatorId });
  if (photoId) params.set('photo', photoId);
  if (coverId) params.set('cover', coverId);
  return `${PROFILE_MEDIA_URL}?${params}`;
}
