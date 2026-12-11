import React from 'react';
import { Check, Eye, Minimize2, PictureInPicture2, Plus, Share2, Square, X, Zap } from 'lucide-react';

const iconButton = 'grid size-10 shrink-0 place-items-center rounded-lg text-white/80 hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300 disabled:opacity-40';

export default function BigoStreamTopBar({
  creator, stream, isHost, isFollowing, onFollowClick, onClose, onEndLive, endingLive, onShare, onMinimize,
  onPictureInPicture, onBoost, boosting, viewerCount = 0, onAvatarClick, onViewerListClick,
  children, details,
}) {
  const creatorName = creator?.display_name || 'Creator';
  const boostActive = stream?.boosted_until && new Date(stream.boosted_until) > new Date();

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-30 mx-auto max-w-screen-xl px-2 sm:px-5"
      style={{ paddingTop: 'max(8px, env(safe-area-inset-top))' }}>
      <div className="pointer-events-auto rounded-xl border border-white/10 bg-[#161513]/95 px-2 text-white shadow-lg sm:px-3">
        <div className="flex min-h-14 items-center gap-1 sm:gap-2">
          {creator && (
            <button type="button" onClick={onAvatarClick} aria-label={`View ${creatorName}'s profile`}
              className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full border border-white/15 bg-amber-300/10 text-sm font-bold text-amber-200">
              {creator.avatar_url ? <img src={creator.avatar_url} alt="" className="size-full object-cover" /> : creatorName[0]}
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold" title={stream?.title}>{stream?.title || creatorName}</h1>
            {stream?.title && <p className="truncate text-xs text-white/60">{creatorName}</p>}
          </div>
          <button type="button" onClick={onShare} aria-label="Share stream" title="Share stream" className={iconButton}><Share2 className="size-4" /></button>
          <button type="button" onClick={onMinimize} aria-label="Minimize stream" title="Minimize stream" className={iconButton}><Minimize2 className="size-4" /></button>
          {onEndLive ? (
            <button type="button" onClick={onEndLive} disabled={endingLive} aria-haspopup="dialog"
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-400/35 bg-red-500/15 px-2.5 text-xs font-semibold text-red-100 hover:bg-red-500/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-300 disabled:opacity-50">
              <Square aria-hidden="true" className="size-3 fill-current" /> End Stream
            </button>
          ) : (
            <button type="button" onClick={onClose} aria-label="Leave stream" title="Leave stream" className={iconButton}><X className="size-5" /></button>
          )}
        </div>
        <div className="flex min-h-10 flex-wrap items-center gap-x-1 border-t border-white/10">
          <span className="inline-flex items-center gap-1.5 rounded bg-red-500/15 px-2 py-1 font-mono text-[10px] font-semibold tracking-wider text-red-200">
            <span className="size-1.5 rounded-full bg-red-400" /> LIVE
          </span>
          <button type="button" onClick={onViewerListClick} aria-label={`View viewers, ${viewerCount} watching`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-1.5 text-xs tabular-nums text-white/80 hover:bg-white/10">
            <Eye className="size-4" /> {viewerCount}
          </button>
          <div className="ml-auto flex items-center">
            {creator && (isHost ? (
              <button type="button" onClick={onBoost} disabled={boosting || boostActive}
                aria-label={boostActive ? 'Stream boosted' : 'Boost stream for 20 minutes'} title={boostActive ? 'Stream boosted' : 'Boost stream'} className={iconButton}>
                <Zap className="size-4 text-amber-300" fill={boostActive ? 'currentColor' : 'none'} />
              </button>
            ) : (
              <button type="button" onClick={onFollowClick} aria-label={isFollowing ? 'Unfollow creator' : 'Follow creator'}
                title={isFollowing ? 'Unfollow creator' : 'Follow creator'} className={iconButton}>
                {isFollowing ? <Check className="size-4 text-amber-300" /> : <Plus className="size-5 text-amber-300" />}
              </button>
            ))}
            {onPictureInPicture && <button type="button" onClick={onPictureInPicture} aria-label="Picture in picture" title="Picture in picture" className={iconButton}><PictureInPicture2 className="size-4" /></button>}
            {children}
          </div>
        </div>
        {details}
      </div>
    </header>
  );
}
