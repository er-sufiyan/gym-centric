import React, { useEffect, useState } from 'react';
import { X, Download, Share2, Sparkles, Loader2 } from 'lucide-react';
import { generatePricingPosterBlob } from '../../utils/pricingPoster';

export default function PricingPosterModal({ isOpen, onClose, supportWhatsApp = '' }) {
  const [posterUrl, setPosterUrl] = useState('');
  const [posterBlob, setPosterBlob] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    let objectUrl = '';

    setIsGenerating(true);
    generatePricingPosterBlob({ supportWhatsApp })
      .then((blob) => {
        if (!active || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setPosterBlob(blob);
        setPosterUrl(objectUrl);
      })
      .finally(() => {
        if (active) setIsGenerating(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [isOpen, supportWhatsApp]);

  if (!isOpen) return null;

  const canShare =
    typeof navigator !== 'undefined' &&
    typeof File !== 'undefined' &&
    Boolean(posterBlob) &&
    Boolean(navigator.canShare) &&
    navigator.canShare({
      files: [new File([posterBlob], 'gymcentric-pricing-poster.png', { type: 'image/png' })]
    });

  const handleShare = async () => {
    if (!posterBlob) return;
    try {
      const file = new File([posterBlob], 'gymcentric-pricing-poster.png', { type: 'image/png' });
      await navigator.share({
        title: 'GymCentric Smart Gym OS — Plans & Pricing',
        text: 'Start with a 10-Day Free Trial (₹0)! PRO (Most Popular) & PRO+ (Best Value).',
        files: [file]
      });
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
      <div className="bg-[#0b1418] border border-slate-800 rounded-3xl w-full max-w-xl max-h-[92vh] overflow-hidden shadow-2xl flex flex-col">
        <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-4 border-b border-slate-800/80 bg-[#081014] flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 flex-shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold tracking-[0.18em] uppercase text-emerald-400">
                Marketing Poster PNG
              </p>
              <h3 className="text-sm font-bold text-white truncate">GymCentric Plans &amp; Pricing Poster</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800/60 flex-shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1 flex flex-col items-center gap-4">
          {isGenerating || !posterUrl ? (
            <div className="py-20 flex flex-col items-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
              <span>Rendering high-resolution pricing poster...</span>
            </div>
          ) : (
            <img
              src={posterUrl}
              alt="GymCentric Pricing Poster"
              className="w-full max-w-sm rounded-2xl border border-slate-800 shadow-2xl"
            />
          )}

          <div className="w-full flex flex-wrap gap-2.5 pt-1">
            {canShare && (
              <button
                type="button"
                onClick={handleShare}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#060b0e] font-extrabold text-xs inline-flex items-center justify-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" /> Share on WhatsApp
              </button>
            )}
            {posterUrl && (
              <a
                href={posterUrl}
                download="gymcentric-pricing-poster.png"
                className="flex-1 py-2.5 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#060b0e] font-extrabold text-xs inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Download Poster PNG
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
