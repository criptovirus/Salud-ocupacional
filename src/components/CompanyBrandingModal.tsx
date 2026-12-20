import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Building2,
  Check,
  FileCode2,
  Image as ImageIcon,
  QrCode,
  RotateCcw,
  Sparkles,
  Stethoscope,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_BRAND_CODES,
  DEFAULT_BRAND_CONFIG,
  applyPrefixToCodes,
  compressLogoImageFile,
  getBotiquinesCodeWithRev,
  getEffectiveLogoDataUrl,
  getInventarioCodeWithRev,
  getMorbidityCodeWithRev,
  getPriorityCodeWithRev,
  type BrandCodes,
  type BrandConfig,
  type BrandLogoMode,
} from '../utils/brandingConfig';
import { useProjectTitles } from '../context/ProjectTitlesContext';
import { SegmentedTabs } from './SegmentedTabs';

interface CompanyBrandingModalProps {
  open: boolean;
  onClose: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

interface CodeRowDef {
  key: keyof BrandCodes;
  revKey?: keyof BrandCodes;
  label: string;
  moduleHint: string;
  placeholder: string;
  revPlaceholder?: string;
}

const CODE_ROWS: CodeRowDef[] = [
  {
    key: 'certPrefix',
    label: 'Prefijo de Certificados de Alto Riesgo',
    moduleHint: 'Numeración automática (ej. ACME-AR-2026-001)',
    placeholder: 'Ej. ACME-AR-',
  },
  {
    key: 'dm18',
    label: 'Exámenes Ocupacionales / Historia Clínica',
    moduleHint: 'Exámenes ocupacionales, ficha y estadísticas',
    placeholder: 'Ej. ACME-SSA-DM-18',
  },
  {
    key: 'dm16',
    label: 'Control de Inmunizaciones',
    moduleHint: 'Carné, fichas PDF y matriz de vacunación',
    placeholder: 'Ej. ACME-SSA-DM-16',
  },
  {
    key: 'morbidity',
    revKey: 'morbidityRev',
    label: 'Matriz de Morbilidad',
    moduleHint: 'Informe PDF y exportación Excel de atenciones',
    placeholder: 'Ej. ACME-SSA-MD-19',
    revPlaceholder: 'Ej. Rev. 01',
  },
  {
    key: 'priority',
    revKey: 'priorityRev',
    label: 'Grupos Prioritarios',
    moduleHint: 'Control y reportes de personal vulnerable',
    placeholder: 'Ej. ACME-SSA-DM-07',
    revPlaceholder: 'Ej. REV 01',
  },
  {
    key: 'botiquines',
    revKey: 'botiquinesRev',
    label: 'Inspección de Botiquines',
    moduleHint: 'Formatos Excel, PDF y encabezados de impresión',
    placeholder: 'Ej. ACME-RE-SSA-09 A',
    revPlaceholder: 'Ej. Rev. 04',
  },
  {
    key: 'inventario',
    revKey: 'inventarioRev',
    label: 'Informe de Inventario de Insumos',
    moduleHint: 'Encabezado de PDF y Excel de inventario',
    placeholder: 'Ej. ACME-SSA-INV-01',
    revPlaceholder: 'Ej. Rev. 01',
  },
  {
    key: 'certReport',
    revKey: 'certReportRev',
    label: 'Informe de Certificados Alto Riesgo',
    moduleHint: 'Encabezado de PDF y Excel estadístico de alto riesgo',
    placeholder: 'Ej. ACME-SSA-AR-01',
    revPlaceholder: 'Ej. Rev. 01',
  },
];

export function CompanyBrandingModal({
  open,
  onClose,
  onNotify,
}: CompanyBrandingModalProps) {
  const { isAdmin, branding, saveBranding, resetBranding } = useProjectTitles();
  const [activeTab, setActiveTab] = useState<'company' | 'codes'>('company');
  const [draft, setDraft] = useState<BrandConfig>(branding);
  const [syncTitles, setSyncTitles] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setDraft({
        ...branding,
        codes: { ...branding.codes },
      });
      setLogoError(null);
      setSyncTitles(true);
    }
  }, [open, branding]);

  if (!open || !isAdmin) return null;

  const previewLogoUrl = getEffectiveLogoDataUrl(draft, false);

  const handleLogoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError(null);
    setUploadingLogo(true);
    try {
      const dataUrl = await compressLogoImageFile(file);
      setDraft((prev) => ({
        ...prev,
        logoMode: 'custom',
        logoDataUrl: dataUrl,
      }));
      onNotify?.('Logotipo cargado y optimizado. Pulsa "Guardar" para aplicarlo.', 'info');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo cargar la imagen del logotipo.';
      setLogoError(msg);
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleApplyPrefix = () => {
    const clean = draft.documentPrefix.trim().toUpperCase();
    if (!clean) {
      onNotify?.('Escribe primero un prefijo (ej. ACME, SALUD, IND).', 'info');
      return;
    }
    setDraft((prev) => ({
      ...prev,
      documentPrefix: clean,
      codes: applyPrefixToCodes(clean, prev.codes),
    }));
    onNotify?.(`Prefijo "${clean}" aplicado a todos los códigos documentales.`, 'info');
  };

  const handleSave = async () => {
    const cleanCompany = draft.companyName.trim();
    if (!cleanCompany) {
      onNotify?.('La razón social o nombre de empresa es obligatorio.', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveBranding(
        {
          ...draft,
          companyName: cleanCompany,
          shortName: draft.shortName.trim() || DEFAULT_BRAND_CONFIG.shortName,
          documentPrefix:
            draft.documentPrefix.trim().toUpperCase() ||
            DEFAULT_BRAND_CONFIG.documentPrefix,
          codes: {
            certPrefix: draft.codes.certPrefix.trim() || DEFAULT_BRAND_CODES.certPrefix,
            dm18: draft.codes.dm18.trim() || DEFAULT_BRAND_CODES.dm18,
            dm16: draft.codes.dm16.trim() || DEFAULT_BRAND_CODES.dm16,
            morbidity: draft.codes.morbidity.trim() || DEFAULT_BRAND_CODES.morbidity,
            morbidityRev: draft.codes.morbidityRev.trim(),
            priority: draft.codes.priority.trim() || DEFAULT_BRAND_CODES.priority,
            priorityRev: draft.codes.priorityRev.trim(),
            botiquines: draft.codes.botiquines.trim() || DEFAULT_BRAND_CODES.botiquines,
            botiquinesRev: draft.codes.botiquinesRev.trim(),
            inventario: draft.codes.inventario.trim(),
            inventarioRev: draft.codes.inventarioRev.trim(),
            certReport: draft.codes.certReport.trim(),
            certReportRev: draft.codes.certReportRev.trim(),
          },
        },
        syncTitles
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      await resetBranding(syncTitles);
      setDraft({
        ...DEFAULT_BRAND_CONFIG,
        codes: { ...DEFAULT_BRAND_CODES },
      });
    } finally {
      setSaving(false);
    }
  };

  const setLogoMode = (mode: BrandLogoMode) => {
    if (mode === 'custom' && !draft.logoDataUrl) {
      fileInputRef.current?.click();
      return;
    }
    setDraft((prev) => ({ ...prev, logoMode: mode }));
  };

  return (
    <div
      className="fixed inset-0 z-[90] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 no-print"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 w-full max-w-4xl max-h-[92vh] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-navy-900 dark:bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                Configuración de Empresa, Logo y Códigos Documentales
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Marca blanca · Solo Administrador General · Se aplica en pantallas, PDF y Excel
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 cursor-pointer transition"
            aria-label="Cerrar configuración de empresa"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-slate-200 dark:border-slate-800">
          <SegmentedTabs
            ariaLabel="Secciones de configuración de empresa"
            value={activeTab}
            onChange={setActiveTab}
            gridClassName="grid-cols-1 sm:grid-cols-2"
            items={[
              {
                id: 'company',
                label: 'Empresa y Logo',
                icon: <Building2 className="w-4 h-4" />,
              },
              {
                id: 'codes',
                label: 'Códigos Documentales',
                count: CODE_ROWS.length,
                icon: <FileCode2 className="w-4 h-4" />,
              },
            ]}
          />
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scroll p-5 space-y-5">
          {activeTab === 'company' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Formulario */}
              <div className="lg:col-span-7 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Razón social / Nombre de la empresa *
                    </label>
                    <input
                      type="text"
                      value={draft.companyName}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, companyName: e.target.value }))
                      }
                      placeholder="Ej. INDUSTRIAS ACME S.A."
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Nombre corto de plataforma
                    </label>
                    <input
                      type="text"
                      maxLength={18}
                      value={draft.shortName}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, shortName: e.target.value }))
                      }
                      placeholder="Ej. SDSO"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                      RUC / Identificación fiscal (opcional)
                    </label>
                    <input
                      type="text"
                      maxLength={20}
                      value={draft.ruc}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, ruc: e.target.value }))
                      }
                      placeholder="Ej. 1790012345001"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Subtítulo / Departamento (ej. en acceso y encabezados)
                    </label>
                    <input
                      type="text"
                      value={draft.subtitle}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, subtitle: e.target.value }))
                      }
                      placeholder="Ej. Salud y Seguridad Ocupacional"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                </div>

                {/* Sección Logo */}
                <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800 dark:text-slate-100">
                      <ImageIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Logotipo Corporativo</span>
                    </div>
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      PNG, JPG o WebP · optimizado automático
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'default', label: 'Predeterminado' },
                        { id: 'custom', label: 'Personalizado' },
                        { id: 'none', label: 'Sin logo (ícono)' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLogoMode(opt.id)}
                        className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                          draft.logoMode === opt.id
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleLogoFileChange(e)}
                    className="hidden"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingLogo}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-navy-900 dark:bg-sky-600 hover:opacity-90 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingLogo
                          ? 'Optimizando...'
                          : draft.logoDataUrl
                            ? 'Cambiar imagen de logo'
                            : 'Subir logo de la empresa'}
                      </span>
                    </button>
                    {draft.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            logoDataUrl: '',
                            logoMode: 'none',
                          }))
                        }
                        className="px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Quitar imagen</span>
                      </button>
                    )}
                  </div>

                  {logoError && (
                    <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                      {logoError}
                    </p>
                  )}

                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={draft.showLogoInExports}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          showLogoInExports: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    <span>Incluir logotipo en reportes PDF y formatos Excel</span>
                  </label>
                </div>

                {/* Sección Código QR */}
                <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        draft.qrEnabled !== false
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <QrCode className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-extrabold text-slate-900 dark:text-white">
                        Códigos QR y Envío por WhatsApp
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                        {draft.qrEnabled !== false
                          ? 'Habilitado: se incluyen códigos QR en certificados PDF, etiquetas QR y botón de WhatsApp QR.'
                          : 'Deshabilitado: oculta códigos QR en certificados PDF, etiquetas QR de botiquines y envío por WhatsApp.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.qrEnabled !== false}
                    aria-label="Habilitar o deshabilitar códigos QR"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        qrEnabled: prev.qrEnabled === false,
                      }))
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                      draft.qrEnabled !== false
                        ? 'bg-emerald-600'
                        : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                        draft.qrEnabled !== false ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Vista previa en vivo */}
              <div className="lg:col-span-5 space-y-3">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Vista previa en vivo
                </p>

                {/* Preview Sidebar Oscuro */}
                <div className="rounded-2xl overflow-hidden border border-slate-800 shadow-sm">
                  <div className="px-3 py-1.5 bg-slate-900 text-[10px] font-semibold text-slate-400 border-b border-white/10">
                    Menú lateral (fondo oscuro)
                  </div>
                  <div className="p-4 bg-navy-950 flex items-center gap-3">
                    {previewLogoUrl ? (
                      <div className="h-10 px-2 rounded-xl bg-white flex items-center justify-center shrink-0 max-w-[110px]">
                        <img
                          src={previewLogoUrl}
                          alt={draft.companyName}
                          className="max-h-7 w-auto object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
                        <Stethoscope className="w-5 h-5 text-emerald-400" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-white truncate">
                        {draft.shortName || 'SDSO'}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {draft.companyName || 'Nombre de Empresa'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Preview Encabezado PDF */}
                <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white shadow-sm">
                  <div className="px-3 py-1.5 bg-slate-100 text-[10px] font-semibold text-slate-500 border-b border-slate-200">
                    Encabezado de documento PDF / Excel
                  </div>
                  <div className="p-3.5 text-slate-900 space-y-2">
                    <div className="flex items-center gap-3 border border-slate-300 rounded-lg p-2">
                      <div className="w-20 h-10 flex items-center justify-center border-r border-slate-200 pr-2 shrink-0">
                        {draft.showLogoInExports && previewLogoUrl ? (
                          <img
                            src={previewLogoUrl}
                            alt={draft.companyName}
                            className="max-h-8 w-auto object-contain"
                          />
                        ) : (
                          <span className="text-[10px] font-extrabold text-slate-400 uppercase">
                            {draft.shortName || 'SSO'}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-extrabold text-navy-900 truncate">
                          {draft.companyName || 'EMPRESA'}
                        </p>
                        <p className="text-[9px] text-slate-500 truncate">
                          {draft.subtitle || 'Salud y Seguridad Ocupacional'}
                          {draft.ruc ? ` · RUC: ${draft.ruc}` : ''}
                        </p>
                        <p className="text-[9px] font-mono font-bold text-emerald-700 mt-0.5 truncate">
                          {getBotiquinesCodeWithRev(draft)}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                      <div className="px-2 py-1 rounded bg-slate-50 border border-slate-200">
                        <span className="text-slate-400 block">EMO</span>
                        <span className="font-mono font-bold text-slate-800 truncate block">
                          {draft.codes.dm18}
                        </span>
                      </div>
                      <div className="px-2 py-1 rounded bg-slate-50 border border-slate-200">
                        <span className="text-slate-400 block">Vacunas</span>
                        <span className="font-mono font-bold text-slate-800 truncate block">
                          {draft.codes.dm16}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Prefijo global */}
              <div className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/20 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="flex-1 space-y-1">
                  <label className="block text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                    Prefijo general de la empresa
                  </label>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Cambia el prefijo (ej. <strong className="font-mono">ACME</strong>) y pulsa el botón para actualizar todos los códigos de una sola vez. Luego puedes ajustar cualquiera individualmente.
                  </p>
                  <input
                    type="text"
                    maxLength={14}
                    value={draft.documentPrefix}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        documentPrefix: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="Ej. ACME"
                    className="mt-1.5 w-full sm:w-56 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-xs font-mono font-extrabold uppercase text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplyPrefix}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Aplicar prefijo a todos</span>
                </button>
              </div>

              {/* Lista editable de códigos */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {CODE_ROWS.map((row) => {
                  const val = draft.codes[row.key];
                  const revVal = row.revKey ? draft.codes[row.revKey] : '';
                  const isChanged =
                    val !== DEFAULT_BRAND_CODES[row.key] ||
                    (row.revKey ? revVal !== DEFAULT_BRAND_CODES[row.revKey] : false);

                  return (
                    <div
                      key={row.key}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-extrabold text-slate-900 dark:text-white">
                            {row.label}
                          </h4>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">
                            {row.moduleHint}
                          </p>
                        </div>
                        {isChanged && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                codes: {
                                  ...prev.codes,
                                  [row.key]: DEFAULT_BRAND_CODES[row.key],
                                  ...(row.revKey
                                    ? { [row.revKey]: DEFAULT_BRAND_CODES[row.revKey] }
                                    : {}),
                                },
                              }))
                            }
                            className="text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer shrink-0"
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                            <span>Orig.</span>
                          </button>
                        )}
                      </div>

                      <div className={`grid gap-2 ${row.revKey ? 'grid-cols-12' : 'grid-cols-1'}`}>
                        <div className={row.revKey ? 'col-span-8' : ''}>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                            Código
                          </label>
                          <input
                            type="text"
                            value={val}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                codes: {
                                  ...prev.codes,
                                  [row.key]: e.target.value,
                                },
                              }))
                            }
                            placeholder={row.placeholder}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                          />
                        </div>
                        {row.revKey && (
                          <div className="col-span-4">
                            <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                              Revisión
                            </label>
                            <input
                              type="text"
                              value={revVal}
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  codes: {
                                    ...prev.codes,
                                    [row.revKey!]: e.target.value,
                                  },
                                }))
                              }
                              placeholder={row.revPlaceholder}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  Resumen:
                </span>
                <span className="font-mono">{draft.codes.certPrefix}2026-001</span>
                <span className="font-mono">{getMorbidityCodeWithRev(draft)}</span>
                <span className="font-mono">{getPriorityCodeWithRev(draft)}</span>
                <span className="font-mono">{getBotiquinesCodeWithRev(draft)}</span>
                {getInventarioCodeWithRev(draft) && (
                  <span className="font-mono">{getInventarioCodeWithRev(draft)}</span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleReset()}
              className="px-3 py-2 rounded-xl bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-60"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar originales</span>
            </button>
            <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={syncTitles}
                onChange={(e) => setSyncTitles(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              <span>Actualizar también títulos y subtítulos visibles</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer hover:opacity-90 transition"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold shadow-sm inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Guardando...' : 'Guardar Configuración'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
