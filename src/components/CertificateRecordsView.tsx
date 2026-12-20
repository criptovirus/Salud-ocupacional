import { useState } from 'react';
import { Edit2, Eye, FileDown, FileSpreadsheet, MessageCircle, Trash2 } from 'lucide-react';
import type { CertificateRecord, WorkerProfile } from '../types/sso';
import { ValidityBadge } from './SsoDashboard';
import { EditableText } from './EditableText';
import { getBrandConfig, sanitizeFilenameToken } from '../utils/brandingConfig';
import { CertificateQrShareModal } from './CertificateQrShareModal';
import { useProjectTitles } from '../context/ProjectTitlesContext';

interface CertificateRecordsViewProps {
  records: CertificateRecord[];
  workers?: WorkerProfile[];
  currentUserName?: string;
  canEdit: boolean;
  isAdmin: boolean;
  onOpenPreview: (cert: CertificateRecord) => void;
  onDownloadPdf: (cert: CertificateRecord) => void;
  onEdit: (cert: CertificateRecord) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onEnsurePublished?: (cert: CertificateRecord) => void;
}

export function CertificateRecordsView({
  records,
  workers = [],
  currentUserName,
  canEdit,
  isAdmin,
  onOpenPreview,
  onDownloadPdf,
  onEdit,
  onDelete,
  onClearAll,
  onNotify,
  onEnsurePublished,
}: CertificateRecordsViewProps) {
  const { branding } = useProjectTitles();
  const qrEnabled = branding.qrEnabled !== false;
  const [searchQuery, setSearchQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [exportingReport, setExportingReport] = useState<'pdf' | 'excel' | null>(null);
  const [shareCert, setShareCert] = useState<CertificateRecord | null>(null);

  const filtered = records.filter((r) => {
    const q = searchQuery.toLowerCase().trim();
    const matchQ =
      !q ||
      (r.workerName || '').toLowerCase().includes(q) ||
      (r.workerId || '').toLowerCase().includes(q) ||
      (r.regNumber || '').toLowerCase().includes(q) ||
      (r.activityToPerform || '').toLowerCase().includes(q);
    const matchR =
      riskFilter === 'ALL' ||
      (r.risks || []).includes(riskFilter as 'electrico' | 'alturas' | 'confinados');
    return matchQ && matchR;
  });

  const handleExportExcel = async () => {
    if (records.length === 0) {
      onNotify('No hay registros para exportar.', 'info');
      return;
    }
    const XLSX = await import('xlsx');
    const data = records.map((r) => ({
      Registro: r.regNumber,
      Emision: r.issueDate,
      Vencimiento: r.expiryDate,
      Trabajador: r.workerName,
      Cedula: r.workerId,
      Edad: r.workerAge,
      Cargo: r.workerRole,
      Medicamentos: r.workerMedications || 'Ninguno',
      Actividad_A_Realizar: r.activityToPerform || '',
      Riesgos: (r.risks || []).join(', '),
      Aptitud: r.aptitude,
      PA: `${r.vitals?.sys}/${r.vitals?.dia}`,
      FC_lpm: r.vitals?.hr || '',
      FR_rpm: r.vitals?.rpm || '',
      SpO2: r.vitals?.spo2 || '',
      Glucemia_Opcional: r.vitals?.glu || '',
      Peso_Opcional: r.vitals?.weight || '',
      Talla_Opcional: r.vitals?.height || '',
      IMC_Opcional: r.vitals?.imc || '',
      Medico: r.doctorName,
      Registrado_Por: r.createdBy || '',
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Certificados_SSO');
    XLSX.writeFile(
      wb,
      `Sistema_SSO_${sanitizeFilenameToken(getBrandConfig().companyName)}_${new Date().toISOString().split('T')[0]}.xlsx`
    );
    onNotify('Excel exportado correctamente.', 'success');
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <EditableText
            id="records.title"
            defaultText="Base de Datos de Certificados Evaluados"
            as="h2"
            className="text-base font-extrabold text-navy-900 dark:text-white"
          />
          <EditableText
            id="records.subtitle"
            defaultText=""
            as="p"
            hideWhenEmpty
            className="text-xs text-slate-500 dark:text-slate-400"
          />
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sincronizado con Cloud Firestore (<code className="font-mono">aptos-medicos</code>)
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={exportingReport !== null}
            onClick={async () => {
              if (filtered.length === 0) {
                onNotify('No hay certificados para generar el informe.', 'info');
                return;
              }
              setExportingReport('pdf');
              try {
                const { generateHighRiskReportPdf } = await import(
                  '../utils/highRiskReportExport'
                );
                const riskLabel =
                  riskFilter === 'ALL'
                    ? 'Todos los riesgos'
                    : riskFilter === 'electrico'
                      ? 'Riesgo Eléctrico'
                      : riskFilter === 'alturas'
                        ? 'Trabajo en Alturas'
                        : 'Espacios Confinados';
                await generateHighRiskReportPdf({
                  records: filtered,
                  workers,
                  filterLabel: searchQuery.trim()
                    ? `${riskLabel} · Búsqueda: "${searchQuery.trim()}"`
                    : riskLabel,
                  generatedBy: currentUserName,
                });
                onNotify('Informe PDF estadístico de Alto Riesgo descargado.', 'success');
              } catch (err) {
                console.error(err);
                onNotify('No se pudo generar el informe PDF.', 'error');
              } finally {
                setExportingReport(null);
              }
            }}
            className="px-3.5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <FileDown className="w-4 h-4 text-emerald-400" />
            <span>{exportingReport === 'pdf' ? 'Generando...' : 'Informe PDF'}</span>
          </button>
          <button
            type="button"
            disabled={exportingReport !== null}
            onClick={async () => {
              if (filtered.length === 0) {
                onNotify('No hay certificados para generar el informe.', 'info');
                return;
              }
              setExportingReport('excel');
              try {
                const { generateHighRiskReportExcel } = await import(
                  '../utils/highRiskReportExport'
                );
                const riskLabel =
                  riskFilter === 'ALL'
                    ? 'Todos los riesgos'
                    : riskFilter === 'electrico'
                      ? 'Riesgo Eléctrico'
                      : riskFilter === 'alturas'
                        ? 'Trabajo en Alturas'
                        : 'Espacios Confinados';
                await generateHighRiskReportExcel({
                  records: filtered,
                  workers,
                  filterLabel: searchQuery.trim()
                    ? `${riskLabel} · Búsqueda: "${searchQuery.trim()}"`
                    : riskLabel,
                  generatedBy: currentUserName,
                });
                onNotify('Informe Excel estadístico de Alto Riesgo descargado.', 'success');
              } catch (err) {
                console.error(err);
                onNotify('No se pudo generar el informe Excel.', 'error');
              } finally {
                setExportingReport(null);
              }
            }}
            className="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{exportingReport === 'excel' ? 'Generando...' : 'Informe Excel'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportExcel()}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Lista Excel (.xlsx)</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={onClearAll}
              className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Vaciar Registros</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar por trabajador, cédula, actividad o registro..."
          className="flex-1 px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        <select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value)}
          className="px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-semibold"
        >
          <option value="ALL">Todos los Riesgos</option>
          <option value="electrico">Riesgo Eléctrico</option>
          <option value="alturas">Trabajo en Alturas</option>
          <option value="confinados">Espacios Confinados</option>
        </select>
      </div>

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 text-xs">
              <th className="py-3 px-4 font-bold">Trabajador / Registro</th>
              <th className="py-3 px-4 font-bold">Cédula</th>
              <th className="py-3 px-4 font-bold">Actividad / Riesgos</th>
              <th className="py-3 px-4 font-bold">Aptitud</th>
              <th className="py-3 px-4 font-bold">Vigencia</th>
              <th className="py-3 px-4 font-bold text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                >
                  No se encontraron registros.
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr
                  key={r.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                >
                  <td className="py-3 px-4">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {r.workerName}
                    </div>
                    <div className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
                      {r.regNumber} · {r.workerRole}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums">{r.workerId}</td>
                  <td className="py-3 px-4 text-xs">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {r.activityToPerform || '—'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {(r.risks || []).join(', ')}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs font-extrabold">{r.aptitude}</td>
                  <td className="py-3 px-4">
                    <ValidityBadge expiryDate={r.expiryDate} />
                  </td>
                  <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenPreview(r)}
                      className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                      title="Ver"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    {qrEnabled && (
                      <button
                        type="button"
                        onClick={() => setShareCert(r)}
                        className="p-1.5 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-600 dark:text-emerald-400 cursor-pointer"
                        title="Enviar QR por WhatsApp"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDownloadPdf(r)}
                      className="p-1.5 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-700 dark:text-emerald-400 cursor-pointer"
                      title="PDF"
                    >
                      <FileDown className="w-4 h-4" />
                    </button>
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => onEdit(r)}
                          className="p-1.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-950 text-amber-700 dark:text-amber-400 cursor-pointer"
                          title="Editar"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(r.id)}
                          className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 dark:text-rose-400 cursor-pointer"
                          title="Eliminar"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {qrEnabled && (
        <CertificateQrShareModal
          cert={shareCert}
          onClose={() => setShareCert(null)}
          onNotify={onNotify}
          onEnsurePublished={onEnsurePublished}
        />
      )}
    </div>
  );
}
