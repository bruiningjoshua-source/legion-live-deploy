import React from 'react';
import { motion } from 'framer-motion';
import { Gamepad2 } from 'lucide-react';

export default function GameLivePreview({ selectedGame, deviceMode, onSelectGame }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center px-6">
      {selectedGame ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="text-center"
        >
          <div className="w-16 h-16 rounded-2xl bg-white/[0.08] border border-white/[0.1] flex items-center justify-center mx-auto mb-3">
            <span className="text-3xl">{selectedGame.icon || '🎮'}</span>
          </div>
          <p className="text-white font-bold text-sm mb-1">{selectedGame.title}</p>
        </motion.div>
      ) : (
        <div className="text-center">
          <Gamepad2 className="mx-auto mb-3 size-8 text-amber-300" aria-hidden="true" />
          <button type="button" onClick={onSelectGame} className="text-sm font-semibold text-amber-200">Select a game</button>
        </div>
      )}
      <p className="mt-3 max-w-sm text-center text-sm text-white/65">
        {deviceMode === 'mobile'
          ? 'Go live starts your camera and microphone, not your mobile screen. Use OBS on a computer to stream gameplay directly.'
          : 'Go live starts your camera and microphone. Select Tools → Share screen in the live room, or use OBS to stream gameplay directly.'}
      </p>
    </div>
  );
}
