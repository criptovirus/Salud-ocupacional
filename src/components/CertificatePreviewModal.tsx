import { useEffect, useState } from 'react';
import { Download, Edit2, MessageCircle, QrCode, Trash2, X } from 'lucide-react';
import type { CertificateRecord } from '../types/sso';
import { useProjectTitles } from '../context/ProjectTitlesContext';
import {
  buildCertificateQrUrl,
  downloadQrLabelsPdf,
  generateQrDataUrl,
} from '../utils/qrCodeHelper';
import { CertificateQrShareModal } from './CertificateQrShareModal';

interface CertificatePreviewModalProps {
  cert: CertificateRecord | null;
  canEdit?: boolean;
  onClose: () => void;
  onDownloadPdf: (cert: CertificateRecord) => void;
  onEdit?: (cert: CertificateRecord) => void;
  onDelete?: (id: string) => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onEnsurePublished?: (cert: CertificateRecord) => void;
}

export function CertificatePreviewModal({
  cert,
  canEdit = false,
  onClose,
  onDownloadPdf,
  onEdit,
  onDelete,
  onNotify,
  onEnsurePublished,
}: CertificatePreviewModalProps) {
  const { branding } = useProjectTitles();
  const qrEnabled = branding.qrEnabled !== false;
  const [qrUrl, setQrUrl] = useState<string>('');
  const [showShareModal, setShowShareModal] = useState(false);

  useEffect(() => {
    let active = true;
    if (!cert || !qrEnabled) {
      setQrUrl('');
      return;
    }
    const target = buildCertificateQrUrl(cert);
    generateQrDataUrl(target, 220)
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [cert, qrEnabled]);

  if (!cert) return null;

  const handlePrintQrLabel = async () => {
    await downloadQrLabelsPdf(
      [
        {
          title: cert.workerName,
          subtitle: `C.I.: ${cert.workerId} · ${cert.aptitude}\nVigencia: ${cert.issueDate} al ${cert.expiryDate}`,
          code: cert.regNumber,
          qrValue: buildCertificateQrUrl(cert),
          footer: 'Escanea para verificar validez del certificado.',
        },
      ],
      `QR_Certificado_${cert.regNumber || cert.id}`
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-3xl w-full border border-slate-200 dark:border-slate-700 overflow-hidden my-auto">
        <div className="bg-navy-900 text-white px-5 py-3.5 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-sm sm:text-base">
              Certificado de Aptitud Médica — {cert.companyName || branding.companyName}
            </h3>
            <p className="text-xs text-slate-300 tabular-nums">
              {cert.regNumber} · Vigencia: {cert.issueDate} al {cert.expiryDate}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            aria-label="Cerrar vista previa"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-sm max-h-[75vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">Trabajador:</span>
              <p className="font-bold text-slate-900 dark:text-white">{cert.workerName}</p>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Cédula / Edad / Cargo:
              </span>
              <p className="font-semibold tabular-nums">
                {cert.workerId} · {cert.workerAge} años · {cert.workerRole}
              </p>
            </div>
            <div className="sm:col-span-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Medicamentos:</span>
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                {cert.workerMedications || 'Ninguno'}
              </p>
            </div>
            <div className="sm:col-span-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Actividad a Realizar:
              </span>
              <p className="font-bold text-navy-900 dark:text-emerald-300">
                {cert.activityToPerform || 'No especificada'}
              </p>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Dictamen Médico:
              </span>
              <p className="font-extrabold text-emerald-700 dark:text-emerald-400">
                {cert.aptitude}
              </p>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">Signos Vitales:</span>
              <p className="font-semibold tabular-nums">
                PA {cert.vitals?.sys}/{cert.vitals?.dia} · FC {cert.vitals?.hr} · FR{' '}
                {cert.vitals?.rpm || '--'} rpm · SpO₂ {cert.vitals?.spo2}%
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <div className="space-y-1">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                <strong>Recomendaciones:</strong>{' '}
                {cert.medicalNotes || 'Sin restricciones adicionales.'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                <strong>Médico Ocupacional Aprobador:</strong>{' '}
                {cert.doctorName || 'Dr. Andres Rivero'}
              </p>
            </div>
            {qrEnabled && qrUrl && (
              <div className="flex items-center gap-2.5 shrink-0">
                <img
                  src={qrUrl}
                  alt={`QR de verificación ${cert.regNumber}`}
                  className="w-16 h-16 rounded-lg border border-slate-300 bg-white p-0.5"
                />
                <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight max-w-[110px]">
                  <strong className="text-slate-700 dark:text-slate-200 block">
                    Verificación QR
                  </strong>
                  Escanea para validar este certificado.
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="bg-slate-50 dark:bg-slate-800 px-5 py-3 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && onEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(cert);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 flex items-center gap-1.5 cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Editar</span>
              </button>
            )}
            {canEdit && onDelete && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDelete(cert.id);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Eliminar</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {qrEnabled && (
              <>
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp QR</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handlePrintQrLabel()}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-600"
                >
                  <QrCode className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Etiqueta QR</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={() => onDownloadPdf(cert)}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-navy-900 hover:bg-navy-800 text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>Descargar PDF A4</span>
            </button>
          </div>
        </div>
      </div>

      {qrEnabled && showShareModal && (
        <CertificateQrShareModal
          cert={cert}
          onClose={() => setShowShareModal(false)}
          onNotify={onNotify}
          onEnsurePublished={onEnsurePublished}
        />
      )}
    </div>
  );
}
