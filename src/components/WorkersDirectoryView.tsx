import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Edit2,
  FileDown,
  FileSpreadsheet,
  Save,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  BLOOD_TYPES,
  calculateAgeFromBirthDate,
  findWorkAreaByLabel,
  getWorkAreaLabel,
  normalizeBirthDateToISO,
  WORK_AREAS,
  type WorkerProfile,
} from '../types/sso';
import { AutocompleteInput } from './AutocompleteInput';
import {
  loadFieldHistory,
  mergeUniquePhrases,
  recordFieldPhrase,
  removeFieldPhrase,
} from '../utils/fieldSuggestions';

interface WorkersDirectoryViewProps {
  workers: WorkerProfile[];
  canEdit: boolean;
  onUpsertWorker: (worker: WorkerProfile, silent?: boolean) => Promise<void>;
  onDeleteWorker: (workerId: string) => Promise<void>;
  onEvaluateWorker: (worker: WorkerProfile) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function formatBirthDateDisplay(iso?: string): string {
  const norm = normalizeBirthDateToISO(iso);
  if (!norm) return '';
  const [y, m, d] = norm.split('-');
  return `${d}/${m}/${y}`;
}

export function WorkersDirectoryView({
  workers,
  canEdit,
  onUpsertWorker,
  onDeleteWorker,
  onEvaluateWorker,
  onNotify,
}: WorkersDirectoryViewProps) {
  const [name, setName] = useState('');
  const [id, setId] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [age, setAge] = useState('');
  const [bloodType, setBloodType] = useState('');
  const [role, setRole] = useState('');
  const [workArea, setWorkArea] = useState('');
  const [search, setSearch] = useState('');
  const [fieldHistory, setFieldHistory] = useState<Record<string, string[]>>(() =>
    loadFieldHistory()
  );

  const roleSuggestions = useMemo(
    () =>
      mergeUniquePhrases(
        fieldHistory['workers.role'] || [],
        fieldHistory['cert.workerRole'] || [],
        fieldHistory['morb.cargo'] || [],
        workers.map((w) => w.workerRole)
      ),
    [fieldHistory, workers]
  );

  const todayISO = new Date().toISOString().split('T')[0];

  const filtered = workers.filter((w) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    const areaText = getWorkAreaLabel(w).toLowerCase();
    return (
      (w.workerName || '').toLowerCase().includes(q) ||
      (w.workerId || '').toLowerCase().includes(q) ||
      (w.workerRole || '').toLowerCase().includes(q) ||
      (w.bloodType || '').toLowerCase().includes(q) ||
      areaText.includes(q)
    );
  });

  const handleBirthDateChange = (val: string) => {
    setBirthDate(val);
    const computedAge = calculateAgeFromBirthDate(val);
    if (computedAge) {
      setAge(computedAge);
    }
  };

  const handleEditWorker = (w: WorkerProfile) => {
    const normBirth = normalizeBirthDateToISO(w.birthDate);
    const dynamicAge = calculateAgeFromBirthDate(normBirth) || w.workerAge || '';
    setName(w.workerName || '');
    setId(w.workerId || '');
    setBirthDate(normBirth);
    setAge(dynamicAge);
    setBloodType(w.bloodType || '');
    setRole(w.workerRole || '');
    setWorkArea(getWorkAreaLabel(w));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const normBirth = normalizeBirthDateToISO(birthDate);
    const computedAge = normBirth
      ? calculateAgeFromBirthDate(normBirth) || age.trim()
      : age.trim();

    if (!name.trim() || !id.trim() || !computedAge || !role.trim()) {
      onNotify('Completa los campos obligatorios del trabajador.', 'error');
      return;
    }

    const areaMatch = findWorkAreaByLabel(workArea);

    await onUpsertWorker(
      {
        workerName: name.trim(),
        workerId: id.trim(),
        birthDate: normBirth,
        workerAge: computedAge,
        bloodType: bloodType.trim(),
        workerRole: role.trim(),
        workArea: areaMatch.label,
        areaIdx: areaMatch.idx,
        updatedAt: new Date().toISOString(),
      },
      false
    );
    setFieldHistory(recordFieldPhrase('workers.role', role.trim()));
    setName('');
    setId('');
    setBirthDate('');
    setAge('');
    setBloodType('');
    setRole('');
    setWorkArea('');
  };

