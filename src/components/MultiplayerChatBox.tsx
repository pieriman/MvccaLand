import React, { useEffect, useRef, useState } from 'react';
import { MultiplayerChatMessage } from '../types/multiplayer';
import { ThemeStyle } from '../types/config';
import { MAX_CHAT_LENGTH, QUICK_EMOTES } from '../utils/profanityFilter';
import { normalizeShirtColor } from '../utils/shirtPalette';

interface MultiplayerChatBoxProps {
  themeStyle: ThemeStyle;
  messages: MultiplayerChatMessage[];
  chatMuted: boolean;
  isOffline: boolean;
  compact?: boolean;
  railMode?: boolean;
  onToggleMute: () => void;
  onSendMessage: (
    rawText: string,
    isEmote?: boolean
  ) => { ok: true } | { ok: false; message: string };
}

export const MultiplayerChatBox: React.FC<MultiplayerChatBoxProps> = ({
  themeStyle,
  messages,
  chatMuted,
  isOffline,
  compact = false,
  railMode = false,
  onToggleMute,
  onSendMessage,
}) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [alertText, setAlertText] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const isRiso = themeStyle === 'riso';

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length, open]);

  const submitText = (text: string, isEmote = false) => {
    const res = onSendMessage(text, isEmote);
    if (!res.ok) {
      setAlertText(res.message);
      return;
    }
    setAlertText(null);
    if (!isEmote) setDraft('');
  };

  if (!open) {
    if (railMode) {
      return (
        <button
          type="button"
          data-testid="btn-open-chat"
          onClick={() => setOpen(true)}
          aria-label="Apri Chat Online"
          title="Apri Chat Online"
          className={`riso-btn pointer-events-auto relative w-11 py-0.5 px-0.5 flex flex-col items-center justify-center gap-0 text-[7.5px] font-extrabold leading-tight ${
            chatMuted ? 'opacity-65' : ''
          }`}
        >
          <span className="text-[11px] leading-none" aria-hidden="true">{chatMuted ? '🔇' : '💬'}</span>
          <span>Chat</span>
          {messages.length > 0 && !chatMuted && (
            <span className="absolute -top-1 -right-1 px-1 min-w-[13px] h-[13px] flex items-center justify-center bg-[#FF48B0] text-white text-[7.5px] font-black rounded-full">
              {messages.length > 9 ? '9+' : messages.length}
            </span>
          )}
        </button>
      );
    }

    if (compact) {
      return (
        <button
          type="button"
          data-testid="btn-open-chat"
          onClick={() => setOpen(true)}
          aria-label="Apri Chat Online"
          title="Apri Chat Online"
          className={`riso-btn pointer-events-auto relative px-1.5 py-1 text-[10px] font-extrabold flex items-center gap-0.5 whitespace-nowrap shrink-0 ${
            chatMuted ? 'opacity-65' : ''
          }`}
        >
          <span aria-hidden="true">{chatMuted ? '🔇' : '💬'}</span>
          {messages.length > 0 && !chatMuted && (
            <span className="tabular-nums text-[9px] font-black text-[#FF48B0]">
              {messages.length}
            </span>
          )}
        </button>
      );
    }

    return (
      <div className="pointer-events-auto flex items-center gap-1.5">
        <button
          type="button"
          data-testid="btn-open-chat"
          onClick={() => setOpen(true)}
          className={`cursor-pointer border-[2.5px] border-[#181818] bg-[#FAF7F0] px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-extrabold uppercase tracking-wide text-[#181818] shadow-[3px_3px_0px_#181818] hover:bg-[#FFB511] whitespace-nowrap ${
            isRiso ? '' : 'rounded-lg'
          }`}
          title="Apri Chat Online"
        >
          💬 Chat {messages.length > 0 ? `(${messages.length})` : ''}
        </button>
        <button
          type="button"
          onClick={onToggleMute}
          className={`cursor-pointer border-[2.5px] border-[#181818] px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-extrabold ${
            chatMuted ? 'bg-[#FFE8E6] text-[#B42318]' : 'bg-[#FAF7F0] text-[#181818]'
          } shadow-[3px_3px_0px_#181818] ${isRiso ? '' : 'rounded-lg'}`}
          title={chatMuted ? 'Riattiva chat' : 'Silenzia chat'}
        >
          {chatMuted ? '🔇' : '🔊'}
        </button>
      </div>
    );
  }

  return (
    <div
      className={`pointer-events-auto ${
        compact || railMode
          ? 'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(320px,calc(100vw-7.5rem))] max-h-[78dvh]'
          : 'fixed bottom-32 left-3 right-3 sm:static sm:w-80'
      } z-40 flex flex-col border-[3px] border-[#181818] bg-[#FAF7F0] text-[#181818] shadow-[5px_5px_0px_#181818] ${
        isRiso ? '' : 'rounded-xl'
      }`}
    >
      <div className="flex items-center justify-between border-b-[2.5px] border-[#181818] bg-[#181818] px-3 py-2 text-white">
        <span className="text-[11px] font-black uppercase tracking-wider">
          💬 Chat Gruppo {isOffline ? '· Locale' : ''}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleMute}
            className={`cursor-pointer border border-white/40 px-2 py-0.5 text-[10px] font-extrabold uppercase ${
              chatMuted ? 'bg-[#E1392D] text-white' : 'bg-white/15 text-white'
            }`}
          >
            {chatMuted ? '🔇 Silenziata' : '🔇 Silenzia Chat'}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="cursor-pointer bg-white px-2 py-0.5 text-[11px] font-black text-[#181818] hover:bg-[#FFB511]"
            aria-label="Chiudi Chat"
          >
            ✕
          </button>
        </div>
      </div>

      {/* 6 Quick Emote Buttons */}
      <div className="flex flex-wrap gap-1 border-b-2 border-[#181818]/15 bg-white/75 p-2">
        {QUICK_EMOTES.map((emote) => (
          <button
            key={emote}
            type="button"
            disabled={chatMuted}
            onClick={() => submitText(emote, true)}
            className="cursor-pointer border-[1.5px] border-[#181818] bg-[#FAF7F0] px-2 py-0.5 text-[10px] font-extrabold text-[#181818] hover:bg-[#FF48B0] hover:text-white disabled:opacity-45"
          >
            {emote}
          </button>
        ))}
      </div>

      {/* Message Feed */}
      <div
        ref={listRef}
        className="flex max-h-40 min-h-[5.5rem] flex-col gap-1.5 overflow-y-auto p-2.5 text-xs"
      >
        {chatMuted ? (
          <div className="my-auto text-center text-[11px] font-bold text-[#181818]/65">
            🔇 Chat silenziata. Riattivala per leggere e scrivere.
          </div>
        ) : messages.length === 0 ? (
          <div className="my-auto text-center text-[11px] font-semibold text-[#181818]/55">
            Nessun messaggio ancora. Saluta Chiusi! 🐮
          </div>
        ) : (
          messages.map((m) => {
            const senderColor = normalizeShirtColor(m.shirtColor);
            return (
              <div key={m.id} className="leading-snug flex flex-wrap items-baseline gap-1">
                <span
                  data-testid="chat-sender-badge"
                  className="inline-block bg-[#181818] px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide shrink-0"
                  style={{ color: senderColor }}
                >
                  {m.nickname}
                </span>
                <span className="font-semibold text-[#181818] break-words">{m.text}</span>
              </div>
            );
          })
        )}
      </div>

      {alertText && (
        <div
          role="alert"
          className="mx-2.5 mb-2 border-2 border-[#E1392D] bg-[#FFE8E6] px-2.5 py-1.5 text-[11px] font-extrabold text-[#B42318]"
        >
          {alertText}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitText(draft, false);
        }}
        className="flex gap-1.5 border-t-[2.5px] border-[#181818] bg-white p-2"
      >
        <input
          type="text"
          maxLength={MAX_CHAT_LENGTH}
          disabled={chatMuted}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (alertText) setAlertText(null);
          }}
          placeholder={chatMuted ? 'Chat silenziata...' : 'Scrivi in chat...'}
          className="min-w-0 flex-1 border-2 border-[#181818] bg-[#FAF7F0] px-2.5 py-1 text-xs font-bold text-[#181818] outline-none focus:border-[#0078BF] disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={chatMuted}
          className="cursor-pointer border-2 border-[#181818] bg-[#0078BF] px-2.5 py-1 text-[11px] font-black uppercase text-white hover:bg-[#FF48B0] disabled:opacity-45"
        >
          Invia
        </button>
      </form>
    </div>
  );
};
