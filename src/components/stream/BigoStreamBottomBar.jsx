import React, { useState } from 'react';
import { Backpack, Coins, Gift, MessageCircle, MessageCircleOff, Settings2, Smile, Swords } from 'lucide-react';

const QUICK_EMOJIS = ['❤️', '😂', '😍', '🔥', '👏', '💯', '✨', '🎁', '🥳', '💪', '😭', '🤩'];

const buttonClass = 'grid size-10 shrink-0 place-items-center rounded-lg text-white/80 hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300';

export default function BigoStreamBottomBar({
  showChat, onToggleChat, onEmojiClick, onMenuClick, onGiftClick, onLottoClick,
  onPKClick, onMissionClick,
}) {
  const [emojiOpen, setEmojiOpen] = useState(false);
  const tools = [
    { label: 'Room tools', icon: Settings2, onClick: onMenuClick },
    { label: 'PK battle', icon: Swords, onClick: onPKClick },
    { label: 'Missions', icon: Backpack, onClick: onMissionClick },
    { label: 'Channel points', icon: Coins, onClick: onLottoClick },
    { label: 'Send a gift', icon: Gift, onClick: onGiftClick },
  ];

  return (
    <div className="pointer-events-auto relative w-fit max-w-full">
      {emojiOpen && (
        <div className="absolute bottom-full left-0 mb-2 grid grid-cols-6 gap-1 rounded-xl border border-white/10 bg-[#161513] p-2 shadow-lg">
          {QUICK_EMOJIS.map(emoji => (
            <button key={emoji} type="button" onClick={() => { onEmojiClick(emoji); setEmojiOpen(false); }}
              className="size-9 rounded-lg text-lg hover:bg-white/15">{emoji}</button>
          ))}
        </div>
      )}
      <div role="group" aria-label="Live stream actions" className="flex flex-wrap items-center rounded-xl border border-white/10 bg-[#161513]/95 p-0.5 shadow-lg">
        <button type="button" onClick={onToggleChat} aria-label={showChat ? 'Hide chat' : 'Show chat'}
          title={showChat ? 'Hide chat' : 'Show chat'} className={`${buttonClass} ${showChat ? 'bg-white/10 text-amber-200' : ''}`}>
          {showChat ? <MessageCircle className="size-[18px]" /> : <MessageCircleOff className="size-[18px]" />}
        </button>
        <button type="button" onClick={() => setEmojiOpen(open => !open)} aria-label="Reactions" title="Reactions"
          aria-expanded={emojiOpen} className={buttonClass}><Smile className="size-[18px]" /></button>
        {tools.filter(tool => tool.onClick).map(({ label, icon: Icon, onClick }) => (
          <button key={label} type="button" onClick={onClick} aria-label={label} title={label}
            className={`${buttonClass} ${label === 'Send a gift' ? 'bg-amber-300/15 text-amber-200 hover:bg-amber-300/25' : ''}`}>
            <Icon className="size-[18px]" />
          </button>
        ))}
      </div>
    </div>
  );
}
