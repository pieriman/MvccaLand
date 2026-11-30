import React, { useState } from 'react';
import { Award, Check, Coins, Crown, Download, Lock, Plane, Sparkles, X, Zap } from 'lucide-react';
import { RewardItem, RewardType, ThemeStyle } from '../types/config';
import { audioSynth } from '../world/audioSynth';

interface Props {
  themeStyle: ThemeStyle;
  coins: number;
  rewardsList: RewardItem[];
  unlockedIds: string[];
  onUnlockReward: (item: RewardItem) => boolean;
  onClose: () => void;
}

function renderRewardIcon(type: RewardType) {
  switch (type) {
    case 'boost':
      return <Zap className="h-5 w-5 text-[#FFB511]" />;
    case 'trail':
      return <Sparkles className="h-5 w-5 text-[#FF48B0]" />;
    case 'heli':
      return <Plane className="h-5 w-5 text-[#D97706]" />;
    case 'hat':
      return <Crown className="h-5 w-5 text-[#FFB511]" />;
    case 'badge':
    default:
      return <Award className="h-5 w-5 text-[#0078BF]" />;
  }
}

function getRewardBadgeLabel(type: RewardType): { tag: string; fallbackDesc: string } {
  switch (type) {
    case 'boost':
      return { tag: 'Auto · Turbo', fallbackDesc: 'Sblocca il tasto ⚡ Turbo (Shift) alla guida.' };
    case 'trail':
      return { tag: 'Effetto Ruote', fallbackDesc: 'Lascia una scia di coriandoli multicolore su strada.' };
    case 'heli':
      return { tag: 'Elicottero', fallbackDesc: 'Trasforma l’elicottero MVCCA in versione Oro.' };
    case 'hat':
      return { tag: 'Garage', fallbackDesc: 'Sblocca la Corona da Art Director sul tetto dell’auto.' };
    case 'badge':
    default:
      return { tag: 'Attestato PNG', fallbackDesc: 'Inserisci il tuo nome e scarica l’Attestato Creativo ufficiale.' };
  }
}