  const handleDownloadTemplate = async () => {
    const XLSX = await import('xlsx');
    const templateRows = [
      {
        Apellidos_y_Nombres: 'Zambrano Morales Carlos Andrés',
        Cedula: '2200145896',
        Fecha_Nacimiento: '1992-05-14',
        Edad: 34,
        Tipo_Sangre: 'O+',
        Cargo: 'Técnico Electricista',
        Area_Trabajo: 'MANTENIMIENTO',
      },
      {
        Apellidos_y_Nombres: 'Grefa Shiguango Edwin Patricio',
        Cedula: '2200398412',
        Fecha_Nacimiento: '1997-08-22',
        Edad: 29,
        Tipo_Sangre: 'A+',
        Cargo: 'Operador de Altura / Andamiero',
        Area_Trabajo: 'OPERACIONES',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(templateRows);
    ws['!cols'] = [
      { wch: 36 },
      { wch: 16 },
      { wch: 18 },
      { wch: 10 },
      { wch: 14 },
      { wch: 30 },
      { wch: 24 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Plantilla_Trabajadores');
    XLSX.writeFile(wb, 'Plantilla_Trabajadores_PECKSAMBIENTE.xlsx');
    onNotify(
      'Plantilla Excel descargada. Llénala con tus trabajadores y súbela aquí.',
      'success'
    );
  };

  const handleImportExcel = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const XLSX = await import('xlsx');
        const data = new Uint8Array(ev.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
          defval: '',
        });

        let importedCount = 0;
        for (const row of rows) {
          const normalized: Record<string, unknown> = {};
          Object.keys(row).forEach((k) => {
            const normKey = k
              .trim()
              .toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '');
            normalized[normKey] = row[k];
          });

          const workerName = String(
            normalized['apellidos_y_nombres'] ||
              normalized['apellidos y nombres'] ||
              normalized['nombre'] ||
              normalized['nombres'] ||
              normalized['trabajador'] ||
              ''
          ).trim();
          const workerId = String(
            normalized['cedula'] ||
              normalized['ci'] ||
              normalized['identificacion'] ||
              normalized['documento'] ||
              ''
          ).trim();
          const rawBirth =
            normalized['fecha_nacimiento'] ||
            normalized['fecha nacimiento'] ||
            normalized['fecha de nacimiento'] ||
            normalized['nacimiento'] ||
            normalized['f_nacimiento'] ||
            '';
          const normBirth = normalizeBirthDateToISO(
            rawBirth as string | number
          );
          const rawAge = String(normalized['edad'] || '').trim();
          const workerAge =
            calculateAgeFromBirthDate(normBirth) || rawAge || '30';
          const rawBlood = String(
            normalized['tipo_sangre'] ||
              normalized['tipo de sangre'] ||
              normalized['tipo sangre'] ||
              normalized['sangre'] ||
              normalized['grupo_sanguineo'] ||
              normalized['rh'] ||
              ''
          )
            .toUpperCase()
            .replace(/\s+/g, '')
            .trim();
          const workerRole = String(
            normalized['cargo'] || normalized['puesto'] || ''
          ).trim();
          const rawArea = String(
            normalized['area_trabajo'] ||
              normalized['area de trabajo'] ||
              normalized['area trabajo'] ||
              normalized['area'] ||
              normalized['departamento'] ||
              ''
          ).trim();
          const areaMatch = findWorkAreaByLabel(rawArea);

          if (workerName && workerId) {
            await onUpsertWorker(
              {
                workerName,
                workerId,
                birthDate: normBirth,
                workerAge,
                bloodType: rawBlood,
                workerRole: workerRole || 'Operativo',
                workArea: areaMatch.label,
                areaIdx: areaMatch.idx,
                updatedAt: new Date().toISOString(),
              },
              true
            );
            importedCount++;
          }
        }

        if (importedCount > 0) {
          onNotify(
            `${importedCount} trabajador(es) cargados y sincronizados correctamente.`,
            'success'
          );
        } else {
          onNotify(
            'No se encontraron filas válidas. Usa las columnas: Apellidos_y_Nombres, Cedula, Fecha_Nacimiento, Edad, Tipo_Sangre, Cargo, Area_Trabajo.',
            'error'
          );
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Error desconocido';
        onNotify('Error al procesar el archivo Excel: ' + msg, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-base font-extrabold text-navy-900 dark:text-white">
            Directorio de Trabajadores (Sincronizado con Firebase)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Registra trabajadores manualmente, importa una nómina masiva desde Excel (.xlsx) o descarga la plantilla oficial.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadTemplate()}
            className="px-3.5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <FileDown className="w-4 h-4 text-amber-400" />
            <span>Descargar Plantilla Excel</span>
          </button>
          {canEdit && (
            <label className="cursor-pointer px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition">
              <FileSpreadsheet className="w-4 h-4" />
              <span>Cargar Nómina Excel (.xlsx / .csv)</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportExcel}
                className="hidden"
              />
            </label>
          )}
        </div>
      </div>

      {canEdit && (
        <form
          onSubmit={handleManualSubmit}
          className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-xs font-extrabold text-navy-900 dark:text-emerald-400 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4" />
              <span>Agregar / Actualizar Trabajador Manualmente</span>
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Se sincroniza automáticamente con certificados y morbilidad
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="sm:col-span-2 lg:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Apellidos y Nombres *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Zambrano Morales Carlos Andrés"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Cédula de Identidad *
              </label>
              <input
                type="text"
                required
                value={id}
                onChange={(e) => setId(e.target.value)}
                placeholder="Ej. 2200145896"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Fecha de Nacimiento
              </label>
              <input
                type="date"
                max={todayISO}
                value={birthDate}
                onChange={(e) => handleBirthDateChange(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Edad *{birthDate ? ' (Auto)' : ''}
              </label>
              <input
                type="number"
                required
                min={18}
                max={95}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                readOnly={Boolean(birthDate)}
                placeholder="34"
                className={`w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl tabular-nums ${
                  birthDate
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/30 font-bold'
                    : 'bg-white dark:bg-slate-900'
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tipo de Sangre
              </label>
              <select
                value={bloodType}
                onChange={(e) => setBloodType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-semibold"
              >
                <option value="">— Seleccionar —</option>
                {BLOOD_TYPES.map((bt) => (
                  <option key={bt} value={bt}>
                    {bt}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-1 lg:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Cargo *
              </label>
              <AutocompleteInput
                type="text"
                required
                value={role}
                onValueChange={setRole}
                suggestions={roleSuggestions}
                onRemoveSuggestion={(phrase) =>
                  setFieldHistory(removeFieldPhrase('workers.role', phrase))
                }
                placeholder="Ej. Técnico Electricista"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
              />
            </div>

            <div className="sm:col-span-1 lg:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Área de Trabajo
              </label>
              <select
                value={workArea}
                onChange={(e) => setWorkArea(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-semibold"
              >
                <option value="">— Seleccionar área —</option>
                {WORK_AREAS.map((area) => (
                  <option key={area.idx} value={area.label}>
                    {area.label}
                  </option>
                ))}
                {workArea &&
                  !WORK_AREAS.some((a) => a.label === workArea) && (
                    <option value={workArea}>{workArea}</option>
                  )}
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar en el directorio por nombre, cédula, área, sangre o cargo..."
              className="px-3.5 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl w-full sm:w-80"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Save className="w-4 h-4 text-emerald-400" />
              <span>Guardar Trabajador en Directorio</span>
            </button>
          </div>
        </form>
      )}

      {!canEdit && (
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar en el directorio por nombre, cédula, área, sangre o cargo..."
          className="px-3.5 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl w-full sm:w-80"
        />
      )}

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 text-xs">
              <th className="py-3 px-4 font-bold">Apellidos y Nombres</th>
              <th className="py-3 px-4 font-bold">Cédula</th>
              <th className="py-3 px-4 font-bold">Fecha Nac. / Edad</th>
              <th className="py-3 px-4 font-bold">Tipo de Sangre</th>
              <th className="py-3 px-4 font-bold">Cargo</th>
              <th className="py-3 px-4 font-bold">Área de Trabajo</th>
              <th className="py-3 px-4 font-bold text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                >
                  Aún no hay trabajadores guardados en el directorio. Agrégalos manualmente arriba o carga la plantilla Excel.
                </td>
              </tr>
            ) : (
              filtered.map((w) => {
                const liveAge =
                  calculateAgeFromBirthDate(w.birthDate) || w.workerAge;
                const birthDisplay = formatBirthDateDisplay(w.birthDate);
                const areaLabel = getWorkAreaLabel(w);
                return (
                  <tr
                    key={w.workerId}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                  >
                    <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                      {w.workerName}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums">
                      {w.workerId}
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums">
                      <div className="font-bold text-slate-800 dark:text-slate-200">
                        {liveAge} años
                      </div>
                      {birthDisplay && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Nac: {birthDisplay}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono font-bold">
                      {w.bloodType ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                          {w.bloodType}
                        </span>
                      ) : (
                        <span className="text-slate-400 font-sans font-normal">
                          —
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">{w.workerRole}</td>
                    <td className="py-3 px-4 text-xs">
                      {areaLabel ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-semibold">
                          {areaLabel}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEvaluateWorker(w)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                          >
                            Evaluar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditWorker(w)}
                            className="p-1.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-950 text-amber-700 dark:text-amber-400 cursor-pointer"
                            title="Editar trabajador"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteWorker(w.workerId)}
                            className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 cursor-pointer"
                            title="Eliminar trabajador"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
