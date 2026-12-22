import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BriefcaseMedical,
  CalendarClock,
  CheckCircle2,
  Download,
  Loader2,
  LogIn,
  MapPin,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { BotiquinCatalogItem, BotiquinInspection } from '../types/sso';
import {
  buildPublicBotiquinKey,
  buildPublicBotiquinMirrors,
  type PublicBotiquinMirror,
} from '../utils/qrCodeHelper';
import { getBrandConfig, getEffectiveLogoDataUrl } from '../utils/brandingConfig';
import {
  evaluateBotiquinExpiry,
  formatBotiquinDateDMY,
} from '../utils/botiquinesExport';

interface PublicBotiquinViewProps {
  token: string;
  localInspections?: BotiquinInspection[];
  localCatalog?: BotiquinCatalogItem[];
  onBackToLogin: () => void;
}

export function PublicBotiquinView({
  token,
  localInspections = [],
  localCatalog = [],
  onBackToLogin,
}: PublicBotiquinViewProps) {
  const [mirror, setMirror] = useState<PublicBotiquinMirror | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const brand = getBrandConfig();
  const logoUrl = getEffectiveLogoDataUrl(brand, false);

  useEffect(() => {
    let active = true;
    const cleanToken = decodeURIComponent(token || '').trim();
    const safeKey = buildPublicBotiquinKey(cleanToken);

    const loadBotiquin = async () => {
      setLoading(true);
      setErrorMsg(null);
      setMirror(null);

      if (!safeKey) {
        if (active) {
          setErrorMsg('El enlace del código QR no contiene una placa o nombre de botiquín válido.');
          setLoading(false);
        }
        return;
      }

      // Respaldo local (mismo dispositivo)
      const localMatch = buildPublicBotiquinMirrors(
        localInspections,
        localCatalog,
        brand.companyName
      ).find((m) => m.qrKey === safeKey);

      try {
        const fb = await import('../services/firebase');
        const pubRes = await fb.getDocFromCloud<PublicBotiquinMirror>(
          fb.COLLECTIONS.PUBLIC_BOTIQUINES,
          safeKey
        );

        if (active && pubRes.exists && pubRes.data) {
          setMirror(pubRes.data);
          setLoading(false);
          return;
        }

        if (active && localMatch) {
          setMirror(localMatch);
          setLoading(false);
          return;
        }

        if (active) {
          if (pubRes.error && pubRes.error.includes('permission')) {
            setErrorMsg(
              'El acceso público de consulta QR requiere publicar las reglas actualizadas de Firestore (botiquines_publicos).'
            );
          } else {
            setErrorMsg(
              `No se encontró información publicada para el botiquín "${cleanToken}".`
            );
          }
          setLoading(false);
        }
      } catch {
        if (active) {
          if (localMatch) {
            setMirror(localMatch);
          } else {
            setErrorMsg(
              'No fue posible consultar el botiquín en este momento. Verifica tu conexión a internet.'
            );
          }
          setLoading(false);
        }
      }
    };

    void loadBotiquin();
    return () => {
      active = false;
    };
  }, [token, localInspections, localCatalog, brand.companyName]);

  const latest = mirror?.latestInspection || null;

  const summary = useMemo(() => {
    const items = latest?.items || [];
    let okCount = 0;
    let missingCount = 0;
    let expiredCount = 0;
    let expiringSoonCount = 0;

    items.forEach((item) => {
      if (item.status === 'OK') okCount += 1;
      else missingCount += 1;
      const exp = evaluateBotiquinExpiry(item.expiryDate);
      if (exp === 'EXPIRED') expiredCount += 1;
      else if (exp === 'EXPIRING_SOON') expiringSoonCount += 1;
    });

    const total = items.length;
    const pct = total > 0 ? Math.round((okCount / total) * 100) : 0;
    const hasCritical = missingCount > 0 || expiredCount > 0;
    const hasWarning = !hasCritical && expiringSoonCount > 0;

    return {
      total,
      okCount,
      missingCount,
      expiredCount,
      expiringSoonCount,
      pct,
      hasCritical,
      hasWarning,
    };
  }, [latest]);

  const handleDownloadPdf = async () => {
    if (!latest) return;
    setDownloadingPdf(true);
    try {
      const { generateBotiquinOfficialPdf } = await import('../utils/botiquinesExport');
      await generateBotiquinOfficialPdf(latest);
    } catch (err) {
      console.error('Error downloading public botiquin PDF:', err);
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Encabezado solo lectura */}
      <header className="bg-navy-950 text-white border-b border-white/10 shadow-sm">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {logoUrl ? (
              <div className="bg-white rounded-lg px-2 py-1 shrink-0">
                <img
                  src={logoUrl}
                  alt={brand.companyName}
                  className="h-7 w-auto object-contain max-w-[110px]"
                />
              </div>
            ) : (
              <div className="w-9 h-9 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
                <BriefcaseMedical className="w-5 h-5 text-emerald-400" />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold tracking-tight truncate">
                Consulta Pública de Botiquín
              </h1>
              <p className="text-[11px] text-emerald-300 truncate">
                {mirror?.companyName || brand.companyName} · Vista de solo lectura (QR permanente)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {latest && (
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => void handleDownloadPdf()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                {downloadingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>Descargar PDF</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-5 flex flex-col gap-4">
        {loading ? (
          <div className="flex-1 min-h-[340px] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center gap-3 p-8 text-center">
            <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
            <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Consultando estado del botiquín...
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Obteniendo la última inspección registrada mediante código QR.
            </p>
          </div>
        ) : errorMsg || !mirror ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3 my-auto">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
              <XCircle className="w-6 h-6" />
            </div>
            <h2 className="text-base font-extrabold text-navy-900 dark:text-white">
              Botiquín no disponible
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
              {errorMsg || 'No se pudo cargar la información del botiquín solicitado.'}
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onBackToLogin}
                className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Ir al inicio de sesión</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Franja principal de estado */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    !latest
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                      : summary.hasCritical
                        ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                        : summary.hasWarning
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                          : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {!latest ? (
                    <BriefcaseMedical className="w-5 h-5" />
                  ) : summary.hasCritical ? (
                    <XCircle className="w-5 h-5" />
                  ) : summary.hasWarning ? (
                    <AlertTriangle className="w-5 h-5" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
                      {mirror.label}
                    </h2>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                      {mirror.clasificacion}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 mt-1">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      <strong>Ubicación actual:</strong>{' '}
                      {mirror.ubicacionActual || 'Sin ubicación registrada'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                      <strong>Responsable:</strong> {mirror.responsable || 'Sin asignar'}
                    </span>
                    {latest && (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                        <strong>Última inspección:</strong>{' '}
                        {formatBotiquinDateDMY(latest.fecha) || 'Sin fecha'}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <span
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold whitespace-nowrap self-start sm:self-center ${
                  !latest
                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    : summary.hasCritical
                      ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                      : summary.hasWarning
                        ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                        : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {!latest
                  ? 'PENDIENTE DE INSPECCIÓN'
                  : summary.hasCritical
                    ? 'CON NOVEDADES'
                    : summary.hasWarning
                      ? 'PRÓXIMO A VENCER'
                      : 'BOTIQUÍN OPERATIVO'}
              </span>
            </div>

            {!latest ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
                <ShieldCheck className="w-9 h-9 text-slate-400 mx-auto" />
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Botiquín registrado, aún sin inspecciones
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Cuando el equipo de SSO registre la primera inspección, el estado detallado aparecerá automáticamente aquí con este mismo código QR.
                </p>
              </div>
            ) : (
              <>
                {/* Indicadores rápidos */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Cumplimiento
                    </p>
                    <p className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                      {summary.pct}%
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {summary.okCount} / {summary.total} ítems OK
                    </p>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Faltantes / Novedades
                    </p>
                    <p
                      className={`text-xl font-extrabold tabular-nums mt-0.5 ${
                        summary.missingCount > 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {summary.missingCount}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Unidades por reponer
                    </p>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Ítems Caducados
                    </p>
                    <p
                      className={`text-xl font-extrabold tabular-nums mt-0.5 ${
                        summary.expiredCount > 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {summary.expiredCount}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Requieren reemplazo
                    </p>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Por vencer (≤ 30d)
                    </p>
                    <p
                      className={`text-xl font-extrabold tabular-nums mt-0.5 ${
                        summary.expiringSoonCount > 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {summary.expiringSoonCount}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Próxima revisión
                    </p>
                  </div>
                </div>

                {/* Lista de verificación */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        Detalle de la última inspección
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Revisado por: <strong>{latest.revisadoPor || 'No registrado'}</strong> ·
                        Mantenimiento: <strong>{latest.mantenimiento || 'NO'}</strong>
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      {mirror.inspectionCount} {mirror.inspectionCount === 1 ? 'inspección' : 'inspecciones'} registradas
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-100/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                          <th className="py-2.5 px-3 font-bold text-center w-10">#</th>
                          <th className="py-2.5 px-3 font-bold">Insumo / Equipo</th>
                          <th className="py-2.5 px-3 font-bold text-center w-16">Mín.</th>
                          <th className="py-2.5 px-3 font-bold text-center w-16">Físico</th>
                          <th className="py-2.5 px-3 font-bold text-center w-20">Estado</th>
                          <th className="py-2.5 px-3 font-bold text-center w-28">Caducidad</th>
                          <th className="py-2.5 px-3 font-bold">Observación</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {latest.items.map((item, idx) => {
                          const exp = evaluateBotiquinExpiry(item.expiryDate);
                          return (
                            <tr
                              key={`${item.row || idx}-${item.name}`}
                              className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                            >
                              <td className="py-2 px-3 text-center text-slate-400 tabular-nums">
                                {idx + 1}
                              </td>
                              <td className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-100">
                                {item.name}
                              </td>
                              <td className="py-2 px-3 text-center tabular-nums text-slate-600 dark:text-slate-300">
                                {item.minQty}
                              </td>
                              <td className="py-2 px-3 text-center tabular-nums font-bold text-slate-800 dark:text-slate-100">
                                {item.actualQty}
                              </td>
                              <td className="py-2 px-3 text-center">
                                {item.status === 'OK' ? (
                                  <span className="inline-flex px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                                    OK
                                  </span>
                                ) : (
                                  <span className="inline-flex px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-bold text-[10px]">
                                    FALTA
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-center tabular-nums">
                                {item.expiryDate ? (
                                  <span
                                    className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      exp === 'EXPIRED'
                                        ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                        : exp === 'EXPIRING_SOON'
                                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                                          : 'text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {formatBotiquinDateDMY(item.expiryDate)}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                                {item.observation || '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {latest.obsGenerales && (
                    <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-700 text-xs">
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        Observaciones generales:{' '}
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">
                        {latest.obsGenerales}
                      </span>
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </main>

      <footer className="py-3 px-4 text-center text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-center gap-3">
        <span>Registro de botiquín en modo solo lectura.</span>
        <button
          type="button"
          onClick={onBackToLogin}
          className="font-semibold text-navy-900 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
        >
          <LogIn className="w-3 h-3" />
          <span>Acceso al sistema</span>
        </button>
      </footer>
    </div>
  );
}
