import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Share2,
  X,
} from 'lucide-react';
import type { CertificateRecord } from '../types/sso';
import { sanitizeFilenameToken } from '../utils/brandingConfig';
import {
  buildCertificateWhatsAppMessage,
  generateCertificateQrCardDataUrl,
} from '../utils/qrCodeHelper';

interface CertificateQrShareModalProps {
  cert: CertificateRecord | null;
  onClose: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onEnsurePublished?: (cert: CertificateRecord) => void;
}

export function CertificateQrShareModal({
  cert,
  onClose,
  onNotify,
  onEnsurePublished,
}: CertificateQrShareModalProps) {
  const [phone, setPhone] = useState('');
  const [cardDataUrl, setCardDataUrl] = useState<string>('');
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [canShareFile, setCanShareFile] = useState(false);

  const ensurePublishedRef = useRef(onEnsurePublished);
  useEffect(() => {
    ensurePublishedRef.current = onEnsurePublished;
  }, [onEnsurePublished]);

  const message = useMemo(() => {
    if (!cert) return '';
    return buildCertificateWhatsAppMessage(cert);
  }, [cert]);

  const fileName = useMemo(() => {
    if (!cert) return 'Tarjeta_QR_Certificado.png';
    const reg = sanitizeFilenameToken(cert.regNumber || cert.id || 'CERT');
    const name = sanitizeFilenameToken(cert.workerName || 'TRABAJADOR');
    return `Tarjeta_QR_${reg}_${name}.png`;
  }, [cert]);

  useEffect(() => {
    if (!cert) {
      setCardDataUrl('');
      setCardBlob(null);
      setError('');
      setCopiedText(false);
      setCopiedImage(false);
      setCanShareFile(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError('');
    setCardDataUrl('');
    setCardBlob(null);
    ensurePublishedRef.current?.(cert);

    generateCertificateQrCardDataUrl(cert)
      .then(({ dataUrl, blob }) => {
        if (!active) return;
        setCardDataUrl(dataUrl);
        setCardBlob(blob);
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
            const testFile = new File([blob], fileName, { type: 'image/png' });
            setCanShareFile(navigator.canShare({ files: [testFile] }));
          } else {
            setCanShareFile(false);
          }
        } catch {
          setCanShareFile(false);
        }
      })
      .catch((err) => {
        if (!active) return;
        console.error(err);
        setError('No se pudo generar la tarjeta empresarial QR.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [cert, fileName]);

  if (!cert) return null;

  const cleanPhone = phone.replace(/\D/g, '');
  const whatsAppUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;

  const handleDownloadPng = () => {
    if (!cardDataUrl) return;
    const link = document.createElement('a');
    link.href = cardDataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onNotify?.('Tarjeta empresarial QR descargada en PNG.', 'success');
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopiedText(true);
      onNotify?.('Mensaje empresarial y enlace copiados al portapapeles.', 'success');
      window.setTimeout(() => setCopiedText(false), 2200);
    } catch {
      onNotify?.('No se pudo copiar el texto automáticamente.', 'error');
    }
  };

  const handleCopyImage = async () => {
    if (!cardBlob) return;
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        onNotify?.('Tu navegador no admite copiar imágenes. Usa Descargar PNG.', 'info');
        return;
      }
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': cardBlob }),
      ]);
      setCopiedImage(true);
      onNotify?.(
        'Imagen copiada. Ya puedes pegarla con Ctrl+V directamente en WhatsApp Web.',
        'success'
      );
      window.setTimeout(() => setCopiedImage(false), 2500);
    } catch {
      onNotify?.(
        'No se pudo copiar la imagen al portapapeles. Usa Descargar PNG.',
        'info'
      );
    }
  };

  const handleShareNative = async () => {
    if (!cardBlob) return;
    try {
      const file = new File([cardBlob], fileName, { type: 'image/png' });
      await navigator.share({
        title: `Certificado QR — ${cert.workerName}`,
        text: message,
        files: [file],
      });
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        onNotify?.('No se pudo abrir el menú de compartir del dispositivo.', 'info');
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/80 p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-4xl w-full border border-slate-200 dark:border-slate-700 overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-navy-900 text-white px-5 py-3.5 flex items-center justify-between border-b-2 border-emerald-500">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
              <MessageCircle className="w-4 h-4 text-emerald-300" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base">
                Tarjeta Empresarial QR — Envío por WhatsApp
              </h3>
              <p className="text-[11px] text-slate-300 tabular-nums">
                {cert.workerName} · {cert.regNumber}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            aria-label="Cerrar ventana de WhatsApp QR"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5 max-h-[82vh] overflow-y-auto">
          {/* Preview Column */}
          <div className="md:col-span-6 flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-800/70 rounded-2xl p-4 border border-slate-200 dark:border-slate-700">
            {loading ? (
              <div className="h-[380px] flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
                <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
                <span className="text-xs font-semibold">
                  Generando credencial empresarial QR...
                </span>
              </div>
            ) : error ? (
              <div className="h-[300px] flex flex-col items-center justify-center gap-2 text-rose-600 dark:text-rose-400 text-xs font-semibold text-center px-4">
                <ImageIcon className="w-8 h-8 opacity-70" />
                <p>{error}</p>
              </div>
            ) : cardDataUrl ? (
              <img
                src={cardDataUrl}
                alt={`Tarjeta QR empresarial de ${cert.workerName}`}
                className="w-full max-w-[330px] rounded-xl shadow-lg border border-slate-300/70 dark:border-slate-600"
              />
            ) : null}
          </div>

          {/* Controls Column */}
          <div className="md:col-span-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Número de WhatsApp (opcional)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Ej.: 593991234567 (deje vacío para elegir contacto)"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Incluya el código de país sin el signo +. Si lo deja vacío, WhatsApp le permitirá elegir un contacto o grupo.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Mensaje empresarial con enlace al PDF
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleCopyText()}
                    className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    {copiedText ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar texto</span>
                      </>
                    )}
                  </button>
                </div>
                <textarea
                  readOnly
                  value={message}
                  rows={8}
                  className="w-full p-3 text-[11px] leading-relaxed font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl resize-none focus:outline-none"
                />
              </div>

              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 text-[11px] text-emerald-900 dark:text-emerald-200 leading-relaxed">
                <strong>Cómo enviar la tarjeta:</strong> En celular use{' '}
                <strong>Compartir Imagen QR</strong> para enviarla directo a WhatsApp. En computadora use{' '}
                <strong>Copiar Imagen</strong> y péguela con <kbd className="px-1 py-0.5 bg-white dark:bg-slate-800 rounded border border-emerald-300 dark:border-emerald-700 font-mono text-[10px]">Ctrl+V</kbd> en WhatsApp Web, o pulse{' '}
                <strong>Enviar por WhatsApp</strong> para remitir el mensaje con acceso directo al PDF sin iniciar sesión.
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <a
                  href={whatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition shadow-sm"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Enviar por WhatsApp</span>
                </a>
                {canShareFile ? (
                  <button
                    type="button"
                    disabled={!cardBlob}
                    onClick={() => void handleShareNative()}
                    className="px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Share2 className="w-4 h-4 text-emerald-400" />
                    <span>Compartir Imagen QR</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!cardBlob}
                    onClick={() => void handleCopyImage()}
                    className="px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {copiedImage ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span>Imagen Copiada</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-emerald-400" />
                        <span>Copiar Imagen QR</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!cardDataUrl}
                    onClick={handleDownloadPng}
                    className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Descargar PNG</span>
                  </button>
                  {canShareFile && (
                    <button
                      type="button"
                      disabled={!cardBlob}
                      onClick={() => void handleCopyImage()}
                      className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {copiedImage ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedImage ? 'Copiada' : 'Copiar Imagen'}</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
