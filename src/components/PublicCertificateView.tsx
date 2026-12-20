import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  LogIn,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { CertificateRecord } from '../types/sso';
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

export function PublicCertificateView({
  token,
  localRecords = [],
  onBackToLogin,
}: PublicCertificateViewProps) {
  const [cert, setCert] = useState<CertificateRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);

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

      // 1. Check in-memory / local cache (same device fallback)
      const localMatch = localRecords.find(
        (r) =>
          buildPublicCertKey(r) === safeKey ||
          r.id === cleanToken ||
          r.regNumber === cleanToken
      );

      try {
        const fb = await import('../services/firebase');
        // 2. Public single-document lookup (no login required)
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

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    if (!cert) {
      setPdfBlobUrl(null);
      return;
    }

    setGeneratingPdf(true);
    import('../utils/pdfGenerators')
      .then(({ generateCertificatePdfBlobUrl }) => generateCertificatePdfBlobUrl(cert))
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setPdfBlobUrl(url);
      })
      .catch((err) => {
        console.error('Error building public certificate PDF preview:', err);
        if (active) setPdfBlobUrl(null);
      })
      .finally(() => {
        if (active) setGeneratingPdf(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [cert]);

  const handleDownloadPdf = async () => {
    if (!cert) return;
    try {
      const { generateCertificatePdf } = await import('../utils/pdfGenerators');
      await generateCertificatePdf(cert);
    } catch (err) {
      console.error('Error downloading certificate PDF:', err);
    }
  };

  const daysLeft = cert ? daysUntilExpiry(cert.expiryDate) : -999;
  const isExpired = daysLeft < 0;
  const isExpiring = !isExpired && daysLeft <= 30;

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Header solo lectura */}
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
                {cert?.companyName || brand.companyName} · Vista pública de solo lectura (PDF)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cert && (
              <button
                type="button"
                onClick={() => void handleDownloadPdf()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Descargar PDF A4</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-5 flex flex-col gap-4">
        {loading ? (
          <div className="flex-1 min-h-[340px] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center gap-3 p-8 text-center">
            <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
            <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Verificando certificado...
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Consultando documento oficial mediante código QR.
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
            {/* Status strip */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                {isExpired ? (
                  <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                ) : isExpiring ? (
                  <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                    {cert.regNumber} · {cert.workerName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    C.I.: {cert.workerId} · Aptitud: <strong className="text-slate-700 dark:text-slate-200">{cert.aptitude}</strong> · Vigencia: {formatDateToDDMMYYYY(cert.issueDate)} al {formatDateToDDMMYYYY(cert.expiryDate)}
                  </p>
                </div>
              </div>
              <span
                className={`px-3 py-1 rounded-lg text-xs font-extrabold whitespace-nowrap self-start sm:self-center ${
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

            {/* Embedded PDF Viewer */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex-1 flex flex-col min-h-[70vh]">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <FileText className="w-4 h-4 text-emerald-600" />
                  <span>Vista previa oficial del PDF A4</span>
                </div>
                {pdfBlobUrl && (
                  <button
                    type="button"
                    onClick={() => void handleDownloadPdf()}
                    className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar</span>
                  </button>
                )}
              </div>

              {generatingPdf ? (
                <div className="flex-1 min-h-[420px] flex flex-col items-center justify-center gap-2 p-8 text-center">
                  <Loader2 className="w-7 h-7 text-emerald-600 animate-spin" />
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Generando documento PDF A4...
                  </p>
                </div>
              ) : pdfBlobUrl ? (
                <div className="flex-1 flex flex-col">
                  <iframe
                    src={`${pdfBlobUrl}#toolbar=1&navpanes=0`}
                    title={`Certificado ${cert.regNumber}`}
                    className="w-full flex-1 min-h-[68vh] border-0 bg-slate-200"
                  />
                  <div className="sm:hidden p-3 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 text-center">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
                      Si tu navegador móvil no muestra la vista previa integrada, descarga el archivo PDF directamente.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleDownloadPdf()}
                      className="w-full px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Descargar PDF A4</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center gap-3 p-8 text-center">
                  <FileText className="w-10 h-10 text-slate-400" />
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Usa el botón inferior para descargar el certificado oficial en formato PDF A4.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleDownloadPdf()}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Descargar PDF A4</span>
                  </button>
                </div>
              )}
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
