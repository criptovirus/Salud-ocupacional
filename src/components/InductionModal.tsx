import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Layers,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { INDUCTION_MODULES, INDUCTION_ROLES_INFO } from '../data/inductionData';
import type { AppTab, UserAccount } from '../types/sso';

interface InductionModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: UserAccount;
  onNavigateTab: (tab: AppTab) => void;
  onDownloadPdf: () => Promise<void> | void;
}

export function InductionModal({
  open,
  onClose,
  currentUser,
  onNavigateTab,
  onDownloadPdf,
}: InductionModalProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  if (!open) return null;

  const canEdit = currentUser.role !== 'supervisor';
  const isAdmin = currentUser.role === 'admin';
  const step = INDUCTION_MODULES[activeIndex] || INDUCTION_MODULES[0];

  const canNavigateToStepTarget = Boolean(
    step.targetTab &&
      (!step.requiresAdmin || isAdmin) &&
      (!step.requiresEdit || canEdit)
  );

  const handleGoToModule = () => {
    if (!step.targetTab || !canNavigateToStepTarget) return;
    onNavigateTab(step.targetTab);
    onClose();
  };

  const handleDownload = async () => {
    setDownloadingPdf(true);
    try {
      await onDownloadPdf();
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Inducción del Sistema Documental SSO"
    >
      <div className="w-full max-w-5xl max-h-[90vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-navy-950 text-white flex flex-wrap items-center justify-between gap-3 shrink-0 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold tracking-tight truncate">
                Inducción del Sistema Documental SSO
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Guía práctica de módulos, flujos conectados y permisos · Rol actual:{' '}
                <span className="text-emerald-300 font-semibold">
                  {currentUser.roleLabel}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={() => void handleDownload()}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingPdf ? 'Generando PDF...' : 'Descargar Inducción PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer transition"
              aria-label="Cerrar inducción"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Left Module Index + Right Step Detail */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Sidebar Steps */}
          <aside className="md:w-72 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 overflow-x-auto md:overflow-y-auto custom-scroll shrink-0">
            <div className="p-2.5 flex md:flex-col gap-1.5 min-w-max md:min-w-0">
              {INDUCTION_MODULES.map((item, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className={`text-left px-3 py-2.5 rounded-xl transition cursor-pointer flex items-center gap-2.5 shrink-0 md:shrink ${
                      isActive
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span
                      className={`text-[11px] font-mono font-bold px-1.5 py-0.5 rounded-md tabular-nums shrink-0 ${
                        isActive
                          ? 'bg-emerald-500 text-white dark:bg-emerald-600'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {item.stepNumber}
                    </span>
                    <span className="text-xs truncate">{item.title}</span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Main Step Content */}
          <div className="flex-1 overflow-y-auto custom-scroll p-5 sm:p-6 space-y-5">
            {/* Title & Summary */}
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="space-y-1 max-w-2xl">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Módulo {step.stepNumber} de {String(INDUCTION_MODULES.length - 1).padStart(2, '0')}
                </span>
                <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                  {step.title}
                </h3>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {step.subtitle}
                </p>
              </div>

              {step.targetTab && (
                <button
                  type="button"
                  disabled={!canNavigateToStepTarget}
                  onClick={handleGoToModule}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white hover:opacity-90 text-white dark:text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                  title={
                    canNavigateToStepTarget
                      ? `Abrir ${step.title}`
                      : 'No disponible para tu rol actual'
                  }
                >
                  <span>Ir a este apartado</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {step.summary}
            </div>

            {/* Roles overview on step 00 */}
            {step.id === 'welcome' && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Niveles de Acceso en la Plataforma</span>
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {INDUCTION_ROLES_INFO.map((r) => (
                    <div
                      key={r.role}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5"
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {r.role}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                        {r.scope}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Key Actions */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>¿Qué puedes hacer aquí?</span>
              </h4>
              <ul className="space-y-2">
                {step.actions.map((act, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed"
                  >
                    <span className="w-5 h-5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] flex items-center justify-center shrink-0 tabular-nums mt-0.5">
                      {idx + 1}
                    </span>
                    <span>{act}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Connections & Outputs */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Conexión con Otros Módulos</span>
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {step.connections.map((conn, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-amber-600 dark:text-amber-400 font-bold">•</span>
                      <span>{conn}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Reportes y Resultados</span>
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {step.outputs.map((out, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                      <span>{out}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Navigation */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Paso <strong className="text-slate-900 dark:text-white">{activeIndex + 1}</strong> de{' '}
            {INDUCTION_MODULES.length}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => setActiveIndex((prev) => Math.max(0, prev - 1))}
              className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Anterior</span>
            </button>

            {activeIndex < INDUCTION_MODULES.length - 1 ? (
              <button
                type="button"
                onClick={() =>
                  setActiveIndex((prev) =>
                    Math.min(INDUCTION_MODULES.length - 1, prev + 1)
                  )
                }
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition"
              >
                <span>Siguiente</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold cursor-pointer transition"
              >
                Finalizar inducción
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
