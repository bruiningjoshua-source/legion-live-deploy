import { useState } from 'react';
import { Gamepad2 } from 'lucide-react';

const IGDB_IMAGE = /^https:\/\/images\.igdb\.com\/igdb\/image\/upload\/(t_cover_big|t_720p)\/[a-zA-Z0-9_-]+\.jpg$/;

function ThumbnailImage({ sources, className }) {
  const [attempt, setAttempt] = useState(0);
  const src = sources[attempt];

  if (!src) {
    return (
      <div aria-hidden="true" className={`${className} grid place-items-center bg-stone-900`}>
        <Gamepad2 className="h-1/2 w-1/2 max-h-10 max-w-10 text-white/20" />
      </div>
    );
  }

  return (
    <img
      key={src}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      className={`${className} object-cover`}
      onError={() => setAttempt(current => current === attempt ? current + 1 : current)}
    />
  );
}

export default function GameThumbnail({ coverUrl, screenshotUrl, className }) {
  const sources = [...new Set([coverUrl, screenshotUrl].filter(Boolean))].flatMap(url => (
    IGDB_IMAGE.test(url) ? [`/.netlify/images?url=${encodeURIComponent(url)}&w=320`, url] : [url]
  ));

  return <ThumbnailImage key={JSON.stringify(sources)} sources={sources} className={className} />;
}
