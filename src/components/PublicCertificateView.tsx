import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Briefcase,
  CalendarClock,
  Check,
  CheckCircle2,
  Download,
  FileCheck2,
  Loader2,
  LogIn,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  BASE_PROTOCOLS,
  CONFINED_EVAL_SECTIONS,
  ELECTRICAL_ACTIVITY_FIELDS,
  ELECTRICAL_INSPECTION_FIELDS,
  type CertificateRecord,
  type RiskType,
} from '../types/sso';
import { buildPublicCertKey } from '../utils/qrCodeHelper';
import { getBrandConfig, getEffectiveLogoDataUrl } from '../utils/brandingConfig';
import { formatDateToDDMMYYYY } from '../utils/morbidityHelpers';

interface PublicCertificateViewProps {
  token: string;
  localRecords?: CertificateRecord[];
  onBackToLogin: () => void;
}

function daysUntilExpiry(expiryDate?: string): number {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return -999;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const exp = new Date(`${expiryDate}T00:00:00`);
  if (Number.isNaN(exp.getTime())) return -999;
  return Math.ceil((exp.getTime() - now.getTime()) / 86400000);
}

function getRiskLabel(risk: RiskType): string {
  return BASE_PROTOCOLS[risk]?.shortLabel || risk;
}

function getRiskTitle(risk: RiskType): string {
  return BASE_PROTOCOLS[risk]?.title || risk;
}

function getAptitudeTone(aptitude?: string): 'emerald' | 'amber' | 'rose' {
  const norm = String(aptitude || '').toUpperCase();
  if (norm.includes('NO APTO')) return 'rose';
  if (norm.includes('RESTRIC') || norm.includes('OBSERV') || norm.includes('PEND')) {
    return 'amber';
  }
  return 'emerald';
}

