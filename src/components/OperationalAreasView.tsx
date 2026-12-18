import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BriefcaseBusiness,
  Building2,
  Check,
  Edit2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { EditableText } from './EditableText';
import {
  getWorkAreaLabel,
  MD19_AREAS,
  type CompanyAreasItem,
  type Md19Record,
  type PriorityWorkerRecord,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from '../types/sso';
import {
  normalizeCompanyName,
  normalizeOperationalAreaName,
} from '../utils/clinicalCloudSync';

interface OperationalAreasViewProps {
  companyAreas: CompanyAreasItem[];
  workers: WorkerProfile[];
  morbidityRecords: Md19Record[];
  immunizationWorkers: VaccineWorkerRecord[];
  priorityWorkers: PriorityWorkerRecord[];
  canEdit: boolean;
  onSaveCompanyAreas: (nextCompanies: CompanyAreasItem[]) => Promise<void> | void;
  onRequestConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const CORE_COMPANIES = new Set(['PECSAMBIENTE', 'PECSAGRO']);

export function OperationalAreasView({
  companyAreas,
  workers,
  morbidityRecords,
  immunizationWorkers,
  priorityWorkers,
  canEdit,
  onSaveCompanyAreas,
  onRequestConfirm,
  onNotify,
}: OperationalAreasViewProps) {
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>(
    () => companyAreas[0]?.id || 'PECSAMBIENTE'
  );
  const [newCompanyInput, setNewCompanyInput] = useState('');
  const [newAreaInput, setNewAreaInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingValue, setEditingValue] = useState('');

  useEffect(() => {
    if (
      companyAreas.length > 0 &&
      !companyAreas.some((c) => c.id === selectedCompanyId)
    ) {
      setSelectedCompanyId(companyAreas[0].id);
    }
  }, [companyAreas, selectedCompanyId]);

  const activeCompany = useMemo(
    () =>
      companyAreas.find((c) => c.id === selectedCompanyId) ||
      companyAreas[0] || {
        id: 'PECSAMBIENTE',
        name: 'PECSAMBIENTE',
        areas: [...MD19_AREAS],
      },
    [companyAreas, selectedCompanyId]
  );

  // Mapa rápido trabajador -> empresa para atribuir morbilidad y grupos prioritarios por empresa
  const workerCompanyByName = useMemo(() => {
    const map = new Map<string, string>();
    workers.forEach((w) => {
      const key = (w.workerName || '').trim().toUpperCase();
      if (!key) return;
      map.set(key, normalizeCompanyName(w.company) || 'PECSAMBIENTE');
    });
    return map;
  }, [workers]);

  const workerCountByCompany = useMemo(() => {
    const counts = new Map<string, number>();
    workers.forEach((w) => {
      const comp = normalizeCompanyName(w.company) || 'PECSAMBIENTE';
      counts.set(comp, (counts.get(comp) || 0) + 1);
    });
    return counts;
  }, [workers]);

  const usageStatsByArea = useMemo(() => {
    const map = new Map<
      string,
      { directory: number; morbidity: number; immunizations: number; priority: number }
    >();
    const targetCompany = normalizeCompanyName(activeCompany.name);

    const ensure = (area: string) => {
      const key = normalizeOperationalAreaName(area);
      if (!key) return null;
      if (!map.has(key)) {
        map.set(key, { directory: 0, morbidity: 0, immunizations: 0, priority: 0 });
      }
      return map.get(key)!;
    };

    workers.forEach((w) => {
      const comp = normalizeCompanyName(w.company) || 'PECSAMBIENTE';
      if (comp !== targetCompany) return;
      const target = ensure(getWorkAreaLabel(w));
      if (target) target.directory += 1;
    });

    morbidityRecords.forEach((r) => {
      const comp =
        workerCompanyByName.get((r.nombre || '').trim().toUpperCase()) || 'PECSAMBIENTE';
      if (comp !== targetCompany) return;
      const label = r.area || activeCompany.areas[r.areaIdx] || MD19_AREAS[r.areaIdx] || '';
      const target = ensure(label);
      if (target) target.morbidity += 1;
    });

    immunizationWorkers.forEach((w) => {
      const emp =
        w.empresa === 'RETIRADOS'
          ? normalizeCompanyName(w.empresaOrigen) || 'PECSAMBIENTE'
          : normalizeCompanyName(w.empresa) || 'PECSAMBIENTE';
      if (emp !== targetCompany) return;
      const target = ensure(w.area);
      if (target) target.immunizations += 1;
    });

    priorityWorkers.forEach((w) => {
      const comp =
        workerCompanyByName.get((w.nombre || '').trim().toUpperCase()) || 'PECSAMBIENTE';
      if (comp !== targetCompany) return;
      const target = ensure(w.area);
      if (target) target.priority += 1;
    });

    return map;
  }, [
    activeCompany,
    workers,
    morbidityRecords,
    immunizationWorkers,
    priorityWorkers,
    workerCompanyByName,
  ]);

  const filteredAreas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeCompany.areas
      .map((area, idx) => ({ area, idx }))
      .filter((item) => !q || item.area.toLowerCase().includes(q));
  }, [activeCompany.areas, searchQuery]);

  const updateActiveCompanyAreas = async (nextAreas: string[]) => {
    const nextCompanies = companyAreas.map((c) =>
      c.id === activeCompany.id ? { ...c, areas: nextAreas } : c
    );
    await onSaveCompanyAreas(nextCompanies);
  };

  const handleAddCompany = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const clean = normalizeCompanyName(newCompanyInput);
    if (!clean) {
      onNotify('Ingresa el nombre de la nueva empresa.', 'error');
      return;
    }
    if (clean === 'RETIRADOS') {
      onNotify('El nombre "RETIRADOS" está reservado para estado laboral.', 'error');
      return;
    }
    if (companyAreas.some((c) => normalizeCompanyName(c.name) === clean)) {
      onNotify(`La empresa "${clean}" ya está registrada.`, 'info');
      return;
    }

    const newItem: CompanyAreasItem = {
      id: clean,
      name: clean,
      areas: [...MD19_AREAS],
    };
    await onSaveCompanyAreas([...companyAreas, newItem]);
    setSelectedCompanyId(clean);
    setNewCompanyInput('');
    setEditingIndex(null);
    onNotify(
      `Empresa "${clean}" agregada con su propio catálogo independiente de áreas operativas.`,
      'success'
    );
  };

  const handleDeleteCompany = (company: CompanyAreasItem) => {
    if (!canEdit) return;
    if (CORE_COMPANIES.has(company.name)) {
      onNotify(`"${company.name}" es una empresa base del sistema y no puede eliminarse.`, 'error');
      return;
    }
    const assignedWorkers = workerCountByCompany.get(company.name) || 0;
    if (assignedWorkers > 0) {
      onNotify(
        `No se puede eliminar "${company.name}" porque tiene ${assignedWorkers} trabajador(es) asignados en el Directorio.`,
        'error'
      );
      return;
    }

    onRequestConfirm(
      'Eliminar Empresa',
      `¿Eliminar la empresa "${company.name}" y su catálogo de áreas operativas?`,
      async () => {
        const nextCompanies = companyAreas.filter((c) => c.id !== company.id);
        await onSaveCompanyAreas(nextCompanies);
        if (selectedCompanyId === company.id && nextCompanies[0]) {
          setSelectedCompanyId(nextCompanies[0].id);
        }
        onNotify(`Empresa "${company.name}" eliminada.`, 'info');
      },
      'Eliminar Empresa'
    );
  };

  const handleAddArea = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const clean = normalizeOperationalAreaName(newAreaInput);
    if (!clean) {
      onNotify('Ingresa el nombre de la nueva área operativa.', 'error');
      return;
    }
    if (
      activeCompany.areas.some((a) => normalizeOperationalAreaName(a) === clean)
    ) {
      onNotify(
        `El área "${clean}" ya se encuentra registrada en ${activeCompany.name}.`,
        'info'
      );
      return;
    }
    await updateActiveCompanyAreas([...activeCompany.areas, clean]);
    setNewAreaInput('');
    onNotify(
      `Área operativa "${clean}" agregada a ${activeCompany.name} y sincronizada en el sistema.`,
      'success'
    );
  };

  const handleSaveRename = async (idx: number) => {
    if (!canEdit) return;
    const clean = normalizeOperationalAreaName(editingValue);
    if (!clean) {
      onNotify('El nombre del área no puede quedar vacío.', 'error');
      return;
    }
    const duplicate = activeCompany.areas.some(
      (a, i) => i !== idx && normalizeOperationalAreaName(a) === clean
    );
    if (duplicate) {
      onNotify(`Ya existe otra área llamada "${clean}" en ${activeCompany.name}.`, 'error');
      return;
    }
    const next = activeCompany.areas.map((a, i) => (i === idx ? clean : a));
    await updateActiveCompanyAreas(next);
    setEditingIndex(null);
    setEditingValue('');
    onNotify(`Área de ${activeCompany.name} actualizada a "${clean}".`, 'success');
  };

  const handleDeleteArea = (idx: number, areaName: string) => {
    if (!canEdit) return;
    if (activeCompany.areas.length <= 1) {
      onNotify(`Debe permanecer al menos una área operativa activa en ${activeCompany.name}.`, 'error');
      return;
    }
    onRequestConfirm(
      'Eliminar Área Operativa',
      `¿Eliminar el área "${areaName}" de la empresa ${activeCompany.name}? Los registros históricos existentes conservarán su nombre.`,
      async () => {
        const next = activeCompany.areas.filter((_, i) => i !== idx);
        await updateActiveCompanyAreas(next);
        if (editingIndex === idx) {
          setEditingIndex(null);
          setEditingValue('');
        }
        onNotify(`Área "${areaName}" eliminada de ${activeCompany.name}.`, 'info');
      },
      'Eliminar'
    );
  };

  const handleRestoreBaseAreas = () => {
    if (!canEdit) return;
    onRequestConfirm(
      `Restaurar Áreas Base en ${activeCompany.name}`,
      `¿Asegurar las 12 áreas operativas base de Morbilidad MD-19 en ${activeCompany.name} conservando sus áreas personalizadas adicionales?`,
      async () => {
        const merged = [...activeCompany.areas];
        MD19_AREAS.forEach((baseArea) => {
          if (!merged.some((a) => normalizeOperationalAreaName(a) === baseArea)) {
            merged.push(baseArea);
          }
        });
        await updateActiveCompanyAreas(merged);
        onNotify(`Áreas base sincronizadas para ${activeCompany.name}.`, 'success');
      },
      'Sincronizar Base'
    );
  };

  return (
    <div className="space-y-4">
      {/* Panel superior: Gestión de Empresas */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-navy-900 text-emerald-400 flex items-center justify-center shrink-0">
              <BriefcaseBusiness className="w-5 h-5" />
            </div>
            <div>
              <EditableText
                id="areas.title"
                defaultText="Empresas y Áreas Operativas Independientes"
                suffix={` (${companyAreas.length} empresas)`}
                as="h2"
                className="text-base font-extrabold text-navy-900 dark:text-white"
              />
              <EditableText
                id="areas.subtitle"
                defaultText="Cada empresa (PECSAMBIENTE, PECSAGRO u otras) mantiene sus propias áreas operativas para el Directorio, Certificados, Vacunas y Morbilidad."
                as="p"
                className="text-xs text-slate-500 dark:text-slate-400"
              />
            </div>
          </div>

          {canEdit && (
            <form onSubmit={handleAddCompany} className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="text"
                value={newCompanyInput}
                onChange={(e) => setNewCompanyInput(e.target.value)}
                placeholder="Nombre nueva empresa (Ej. PECSOL)"
                className="px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white uppercase min-w-[210px]"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4 text-emerald-400" />
                <span>Agregar Empresa</span>
              </button>
            </form>
          )}
        </div>

        {/* Selector de Empresas */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {companyAreas.map((comp) => {
            const isSelected = comp.id === activeCompany.id;
            const totalWorkers = workerCountByCompany.get(comp.name) || 0;
            const isCore = CORE_COMPANIES.has(comp.name);
            return (
              <div
                key={comp.id}
                onClick={() => {
                  setSelectedCompanyId(comp.id);
                  setEditingIndex(null);
                  setEditingValue('');
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault();
                    setSelectedCompanyId(comp.id);
                    setEditingIndex(null);
                  }
                }}
                className={`rounded-xl border p-3.5 text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                  isSelected
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-500/40'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      {comp.name}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        isCore
                          ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                          : 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300'
                      }`}
                    >
                      {isCore ? 'Principal' : 'Adicional'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    {comp.areas.length} áreas operativas · {totalWorkers} trabajador(es)
                  </p>
                </div>

                {canEdit && !isCore && (
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      handleDeleteCompany(comp);
                    }}
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-100 dark:hover:bg-rose-950/60 transition shrink-0"
                    title={`Eliminar empresa ${comp.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Catálogo de Áreas de la Empresa Seleccionada */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-navy-900 dark:text-white">
                Áreas Operativas de {activeCompany.name} ({activeCompany.areas.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Administra las áreas específicas de{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  {activeCompany.name}
                </strong>
                . Al seleccionar esta empresa en el Directorio, se cargarán estas áreas.
              </p>
            </div>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={handleRestoreBaseAreas}
              className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-emerald-500" />
              <span>Asegurar 12 Áreas Base MD-19</span>
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          {canEdit ? (
            <form onSubmit={handleAddArea} className="flex-1 flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="text"
                value={newAreaInput}
                onChange={(e) => setNewAreaInput(e.target.value)}
                placeholder={`Nueva área para ${activeCompany.name} (Ej. FINCA NORTE, TRANSPORTE...)`}
                className="flex-1 px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white uppercase"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Agregar Área a {activeCompany.name}</span>
              </button>
            </form>
          ) : (
            <div />
          )}

          <div className="relative sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar área operativa..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 text-xs">
                <th className="py-3 px-4 font-bold w-14">N°</th>
                <th className="py-3 px-4 font-bold">Nombre del Área ({activeCompany.name})</th>
                <th className="py-3 px-4 font-bold">Origen</th>
                <th className="py-3 px-4 font-bold text-center">Directorio</th>
                <th className="py-3 px-4 font-bold text-center">Atenciones</th>
                <th className="py-3 px-4 font-bold text-center">Vacunas</th>
                <th className="py-3 px-4 font-bold text-center">G. Prioritarios</th>
                {canEdit && <th className="py-3 px-4 font-bold text-right">Acciones</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredAreas.length === 0 ? (
                <tr>
                  <td
                    colSpan={canEdit ? 8 : 7}
                    className="py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    No hay áreas operativas que coincidan con la búsqueda en {activeCompany.name}.
                  </td>
                </tr>
              ) : (
                filteredAreas.map(({ area, idx }) => {
                  const isBase = (MD19_AREAS as readonly string[]).includes(area);
                  const stats = usageStatsByArea.get(area) || {
                    directory: 0,
                    morbidity: 0,
                    immunizations: 0,
                    priority: 0,
                  };
                  const isEditing = editingIndex === idx;

                  return (
                    <tr
                      key={`${activeCompany.id}-${area}-${idx}`}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition"
                    >
                      <td className="py-2.5 px-4 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white text-xs sm:text-sm">
                        {isEditing ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editingValue}
                              onChange={(e) => setEditingValue(e.target.value)}
                              className="px-2.5 py-1 text-xs rounded-lg border border-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-white uppercase w-full max-w-xs"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => void handleSaveRename(idx)}
                              className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                              title="Guardar cambio"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingIndex(null);
                                setEditingValue('');
                              }}
                              className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                              title="Cancelar"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          area
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs">
                        {isBase ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-semibold">
                            Base MD-19
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold">
                            Personalizada
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-center text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">
                        {stats.directory}
                      </td>
                      <td className="py-2.5 px-4 text-center text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">
                        {stats.morbidity}
                      </td>
                      <td className="py-2.5 px-4 text-center text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">
                        {stats.immunizations}
                      </td>
                      <td className="py-2.5 px-4 text-center text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">
                        {stats.priority}
                      </td>
                      {canEdit && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingIndex(idx);
                              setEditingValue(area);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                            title="Renombrar área"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteArea(idx, area)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer"
                            title="Eliminar área"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
