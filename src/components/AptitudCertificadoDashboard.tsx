import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronDown,
  Copy,
  FileDown,
  FileSpreadsheet,
  FolderCheck,
  FolderOpen,
  FolderPlus,
  History,
  RefreshCw,
  Save,
  Search,
  User,
} from 'lucide-react';
import type {
  AptitudCertificadoData,
  CertificateRecord,
  Md19Record,
  WorkerProfile,
} from '../types/sso';
import {
  buildInitialAptitudCertificadoData,
  DEFAULT_APTITUD_CIIU,
  DEFAULT_APTITUD_ESTABLECIMIENTO,
  DEFAULT_APTITUD_INSTITUCION,
  DEFAULT_APTITUD_MEDICO_CODIGO,
  DEFAULT_APTITUD_MEDICO_NOMBRE,
  DEFAULT_APTITUD_RUC,
  generateAptitudCertificadoExcel,
  generateAptitudCertificadoExcelBlob,
  generateAptitudCertificadoPdf,
  generateAptitudCertificadoPdfBlob,
  loadAptitudFilenamePrefs,
  parseDateParts,
  previewAptitudCertificadoFilename,
  saveAptitudFilenamePrefs,
  type AptitudCertificadoFilenamePrefs,
} from '../utils/aptitudCertificado';

interface AptitudCertificadoDashboardProps {
  workers: WorkerProfile[];
  certificates: CertificateRecord[];
  morbidityRecords: Md19Record[];
  initialWorkerId?: string;
  canEdit: boolean;
  getWorkerFolderLabel?: (workerId: string) => string;
  isWorkerFolderReadOnly?: (workerId: string) => boolean;
  onEnsureFolderWritePermission?: (
    worker: WorkerProfile
  ) => Promise<{ ok: boolean; error?: string; readOnlyFallback?: boolean }>;
  onSaveFilesToWorkerFolder?: (
    worker: WorkerProfile,
    files: File[],
    options?: { silent?: boolean }
  ) => Promise<{
    ok: boolean;
    savedPath?: string;
    error?: string;
    readOnlyFallback?: boolean;
    permissionDenied?: boolean;
  }>;
  onConnectWorkerFolder?: (worker: WorkerProfile) => Promise<boolean> | void;
  onUpdateWorker?: (worker: WorkerProfile) => Promise<void> | void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

function normalizeDraft(raw: AptitudCertificadoData): AptitudCertificadoData {
  return {
    institucion: raw.institucion ?? DEFAULT_APTITUD_INSTITUCION,
    ruc: raw.ruc ?? DEFAULT_APTITUD_RUC,
    ciiu: raw.ciiu ?? DEFAULT_APTITUD_CIIU,
    establecimiento: raw.establecimiento ?? DEFAULT_APTITUD_ESTABLECIMIENTO,
    numeroFormulario: raw.numeroFormulario ?? '',
    numeroArchivo: raw.numeroArchivo ?? '',
    primerApellido: raw.primerApellido ?? '',
    segundoApellido: raw.segundoApellido ?? '',
    primerNombre: raw.primerNombre ?? '',
    segundoNombre: raw.segundoNombre ?? '',
    sexo: raw.sexo ?? '',
    puestoCiuo: raw.puestoCiuo ?? '',
    fechaEmision: raw.fechaEmision ?? new Date().toISOString().slice(0, 10),
    evaluacion: raw.evaluacion ?? '',
    aptitud: raw.aptitud ?? '',
    detalleObservaciones: raw.detalleObservaciones ?? '',
    recomendaciones: raw.recomendaciones ?? '',
    observacion: raw.observacion ?? '',
    medicoNombre: raw.medicoNombre ?? DEFAULT_APTITUD_MEDICO_NOMBRE,
    medicoCodigo: raw.medicoCodigo ?? DEFAULT_APTITUD_MEDICO_CODIGO,
    updatedAt: raw.updatedAt,
  };
}

function getAptitudBadge(aptitud?: AptitudCertificadoData['aptitud']): {
  label: string;
  cls: string;
} {
  switch (aptitud) {
    case 'APTO':
      return {
        label: 'APTO',
        cls: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      };
    case 'OBSERVACION':
      return {
        label: 'APTO EN OBSERVACIÓN',
        cls: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
      };
    case 'LIMITACIONES':
      return {
        label: 'APTO CON LIMITACIONES',
        cls: 'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
      };
    case 'NO_APTO':
      return {
        label: 'NO APTO',
        cls: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
      };
    default:
      return {
        label: 'SIN DEFINIR',
        cls: 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      };
  }
}

export function AptitudCertificadoDashboard({
  workers,
  certificates,
  morbidityRecords,
  initialWorkerId,
  canEdit,
  getWorkerFolderLabel,
  isWorkerFolderReadOnly,
  onEnsureFolderWritePermission,
  onSaveFilesToWorkerFolder,
  onConnectWorkerFolder,
  onUpdateWorker,
  onNotify,
}: AptitudCertificadoDashboardProps) {
  const [selectedId, setSelectedId] = useState<string>(
    () => initialWorkerId || workers[0]?.workerId || ''
  );
  const [workerSearch, setWorkerSearch] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [draft, setDraft] = useState<AptitudCertificadoData>(() =>
    normalizeDraft({})
  );
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingFolder, setSavingFolder] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  const [filenamePrefs, setFilenamePrefs] =
    useState<AptitudCertificadoFilenamePrefs>(() => loadAptitudFilenamePrefs());

