import React, { useState } from 'react';
import { X, Sparkles, Star, Check, Lock, MessageCircle, ArrowRight } from 'lucide-react';
import { SAAS_PLAN_LIST, getSaasPrice, getSaasSavings } from '../../config/saasPlans';
import { buildWhatsAppUrl } from '../../utils/whatsapp';

const PAID_DURATIONS = [
  { id: '1_MONTH', label: 'Monthly' },
  { id: '3_MONTHS', label: '3 Months' },
  { id: '6_MONTHS', label: '6 Months' },
  { id: '1_YEAR', label: 'Yearly (Save ~17%)' }
];

export default function UpgradePlanModal({
  isOpen,
  onClose,
  gymProfile,
  supportWhatsApp = ''
}) {
  const [duration, setDuration] = useState('1_YEAR');

  if (!isOpen) return null;

  const currentPlan = gymProfile?.saasPlan || 'BASE';
  const supportPhone = supportWhatsApp || import.meta.env.VITE_PLATFORM_WHATSAPP_NUMBER || '';

  const buildUpgradeUrl = (targetPlan) => {
    const price = getSaasPrice(targetPlan, duration);
    const durLabel =
      duration === '1_YEAR'
        ? 'Yearly'
        : duration === '6_MONTHS'
        ? '6 Months'
        : duration === '3_MONTHS'
        ? '3 Months'
        : 'Monthly';
    const text = `Hello GymCentric Team! I want to upgrade ${gymProfile?.gymName || 'my gym'} (${gymProfile?.ownerName || ''} • ${gymProfile?.phone || ''}) from ${currentPlan} to ${targetPlan} (${durLabel} — ₹${price.toLocaleString()}).`;
    return buildWhatsAppUrl(supportPhone, text);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
      <div className="bg-[#0b1418] border border-slate-800 rounded-3xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-slate-800/80 bg-[#081014] flex-shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] font-bold tracking-[0.2em] uppercase text-emerald-400">
              10-Day Free Trial Included for New Gyms • Flexible Upgrades
            </p>
            <h3 className="text-sm sm:text-lg font-extrabold text-white mt-0.5">
              Upgrade {gymProfile?.gymName || 'Your Gym'} — Unlock Full Automation
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800/60 flex-shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1">
          {/* Duration Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-300">
              Current Plan: <strong className="text-cyan-300">{currentPlan}</strong> • Choose a billing cycle to compare savings:
            </p>
            <div className="grid grid-cols-2 sm:inline-flex gap-1 bg-[#060b0e] p-1 rounded-xl border border-slate-800 text-xs font-bold w-full sm:w-auto">
              {PAID_DURATIONS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDuration(d.id)}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all text-center ${
                    duration === d.id
                      ? 'bg-cyan-400 text-[#060b0e] font-extrabold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3-Tier Comparison Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            {SAAS_PLAN_LIST.map((plan) => {
              const price = getSaasPrice(plan.id, duration);
              const savings = getSaasSavings(plan.id, duration);
              const isCurrent = currentPlan === plan.id;
              const isPro = plan.id === 'PRO';
              const isProPlus = plan.id === 'PRO+';
              const waUrl = buildUpgradeUrl(plan.id);

              return (
                <div
                  key={plan.id}
                  className={`relative rounded-2xl border p-5 flex flex-col justify-between transition-all ${
                    isProPlus
                      ? 'bg-emerald-500/[0.07] border-emerald-400/60 shadow-xl shadow-emerald-500/10'
                      : isPro
                      ? 'bg-cyan-500/[0.07] border-cyan-400/60 shadow-xl shadow-cyan-500/10'
                      : 'bg-[#060b0e] border-slate-800 opacity-90'
                  }`}
                >
                  {plan.badge && (
                    <span
                      className={`absolute -top-3 left-5 px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider inline-flex items-center gap-1 ${
                        isProPlus
                          ? 'bg-emerald-400 text-[#060b0e]'
                          : 'bg-cyan-400 text-[#060b0e]'
                      }`}
                    >
                      {isProPlus ? <Sparkles className="w-3 h-3" /> : <Star className="w-3 h-3" />}
                      {plan.badge}
                    </span>
                  )}

                  <div>
                    <div className="flex items-center justify-between pt-1">
                      <h4 className="text-base font-extrabold text-white">{plan.name}</h4>
                      {isCurrent && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 text-[10px] font-bold">
                          Current Plan
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">{plan.tagline}</p>

                    <div className="mt-4 pb-4 border-b border-slate-800/80">
                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-black text-white">₹{price.toLocaleString()}</span>
                        <span className="text-[11px] text-slate-400">
                          {duration === '1_YEAR'
                            ? '/ year'
                            : duration === '6_MONTHS'
                            ? '/ 6 months'
                            : duration === '3_MONTHS'
                            ? '/ 3 months'
                            : '/ month'}
                        </span>
                      </div>
                      {savings > 0 && (
                        <p className="text-[11px] font-extrabold text-emerald-300 mt-1">
                          Save ₹{savings.toLocaleString()} vs monthly
                        </p>
                      )}
                    </div>

                    <ul className="mt-4 space-y-2">
                      {plan.features.map((feat) => (
                        <li key={feat} className="text-xs text-slate-200 flex items-start gap-2">
                          <Check
                            className={`w-4 h-4 flex-shrink-0 mt-0.5 ${
                              isProPlus ? 'text-emerald-400' : 'text-cyan-400'
                            }`}
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                      {plan.missing.map((miss) => (
                        <li key={miss} className="text-xs text-slate-500 flex items-start gap-2">
                          <Lock className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-slate-600" />
                          <span>{miss}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-5 pt-3">
                    {isCurrent ? (
                      <button
                        type="button"
                        disabled
                        className="w-full py-2.5 rounded-xl bg-slate-800 text-slate-400 font-bold text-xs cursor-default"
                      >
                        Active Plan
                      </button>
                    ) : plan.id === 'BASE' && (currentPlan === 'PRO' || currentPlan === 'PRO+') ? (
                      <button
                        type="button"
                        disabled
                        className="w-full py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-500 font-semibold text-xs cursor-default"
                      >
                        Included in {currentPlan}
                      </button>
                    ) : waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`w-full py-2.5 px-3 rounded-xl font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition-colors ${
                          isProPlus
                            ? 'bg-emerald-500 hover:bg-emerald-400 text-[#060b0e] shadow-lg shadow-emerald-500/20'
                            : 'bg-cyan-400 hover:bg-cyan-300 text-[#060b0e] shadow-lg shadow-cyan-500/20'
                        }`}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Upgrade to {plan.name}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </a>
                    ) : (
                      <p className="text-center text-[11px] text-amber-300">
                        Ask your GymCentric admin to upgrade to {plan.name}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
