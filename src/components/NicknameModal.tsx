import React, { useState } from 'react';
import { ThemeStyle } from '../types/config';
import { generateFallbackNickname, validateNickname } from '../utils/profanityFilter';

interface NicknameModalProps {
  themeStyle: ThemeStyle;
  initialNickname: string;
  onConfirm: (nickname: string) => void;
  onClose?: () => void;
}

export const NicknameModal: React.FC<NicknameModalProps> = ({
  themeStyle,
  initialNickname,
  onConfirm,
  onClose,
}) => {
  const [fallback] = useState(() => initialNickname || generateFallbackNickname());
  const [value, setValue] = useState(initialNickname || '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const isRiso = themeStyle === 'riso';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateNickname(value, fallback);
    if (!res.ok) {
      setErrorMsg(res.message);
      return;
    }
    setErrorMsg(null);
    onConfirm(res.nickname);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#181818]/55 p-4">
      <form
        onSubmit={handleSubmit}
        className={`w-full max-w-md border-[3px] border-[#181818] bg-[#FAF7F0] p-6 text-[#181818] ${
          isRiso ? 'shadow-[8px_8px_0px_#181818]' : 'rounded-2xl shadow-[0_18px_42px_rgba(24,24,24,0.35)]'
        }`}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="bg-[#0078BF] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
            MULTIPLAYER ONLINE
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="border-2 border-[#181818] bg-white px-2.5 py-1 text-xs font-extrabold hover:bg-[#181818] hover:text-white"
            >
              ✕
            </button>
          )}
        </div>

        <h2 className="text-xl font-black uppercase tracking-tight">
          Come vuoi farti vedere a Chiusi?
        </h2>
        <p className="mt-1.5 text-sm font-medium text-[#181818]/80">
          Scegli un nickname per l’isola e le sale del museo. Se lasci vuoto useremo{' '}
          <strong>{fallback}</strong>.
        </p>

        <label
          htmlFor="mvcca-nickname-input"
          className="mt-4 block text-xs font-extrabold uppercase tracking-wider text-[#181818]/75"
        >
          Il tuo Nickname
        </label>
        <input
          id="mvcca-nickname-input"
          type="text"
          maxLength={22}
          autoFocus
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (errorMsg) setErrorMsg(null);
          }}
          placeholder={fallback}
          className="mt-1.5 w-full border-[3px] border-[#181818] bg-white px-3.5 py-2.5 text-base font-bold text-[#181818] outline-none focus:border-[#0078BF]"
        />

        {errorMsg && (
          <div
            role="alert"
            className="mt-3 border-2 border-[#E1392D] bg-[#FFE8E6] px-3 py-2 text-xs font-extrabold text-[#B42318]"
          >
            {errorMsg}
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-2.5">
          <button
            type="submit"
            className="flex-1 cursor-pointer border-[3px] border-[#181818] bg-[#FF48B0] px-4 py-2.5 text-sm font-black uppercase tracking-wide text-white shadow-[3px_3px_0px_#181818] hover:bg-[#e1379a]"
          >
            Conferma Nickname
          </button>
          <button
            type="button"
            onClick={() => onConfirm(fallback)}
            className="cursor-pointer border-[3px] border-[#181818] bg-white px-4 py-2.5 text-xs font-extrabold uppercase tracking-wide text-[#181818] hover:bg-[#FFB511]"
          >
            Usa {fallback}
          </button>
        </div>
      </form>
    </div>
  );
};