export function PublicCertificateView({
  token,
  localRecords = [],
  onBackToLogin,
}: PublicCertificateViewProps) {
  const [cert, setCert] = useState<CertificateRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const brand = getBrandConfig();
  const logoUrl = getEffectiveLogoDataUrl(brand, false);

  useEffect(() => {
    let active = true;
    const cleanToken = decodeURIComponent(token || '').trim();
    const safeKey = buildPublicCertKey(cleanToken);

    const loadCert = async () => {
      setLoading(true);
      setErrorMsg(null);
      setCert(null);

      if (!safeKey) {
        if (active) {
          setErrorMsg('El enlace del código QR no contiene un código de certificado válido.');
          setLoading(false);
        }
        return;
      }

      // 1. Respaldo en caché local (mismo dispositivo)
      const localMatch = localRecords.find(
        (r) =>
          buildPublicCertKey(r) === safeKey ||
          r.id === cleanToken ||
          r.regNumber === cleanToken
      );

      try {
        const fb = await import('../services/firebase');
        // 2. Consulta pública de un solo documento por clave exacta (sin inicio de sesión)
        const pubRes = await fb.getDocFromCloud<CertificateRecord>(
          fb.COLLECTIONS.PUBLIC_CERTS,
          safeKey
        );
        if (active && pubRes.exists && pubRes.data) {
          setCert(pubRes.data);
          setLoading(false);
          return;
        }

        if (active && localMatch) {
          setCert(localMatch);
          setLoading(false);
          return;
        }

        if (active) {
          if (pubRes.error && pubRes.error.includes('permission')) {
            setErrorMsg(
              'El acceso público de verificación QR requiere publicar las reglas actualizadas de Firestore (certificados_publicos).'
            );
          } else {
            setErrorMsg(
              `No se encontró ningún certificado publicado para el código "${cleanToken}".`
            );
          }
          setLoading(false);
        }
      } catch {
        if (active) {
          if (localMatch) {
            setCert(localMatch);
          } else {
            setErrorMsg(
              'No fue posible consultar el certificado en este momento. Verifica tu conexión a internet.'
            );
          }
          setLoading(false);
        }
      }
    };

    void loadCert();
    return () => {
      active = false;
    };
  }, [token, localRecords]);

  const handleDownloadPdf = async () => {
    if (!cert) return;
    setDownloadingPdf(true);
    try {
      const { generateCertificatePdf } = await import('../utils/pdfGenerators');
      await generateCertificatePdf(cert);
    } catch (err) {
      console.error('Error downloading certificate PDF:', err);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const daysLeft = cert ? daysUntilExpiry(cert.expiryDate) : -999;
  const isExpired = daysLeft < 0;
  const isExpiring = !isExpired && daysLeft <= 30;
  const aptTone = getAptitudeTone(cert?.aptitude);
  const isNotApt = aptTone === 'rose';

  const vitalRows = useMemo(() => {
    if (!cert?.vitals) return [];
    const v = cert.vitals;
    const rows: Array<{ label: string; value: string }> = [];
    if (v.sys || v.dia) rows.push({ label: 'Presión Arterial (TA)', value: `${v.sys || '—'}/${v.dia || '—'} mmHg` });
    if (v.hr) rows.push({ label: 'Frecuencia Cardíaca', value: `${v.hr} lpm` });
    if (v.rpm) rows.push({ label: 'Frecuencia Respiratoria', value: `${v.rpm} rpm` });
    if (v.spo2) rows.push({ label: 'Saturación SpO₂', value: `${v.spo2}%` });
    if (v.glu) rows.push({ label: 'Glucemia', value: `${v.glu} mg/dL` });
    if (v.weight) rows.push({ label: 'Peso', value: `${v.weight} kg` });
    if (v.height) rows.push({ label: 'Talla', value: `${v.height} cm` });
    if (v.waist) rows.push({ label: 'Perímetro Abdominal', value: `${v.waist} cm` });
    if (v.imc) rows.push({ label: 'IMC', value: `${v.imc}` });
    return rows;
  }, [cert]);

  const protocolCheckSummary = useMemo(() => {
    if (!cert?.risks?.length) return [];
    return cert.risks.map((risk) => {
      const customItems = cert.customProtocols?.[risk]?.med;
      const items =
        customItems && customItems.length > 0
          ? customItems.map((it, idx) => ({
              label: it.label,
              value: it.result || cert.checks?.[`${risk}_${idx}`] || '—',
            }))
          : (BASE_PROTOCOLS[risk]?.med || []).map((label, idx) => ({
              label,
              value: cert.checks?.[`${risk}_${idx}`] || '—',
            }));
      return {
        risk,
        title: getRiskTitle(risk),
        items,
      };
    });
  }, [cert]);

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
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold tracking-tight truncate">
                Verificación de Certificado de Alto Riesgo
              </h1>
              <p className="text-[11px] text-emerald-300 truncate">
                {cert?.companyName || brand.companyName} · Vista pública de solo lectura (QR)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cert && (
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
                <span>Descargar PDF A4</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Contenido Principal */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-5 flex flex-col gap-4">
        {loading ? (
          <div className="flex-1 min-h-[340px] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center gap-3 p-8 text-center">
            <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
            <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Verificando certificado...
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Consultando estado oficial mediante código QR.
            </p>
          </div>
        ) : errorMsg || !cert ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3 my-auto">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
              <XCircle className="w-6 h-6" />
            </div>
            <h2 className="text-base font-extrabold text-navy-900 dark:text-white">
              Certificado no disponible
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
              {errorMsg || 'No se pudo cargar el certificado solicitado.'}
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
            {/* Franja principal de estado (igual que Botiquines) */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    isExpired || isNotApt
                      ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                      : isExpiring || aptTone === 'amber'
                        ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                        : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {isExpired || isNotApt ? (
                    <XCircle className="w-5 h-5" />
                  ) : isExpiring || aptTone === 'amber' ? (
                    <AlertTriangle className="w-5 h-5" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5" />
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
                      {cert.workerName}
                    </h2>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 tabular-nums">
                      {cert.regNumber}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 mt-1">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                      <strong>C.I.:</strong> {cert.workerId || '—'}
                      {cert.workerAge ? ` (${cert.workerAge} años)` : ''}
                    </span>
                    {cert.workerRole && (
                      <span className="inline-flex items-center gap-1">
                        <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                        <strong>Cargo:</strong> {cert.workerRole}
                      </span>
                    )}
                    {cert.projectArea && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        <strong>Área:</strong> {cert.projectArea}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                      <strong>Vigencia:</strong> {formatDateToDDMMYYYY(cert.issueDate)} al{' '}
                      {formatDateToDDMMYYYY(cert.expiryDate)}
                    </span>
                  </div>
                </div>
              </div>

              <span
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold whitespace-nowrap self-start sm:self-center ${
                  isExpired
                    ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                    : isExpiring
                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                      : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {isExpired
                  ? 'VENCIDO'
                  : isExpiring
                    ? `POR VENCER (${daysLeft}d)`
                    : 'CERTIFICADO VIGENTE'}
              </span>
            </div>

            {/* Indicadores rápidos */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Aptitud Médica
                </p>
                <p
                  className={`text-sm sm:text-base font-extrabold mt-1 leading-snug ${
                    aptTone === 'rose'
                      ? 'text-rose-600 dark:text-rose-400'
                      : aptTone === 'amber'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {cert.aptitude}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Dictamen oficial
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Estado de Vigencia
                </p>
                <p
                  className={`text-xl font-extrabold tabular-nums mt-0.5 ${
                    isExpired
                      ? 'text-rose-600 dark:text-rose-400'
                      : isExpiring
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {isExpired ? '0d' : `${daysLeft}d`}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {isExpired
                    ? 'Certificado vencido'
                    : `Restantes (${cert.validityType || 'Según vigencia'})`}
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Trabajos Evaluados
                </p>
                <p className="text-xl font-extrabold text-slate-800 dark:text-slate-100 tabular-nums mt-0.5">
                  {cert.risks?.length || 0}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {cert.risks?.length
                    ? cert.risks.map(getRiskLabel).join(', ')
                    : 'Sin riesgos'}
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Fecha de Emisión
                </p>
                <p className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-slate-100 tabular-nums mt-1">
                  {formatDateToDDMMYYYY(cert.issueDate) || '—'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                  Vence: {formatDateToDDMMYYYY(cert.expiryDate) || '—'}
                </p>
              </div>
            </div>

            {/* Riesgos autorizados y detalles de actividad */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-emerald-600" />
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Detalle del Certificado y Riesgos Evaluados
                  </h3>
                </div>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {cert.companyName || brand.companyName}
                </span>
              </div>

              <div className="p-4 space-y-4">
                {cert.risks?.length > 0 && (
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                      Riesgos Críticos Evaluados
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {cert.risks.map((risk) => (
                        <span
                          key={risk}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800/70"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>{getRiskTitle(risk)}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Actividad a realizar
                    </p>
                    <p className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                      {cert.activityToPerform || 'No especificada'}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Especificación de riesgo
                    </p>
                    <p className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                      {cert.riskSpec || 'No especificada'}
                    </p>
                  </div>
                </div>

                {/* Signos vitales evaluados */}
                {vitalRows.length > 0 && (
                  <div>
                    <div className="flex items-center gap-1.5 mb-2">
                      <Activity className="w-3.5 h-3.5 text-emerald-600" />
                      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Signos Vitales Evaluados
                      </p>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2">
                      {vitalRows.map((row) => (
                        <div
                          key={row.label}
                          className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70"
                        >
                          <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                            {row.label}
                          </p>
                          <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 tabular-nums mt-0.5">
                            {row.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Pruebas vestibulares si aplica */}
                {cert.vestibular && (cert.vestibular.romberg || cert.vestibular.unterberger || cert.vestibular.angle) && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-2">
                      <p className="text-[12px] font-semibold text-slate-800 dark:text-slate-100">
                        Pruebas vestibulares específicas
                      </p>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Equilibrio · Alturas
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {cert.vestibular.romberg && (
                        <div className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12.5px] ${
                          cert.vestibular.romberg.toUpperCase().includes('NO APTO')
                            ? 'bg-rose-50/50 dark:bg-rose-950/20'
                            : ''
                        }`}>
                          <span className="text-slate-600 dark:text-slate-300 flex items-center gap-2.5">
                            <span className="text-[11px] font-semibold text-slate-400 tabular-nums">01</span>
                            Romberg (30 s)
                          </span>
                          <span className={`font-semibold ${
                            cert.vestibular.romberg.toUpperCase().includes('NO APTO')
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}>
                            {cert.vestibular.romberg}
                          </span>
                        </div>
                      )}
                      {cert.vestibular.unterberger && (
                        <div className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12.5px] ${
                          cert.vestibular.unterberger.toUpperCase().includes('NO APTO')
                            ? 'bg-rose-50/50 dark:bg-rose-950/20'
                            : ''
                        }`}>
                          <span className="text-slate-600 dark:text-slate-300 flex items-center gap-2.5">
                            <span className="text-[11px] font-semibold text-slate-400 tabular-nums">02</span>
                            Unterberger / Fukuda (50 pasos)
                          </span>
                          <span className={`font-semibold ${
                            cert.vestibular.unterberger.toUpperCase().includes('NO APTO')
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}>
                            {cert.vestibular.unterberger}
                          </span>
                        </div>
                      )}
                      {cert.vestibular.angle && (
                        <div className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12.5px] ${
                          Number(cert.vestibular.angle) > 45
                            ? 'bg-rose-50/50 dark:bg-rose-950/20'
                            : ''
                        }`}>
                          <span className="text-slate-600 dark:text-slate-300 flex items-center gap-2.5">
                            <span className="text-[11px] font-semibold text-slate-400 tabular-nums">03</span>
                            Rotación angular medida
                          </span>
                          <span className={`font-semibold tabular-nums ${
                            Number(cert.vestibular.angle) > 45
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-slate-800 dark:text-slate-100'
                          }`}>
                            {cert.vestibular.angle}°
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Evaluación específica de Espacios Confinados */}
                {cert.risks?.includes('confinados') && cert.confinedEval && (
                  <div className="space-y-3">
                    {CONFINED_EVAL_SECTIONS.map((sec, secIdx) => {
                      const sectionData = cert.confinedEval?.[sec.sectionKey] as Record<string, string> | undefined;
                      const formattedTitle =
                        sec.title.charAt(0).toUpperCase() + sec.title.slice(1).toLowerCase();
                      return (
                        <div
                          key={sec.sectionKey}
                          className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 overflow-hidden"
                        >
                          <div className="px-3.5 py-2.5 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-2">
                            <p className="text-[12px] font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                              <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                                {String(secIdx + 1).padStart(2, '0')}
                              </span>
                              <span>{formattedTitle}</span>
                            </p>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              Espacios confinados · {sec.fields.length} campos
                            </span>
                          </div>
                          <div className="divide-y divide-slate-100 dark:divide-slate-800">
                            {sec.fields.map((field, fIdx) => {
                              const val = sectionData?.[field.key];
                              return (
                                <div
                                  key={field.key}
                                  className="px-3.5 py-2 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-1 sm:gap-4 items-baseline text-[12.5px]"
                                >
                                  <span className="text-slate-600 dark:text-slate-300 flex items-baseline gap-2.5">
                                    <span className="text-[11px] font-medium text-slate-400 tabular-nums shrink-0">
                                      {String(fIdx + 1).padStart(2, '0')}
                                    </span>
                                    <span>{field.label}</span>
                                  </span>
                                  <span className={val ? 'font-medium text-slate-800 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'}>
                                    {val || '—'}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Evaluación específica de Trabajos Eléctricos */}
                {cert.risks?.includes('electrico') && cert.electricalEval && (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 overflow-hidden">
                      <div className="px-3.5 py-2.5 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-2">
                        <p className="text-[12px] font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-slate-400 tabular-nums">01</span>
                          <span>Inspección clínica</span>
                        </p>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          Trabajos eléctricos · {ELECTRICAL_INSPECTION_FIELDS.length} campos
                        </span>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {ELECTRICAL_INSPECTION_FIELDS.map((field, fIdx) => {
                          const val = cert.electricalEval?.inspeccion?.[field.key];
                          return (
                            <div
                              key={field.key}
                              className="px-3.5 py-2 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-1 sm:gap-4 items-baseline text-[12.5px]"
                            >
                              <span className="text-slate-600 dark:text-slate-300 flex items-baseline gap-2.5">
                                <span className="text-[11px] font-medium text-slate-400 tabular-nums shrink-0">
                                  {String(fIdx + 1).padStart(2, '0')}
                                </span>
                                <span>{field.label}</span>
                              </span>
                              <span className={val ? 'font-medium text-slate-800 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'}>
                                {val || '—'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 overflow-hidden">
                      <div className="px-3.5 py-2.5 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-2">
                        <p className="text-[12px] font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-slate-400 tabular-nums">02</span>
                          <span>Actividad eléctrica para la cual se evalúa</span>
                        </p>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {ELECTRICAL_ACTIVITY_FIELDS.filter((a) => Boolean(cert.electricalEval?.actividades?.[a.key])).length} / {ELECTRICAL_ACTIVITY_FIELDS.length} seleccionadas
                        </span>
                      </div>
                      <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {ELECTRICAL_ACTIVITY_FIELDS.map((act) => {
                          const checked = Boolean(cert.electricalEval?.actividades?.[act.key]);
                          return (
                            <div
                              key={act.key}
                              className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-2.5 text-[12.5px] ${
                                checked
                                  ? 'border-emerald-300/90 bg-emerald-50/60 dark:border-emerald-800/70 dark:bg-emerald-950/25 text-slate-800 dark:text-slate-100 font-medium'
                                  : 'border-slate-200/80 bg-slate-50/40 dark:border-slate-800 dark:bg-slate-800/30 text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              <span className="flex items-center gap-2.5">
                                <span
                                  className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                    checked
                                      ? 'bg-emerald-600 border-emerald-600 text-white'
                                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3 stroke-[2.5]" />}
                                </span>
                                <span>{act.label}</span>
                              </span>
                              <span className="text-[11px] font-medium shrink-0">
                                {checked ? 'Sí' : 'No'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Tabla de protocolos verificados */}
                {protocolCheckSummary.length > 0 && (
                  <div className="space-y-3">
                    {protocolCheckSummary.map((group) => (
                      <div
                        key={group.risk}
                        className="rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden"
                      >
                        <div className="px-3 py-2 bg-slate-100/80 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700/80 text-xs font-bold text-slate-700 dark:text-slate-200">
                          Protocolo: {group.title}
                        </div>
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {group.items.map((it, idx) => (
                            <div
                              key={`${group.risk}-${idx}`}
                              className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                            >
                              <span className="text-slate-700 dark:text-slate-200">
                                {it.label}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                                  it.value.toUpperCase().includes('NORMAL') ||
                                  it.value.toUpperCase().includes('APTO') ||
                                  it.value.toUpperCase().includes('OK') ||
                                  it.value.toUpperCase().includes('CUMPLE')
                                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                    : it.value.toUpperCase().includes('ALTER') ||
                                        it.value.toUpperCase().includes('NO ')
                                      ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {it.value}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Observaciones y responsables */}
                {cert.medicalNotes && (
                  <div className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-800/60 text-xs">
                    <p className="font-bold text-amber-800 dark:text-amber-300 mb-0.5">
                      Observaciones / Recomendaciones Médicas
                    </p>
                    <p className="text-slate-700 dark:text-slate-200 whitespace-pre-line">
                      {cert.medicalNotes}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70 flex items-center gap-2.5">
                    <Stethoscope className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        Médico Evaluador
                      </p>
                      <p className="font-bold text-slate-800 dark:text-slate-100 truncate">
                        {cert.doctorName || 'No registrado'}
                      </p>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70 flex items-center gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        Responsable SSO
                      </p>
                      <p className="font-bold text-slate-800 dark:text-slate-100 truncate">
                        {cert.ssoOfficer || 'No registrado'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Botón de descarga de respaldo al final (cómodo en móviles) */}
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    disabled={downloadingPdf}
                    onClick={() => void handleDownloadPdf()}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
                  >
                    {downloadingPdf ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>Descargar Certificado Oficial PDF A4</span>
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      <footer className="py-3 px-4 text-center text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-center gap-3">
        <span>Documento verificado en modo solo lectura.</span>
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