  const updateFilenamePrefs = (
    next: Partial<AptitudCertificadoFilenamePrefs>
  ) => {
    setFilenamePrefs((prev) => {
      const merged = { ...prev, ...next };
      saveAptitudFilenamePrefs(merged);
      return merged;
    });
  };

  const pickerRef = useRef<HTMLDivElement | null>(null);
  const lastLoadedWorkerIdRef = useRef<string>('');

  useEffect(() => {
    if (
      initialWorkerId &&
      workers.some((w) => w.workerId === initialWorkerId)
    ) {
      setSelectedId(initialWorkerId);
    }
  }, [initialWorkerId, workers]);

  useEffect(() => {
    if (workers.length === 0) return;
    if (!selectedId || !workers.some((w) => w.workerId === selectedId)) {
      setSelectedId(workers[0].workerId);
    }
  }, [workers, selectedId]);

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(ev.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const selectedWorker = useMemo(
    () => workers.find((w) => w.workerId === selectedId) || workers[0] || null,
    [workers, selectedId]
  );

  const filteredWorkers = useMemo(() => {
    const q = workerSearch.trim().toLowerCase();
    const list = [...workers].sort((a, b) =>
      (a.workerName || '').localeCompare(b.workerName || '', 'es')
    );
    if (!q) return list;
    return list.filter(
      (w) =>
        (w.workerName || '').toLowerCase().includes(q) ||
        (w.workerId || '').toLowerCase().includes(q) ||
        (w.workerRole || '').toLowerCase().includes(q)
    );
  }, [workers, workerSearch]);

  const contextData = useMemo(() => {
    if (!selectedWorker) {
      return { certificates: [], morbidityRecords: [] };
    }
    const idNorm = (selectedWorker.workerId || '').trim().toUpperCase();
    const nameNorm = (selectedWorker.workerName || '').trim().toUpperCase();
    return {
      certificates: certificates.filter(
        (c) =>
          (c.workerId || '').trim().toUpperCase() === idNorm ||
          (nameNorm && (c.workerName || '').trim().toUpperCase() === nameNorm)
      ),
      morbidityRecords: morbidityRecords.filter(
        (m) => nameNorm && (m.nombre || '').trim().toUpperCase() === nameNorm
      ),
    };
  }, [selectedWorker, certificates, morbidityRecords]);

  useEffect(() => {
    if (!selectedWorker) return;
    if (lastLoadedWorkerIdRef.current === selectedWorker.workerId) return;
    lastLoadedWorkerIdRef.current = selectedWorker.workerId;
    const base = selectedWorker.certificadoAptitud
      ? selectedWorker.certificadoAptitud
      : buildInitialAptitudCertificadoData(selectedWorker, contextData);
    setDraft(normalizeDraft(base));
    setIsDirty(false);
  }, [selectedWorker, contextData]);

  const patch = <K extends keyof AptitudCertificadoData>(
    key: K,
    value: AptitudCertificadoData[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
  };

  const workersWithSavedCert = useMemo(
    () =>
      workers
        .filter(
          (w) =>
            Boolean(w.certificadoAptitud?.updatedAt) &&
            w.workerId !== selectedWorker?.workerId
        )
        .sort((a, b) =>
          (a.workerName || '').localeCompare(b.workerName || '', 'es')
        ),
    [workers, selectedWorker?.workerId]
  );

  const activeFolderLabel = selectedWorker
    ? getWorkerFolderLabel?.(selectedWorker.workerId) || ''
    : '';
  const isCurrentFolderReadOnly = selectedWorker
    ? Boolean(isWorkerFolderReadOnly?.(selectedWorker.workerId))
    : false;

  const filenameOpts = useMemo(
    () => ({
      baseName: filenamePrefs.baseName || 'CERTIFICADO_APTITUD_MEDICA',
      extraSuffix: filenamePrefs.extraSuffix || '',
    }),
    [filenamePrefs.baseName, filenamePrefs.extraSuffix]
  );

  const previewPdfName = selectedWorker
    ? previewAptitudCertificadoFilename(selectedWorker, 'pdf', filenameOpts)
    : 'CERTIFICADO_APTITUD_MEDICA.pdf';
  const previewExcelName = selectedWorker
    ? previewAptitudCertificadoFilename(selectedWorker, 'xlsx', filenameOpts)
    : 'CERTIFICADO_APTITUD_MEDICA.xlsx';

  const handleSyncFromFemo = () => {
    if (!selectedWorker) return;
    const synced = buildInitialAptitudCertificadoData(
      selectedWorker,
      contextData
    );
    setDraft(normalizeDraft(synced));
    setIsDirty(true);
    onNotify?.(
      selectedWorker.formEo2025?.updatedAt
        ? 'Datos sincronizados desde el F.E.M.O. del trabajador.'
        : 'Datos sincronizados desde la ficha clínica del trabajador.',
      'success'
    );
  };

  const handleLoadLastSaved = () => {
    if (!selectedWorker?.certificadoAptitud) {
      onNotify?.(
        'Este trabajador aún no tiene un Certificado de Aptitud Médica guardado.',
        'info'
      );
      return;
    }
    setDraft(normalizeDraft(selectedWorker.certificadoAptitud));
    setIsDirty(false);
    onNotify?.(
      'Se restauraron los datos del último certificado guardado.',
      'success'
    );
  };

  const handleCopyFromWorker = (sourceWorkerId: string) => {
    const source = workers.find((w) => w.workerId === sourceWorkerId);
    if (!source?.certificadoAptitud) return;
    const src = source.certificadoAptitud;
    setDraft((prev) => ({
      ...prev,
      institucion: src.institucion || prev.institucion,
      ruc: src.ruc || prev.ruc,
      ciiu: src.ciiu || prev.ciiu,
      establecimiento: src.establecimiento || prev.establecimiento,
      evaluacion: src.evaluacion || prev.evaluacion,
      aptitud: src.aptitud || prev.aptitud,
      detalleObservaciones: src.detalleObservaciones || prev.detalleObservaciones,
      recomendaciones: src.recomendaciones || prev.recomendaciones,
      observacion: src.observacion || prev.observacion,
      medicoNombre: src.medicoNombre || prev.medicoNombre,
      medicoCodigo: src.medicoCodigo || prev.medicoCodigo,
    }));
    setIsDirty(true);
    onNotify?.(
      `Se copiaron datos base desde ${source.workerName}.`,
      'success'
    );
  };

  const buildWorkerWithDraft = (): WorkerProfile | null => {
    if (!selectedWorker) return null;
    return {
      ...selectedWorker,
      certificadoAptitud: { ...draft },
    };
  };

  const triggerBrowserBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const savePdfAndExcelToWorkerFolder = async (
    workerPayload: WorkerProfile,
    options?: { skipPermissionCheck?: boolean; precheckError?: string }
  ): Promise<boolean> => {
    if (!onSaveFilesToWorkerFolder) {
      onNotify?.(
        'Vincula primero la Carpeta Maestra para guardar automáticamente.',
        'info'
      );
      return false;
    }
    setSavingFolder(true);
    try {
      let preError = options?.precheckError || '';
      if (
        !options?.skipPermissionCheck &&
        onEnsureFolderWritePermission &&
        !isCurrentFolderReadOnly
      ) {
        const perm = await onEnsureFolderWritePermission(workerPayload);
        if (!perm.ok) {
          preError =
            perm.error || 'Permiso de escritura denegado en la Carpeta Maestra.';
        }
      }

      const [pdfRes, xlsRes] = await Promise.all([
        generateAptitudCertificadoPdfBlob(
          workerPayload,
          contextData,
          filenameOpts
        ),
        generateAptitudCertificadoExcelBlob(
          workerPayload,
          contextData,
          filenameOpts
        ),
      ]);

      if (
        preError ||
        (!options?.skipPermissionCheck && isCurrentFolderReadOnly)
      ) {
        triggerBrowserBlobDownload(pdfRes.blob, pdfRes.filename);
        window.setTimeout(() => {
          triggerBrowserBlobDownload(xlsRes.blob, xlsRes.filename);
        }, 250);
        onNotify?.(
          `${preError || 'La Carpeta Maestra está en modo solo lectura.'} Se descargaron PDF y Excel como respaldo.`,
          'error'
        );
        return false;
      }

      const pdfFile = new File([pdfRes.blob], pdfRes.filename, {
        type: 'application/pdf',
        lastModified: Date.now(),
      });
      const xlsFile = new File([xlsRes.blob], xlsRes.filename, {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        lastModified: Date.now(),
      });
      const res = await onSaveFilesToWorkerFolder(
        workerPayload,
        [pdfFile, xlsFile],
        { silent: false }
      );
      if (res.ok) {
        onNotify?.(
          `PDF y Excel guardados en Carpeta Maestra: ${res.savedPath || pdfRes.filename}`,
          'success'
        );
        return true;
      }

      triggerBrowserBlobDownload(pdfRes.blob, pdfRes.filename);
      window.setTimeout(() => {
        triggerBrowserBlobDownload(xlsRes.blob, xlsRes.filename);
      }, 250);
      onNotify?.(
        `${res.error || 'No se pudo escribir en la Carpeta Maestra.'} Se descargaron PDF y Excel como respaldo.`,
        'error'
      );
      return false;
    } catch (err) {
      onNotify?.(
        `No se pudieron guardar los archivos en la Carpeta Maestra: ${err instanceof Error ? err.message : String(err)}`,
        'error'
      );
      return false;
    } finally {
      setSavingFolder(false);
    }
  };

  const handleSave = async () => {
    if (!selectedWorker || !onUpdateWorker || !canEdit) return;
    setSaving(true);
    try {
      let permError = '';
      const shouldAutoSaveFiles = Boolean(
        filenamePrefs.autoSaveToFolder && onSaveFilesToWorkerFolder
      );
      if (
        shouldAutoSaveFiles &&
        activeFolderLabel &&
        !isCurrentFolderReadOnly &&
        onEnsureFolderWritePermission
      ) {
        const perm = await onEnsureFolderWritePermission(selectedWorker);
        if (!perm.ok) {
          permError =
            perm.error || 'Permiso de escritura denegado en la Carpeta Maestra.';
        }
      }

      const cleanData: AptitudCertificadoData = {
        ...draft,
        updatedAt: new Date().toISOString(),
      };
      const updatedWorker: WorkerProfile = {
        ...selectedWorker,
        certificadoAptitud: cleanData,
        updatedAt: new Date().toISOString(),
      };
      await onUpdateWorker(updatedWorker);
      setIsDirty(false);

      if (shouldAutoSaveFiles) {
        if (activeFolderLabel) {
          await savePdfAndExcelToWorkerFolder(updatedWorker, {
            skipPermissionCheck: true,
            precheckError:
              permError ||
              (isCurrentFolderReadOnly
                ? 'La Carpeta Maestra está en modo solo lectura (sin permiso de escritura).'
                : ''),
          });
        } else {
          onNotify?.(
            'Certificado guardado. Para autoguardar PDF y Excel, conecta la Carpeta Maestra.',
            'info'
          );
          return;
        }
      } else {
        onNotify?.(
          'Certificado de Aptitud Médica guardado correctamente.',
          'success'
        );
      }
    } catch {
      onNotify?.('No se pudo guardar el Certificado de Aptitud Médica.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    const workerPayload = buildWorkerWithDraft();
    if (!workerPayload) return;
    setExportingPdf(true);
    try {
      await generateAptitudCertificadoPdf(
        workerPayload,
        contextData,
        filenameOpts
      );
      onNotify?.(`PDF generado: ${previewPdfName}`, 'success');
    } catch {
      onNotify?.('Error al generar el PDF del certificado.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadExcel = async () => {
    const workerPayload = buildWorkerWithDraft();
    if (!workerPayload) return;
    setExportingExcel(true);
    try {
      await generateAptitudCertificadoExcel(
        workerPayload,
        contextData,
        filenameOpts
      );
      onNotify?.(`Excel generado: ${previewExcelName}`, 'success');
    } catch {
      onNotify?.('Error al generar el Excel del certificado.', 'error');
    } finally {
      setExportingExcel(false);
    }
  };

  if (!selectedWorker) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center">
        <User className="w-8 h-8 mx-auto text-slate-400 mb-2" />
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          No hay trabajadores registrados para emitir el Certificado de Aptitud
          Médica.
        </p>
      </div>
    );
  }

  const hasSavedCert = Boolean(selectedWorker.certificadoAptitud?.updatedAt);
  const aptBadge = getAptitudBadge(draft.aptitud);
  const dateParts = parseDateParts(draft.fechaEmision);

  const cellInputCls =
    'w-full bg-transparent text-slate-900 dark:text-slate-100 text-xs font-medium text-center px-2 py-1.5 focus:outline-none focus:bg-indigo-50/50 dark:focus:bg-indigo-950/30 uppercase';

  return (
    <div className="space-y-4">
      {/* Toolbar superior */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Selector buscable de trabajador */}
          <div className="relative flex-1 max-w-xl" ref={pickerRef}>
            <button
              type="button"
              onClick={() => setPickerOpen((o) => !o)}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-left hover:border-emerald-400 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <Award className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      {selectedWorker.workerName}
                    </span>
                    {hasSavedCert && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-bold shrink-0">
                        <CheckCircle2 className="w-3 h-3" /> Guardado
                      </span>
                    )}
                    {isDirty && (
                      <span className="inline-flex items-center rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[10px] font-bold shrink-0">
                        Cambios sin guardar
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    CI: {selectedWorker.workerId || '—'} ·{' '}
                    {selectedWorker.workerRole || 'Sin cargo'}
                  </div>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${pickerOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {pickerOpen && (
              <div className="absolute z-40 mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
                <div className="p-2 border-b border-slate-100 dark:border-slate-800">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={workerSearch}
                      onChange={(e) => setWorkerSearch(e.target.value)}
                      placeholder="Buscar por nombre, cédula o cargo..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                    />
                  </div>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredWorkers.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs text-slate-500">
                      Sin coincidencias
                    </div>
                  ) : (
                    filteredWorkers.map((w) => {
                      const active = w.workerId === selectedWorker.workerId;
                      const saved = Boolean(w.certificadoAptitud?.updatedAt);
                      return (
                        <button
                          key={w.workerId}
                          type="button"
                          onClick={() => {
                            lastLoadedWorkerIdRef.current = '';
                            setSelectedId(w.workerId);
                            setPickerOpen(false);
                            setWorkerSearch('');
                          }}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer ${
                            active ? 'bg-indigo-50/70 dark:bg-indigo-950/30' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {w.workerName}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {w.workerId} · {w.workerRole || 'Sin cargo'}
                            </div>
                          </div>
                          {saved && (
                            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                              Guardado
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Botones de acción */}
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={handleSyncFromFemo}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-950/70 transition cursor-pointer"
                  title="Cargar automáticamente datos desde el F.E.M.O. o la ficha clínica"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sincronizar desde F.E.M.O.</span>
                </button>
                <button
                  type="button"
                  onClick={handleLoadLastSaved}
                  disabled={!hasSavedCert}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer"
                  title="Restaurar los datos del último certificado guardado"
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Último guardado</span>
                </button>
                {workersWithSavedCert.length > 0 && (
                  <div className="relative inline-flex items-center">
                    <Copy className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 pointer-events-none" />
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) handleCopyFromWorker(e.target.value);
                      }}
                      className="pl-7 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                      title="Copiar datos base desde otro trabajador"
                    >
                      <option value="">Copiar de...</option>
                      {workersWithSavedCert.map((w) => (
                        <option key={w.workerId} value={w.workerId}>
                          {w.workerName}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-sm disabled:opacity-60 transition cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Guardando...' : 'Guardar Certificado'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={exportingPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold disabled:opacity-60 transition cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{exportingPdf ? 'Generando...' : 'Descargar PDF'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadExcel()}
              disabled={exportingExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold disabled:opacity-60 transition cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{exportingExcel ? 'Generando...' : 'Descargar Excel'}</span>
            </button>
          </div>
        </div>

        {/* Configuración de nombre de archivo y Carpeta Maestra */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                Nombre base del archivo
              </label>
              <input
                type="text"
                value={filenamePrefs.baseName}
                onChange={(e) =>
                  updateFilenamePrefs({ baseName: e.target.value })
                }
                placeholder="CERTIFICADO_APTITUD_MEDICA"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                Sufijo opcional
              </label>
              <input
                type="text"
                value={filenamePrefs.extraSuffix}
                onChange={(e) =>
                  updateFilenamePrefs({ extraSuffix: e.target.value })
                }
                placeholder="Ej. 2026, INGRESO"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex flex-col justify-end">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none py-1.5">
                <input
                  type="checkbox"
                  checked={filenamePrefs.autoSaveToFolder}
                  onChange={(e) =>
                    updateFilenamePrefs({ autoSaveToFolder: e.target.checked })
                  }
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Autoguardar PDF y Excel en Carpeta Maestra</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeFolderLabel ? (
              <button
                type="button"
                disabled={savingFolder}
                onClick={() => {
                  const wp = buildWorkerWithDraft();
                  if (wp) void savePdfAndExcelToWorkerFolder(wp);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-100 dark:hover:bg-emerald-950/70 transition cursor-pointer"
                title={`Carpeta vinculada: ${activeFolderLabel}`}
              >
                <FolderCheck className="w-3.5 h-3.5" />
                <span>
                  {savingFolder
                    ? 'Guardando en carpeta...'
                    : `Guardar en carpeta (${activeFolderLabel})`}
                </span>
              </button>
            ) : onConnectWorkerFolder ? (
              <button
                type="button"
                onClick={() => void onConnectWorkerFolder(selectedWorker)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-[11px] font-bold hover:bg-amber-100 dark:hover:bg-amber-950/70 transition cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Conectar Carpeta Maestra</span>
              </button>
            ) : null}

            <span
              className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[10px] font-extrabold ${aptBadge.cls}`}
            >
              {aptBadge.label}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <FolderOpen className="w-3 h-3" />
            PDF: <strong className="font-mono text-slate-700 dark:text-slate-300">{previewPdfName}</strong>
          </span>
          <span>
            Excel: <strong className="font-mono text-slate-700 dark:text-slate-300">{previewExcelName}</strong>
          </span>
        </div>
      </div>

      {/* Formulario oficial interactivo A-F (diseño idéntico al PDF oficial) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-700 shadow-sm p-3 sm:p-5 overflow-x-auto">
        <div className="min-w-[780px] max-w-[960px] mx-auto space-y-3.5 text-slate-900 dark:text-slate-100">
          {/* Título principal */}
          <div className="border-2 border-slate-800 dark:border-slate-500 bg-[#CCCCFF] dark:bg-indigo-950/70 text-center py-2 px-3 font-extrabold text-sm tracking-wide">
            CERTIFICADO - EVALUACIÓN MÉDICA OCUPACIONAL
          </div>

          {/* SECCIÓN A */}
          <div className="border-2 border-slate-800 dark:border-slate-500">
            <div className="bg-[#CCCCFF] dark:bg-indigo-950/70 border-b border-slate-800 dark:border-slate-500 px-2.5 py-1 font-extrabold text-xs">
              A. DATOS DEL ESTABLECIMIENTO - DATOS DEL USUARIO
            </div>
            <div className="grid grid-cols-12 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600">
              <div className="col-span-3 flex flex-col">
                <div className="bg-[#CCFFCC] dark:bg-emerald-950/60 border-b border-slate-700 dark:border-slate-600 px-1.5 py-1 text-[10px] font-semibold text-center leading-tight min-h-[30px] flex items-center justify-center">
                  INSTITUCIÓN DEL SISTEMA
                </div>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.institucion || ''}
                  onChange={(e) => patch('institucion', e.target.value)}
                  className={cellInputCls}
                />
              </div>
              <div className="col-span-2 flex flex-col">
                <div className="bg-[#CCFFCC] dark:bg-emerald-950/60 border-b border-slate-700 dark:border-slate-600 px-1.5 py-1 text-[10px] font-semibold text-center leading-tight min-h-[30px] flex items-center justify-center">
                  RUC
                </div>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.ruc || ''}
                  onChange={(e) => patch('ruc', e.target.value)}
                  className={cellInputCls}
                />
              </div>
              <div className="col-span-1 flex flex-col">
                <div className="bg-[#CCFFCC] dark:bg-emerald-950/60 border-b border-slate-700 dark:border-slate-600 px-1 py-1 text-[10px] font-semibold text-center leading-tight min-h-[30px] flex items-center justify-center">
                  CIIU
                </div>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.ciiu || ''}
                  onChange={(e) => patch('ciiu', e.target.value)}
                  className={cellInputCls}
                />
              </div>
              <div className="col-span-2 flex flex-col">
                <div className="bg-[#CCFFCC] dark:bg-emerald-950/60 border-b border-slate-700 dark:border-slate-600 px-1.5 py-1 text-[10px] font-semibold text-center leading-tight min-h-[30px] flex items-center justify-center">
                  ESTABLECIMIENTO /CENTRO DE TRABAJO
                </div>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.establecimiento || ''}
                  onChange={(e) => patch('establecimiento', e.target.value)}
                  className={cellInputCls}
                />
              </div>
              <div className="col-span-2 flex flex-col">
                <div className="bg-[#CCFFCC] dark:bg-emerald-950/60 border-b border-slate-700 dark:border-slate-600 px-1.5 py-1 text-[10px] font-semibold text-center leading-tight min-h-[30px] flex items-center justify-center">
                  NÚMERO DE FORMULARIO
                </div>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.numeroFormulario || ''}
                  onChange={(e) => patch('numeroFormulario', e.target.value)}
                  className={cellInputCls}
                />
              </div>
              <div className="col-span-2 flex flex-col">
                <div className="bg-[#CCFFCC] dark:bg-emerald-950/60 border-b border-slate-700 dark:border-slate-600 px-1.5 py-1 text-[10px] font-semibold text-center leading-tight min-h-[30px] flex items-center justify-center">
                  NÚMERO DE ARCHIVO
                </div>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.numeroArchivo || ''}
                  onChange={(e) => patch('numeroArchivo', e.target.value)}
                  className={cellInputCls}
                />
              </div>
            </div>

            <div className="grid grid-cols-12 divide-x divide-slate-700 dark:divide-slate-600">
              <div className="col-span-2 flex flex-col">
                <div className="bg-[#CCFFCC] dark:bg-emerald-950/60 border-b border-slate-700 dark:border-slate-600 px-1.5 py-1 text-[10px] font-semibold text-center leading-tight min-h-[28px] flex items-center justify-center">
                  PRIMER APELLIDO
                </div>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.primerApellido || ''}
                  onChange={(e) => patch('primerApellido', e.target.value)}
                  className={cellInputCls}
                />
              </div>
              <div className="col-span-2 flex flex-col">
                <div className="bg-[#CCFFCC] dark:bg-emerald-950/60 border-b border-slate-700 dark:border-slate-600 px-1.5 py-1 text-[10px] font-semibold text-center leading-tight min-h-[28px] flex items-center justify-center">
                  SEGUNDO APELLIDO
                </div>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.segundoApellido || ''}
                  onChange={(e) => patch('segundoApellido', e.target.value)}
                  className={cellInputCls}
                />
              </div>
              <div className="col-span-2 flex flex-col">
                <div className="bg-[#CCFFCC] dark:bg-emerald-950/60 border-b border-slate-700 dark:border-slate-600 px-1.5 py-1 text-[10px] font-semibold text-center leading-tight min-h-[28px] flex items-center justify-center">
                  PRIMER NOMBRE
                </div>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.primerNombre || ''}
                  onChange={(e) => patch('primerNombre', e.target.value)}
                  className={cellInputCls}
                />
              </div>
              <div className="col-span-2 flex flex-col">
                <div className="bg-[#CCFFCC] dark:bg-emerald-950/60 border-b border-slate-700 dark:border-slate-600 px-1.5 py-1 text-[10px] font-semibold text-center leading-tight min-h-[28px] flex items-center justify-center">
                  SEGUNDO NOMBRE
                </div>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.segundoNombre || ''}
                  onChange={(e) => patch('segundoNombre', e.target.value)}
                  className={cellInputCls}
                />
              </div>
              <div className="col-span-1 flex flex-col">
                <div className="bg-[#CCFFCC] dark:bg-emerald-950/60 border-b border-slate-700 dark:border-slate-600 px-1 py-1 text-[10px] font-semibold text-center leading-tight min-h-[28px] flex items-center justify-center">
                  SEXO
                </div>
                <select
                  disabled={!canEdit}
                  value={draft.sexo || ''}
                  onChange={(e) =>
                    patch('sexo', e.target.value as 'M' | 'F' | '')
                  }
                  className={`${cellInputCls} cursor-pointer`}
                >
                  <option value="">—</option>
                  <option value="M">M</option>
                  <option value="F">F</option>
                </select>
              </div>
              <div className="col-span-3 flex flex-col">
                <div className="bg-[#CCFFCC] dark:bg-emerald-950/60 border-b border-slate-700 dark:border-slate-600 px-1.5 py-1 text-[10px] font-semibold text-center leading-tight min-h-[28px] flex items-center justify-center">
                  PUESTO DE TRABAJO (CIUO)
                </div>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.puestoCiuo || ''}
                  onChange={(e) => patch('puestoCiuo', e.target.value)}
                  className={cellInputCls}
                />
              </div>
            </div>
          </div>

          {/* SECCIÓN B */}
          <div className="border-2 border-slate-800 dark:border-slate-500">
            <div className="bg-[#CCCCFF] dark:bg-indigo-950/70 border-b border-slate-800 dark:border-slate-500 px-2.5 py-1 font-extrabold text-xs">
              B. DATOS GENERALES
            </div>
            <div className="p-3.5 space-y-3.5">
              <div className="flex flex-wrap items-center gap-4">
                <span className="text-xs font-semibold min-w-[130px]">
                  FECHA DE EMISIÓN:
                </span>
                <div className="flex items-start gap-3">
                  <div className="inline-flex border border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600 text-xs font-bold tabular-nums">
                    <div className="w-14 text-center py-1">
                      <div>{dateParts.yyyy || '—'}</div>
                      <div className="text-[9px] font-normal text-slate-500">
                        aaaa
                      </div>
                    </div>
                    <div className="w-10 text-center py-1">
                      <div>{dateParts.mm || '—'}</div>
                      <div className="text-[9px] font-normal text-slate-500">
                        mm
                      </div>
                    </div>
                    <div className="w-10 text-center py-1">
                      <div>{dateParts.dd || '—'}</div>
                      <div className="text-[9px] font-normal text-slate-500">
                        dd
                      </div>
                    </div>
                  </div>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={dateParts.iso || ''}
                    onChange={(e) => patch('fechaEmision', e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <span className="text-xs font-semibold min-w-[130px]">
                  EVALUACIÓN:
                </span>
                {(
                  [
                    { key: 'INGRESO', label: 'INGRESO' },
                    { key: 'PERIODICO', label: 'PERIÓDICO' },
                    { key: 'REINTEGRO', label: 'REINTEGRO' },
                    { key: 'RETIRO', label: 'RETIRO' },
                  ] as const
                ).map((ev) => {
                  const active = draft.evaluacion === ev.key;
                  return (
                    <button
                      key={ev.key}
                      type="button"
                      disabled={!canEdit}
                      onClick={() =>
                        patch('evaluacion', active ? '' : ev.key)
                      }
                      className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer disabled:cursor-default"
                    >
                      <span>{ev.label}</span>
                      <span
                        className={`w-10 h-6 border border-slate-800 dark:border-slate-400 inline-flex items-center justify-center font-extrabold text-sm transition ${
                          active
                            ? 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-900 dark:text-indigo-100'
                            : 'bg-white dark:bg-slate-950'
                        }`}
                      >
                        {active ? 'X' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* SECCIÓN C */}
          <div className="border-2 border-slate-800 dark:border-slate-500">
            <div className="bg-[#CCCCFF] dark:bg-indigo-950/70 border-b border-slate-800 dark:border-slate-500 px-2.5 py-1 font-extrabold text-xs">
              C. APTITUD MÉDICA PARA EL TRABAJO
            </div>
            <div className="px-2.5 py-1.5 text-xs border-b border-slate-700 dark:border-slate-600">
              Después de la valoración médica ocupacional se certifica que la
              persona en mención, es calificada como:
            </div>
            <div className="grid grid-cols-4 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600">
              {(
                [
                  { key: 'APTO', label: 'APTO' },
                  { key: 'OBSERVACION', label: 'APTO EN OBSERVACIÓN' },
                  { key: 'LIMITACIONES', label: 'APTO CON LIMITACIONES' },
                  { key: 'NO_APTO', label: 'NO APTO' },
                ] as const
              ).map((ap) => {
                const active = draft.aptitud === ap.key;
                return (
                  <button
                    key={ap.key}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => patch('aptitud', active ? '' : ap.key)}
                    className="flex items-stretch text-left cursor-pointer disabled:cursor-default"
                  >
                    <span className="flex-1 bg-[#CCFFCC] dark:bg-emerald-950/60 px-2 py-2 text-[11px] font-semibold flex items-center justify-center text-center leading-tight border-r border-slate-700 dark:border-slate-600">
                      {ap.label}
                    </span>
                    <span
                      className={`w-10 flex items-center justify-center font-extrabold text-sm ${
                        active
                          ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-100'
                          : 'bg-white dark:bg-slate-950'
                      }`}
                    >
                      {active ? 'X' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="px-2.5 py-1 text-[11px] font-semibold border-b border-slate-300 dark:border-slate-700">
              DETALLE DE OBSERVACIONES:
            </div>
            <textarea
              disabled={!canEdit}
              rows={4}
              value={draft.detalleObservaciones || ''}
              onChange={(e) => patch('detalleObservaciones', e.target.value)}
              placeholder="Describa el detalle de observaciones o restricciones médicas si aplica..."
              className="w-full px-2.5 py-2 text-xs bg-transparent focus:outline-none focus:bg-indigo-50/40 dark:focus:bg-indigo-950/20 resize-y"
            />
          </div>

          {/* SECCIÓN D */}
          <div className="border-2 border-slate-800 dark:border-slate-500">
            <div className="bg-[#CCCCFF] dark:bg-indigo-950/70 border-b border-slate-800 dark:border-slate-500 px-2.5 py-1 font-extrabold text-xs">
              D. RECOMENDACIONES/OBSERVACIONES
            </div>
            <textarea
              disabled={!canEdit}
              rows={5}
              value={draft.recomendaciones || ''}
              onChange={(e) => patch('recomendaciones', e.target.value)}
              placeholder="Escriba las recomendaciones médicas emitidas al trabajador..."
              className="w-full px-2.5 py-2 text-xs bg-transparent border-b border-slate-700 dark:border-slate-600 focus:outline-none focus:bg-indigo-50/40 dark:focus:bg-indigo-950/20 resize-y"
            />
            <div className="px-2.5 py-1 text-[11px] font-bold border-b border-slate-300 dark:border-slate-700">
              Observación:
            </div>
            <textarea
              disabled={!canEdit}
              rows={2}
              value={draft.observacion || ''}
              onChange={(e) => patch('observacion', e.target.value)}
              placeholder="Observación adicional (opcional)..."
              className="w-full px-2.5 py-2 text-xs bg-transparent focus:outline-none focus:bg-indigo-50/40 dark:focus:bg-indigo-950/20 resize-y"
            />
          </div>

          {/* Declaración legal de certificación */}
          <div className="border-2 border-slate-800 dark:border-slate-500">
            <div className="bg-[#CCFFCC] dark:bg-emerald-950/60 border-b border-slate-700 dark:border-slate-600 px-2.5 py-2 text-[11px] font-bold leading-snug">
              Con este documento certifico que el trabajador se ha sometido a la
              evaluación médica requerida para (el ingreso /la ejecución/ el
              reingreso y retiro) al puesto laboral y se le ha informado sobre
              los riesgos relacionados con el trabajo emitiendo recomendaciones
              relacionadas con su estado de salud.
            </div>
            <div className="px-2.5 py-1.5 text-[11px]">
              La presente certificación se expide con base en el formulario de
              Evaluación Ocupacional , el cual tiene carácter de confidencial.
            </div>
          </div>

          {/* SECCIÓN E Y SECCIÓN F */}
          <div className="grid grid-cols-12 gap-4">
            <div className="col-span-9 border-2 border-slate-800 dark:border-slate-500">
              <div className="bg-[#CCCCFF] dark:bg-indigo-950/70 border-b border-slate-800 dark:border-slate-500 px-2.5 py-1 font-extrabold text-xs">
                E. DATOS DEL PROFESIONAL
              </div>
              <div className="grid grid-cols-12 min-h-[58px] divide-x divide-slate-700 dark:divide-slate-600">
                <div className="col-span-2 bg-[#CCFFCC] dark:bg-emerald-950/60 px-1.5 py-1 text-[10px] font-semibold flex items-center justify-center text-center leading-tight">
                  NOMBRE Y APELLIDO
                </div>
                <div className="col-span-3 flex items-center">
                  <textarea
                    disabled={!canEdit}
                    rows={2}
                    value={draft.medicoNombre || ''}
                    onChange={(e) => patch('medicoNombre', e.target.value)}
                    className="w-full h-full bg-transparent text-xs font-medium text-center px-2 py-2 uppercase resize-none focus:outline-none focus:bg-indigo-50/40 dark:focus:bg-indigo-950/20"
                  />
                </div>
                <div className="col-span-1 bg-[#CCFFCC] dark:bg-emerald-950/60 px-1 py-1 text-[10px] font-semibold flex items-center justify-center text-center leading-tight">
                  CÓDIGO MEDICO
                </div>
                <div className="col-span-2 flex items-center">
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.medicoCodigo || ''}
                    onChange={(e) => patch('medicoCodigo', e.target.value)}
                    className={cellInputCls}
                  />
                </div>
                <div className="col-span-1 bg-[#CCFFCC] dark:bg-emerald-950/60 px-1 py-1 text-[10px] font-semibold flex items-center justify-center text-center leading-tight">
                  FIRMA Y SELLO
                </div>
                <div className="col-span-3 bg-white dark:bg-slate-950/40" />
              </div>
            </div>

            <div className="col-span-3 border-2 border-slate-800 dark:border-slate-500 flex flex-col">
              <div className="bg-[#CCCCFF] dark:bg-indigo-950/70 border-b border-slate-800 dark:border-slate-500 px-2.5 py-1 font-extrabold text-xs">
                F. FIRMA DEL USUARIO
              </div>
              <div className="flex-1 min-h-[58px] bg-white dark:bg-slate-950/40" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
