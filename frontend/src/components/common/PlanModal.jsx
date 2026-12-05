import React, { useState, useEffect } from 'react';
import { X, ShieldCheck, MessageCircle, Sparkles, Star } from 'lucide-react';
import { SAAS_PRICING, getSaasSavings } from '../../config/saasPlans';

const PRICING = SAAS_PRICING;

export default function PlanModal({ isOpen, onClose, gym, onSave }) {
  const [selectedPlan, setSelectedPlan] = useState(gym?.saasPlan || 'PRO');
  const [selectedDuration, setSelectedDuration] = useState('1_YEAR');
  const [customAmount, setCustomAmount] = useState(String(PRICING[gym?.saasPlan || 'PRO']['1_YEAR']));
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [sendWhatsAppReceipt, setSendWhatsAppReceipt] = useState(true);

  useEffect(() => {
    if (gym?.saasPlan) {
      setSelectedPlan(gym.saasPlan);
      setCustomAmount(String(PRICING[gym.saasPlan]?.[selectedDuration] ?? 2000));
    }
  }, [gym?.id, gym?.saasPlan, isOpen]);

  if (!isOpen || !gym) return null;

  const pricing = PRICING;

  const durationLabels = {
    '10_DAYS': '10-Day Free Trial',
    '1_MONTH': '1 Month (Monthly)',
    '3_MONTHS': '3 Months',
    '6_MONTHS': '6 Months',
    '1_YEAR': '1 Year (Yearly)'
  };

  const isTrialDuration = selectedDuration === '10_DAYS';
  const amount = Math.max(0, Number(customAmount) || 0);

  const handleSelectPlan = (plan) => {
    setSelectedPlan(plan);
    setCustomAmount(String(pricing[plan][selectedDuration]));
  };

  const handleSelectDuration = (dur) => {
    setSelectedDuration(dur);
    setCustomAmount(String(pricing[selectedPlan][dur]));
  };

  const handleActivate = () => {
    if (customAmount === '' || (amount <= 0 && !isTrialDuration)) return;
    onSave({
      gymId: gym.id,
      saasPlan: selectedPlan,
      duration: selectedDuration,
      amount,
      paymentMode,
      sendWhatsAppReceipt
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
      <div className="bg-[#0b1418] border border-slate-800 rounded-3xl w-full max-w-md max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-slate-800/80 bg-[#081014] flex-shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-5 h-5 text-cyan-400 flex-shrink-0" />
            <h3 className="text-sm font-bold text-white truncate">Renew / Update Gym Subscription</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white flex-shrink-0 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {/* Gym info */}
          <div className="bg-[#060b0e] p-3.5 rounded-xl border border-slate-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">{gym.gymName}</p>
              <p className="text-[11px] text-slate-400 truncate">
                Owner: {gym.ownerName} ({gym.phone})
              </p>
            </div>
            <span
              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full flex-shrink-0 ${
                gym.status === 'ACTIVE' ? 'bg-cyan-500/15 text-cyan-300' : 'bg-rose-500/20 text-rose-400'
              }`}
            >
              {gym.status}
            </span>
          </div>

          {/* Plan Choice */}
          <div>
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block mb-2">
              Select SaaS Plan:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-2">
              <button
                type="button"
                onClick={() => handleSelectPlan('BASE')}
                className={`py-2.5 px-2.5 rounded-xl border text-xs font-bold transition-all ${
                  selectedPlan === 'BASE'
                    ? 'border-cyan-500 bg-cyan-500/10 text-cyan-300'
                    : 'border-slate-800 bg-[#060b0e] text-slate-400'
                }`}
              >
                BASE
                <span className="block text-[10px] font-normal text-slate-500 mt-0.5">200 Members • Billing</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectPlan('PRO')}
                className={`relative pt-3.5 pb-2.5 px-2.5 rounded-xl border text-xs font-bold transition-all ${
                  selectedPlan === 'PRO'
                    ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300 shadow-lg shadow-cyan-500/10'
                    : 'border-cyan-500/30 bg-[#060b0e] text-slate-300'
                }`}
              >
                <span className="absolute -top-2 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full bg-cyan-400 text-[#060b0e] text-[8px] font-black tracking-wider whitespace-nowrap flex items-center gap-0.5">
                  <Star className="w-2.5 h-2.5" /> MOST POPULAR
                </span>
                PRO
                <span className="block text-[10px] font-normal text-cyan-400/80 mt-0.5">500 Members • QR &amp; Ads</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectPlan('PRO+')}
                className={`relative pt-3.5 pb-2.5 px-2.5 rounded-xl border text-xs font-bold transition-all ${
                  selectedPlan === 'PRO+'
                    ? 'border-emerald-400 bg-emerald-500/15 text-emerald-300 shadow-lg shadow-emerald-500/10'
                    : 'border-emerald-500/30 bg-[#060b0e] text-slate-300'
                }`}
              >
                <span className="absolute -top-2 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full bg-emerald-400 text-[#060b0e] text-[8px] font-black tracking-wider whitespace-nowrap flex items-center gap-0.5">
                  <Sparkles className="w-2.5 h-2.5" /> BEST VALUE
                </span>
                PRO+
                <span className="block text-[10px] font-normal text-emerald-400/80 mt-0.5">800 Members • Attendance</span>
              </button>
            </div>
          </div>

          {/* Duration Selector */}
          <div>
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block mb-2">
              Select Validity Duration:
            </label>
            <div className="space-y-1.5">
              {Object.keys(pricing[selectedPlan]).map((dur) => {
                const savings = getSaasSavings(selectedPlan, dur);
                return (
                  <label
                    key={dur}
                    onClick={() => handleSelectDuration(dur)}
                    className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer text-xs transition-all ${
                      selectedDuration === dur
                        ? 'border-cyan-500/50 bg-cyan-500/10 text-white'
                        : 'border-slate-800 bg-[#060b0e] text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <span className="font-semibold flex items-center gap-2">
                      <span>{durationLabels[dur]}</span>
                      {savings > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[9px] font-extrabold">
                          Save ₹{savings.toLocaleString()}
                        </span>
                      )}
                    </span>
                    <span className="font-extrabold text-cyan-300">
                      ₹{pricing[selectedPlan][dur].toLocaleString()}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Manual Amount Input */}
          <div>
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block mb-1.5">
              Collect Amount (₹) <span className="text-[10px] font-normal text-slate-500">(Auto-filled, editable)</span>
            </label>
            <input
              type="number"
              min="0"
              required
              value={customAmount}
              onChange={(e) => setCustomAmount(e.target.value)}
              placeholder="Enter amount"
              className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs font-bold text-cyan-300 focus:outline-none focus:border-cyan-500"
            />
          </div>

          {/* Payment Method */}
          <div className="flex items-center justify-between pt-3 border-t border-slate-800">
            <span className="text-xs font-bold text-slate-300">Payment Mode:</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPaymentMode('UPI')}
                className={`px-3 py-1 rounded-lg text-xs font-bold ${
                  paymentMode === 'UPI'
                    ? 'bg-cyan-400 text-[#060b0e]'
                    : 'bg-[#060b0e] text-slate-400 border border-slate-800'
                }`}
              >
                UPI Transfer
              </button>
              <button
                type="button"
                onClick={() => setPaymentMode('CASH')}
                className={`px-3 py-1 rounded-lg text-xs font-bold ${
                  paymentMode === 'CASH'
                    ? 'bg-cyan-400 text-[#060b0e]'
                    : 'bg-[#060b0e] text-slate-400 border border-slate-800'
                }`}
              >
                Cash
              </button>
            </div>
          </div>

          {/* WhatsApp Receipt Toggle */}
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#060b0e] border border-emerald-500/30 cursor-pointer">
            <span className="flex items-center gap-2 text-xs text-slate-200 font-semibold">
              <MessageCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              <span>Send WhatsApp Receipt to {gym.ownerName}</span>
            </span>
            <input
              type="checkbox"
              checked={sendWhatsAppReceipt}
              onChange={(e) => setSendWhatsAppReceipt(e.target.checked)}
              className="accent-emerald-400 w-4 h-4 rounded cursor-pointer"
            />
          </label>

          {/* Action Button */}
          <button
            onClick={handleActivate}
            disabled={customAmount === '' || (amount <= 0 && !isTrialDuration)}
            className="w-full py-3 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 disabled:cursor-not-allowed text-[#060b0e] font-extrabold rounded-xl text-xs transition-colors shadow-lg shadow-cyan-500/20"
          >
            {amount === 0
              ? 'Confirm & Activate (Free Trial ₹0)'
              : `Confirm & Activate (Collect ₹${amount.toLocaleString()})`}
          </button>
        </div>
      </div>
    </div>
  );
}