function generateCertificatePng(studentName: string, themeStyle: ThemeStyle): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 850;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Warm ivory Riso paper background
  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(0, 0, 1200, 850);

  // Subtle halftone dots corner decoration
  ctx.fillStyle = 'rgba(255, 72, 176, 0.14)';
  for (let x = 40; x < 340; x += 22) {
    for (let y = 40; y < 280; y += 22) {
      ctx.beginPath();
      ctx.arc(x, y, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = 'rgba(0, 120, 191, 0.14)';
  for (let x = 880; x < 1160; x += 22) {
    for (let y = 580; y < 810; y += 22) {
      ctx.beginPath();
      ctx.arc(x, y, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Off-register frame
  ctx.strokeStyle = themeStyle === 'riso' ? '#FF48B0' : '#E85D4A';
  ctx.lineWidth = 10;
  ctx.strokeRect(46, 46, 1116, 766);

  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 8;
  ctx.strokeRect(36, 36, 1116, 766);

  // Header Badge
  ctx.fillStyle = '#181818';
  ctx.fillRect(92, 92, 220, 56);
  ctx.fillStyle = '#FAF7F0';
  ctx.font = '900 32px "PP Mori", Manrope, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MVCCA', 202, 121);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0078BF';
  ctx.font = '800 20px "PP Mori", Manrope, sans-serif';
  ctx.fillText('IIS DELLA VALDICHIANA · CHIUSI (SI) · GRAFICA & COMUNICAZIONE', 336, 121);

  // Main Title
  ctx.textAlign = 'center';
  ctx.fillStyle = '#181818';
  ctx.font = '900 52px "PP Mori", Manrope, sans-serif';
  ctx.fillText('ATTESTATO CREATIVO UFFICIALE', 600, 235);

  ctx.fillStyle = themeStyle === 'riso' ? '#FF48B0' : '#E85D4A';
  ctx.fillRect(310, 272, 580, 6);

  ctx.fillStyle = '#4B5563';
  ctx.font = '600 24px "PP Mori", Manrope, sans-serif';
  ctx.fillText('Con la presente si certifica che il Direttore Artistico', 600, 338);

  // Recipient Name Banner
  const cleanName = studentName.trim().toUpperCase() || 'CREATIVO MVCCA';
  ctx.fillStyle = '#FFB511';
  ctx.fillRect(180, 384, 840, 108);
  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 5;
  ctx.strokeRect(180, 384, 840, 108);

  ctx.fillStyle = '#181818';
  ctx.font = '900 54px "PP Mori", Manrope, sans-serif';
  ctx.fillText(cleanName.slice(0, 28), 600, 442);

  // Body Copy
  ctx.fillStyle = '#181818';
  ctx.font = '600 23px "PP Mori", Manrope, sans-serif';
  ctx.fillText(
    'ha superato le prove creative di MVCCA Land tra Risograph,',
    600,
    555
  );
  ctx.fillText(
    'Chianine tipografiche, armonie Omnichord e strade di Chiusi.',
    600,
    592
  );

  // Risograph Overprint Seal
  ctx.beginPath();
  ctx.arc(980, 680, 68, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 72, 176, 0.85)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(996, 688, 62, 0, Math.PI * 2);
  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#FAF7F0';
  ctx.font = '900 20px "PP Mori", Manrope, sans-serif';
  ctx.fillText('100%', 980, 668);
  ctx.fillText('MVCCA', 980, 694);

  // Signature & Date
  const today = new Date().toLocaleDateString('it-IT', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  ctx.textAlign = 'left';
  ctx.fillStyle = '#181818';
  ctx.font = '700 20px "PP Mori", Manrope, sans-serif';
  ctx.fillText(`Chiusi, ${today}`, 110, 682);
  ctx.fillStyle = '#0078BF';
  ctx.font = '800 18px "PP Mori", Manrope, sans-serif';
  ctx.fillText('Museo Virtuale della Comunicazione, Creatività & Altro', 110, 718);

  return canvas.toDataURL('image/png');
}

export const RewardsModal: React.FC<Props> = ({
  themeStyle,
  coins,
  rewardsList,
  unlockedIds,
  onUnlockReward,
  onClose,
}) => {
  const isRiso = themeStyle === 'riso';
  const [badgeName, setBadgeName] = useState('');
  const [badgeError, setBadgeError] = useState<string | null>(null);
  const [downloadedUrl, setDownloadedUrl] = useState<string | null>(null);
  const [justBoughtId, setJustBoughtId] = useState<string | null>(null);

  const handleBuy = (item: RewardItem) => {
    if (unlockedIds.includes(item.id) || coins < item.cost) return;
    const ok = onUnlockReward(item);
    if (ok) {
      setJustBoughtId(item.id);
      audioSynth.playCoinClink(1.4);
      audioSynth.playFanfare();
      window.setTimeout(() => setJustBoughtId(null), 2400);
    }
  };

  const handleDownloadCertificate = (e: React.FormEvent) => {
    e.preventDefault();
    if (badgeName.trim().length < 2) {
      setBadgeError('Inserisci almeno 2 caratteri per intestare il tuo Attestato Creativo.');
      return;
    }
    setBadgeError(null);
    const dataUrl = generateCertificatePng(badgeName, themeStyle);
    if (!dataUrl) return;
    setDownloadedUrl(dataUrl);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `attestato-mvcca-${badgeName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    audioSynth.playFanfare();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Negozio Premi MVCCA"
        className={`${isRiso ? 'riso-box' : 'riso-box rounded-2xl'} w-full max-w-3xl p-6 max-h-[92vh] overflow-y-auto`}
      >
        <div
          className={`flex flex-wrap items-start justify-between gap-4 pb-3 ${
            isRiso
              ? 'border-b-2 border-[#181818] dark:border-[#FAF7F0]'
              : 'border-b border-[#181818]/15 dark:border-white/15'
          }`}
        >
          <div>
            <p
              className={`text-xs font-extrabold uppercase tracking-wider ${
                isRiso ? 'text-[#FF48B0]' : 'text-[#E85D4A]'
              }`}
            >
              ECONOMIA MVCCA · SBLOCCA BONUS E ATTESTATI
            </p>
            <h2 className="text-2xl font-extrabold flex items-center gap-2">
              <span>🏆 Negozio Premi</span>
            </h2>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              data-testid="shop-coins-balance"
              className={`px-3 py-1.5 text-sm font-extrabold flex items-center gap-1.5 tabular-nums ${
                isRiso
                  ? 'border-2 border-[#181818] bg-[#FFB511] text-[#181818]'
                  : 'rounded-xl bg-[#FFB511] text-[#1E242E] shadow-sm'
              }`}
            >
              <Coins className="h-4 w-4" />
              <span>{coins} Monete</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi Negozio Premi"
              className="riso-btn px-3 py-1.5 text-sm font-bold"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <p className="mt-3 text-xs sm:text-sm font-medium opacity-80">
          Guadagna Monete giocando a Ghigliottina, Ruota del Brief, Corsa delle Chianine e Slot Creativa, poi sblocca potenziamenti reali su auto, elicottero e attestato personale.
        </p>

        <div className="mt-4 space-y-3">
          {rewardsList.map((item) => {
            const unlocked = unlockedIds.includes(item.id);
            const canAfford = coins >= item.cost;
            const justBought = justBoughtId === item.id;

            const rewardMeta = getRewardBadgeLabel(item.type);

            return (
              <div
                key={item.id}
                data-testid={`reward-card-${item.id}`}
                className={`p-4 transition-colors ${
                  isRiso
                    ? `border-2 border-[#181818] dark:border-[#FAF7F0] ${
                        unlocked ? 'bg-[#4DB870]/15' : 'bg-white/70 dark:bg-[#222638]'
                      }`
                    : `rounded-2xl border ${
                        unlocked
                          ? 'border-[#4DB870] bg-[#4DB870]/12'
                          : 'border-black/10 bg-white/80 dark:border-white/15 dark:bg-white/5'
                      }`
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className={`p-2.5 shrink-0 ${
                        isRiso
                          ? 'border-2 border-[#181818] bg-[#FAF7F0]'
                          : 'rounded-xl bg-[#FAF7F0] shadow-sm'
                      }`}
                    >
                      {renderRewardIcon(item.type)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-extrabold">{item.name}</h3>
                        <span
                          className={`text-[10px] font-extrabold uppercase px-2 py-0.5 ${
                            isRiso
                              ? 'bg-[#181818] text-[#FAF7F0]'
                              : 'rounded-full bg-[#181818]/10 text-[#181818] dark:bg-white/15 dark:text-white'
                          }`}
                        >
                          {rewardMeta.tag}
                        </span>
                      </div>
                      <p className="text-xs opacity-80 mt-0.5 leading-snug">
                        {item.description || rewardMeta.fallbackDesc}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0">
                    {unlocked ? (
                      <div
                        className={`px-3 py-1.5 text-xs font-extrabold flex items-center gap-1.5 ${
                          isRiso
                            ? 'border-2 border-[#181818] bg-[#4DB870] text-[#181818]'
                            : 'rounded-xl bg-[#4DB870] text-[#181818]'
                        }`}
                      >
                        <Check className="h-4 w-4" />
                        <span>{justBought ? 'Appena Sbloccato!' : 'Sbloccato'}</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-testid={`btn-buy-reward-${item.id}`}
                        disabled={!canAfford}
                        onClick={() => handleBuy(item)}
                        className={`px-4 py-2 text-xs font-extrabold flex items-center gap-1.5 tabular-nums ${
                          canAfford
                            ? 'riso-btn-pink'
                            : 'riso-btn opacity-75 cursor-not-allowed'
                        }`}
                      >
                        {!canAfford ? (
                          <Lock className="h-3.5 w-3.5" />
                        ) : (
                          <Coins className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {canAfford ? `Sblocca (-${item.cost})` : `Servono ${item.cost} Monete`}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Attestato Creativo Name + Download Builder when badge is unlocked */}
                {item.type === 'badge' && unlocked && (
                  <form
                    onSubmit={handleDownloadCertificate}
                    className={`mt-3 pt-3 flex flex-wrap items-center gap-2.5 ${
                      isRiso
                        ? 'border-t-2 border-[#181818]/25 dark:border-[#FAF7F0]/25'
                        : 'border-t border-black/10 dark:border-white/15'
                    }`}
                  >
                    <input
                      type="text"
                      value={badgeName}
                      onChange={(e) => {
                        setBadgeName(e.target.value);
                        if (badgeError) setBadgeError(null);
                      }}
                      placeholder="Inserisci il tuo nome e cognome..."
                      aria-label="Nome per Attestato Creativo"
                      className={`flex-1 min-w-[200px] px-3 py-2 text-sm font-bold bg-white text-[#181818] focus:outline-none ${
                        isRiso
                          ? 'border-2 border-[#181818]'
                          : 'rounded-xl border border-black/20'
                      }`}
                    />
                    <button
                      type="submit"
                      data-testid="btn-download-certificate"
                      className="riso-btn-pink px-4 py-2 text-xs font-extrabold flex items-center gap-1.5"
                    >
                      <Download className="h-4 w-4" />
                      <span>Scarica Attestato PNG</span>
                    </button>
                    {badgeError && (
                      <p className="w-full text-xs font-bold text-[#E85D4A]">{badgeError}</p>
                    )}
                    {downloadedUrl && (
                      <div className="w-full mt-2 flex items-center gap-3">
                        <img
                          src={downloadedUrl}
                          alt="Anteprima Attestato Creativo MVCCA"
                          className={`h-24 w-auto ${
                            isRiso ? 'border-2 border-[#181818]' : 'rounded-lg border border-black/20'
                          }`}
                        />
                        <span className="text-xs font-bold text-[#0078BF]">
                          Attestato PNG generato e pronto!
                        </span>
                      </div>
                    )}
                  </form>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
