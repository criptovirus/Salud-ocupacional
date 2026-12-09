import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, Copy, FileSpreadsheet, FileText, Plus, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import {
  calculateAgeFromBirthDate,
  EXCEL_COLUMNS,
  getWorkAreaLabel,
  MONTHS,
  type MorbidityRecord,
  type WorkerProfile,
} from '../types/sso';
import {
  buildRowCells,
  copyToClipboard,
  formatDateToDDMMYYYY,
  formatDateToISO,
  getActiveLabelsInRange,
  getMonthName,
  getNowHHMM,
  getTodayISO,
  inferMonthKeyFromRecord,
  recordsToTSV,
  sanitizeCellText,
} from '../utils/morbidityHelpers';

const MONTHLY_STORAGE_PREFIX = 'pecs_ssa_md_19_records_month_v1_';
const PERIOD_STATE_KEY = 'pecs_ssa_md_19_active_period_v1';
const LEGACY_STORAGE_KEY = 'pecs_ssa_md_19_records_v1';
const WORKERS_DIR_KEY = 'pecs_ssa_md_19_workers_directory_v1';

interface MorbidityWorkerEntry {
  nombres: string;
  workerId?: string;
  cargo: string;
  edad: number | '';
  sexo: 'M' | 'F' | '';
  areaIdx: number | null;
  updatedAt: string;
}

interface MorbidityMatrixViewProps {
  sharedWorkers: WorkerProfile[];
  canEdit: boolean;
  onSyncWorkerProfile?: (worker: WorkerProfile) => Promise<void>;
  onRequestConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function loadInitialMonthlyStore(): {
  store: Record<string, MorbidityRecord[]>;
  year: string;
  month: string;
} {
  let year = '2026';
  let month = '01';
  const store: Record<string, MorbidityRecord[]> = {};

  try {
    const savedPeriod = JSON.parse(
      localStorage.getItem(PERIOD_STATE_KEY) || 'null'
    );
    if (savedPeriod?.year && savedPeriod?.month) {
      year = String(savedPeriod.year);
      month = String(savedPeriod.month).padStart(2, '0');
    }
  } catch {
    // ignore
  }

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(MONTHLY_STORAGE_PREFIX)) {
        const mKey = key.slice(MONTHLY_STORAGE_PREFIX.length);
        const parsed = JSON.parse(localStorage.getItem(key) || '[]');
        if (Array.isArray(parsed) && parsed.length > 0) {
          store[mKey] = parsed.map((r) => ({ ...r, monthKey: r.monthKey || mKey }));
        }
      }
    }

    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacyList = JSON.parse(legacyRaw);
      if (Array.isArray(legacyList) && legacyList.length > 0) {
        legacyList.forEach((rec) => {
          const mKey = inferMonthKeyFromRecord(rec, `${year}-${month}`);
          if (!Array.isArray(store[mKey])) store[mKey] = [];
          store[mKey].push({ ...rec, monthKey: mKey });
        });
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      }
    }
  } catch {
    // ignore
  }

  return { store, year, month };
}

function getDefaultDateForPeriod(year: string, month: string): string {
  const today = getTodayISO();
  const prefix = `${year}-${month}-`;
  return today.startsWith(prefix) ? today : `${prefix}01`;
}

export function MorbidityMatrixView({
  sharedWorkers,
  canEdit,
  onSyncWorkerProfile,
  onRequestConfirm,
  onNotify,
}: MorbidityMatrixViewProps) {
  const initialData = useMemo(() => loadInitialMonthlyStore(), []);

  const [activeYear, setActiveYear] = useState(initialData.year);
  const [activeMonth, setActiveMonth] = useState(initialData.month);
  const [monthlyStore, setMonthlyStore] = useState<
    Record<string, MorbidityRecord[]>
  >(initialData.store);

  const [morbidityWorkers, setMorbidityWorkers] = useState<
    Record<string, MorbidityWorkerEntry>
  >(() => {
    let dir: Record<string, MorbidityWorkerEntry> = {};
    try {
      const raw = localStorage.getItem(WORKERS_DIR_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') dir = parsed;
      }
    } catch {
      // ignore
    }
    Object.values(initialData.store).forEach((list) => {
      list.forEach((rec) => {
        const cleanName = sanitizeCellText(rec.nombres).toUpperCase();
        if (!cleanName) return;
        const areaIdx =
          (rec.checkedIndices || []).find((idx) => idx >= 2 && idx <= 13) ??
          null;
        const existing = dir[cleanName];
        dir[cleanName] = {
          nombres: cleanName,
          cargo: sanitizeCellText(rec.cargo) || existing?.cargo || '',
          edad:
            rec.edad !== '' && rec.edad !== undefined
              ? Number(rec.edad)
              : existing?.edad ?? '',
          sexo:
            (sanitizeCellText(rec.sexo).toUpperCase() as 'M' | 'F' | '') ||
            existing?.sexo ||
            '',
          areaIdx: areaIdx !== null ? areaIdx : existing?.areaIdx ?? null,
          updatedAt: rec.fechaISO || existing?.updatedAt || getTodayISO(),
        };
      });
    });
    return dir;
  });

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingMonthKey, setEditingMonthKey] = useState<string | null>(null);
  const [keepDate, setKeepDate] = useState(true);
  const [fechaISO, setFechaISO] = useState(() =>
    getDefaultDateForPeriod(initialData.year, initialData.month)
  );
  const [hora, setHora] = useState(() => getNowHHMM());
  const [nombres, setNombres] = useState('');
  const [cargo, setCargo] = useState('');
  const [edad, setEdad] = useState('');
  const [sexo, setSexo] = useState<'M' | 'F' | ''>('');
  const [ageGroupT, setAgeGroupT] = useState(false);
  const [ageGroupU, setAgeGroupU] = useState(false);
  const [ageGroupV, setAgeGroupV] = useState(false);
  const [checkedFlags, setCheckedFlags] = useState<Set<number>>(new Set());
  const [cie10, setCie10] = useState('');
  const [medicacion, setMedicacion] = useState('');
  const [enfComun, setEnfComun] = useState(false);
  const [enfOcup, setEnfOcup] = useState(false);
  const [reposoEnf, setReposoEnf] = useState('');
  const [accTrabajo, setAccTrabajo] = useState(false);
  const [incPrimeros, setIncPrimeros] = useState(false);
  const [reposoAcc, setReposoAcc] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [showAutocomplete, setShowAutocomplete] = useState(false);
  const [openSections, setOpenSections] = useState({
    area: true,
    inmunizacion: true,
    motivo: true,
    diagnostico: true,
    patologia: true,
  });
  const nombresRef = useRef<HTMLInputElement | null>(null);

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeMonthKey = `${activeYear}-${activeMonth}`;
  const activeMonthName = getMonthName(activeMonth);
  const monthRecords = monthlyStore[activeMonthKey] || [];

  // Merge shared WorkersDirectory into local autocomplete options
  const mergedDirectory = useMemo(() => {
    const map: Record<string, MorbidityWorkerEntry> = { ...morbidityWorkers };
    sharedWorkers.forEach((w) => {
      const cleanName = sanitizeCellText(w.workerName).toUpperCase();
      if (!cleanName) return;
      const liveAgeStr =
        calculateAgeFromBirthDate(w.birthDate) || w.workerAge || '';
      const liveAgeNum = liveAgeStr ? Number(liveAgeStr) || '' : '';
      if (!map[cleanName]) {
        map[cleanName] = {
          nombres: cleanName,
          workerId: w.workerId || '',
          cargo: w.workerRole || '',
          edad: liveAgeNum,
          sexo: w.sexo || '',
          areaIdx: w.areaIdx ?? null,
          updatedAt: w.updatedAt || getTodayISO(),
        };
      } else {
        map[cleanName] = {
          ...map[cleanName],
          workerId: map[cleanName].workerId || w.workerId || '',
          cargo: map[cleanName].cargo || w.workerRole || '',
          edad:
            liveAgeNum !== '' && w.birthDate
              ? liveAgeNum
              : map[cleanName].edad !== ''
              ? map[cleanName].edad
              : liveAgeNum,
          sexo: map[cleanName].sexo || w.sexo || '',
          areaIdx: w.areaIdx ?? map[cleanName].areaIdx ?? null,
        };
      }
    });
    return map;
  }, [morbidityWorkers, sharedWorkers]);

  const sortedWorkersList = useMemo(
    () =>
      Object.values(mergedDirectory).sort((a, b) =>
        a.nombres.localeCompare(b.nombres, 'es')
      ),
    [mergedDirectory]
  );

  const matchedWorkers = useMemo(() => {
    const q = nombres.trim().toLowerCase();
    if (!q) return [];
    return sortedWorkersList
      .filter(
        (w) =>
          (w.nombres || '').toLowerCase().includes(q) ||
          (w.workerId || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [nombres, sortedWorkersList]);

  // Persist monthlyStore & period to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(
        PERIOD_STATE_KEY,
        JSON.stringify({ year: activeYear, month: activeMonth })
      );
      const keys = new Set(Object.keys(monthlyStore));
      MONTHS.forEach((m) => keys.add(`${activeYear}-${m.code}`));
      keys.forEach((mKey) => {
        const list = monthlyStore[mKey] || [];
        if (list.length > 0) {
          localStorage.setItem(
            `${MONTHLY_STORAGE_PREFIX}${mKey}`,
            JSON.stringify(list)
          );
        } else {
          localStorage.removeItem(`${MONTHLY_STORAGE_PREFIX}${mKey}`);
        }
      });
    } catch {
      // ignore storage quota errors
    }
  }, [monthlyStore, activeYear, activeMonth]);

  useEffect(() => {
    try {
      localStorage.setItem(WORKERS_DIR_KEY, JSON.stringify(morbidityWorkers));
    } catch {
      // ignore
    }
  }, [morbidityWorkers]);

  const applyAgeGroupFromValue = (rawEdad: string) => {
    const age = parseInt(rawEdad, 10);
    if (Number.isNaN(age) || age <= 0) return;
    setAgeGroupT(age >= 18 && age <= 40);
    setAgeGroupU(age >= 41 && age <= 65);
    setAgeGroupV(age > 65);
  };

  const handlePeriodChange = (
    newYear: string,
    newMonth: string,
    syncDate = true
  ) => {
    setActiveYear(newYear);
    setActiveMonth(newMonth);
    const nextKey = `${newYear}-${newMonth}`;
    if (syncDate && !editingId) {
      if (!fechaISO || !fechaISO.startsWith(`${nextKey}-`)) {
        setFechaISO(getDefaultDateForPeriod(newYear, newMonth));
      }
    }
  };

  const handleFechaChange = (val: string) => {
    setFechaISO(val);
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      const [y, m] = val.split('-');
      if (y !== activeYear || m !== activeMonth) {
        setActiveYear(y);
        setActiveMonth(m);
        onNotify(
          `Mes sincronizado automáticamente a ${getMonthName(m)} ${y}.`,
          'info'
        );
      }
    }
  };

  const toggleFlag = (idx: number) => {
    setCheckedFlags((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const clearFlagGroup = (groupName: string) => {
    const indicesToRemove = EXCEL_COLUMNS.filter(
      (c) => c.group === groupName
    ).map((c) => c.idx);
    setCheckedFlags((prev) => {
      const next = new Set(prev);
      indicesToRemove.forEach((i) => next.delete(i));
      return next;
    });
  };

  const buildCurrentRecord = (existingId: string | null = null): MorbidityRecord => {
    const indices = new Set(checkedFlags);
    if (sexo === 'M') indices.add(17);
    if (sexo === 'F') indices.add(18);
    if (ageGroupT) indices.add(19);
    if (ageGroupU) indices.add(20);
    if (ageGroupV) indices.add(21);
    if (enfComun) indices.add(35);
    if (enfOcup) indices.add(36);
    if (accTrabajo) indices.add(38);
    if (incPrimeros) indices.add(39);

    const edadNum = edad.trim() === '' ? '' : parseInt(edad, 10);
    const rEnf =
      reposoEnf.trim() === ''
        ? ''
        : Math.max(0, parseInt(reposoEnf, 10) || 0);
    const rAcc =
      reposoAcc.trim() === ''
        ? ''
        : Math.max(0, parseInt(reposoAcc, 10) || 0);
    const fechaFormatted = formatDateToDDMMYYYY(fechaISO);
    const mKey = inferMonthKeyFromRecord(
      { fechaISO, fecha: fechaFormatted },
      activeMonthKey
    );

    return {
      id:
        existingId ||
        `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      monthKey: mKey,
      fechaISO,
      fecha: fechaFormatted,
      hora: sanitizeCellText(hora),
      nombres: sanitizeCellText(nombres).toUpperCase(),
      cargo: sanitizeCellText(cargo),
      edad: Number.isNaN(edadNum as number) ? '' : edadNum,
      sexo,
      cie10: sanitizeCellText(cie10),
      reposoEnf: rEnf,
      reposoAcc: rAcc,
      medicacion: sanitizeCellText(medicacion),
      checkedIndices: Array.from(indices).sort((a, b) => a - b),
    };
  };

  const clearForm = (overrideKeepDate?: boolean) => {
    const shouldKeep = overrideKeepDate !== undefined ? overrideKeepDate : keepDate;
    setEditingId(null);
    setEditingMonthKey(null);
    if (!shouldKeep || !fechaISO.startsWith(`${activeMonthKey}-`)) {
      setFechaISO(getDefaultDateForPeriod(activeYear, activeMonth));
    }
    setHora(getNowHHMM());
    setNombres('');
    setCargo('');
    setEdad('');
    setSexo('');
    setAgeGroupT(false);
    setAgeGroupU(false);
    setAgeGroupV(false);
    setCheckedFlags(new Set());
    setCie10('');
    setMedicacion('');
    setEnfComun(false);
    setEnfOcup(false);
    setReposoEnf('');
    setAccTrabajo(false);
    setIncPrimeros(false);
    setReposoAcc('');
  };

  const handleSelectWorker = (found: MorbidityWorkerEntry) => {
    setNombres(found.nombres);
    if (found.cargo) {
      setCargo(found.cargo);
    }
    if (found.edad !== '' && found.edad !== undefined) {
      const edadStr = String(found.edad);
      setEdad(edadStr);
      applyAgeGroupFromValue(edadStr);
    }
    if (found.sexo === 'M' || found.sexo === 'F') {
      setSexo(found.sexo);
    }
    if (found.areaIdx !== null && found.areaIdx !== undefined) {
      const hasArea = Array.from(checkedFlags).some((i) => i >= 2 && i <= 13);
      if (!hasArea) {
        setCheckedFlags((prev) => new Set(prev).add(found.areaIdx!));
      }
    }
    setShowAutocomplete(false);
    onNotify(`Datos cargados: ${found.nombres}`, 'info');
  };

  const saveRecord = async (shouldCopyRow: boolean) => {
    if (!canEdit) {
      onNotify('Tu perfil es de Solo Consulta.', 'error');
      return;
    }
    const nombresClean = sanitizeCellText(nombres);
    if (!fechaISO) {
      onNotify('Selecciona una FECHA válida (Columna A).', 'error');
      return;
    }
    if (!hora) {
      onNotify('Selecciona una HORA DE ATENCIÓN (Columna B).', 'error');
      return;
    }
    if (!nombresClean) {
      onNotify('Ingresa NOMBRES Y APELLIDOS del trabajador (Columna O).', 'error');
      nombresRef.current?.focus();
      return;
    }

    const rec = buildCurrentRecord(editingId);
    const targetMonthKey = rec.monthKey || activeMonthKey;
    const [recYear, recMonth] = targetMonthKey.split('-');

    // Update local morbidity directory
    const areaIdx =
      rec.checkedIndices.find((idx) => idx >= 2 && idx <= 13) ?? null;
    setMorbidityWorkers((prev) => ({
      ...prev,
      [rec.nombres]: {
        nombres: rec.nombres,
        cargo: rec.cargo || prev[rec.nombres]?.cargo || '',
        edad: rec.edad !== '' ? rec.edad : prev[rec.nombres]?.edad ?? '',
        sexo: rec.sexo || prev[rec.nombres]?.sexo || '',
        areaIdx: areaIdx !== null ? areaIdx : prev[rec.nombres]?.areaIdx ?? null,
        updatedAt: rec.fechaISO || getTodayISO(),
      },
    }));

    // Optionally sync basic profile to shared directory if worker already exists there
    const existingShared = sharedWorkers.find(
      (w) => w.workerName.toUpperCase() === rec.nombres
    );
    if (existingShared && onSyncWorkerProfile) {
      void onSyncWorkerProfile({
        ...existingShared,
        workerRole: rec.cargo || existingShared.workerRole,
        workerAge: rec.edad !== '' ? String(rec.edad) : existingShared.workerAge,
        sexo: rec.sexo || existingShared.sexo,
        areaIdx: areaIdx ?? existingShared.areaIdx,
        updatedAt: new Date().toISOString(),
      });
    }

    setMonthlyStore((prev) => {
      const next = { ...prev };
      if (editingId && editingMonthKey && editingMonthKey !== targetMonthKey) {
        next[editingMonthKey] = (next[editingMonthKey] || []).filter(
          (r) => r.id !== editingId
        );
      }
      const destList = [...(next[targetMonthKey] || [])];
      if (editingId) {
        const idx = destList.findIndex((r) => r.id === editingId);
        if (idx >= 0) destList[idx] = rec;
        else destList.push(rec);
      } else {
        destList.push(rec);
      }
      next[targetMonthKey] = destList;
      return next;
    });

    setActiveYear(recYear);
    setActiveMonth(recMonth);

    onNotify(
      editingId
        ? `Registro actualizado en ${getMonthName(recMonth)} ${recYear}.`
        : `Registro guardado en ${getMonthName(recMonth)} ${recYear}.`,
      'success'
    );

    if (shouldCopyRow) {
      const tsvRow = buildRowCells(rec).join('\t');
      const ok = await copyToClipboard(tsvRow);
      if (ok) {
        onNotify(
          'Registro guardado y fila copiada al portapapeles para Excel.',
          'success'
        );
      }
    }

    clearForm();
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void saveRecord(false);
  };

  const handleEditRow = (rec: MorbidityRecord) => {
    setEditingId(rec.id);
    setEditingMonthKey(inferMonthKeyFromRecord(rec, activeMonthKey));
    setFechaISO(
      rec.fechaISO ||
        formatDateToISO(rec.fecha, getDefaultDateForPeriod(activeYear, activeMonth))
    );
    setHora(rec.hora || '');
    setNombres(rec.nombres || '');
    setCargo(rec.cargo || '');
    setEdad(rec.edad === '' ? '' : String(rec.edad));
    setSexo(rec.sexo || '');

    const flags = new Set(rec.checkedIndices || []);
    setCheckedFlags(flags);
    setAgeGroupT(flags.has(19));
    setAgeGroupU(flags.has(20));
    setAgeGroupV(flags.has(21));
    setCie10(rec.cie10 || '');
    setEnfComun(flags.has(35));
    setEnfOcup(flags.has(36));
    setReposoEnf(rec.reposoEnf === '' ? '' : String(rec.reposoEnf));
    setAccTrabajo(flags.has(38));
    setIncPrimeros(flags.has(39));
    setReposoAcc(rec.reposoAcc === '' ? '' : String(rec.reposoAcc));
    setMedicacion(rec.medicacion || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    nombresRef.current?.focus();
  };

  const handleDeleteRow = (rec: MorbidityRecord) => {
    onRequestConfirm(
      'Eliminar registro',
      `¿Deseas eliminar el registro de "${rec.nombres || 'este trabajador'}" (${rec.fecha})?`,
      () => {
        setMonthlyStore((prev) => ({
          ...prev,
          [activeMonthKey]: (prev[activeMonthKey] || []).filter(
            (r) => r.id !== rec.id
          ),
        }));
        if (editingId === rec.id) clearForm();
        onNotify('Registro eliminado.', 'info');
      },
      'Eliminar'
    );
  };

  // KPIs
  const kpis = useMemo(() => {
    let consultas = 0;
    let examenes = 0;
    let eventos = 0;
    let reposoTotal = 0;

    monthRecords.forEach((rec) => {
      const flags = new Set(rec.checkedIndices || []);
      if (flags.has(26) || flags.has(27) || flags.has(28)) consultas += 1;
      if (
        flags.has(29) ||
        flags.has(30) ||
        flags.has(31) ||
        flags.has(32) ||
        flags.has(33)
      ) {
        examenes += 1;
      }
      if (flags.has(35) || flags.has(36) || flags.has(38) || flags.has(39)) {
        eventos += 1;
      }
      reposoTotal += (Number(rec.reposoEnf) || 0) + (Number(rec.reposoAcc) || 0);
    });

    return {
      total: monthRecords.length,
      consultas,
      examenes,
      eventos,
      reposoTotal,
    };
  }, [monthRecords]);

  const yearTotal = useMemo(
    () =>
      MONTHS.reduce(
        (acc, m) => acc + (monthlyStore[`${activeYear}-${m.code}`] || []).length,
        0
      ),
    [monthlyStore, activeYear]
  );

  // Live TSV preview
  const tsvPreviewText = useMemo(() => {
    if (monthRecords.length > 0) return recordsToTSV(monthRecords);
    const draft = buildCurrentRecord();
    return buildRowCells(draft).join('\t');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    monthRecords,
    fechaISO,
    hora,
    nombres,
    cargo,
    edad,
    sexo,
    ageGroupT,
    ageGroupU,
    ageGroupV,
    checkedFlags,
    cie10,
    medicacion,
    enfComun,
    enfOcup,
    reposoEnf,
    accTrabajo,
    incPrimeros,
    reposoAcc,
  ]);

  // Search filter
  const filteredRows = useMemo(() => {
    const q = sanitizeCellText(searchQuery).toLowerCase();
    const indexed = monthRecords.map((rec, index) => ({ rec, index }));
    if (!q) return indexed;
    return indexed.filter(({ rec }) => {
      const areas = getActiveLabelsInRange(rec, 2, 13).join(' ');
      const motivos = getActiveLabelsInRange(rec, 26, 33).join(' ');
      const patologias = getActiveLabelsInRange(rec, 42, 58).join(' ');
      const hay =
        `${rec.fecha} ${rec.hora} ${rec.nombres} ${rec.cargo} ${rec.cie10} ${areas} ${motivos} ${patologias}`.toLowerCase();
      return hay.includes(q);
    });
  }, [monthRecords, searchQuery]);

  // Copy & Export handlers
  const handleCopyMonthTSV = async () => {
    if (monthRecords.length === 0) {
      onNotify(
        `No hay registros guardados en ${activeMonthName} ${activeYear} para copiar.`,
        'error'
      );
      return;
    }
    const ok = await copyToClipboard(recordsToTSV(monthRecords));
    onNotify(
      ok
        ? `Copiadas ${monthRecords.length} fila(s) de ${activeMonthName} ${activeYear} (59 columnas A–BG) para Excel.`
        : 'No se pudo copiar al portapapeles.',
      ok ? 'success' : 'error'
    );
  };

  const handleCopyDraftTSV = async () => {
    const draft = buildCurrentRecord();
    const ok = await copyToClipboard(buildRowCells(draft).join('\t'));
    onNotify(
      ok
        ? 'Fila actual del formulario copiada (59 columnas TSV).'
        : 'No se pudo copiar al portapapeles.',
      ok ? 'success' : 'error'
    );
  };

  const handleCopyAllMonthsTSV = async () => {
    const sortedKeys = Object.keys(monthlyStore)
      .filter((k) => Array.isArray(monthlyStore[k]) && monthlyStore[k].length > 0)
      .sort();
    const combined = sortedKeys.flatMap((k) => monthlyStore[k]);
    if (combined.length === 0) {
      onNotify('No hay registros guardados en ningún mes.', 'error');
      return;
    }
    const ok = await copyToClipboard(recordsToTSV(combined));
    onNotify(
      ok
        ? `Copiados ${combined.length} registro(s) de ${sortedKeys.length} mes(es) en formato TSV.`
        : 'No se pudo copiar al portapapeles.',
      ok ? 'success' : 'error'
    );
  };

  const handleExportXLSX = async () => {
    const sortedMonthKeys = Object.keys(monthlyStore)
      .filter((k) => Array.isArray(monthlyStore[k]) && monthlyStore[k].length > 0)
      .sort();

    if (monthRecords.length === 0 && sortedMonthKeys.length === 0) {
      onNotify('No hay registros para exportar a .xlsx.', 'error');
      return;
    }

    const XLSX = await import('xlsx');
    const headers = EXCEL_COLUMNS.map((c) => `${c.col} - ${c.label}`);
    const wb = XLSX.utils.book_new();
    const keysToExport =
      sortedMonthKeys.length > 0 ? sortedMonthKeys : [activeMonthKey];

    keysToExport.forEach((mKey) => {
      const list = monthlyStore[mKey] || [];
      const rows = list.map((rec) => buildRowCells(rec));
      const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
      XLSX.utils.book_append_sheet(wb, ws, mKey.slice(0, 31));
    });

    const filename = `PECS-SSA-MD-19_Morbilidad_${activeMonthKey}_${getTodayISO()}.xlsx`;
    XLSX.writeFile(wb, filename);
    onNotify(
      `Exportado ${filename} (${keysToExport.length} hoja(s)).`,
      'success'
    );
  };

  const handleExportCSV = () => {
    if (monthRecords.length === 0) {
      onNotify(
        `No hay registros en ${activeMonthName} ${activeYear} para exportar a .csv.`,
        'error'
      );
      return;
    }
    const escapeCsvCell = (cell: string | number) => {
      const clean = sanitizeCellText(cell);
      if (clean.includes('"') || clean.includes(',') || clean.includes(';')) {
        return `"${clean.replace(/"/g, '""')}"`;
      }
      return clean;
    };
    const headerLine = EXCEL_COLUMNS.map((c) =>
      escapeCsvCell(`${c.col} - ${c.label}`)
    ).join(',');
    const dataLines = monthRecords.map((rec) =>
      buildRowCells(rec).map(escapeCsvCell).join(',')
    );
    const csvContent = '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PECS-SSA-MD-19_Morbilidad_${activeMonthKey}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(
      `Archivo .csv de ${activeMonthName} ${activeYear} descargado.`,
      'success'
    );
  };

  const handlePdfReport = async () => {
    if (monthRecords.length === 0 && yearTotal === 0) {
      onNotify(
        'No hay registros guardados para generar el informe estadístico PDF.',
        'error'
      );
      return;
    }

    if (yearTotal > monthRecords.length && monthRecords.length > 0) {
      onRequestConfirm(
        'Generar Informe Estadístico PDF',
        `Confirma para generar el informe del mes activo (${activeMonthName} ${activeYear}: ${monthRecords.length} registros).`,
        async () => {
          const { generateMorbidityStatisticalPdf } = await import(
            '../utils/pdfGenerators'
          );
          await generateMorbidityStatisticalPdf(
            monthRecords,
            `${activeMonthName} ${activeYear} (${activeMonthKey})`,
            activeMonthKey
          );
          onNotify('Informe estadístico mensual PDF descargado.', 'success');
        },
        'Generar PDF del Mes'
      );
    } else if (monthRecords.length > 0) {
      const { generateMorbidityStatisticalPdf } = await import(
        '../utils/pdfGenerators'
      );
      await generateMorbidityStatisticalPdf(
        monthRecords,
        `${activeMonthName} ${activeYear} (${activeMonthKey})`,
        activeMonthKey
      );
      onNotify('Informe estadístico mensual PDF descargado.', 'success');
    } else {
      const yearRecords = MONTHS.flatMap(
        (m) => monthlyStore[`${activeYear}-${m.code}`] || []
      );
      const { generateMorbidityStatisticalPdf } = await import(
        '../utils/pdfGenerators'
      );
      await generateMorbidityStatisticalPdf(
        yearRecords,
        `Consolidado Anual ${activeYear}`,
        `Anual_${activeYear}`,
        monthlyStore,
        activeYear,
        true
      );
      onNotify('Informe estadístico anual PDF descargado.', 'success');
    }
  };

  const handleAnnualPdfReport = async () => {
    if (yearTotal === 0) {
      onNotify(`No hay registros en el año ${activeYear}.`, 'error');
      return;
    }
    const yearRecords = MONTHS.flatMap(
      (m) => monthlyStore[`${activeYear}-${m.code}`] || []
    );
    const { generateMorbidityStatisticalPdf } = await import(
      '../utils/pdfGenerators'
    );
    await generateMorbidityStatisticalPdf(
      yearRecords,
      `Consolidado Anual ${activeYear}`,
      `Anual_${activeYear}`,
      monthlyStore,
      activeYear,
      true
    );
    onNotify(`Informe estadístico anual ${activeYear} PDF descargado.`, 'success');
  };

  const handleBackupJSON = () => {
    const payload = {
      system: 'PECS-SSA-MD-19',
      company: 'PECKSAMBIENTE S.A.',
      activePeriod: activeMonthKey,
      exportedAt: new Date().toISOString(),
      months: monthlyStore,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `respaldo_morbilidad_mensual_${activeYear}_${getTodayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Respaldo .json de todos los meses descargado.', 'success');
  };

  const handleRestoreJSON = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || ''));
        const nextStore: Record<string, MorbidityRecord[]> = {};
        let totalCount = 0;

        if (parsed?.months && typeof parsed.months === 'object') {
          Object.entries(parsed.months).forEach(([mKey, list]) => {
            if (Array.isArray(list) && list.length > 0) {
              nextStore[mKey] = list.map((rec) => ({
                ...rec,
                monthKey: rec.monthKey || mKey,
              }));
              totalCount += list.length;
            }
          });
        } else {
          const flatList = Array.isArray(parsed) ? parsed : parsed?.records;
          if (!Array.isArray(flatList)) {
            onNotify('El archivo .json no tiene un formato válido.', 'error');
            return;
          }
          flatList.forEach((rec) => {
            const mKey = inferMonthKeyFromRecord(rec, activeMonthKey);
            if (!Array.isArray(nextStore[mKey])) nextStore[mKey] = [];
            nextStore[mKey].push({ ...rec, monthKey: mKey });
            totalCount += 1;
          });
        }

        onRequestConfirm(
          'Restaurar respaldo .json por mes',
          `Se restaurarán ${totalCount} registro(s) organizados por mes. ¿Deseas continuar?`,
          () => {
            Object.keys(localStorage).forEach((k) => {
              if (k.startsWith(MONTHLY_STORAGE_PREFIX)) {
                localStorage.removeItem(k);
              }
            });
            setMonthlyStore(nextStore);
            if (
              parsed?.activePeriod &&
              /^\d{4}-\d{2}$/.test(parsed.activePeriod)
            ) {
              const [y, m] = parsed.activePeriod.split('-');
              setActiveYear(y);
              setActiveMonth(m);
            }
            onNotify(`Restaurados ${totalCount} registro(s) por mes.`, 'success');
          }
        );
      } catch {
        onNotify('Error al leer el archivo .json.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleClearMonth = () => {
    if (monthRecords.length === 0) {
      onNotify(
        `Ya no hay registros guardados en ${activeMonthName} ${activeYear}.`,
        'info'
      );
      return;
    }
    onRequestConfirm(
      `Limpiar registros de ${activeMonthName} ${activeYear}`,
      `Se eliminarán permanentemente los ${monthRecords.length} registro(s) guardados en ${activeMonthName} ${activeYear}. ¿Estás seguro?`,
      () => {
        setMonthlyStore((prev) => ({ ...prev, [activeMonthKey]: [] }));
        clearForm();
        onNotify(
          `Registros de ${activeMonthName} ${activeYear} eliminados.`,
          'info'
        );
      },
      'Limpiar Mes'
    );
  };

  const areaOptions = useMemo(
    () => EXCEL_COLUMNS.filter((c) => c.group === 'area'),
    []
  );
  const inmunizacionOptions = useMemo(
    () => EXCEL_COLUMNS.filter((c) => c.group === 'inmunizacion'),
    []
  );
  const motivoOptions = useMemo(
    () => EXCEL_COLUMNS.filter((c) => c.group === 'motivo'),
    []
  );
  const patologiaOptions = useMemo(
    () => EXCEL_COLUMNS.filter((c) => c.group === 'patologia'),
    []
  );

  const getSelectedGroupIndices = (
    groupName: 'area' | 'inmunizacion' | 'motivo' | 'patologia'
  ) =>
    EXCEL_COLUMNS.filter(
      (c) => c.group === groupName && checkedFlags.has(c.idx)
    );

  const setSingleGroupSelection = (
    groupName: 'area' | 'inmunizacion' | 'motivo' | 'patologia',
    rawIdx: string
  ) => {
    const indicesToRemove = EXCEL_COLUMNS.filter(
      (c) => c.group === groupName
    ).map((c) => c.idx);
    setCheckedFlags((prev) => {
      const next = new Set(prev);
      indicesToRemove.forEach((i) => next.delete(i));
      if (rawIdx !== '') {
        next.add(Number(rawIdx));
      }
      return next;
    });
  };

  const addGroupFlag = (rawIdx: string) => {
    if (rawIdx === '') return;
    const idx = Number(rawIdx);
    setCheckedFlags((prev) => new Set(prev).add(idx));
  };

  return (
    <div className="space-y-6">
      {/* Period Selector & Monthly Strip */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                Matriz Registro de Morbilidad e Inmunizaciones
              </h2>
              <span className="text-xs font-mono font-bold text-blue-700 dark:text-blue-400">
                PECS-SSA-MD-19
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Periodo Activo: <strong className="text-slate-700 dark:text-slate-200">{activeMonthName} {activeYear}</strong> ({activeMonthKey}) · Total {activeYear}: <span className="font-mono tabular-nums font-bold">{yearTotal}</span> registros
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/90 px-2.5 py-1.5">
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Año
              </label>
              <select
                value={activeYear}
                onChange={(e) =>
                  handlePeriodChange(e.target.value, activeMonth, true)
                }
                className="bg-transparent text-xs sm:text-sm font-bold text-slate-900 dark:text-white focus:outline-none cursor-pointer tabular-nums"
              >
                <option value="2025">2025</option>
                <option value="2026">2026</option>
                <option value="2027">2027</option>
                <option value="2028">2028</option>
              </select>
              <span className="h-4 w-px bg-slate-300 dark:bg-slate-700 mx-0.5" />
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Mes
              </label>
              <select
                value={activeMonth}
                onChange={(e) =>
                  handlePeriodChange(activeYear, e.target.value, true)
                }
                className="bg-transparent text-xs sm:text-sm font-bold text-blue-600 dark:text-blue-400 focus:outline-none cursor-pointer"
              >
                {MONTHS.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.name} ({(monthlyStore[`${activeYear}-${m.code}`] || []).length})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleCopyMonthTSV}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-4 h-4 shrink-0" />
              <span>Copiar {activeMonthName} (Excel)</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto custom-scroll pb-1">
          {MONTHS.map((m) => {
            const mKey = `${activeYear}-${m.code}`;
            const count = (monthlyStore[mKey] || []).length;
            const isActive = m.code === activeMonth;
            return (
              <button
                key={m.code}
                type="button"
                onClick={() => handlePeriodChange(activeYear, m.code, true)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer border tabular-nums ${
                  isActive
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                }`}
              >
                {m.name} ({count})
              </button>
            );
          })}
        </div>
      </section>

      {/* Excel Paste Instruction Banner */}
      <div className="rounded-2xl border border-amber-300/80 dark:border-amber-700/70 bg-amber-50/90 dark:bg-amber-950/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs sm:text-sm text-amber-950 dark:text-amber-100 leading-relaxed">
          <span className="font-bold">Instrucción de Pegado en Excel:</span> Al
          copiar una fila o todo el lote en formato TSV (
          <code className="px-1.5 py-0.5 rounded bg-amber-200/70 dark:bg-amber-900/80 font-mono text-xs">
            \t
          </code>
          ), haz clic en la primera celda libre de la columna{' '}
          <span className="font-bold underline">A</span> (ej.{' '}
          <code className="font-mono font-semibold">A6</code> en adelante, antes
          de la fila de totales) y presiona{' '}
          <kbd className="px-1.5 py-0.5 rounded border border-amber-400/70 bg-white dark:bg-slate-900 font-mono text-xs">
            Ctrl + V
          </kbd>
          .
        </div>
        <div className="text-xs font-mono font-semibold text-amber-800 dark:text-amber-300 shrink-0 whitespace-nowrap">
          59 Columnas · A → BG
        </div>
      </div>

      {/* Top KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Registros del Mes
          </p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {kpis.total}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {activeMonthName} {activeYear} · A–BG
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
            Consultas / Subsec. / Urg.
          </p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {kpis.consultas}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            AA Consulta · AB Subsec. · AC Urg.
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
            Exámenes / Otros
          </p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {kpis.examenes}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            AD–AG Exámenes · AH Otros
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
            Enfermedades / Accidentes
          </p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {kpis.eventos}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            AJ–AK Enf. · AM–AN Acc./Inc.
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
            Días de Reposo (AL + AO)
          </p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {kpis.reposoTotal}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Jornadas perdidas acumuladas
          </p>
        </div>
      </section>

      {/* Fast Entry Form */}
      {canEdit && (
        <form onSubmit={handleFormSubmit} className="space-y-6" noValidate>
          {editingId && (
            <div className="rounded-2xl border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/50 px-4 py-3 flex items-center justify-between gap-3">
              <div className="text-sm font-semibold text-blue-900 dark:text-blue-200">
                Editando registro existente — al guardar se actualizará la fila
                en la tabla.
              </div>
              <button
                type="button"
                onClick={() => {
                  clearForm();
                  onNotify('Edición cancelada.', 'info');
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 cursor-pointer"
              >
                Cancelar edición
              </button>
            </div>
          )}

          {/* Card 1: Datos Generales & Trabajador */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  1. Datos Generales y del Trabajador
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Columnas A–B (Fecha/Hora) y O–V (Trabajador, Sexo y Grupo de Edad)
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={keepDate}
                  onChange={(e) => setKeepDate(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                />
                Conservar FECHA al limpiar formulario
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  A · FECHA *
                </label>
                <input
                  type="date"
                  required
                  value={fechaISO}
                  onChange={(e) => handleFechaChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  B · HORA DE ATENCIÓN *
                </label>
                <div className="flex gap-2">
                  <input
                    type="time"
                    required
                    value={hora}
                    onChange={(e) => setHora(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setHora(getNowHHMM())}
                    className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition cursor-pointer shrink-0"
                  >
                    Ahora
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2 relative">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    O · NOMBRES Y APELLIDOS *
                  </label>
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                    Autocompletado ({sortedWorkersList.length} trabajadores)
                  </span>
                </div>
                <input
                  ref={nombresRef}
                  type="text"
                  autoComplete="off"
                  required
                  value={nombres}
                  onChange={(e) => {
                    setNombres(e.target.value);
                    setShowAutocomplete(true);
                  }}
                  onFocus={() => setShowAutocomplete(true)}
                  onBlur={() => setTimeout(() => setShowAutocomplete(false), 180)}
                  placeholder="Escribe apellidos, nombres o cédula para buscar o registrar..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5 text-sm uppercase text-slate-900 dark:text-white placeholder:normal-case"
                />
                {showAutocomplete && matchedWorkers.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-xl max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {matchedWorkers.map((w) => {
                      const areaLabel = getWorkAreaLabel({ areaIdx: w.areaIdx });
                      const details = [
                        w.workerId ? `CI: ${w.workerId}` : '',
                        w.edad !== '' ? `${w.edad} años` : '',
                        w.cargo || '',
                        areaLabel,
                        w.sexo ? `Sexo: ${w.sexo}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      return (
                        <button
                          key={w.nombres}
                          type="button"
                          onMouseDown={() => handleSelectWorker(w)}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50 dark:hover:bg-slate-800 transition flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                              {w.nombres}
                            </p>
                            {details && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                                {details}
                              </p>
                            )}
                          </div>
                          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                            Seleccionar
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  P · CARGO
                </label>
                <input
                  type="text"
                  value={cargo}
                  onChange={(e) => setCargo(e.target.value)}
                  placeholder="Ej. Operador de Planta, Guardia, Técnico..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Q · EDAD (AÑOS)
                </label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  step={1}
                  value={edad}
                  onChange={(e) => {
                    setEdad(e.target.value);
                    applyAgeGroupFromValue(e.target.value);
                  }}
                  placeholder="Ej. 32"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white tabular-nums"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  R–S · SEXO
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSexo((prev) => (prev === 'M' ? '' : 'M'))}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      sexo === 'M'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                    }`}
                  >
                    R · M (Masc.)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSexo((prev) => (prev === 'F' ? '' : 'F'))}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      sexo === 'F'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                    }`}
                  >
                    S · F (Fem.)
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-1">
              <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  T–V · GRUPO DE EDAD (Auto-calculado por Edad · Editable)
                </span>
                <button
                  type="button"
                  onClick={() => applyAgeGroupFromValue(edad)}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Re-sincronizar con Edad
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ageGroupT}
                    onChange={(e) => setAgeGroupT(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                  />
                  <span className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200">
                    <strong className="font-mono text-blue-600 dark:text-blue-400">
                      T
                    </strong>{' '}
                    · 18 - 40 AÑOS
                  </span>
                </label>

                <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ageGroupU}
                    onChange={(e) => setAgeGroupU(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                  />
                  <span className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200">
                    <strong className="font-mono text-blue-600 dark:text-blue-400">
                      U
                    </strong>{' '}
                    · 41 - 65 AÑOS
                  </span>
                </label>

                <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ageGroupV}
                    onChange={(e) => setAgeGroupV(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                  />
                  <span className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200">
                    <strong className="font-mono text-blue-600 dark:text-blue-400">
                      V
                    </strong>{' '}
                    · &gt; 65 AÑOS
                  </span>
                </label>
              </div>
            </div>
          </div>

          {/* Card 2: Área de Trabajo (C-N) */}
          {(() => {
            const selectedAreas = getSelectedGroupIndices('area');
            const selectedAreaValue =
              selectedAreas.length > 0 ? String(selectedAreas[0].idx) : '';
            return (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleSection('area')}
                  className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      2. Área de Trabajo
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Columnas C a N ·{' '}
                      {selectedAreas.length > 0
                        ? selectedAreas.map((a) => `${a.col} · ${a.label}`).join(', ')
                        : 'Selecciona el área en el menú desplegable'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedAreas.length > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-semibold">
                        {selectedAreas[0].label}
                      </span>
                    )}
                    {openSections.area ? (
                      <ChevronUp className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                </button>

                {openSections.area && (
                  <div className="px-5 sm:px-6 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                      <div className="flex-1">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          C–N · Seleccionar Área de Trabajo
                        </label>
                        <select
                          value={selectedAreaValue}
                          onChange={(e) =>
                            setSingleGroupSelection('area', e.target.value)
                          }
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
                        >
                          <option value="">— Seleccionar área de trabajo —</option>
                          {areaOptions.map((item) => (
                            <option key={item.idx} value={item.idx}>
                              {item.col} · {item.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      {selectedAreas.length > 0 && (
                        <button
                          type="button"
                          onClick={() => clearFlagGroup('area')}
                          className="px-3 py-2.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          Limpiar área
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Card 3 & 4: Inmunización (W-Z) & Motivo de Atención (AA-AH) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {(() => {
              const selectedInm = getSelectedGroupIndices('inmunizacion');
              return (
                <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection('inmunizacion')}
                    className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition cursor-pointer"
                  >
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        3. Inmunización
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Columnas W a Z ·{' '}
                        {selectedInm.length > 0
                          ? selectedInm.map((i) => i.label).join(', ')
                          : 'Opcional'}
                      </p>
                    </div>
                    {openSections.inmunizacion ? (
                      <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                  </button>

                  {openSections.inmunizacion && (
                    <div className="px-5 sm:px-6 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          W–Z · Seleccionar Vacuna / Inmunización
                        </label>
                        <select
                          value={selectedInm.length === 1 ? String(selectedInm[0].idx) : ''}
                          onChange={(e) => {
                            if (selectedInm.length <= 1) {
                              setSingleGroupSelection('inmunizacion', e.target.value);
                            } else {
                              addGroupFlag(e.target.value);
                            }
                          }}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
                        >
                          <option value="">
                            {selectedInm.length > 1
                              ? '+ Agregar otra vacuna...'
                              : '— Ninguna / No aplica —'}
                          </option>
                          {inmunizacionOptions.map((item) => (
                            <option key={item.idx} value={item.idx}>
                              {item.col} · {item.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {selectedInm.length > 0 && (
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex flex-wrap gap-1.5">
                            {selectedInm.map((item) => (
                              <span
                                key={item.idx}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-xs font-semibold text-blue-800 dark:text-blue-200"
                              >
                                <span>
                                  {item.col} · {item.label}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => toggleFlag(item.idx)}
                                  className="hover:text-rose-600 cursor-pointer"
                                  aria-label={`Quitar ${item.label}`}
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                          {selectedInm.length === 1 && (
                            <select
                              value=""
                              onChange={(e) => addGroupFlag(e.target.value)}
                              className="text-xs font-semibold text-blue-600 dark:text-blue-400 bg-transparent cursor-pointer focus:outline-none"
                              aria-label="Agregar otra vacuna"
                            >
                              <option value="">+ Agregar otra vacuna</option>
                              {inmunizacionOptions
                                .filter((o) => !checkedFlags.has(o.idx))
                                .map((item) => (
                                  <option key={item.idx} value={item.idx}>
                                    {item.col} · {item.label}
                                  </option>
                                ))}
                            </select>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {(() => {
              const selectedMotivos = getSelectedGroupIndices('motivo');
              const selectedMotivoVal =
                selectedMotivos.length > 0 ? String(selectedMotivos[0].idx) : '';
              return (
                <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection('motivo')}
                    className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition cursor-pointer"
                  >
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        4. Motivo de Atención
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Columnas AA a AH ·{' '}
                        {selectedMotivos.length > 0
                          ? selectedMotivos.map((m) => `${m.col} · ${m.label}`).join(', ')
                          : 'Selecciona el motivo'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {selectedMotivos.length > 0 && (
                        <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-semibold">
                          {selectedMotivos[0].label}
                        </span>
                      )}
                      {openSections.motivo ? (
                        <ChevronUp className="w-4 h-4 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500" />
                      )}
                    </div>
                  </button>

                  {openSections.motivo && (
                    <div className="px-5 sm:px-6 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                        <div className="flex-1">
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                            AA–AH · Seleccionar Motivo de Atención
                          </label>
                          <select
                            value={selectedMotivoVal}
                            onChange={(e) =>
                              setSingleGroupSelection('motivo', e.target.value)
                            }
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
                          >
                            <option value="">— Seleccionar motivo de atención —</option>
                            {motivoOptions.map((item) => (
                              <option key={item.idx} value={item.idx}>
                                {item.col} · {item.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        {selectedMotivos.length > 0 && (
                          <button
                            type="button"
                            onClick={() => clearFlagGroup('motivo')}
                            className="px-3 py-2.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer shrink-0"
                          >
                            Limpiar
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Card 5: CIE 10, Enfermedad, Accidente y Medicación */}
          {(() => {
            const diseaseValue = enfComun ? 'AJ' : enfOcup ? 'AK' : '';
            const accidentValue = accTrabajo ? 'AM' : incPrimeros ? 'AN' : '';
            return (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleSection('diagnostico')}
                  className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      5. Diagnóstico CIE-10, Enfermedad, Accidente y Medicación
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Columnas AI (CIE-10), AJ–AL (Enfermedad), AM–AO (Accidente/Incidente) y AP (Medicación)
                    </p>
                  </div>
                  {openSections.diagnostico ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                </button>

                {openSections.diagnostico && (
                  <div className="px-5 sm:px-6 pb-5 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-5">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          AI · IMPRESIÓN DIAGNÓSTICA CIE 10
                        </label>
                        <input
                          type="text"
                          value={cie10}
                          onChange={(e) => setCie10(e.target.value)}
                          placeholder="Ej. J00 - Rinofaringitis aguda / M54.5 - Lumbago no especificado"
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          AP · MEDICACIÓN RECETADA - ENTREGADA
                        </label>
                        <input
                          type="text"
                          value={medicacion}
                          onChange={(e) => setMedicacion(e.target.value)}
                          placeholder="Ej. Paracetamol 500 mg VO c/8h x 3 días, Loratadina 10 mg..."
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 p-4 space-y-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                            AJ–AK · TIPO DE ENFERMEDAD
                          </label>
                          <select
                            value={diseaseValue}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEnfComun(val === 'AJ');
                              setEnfOcup(val === 'AK');
                            }}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
                          >
                            <option value="">— No aplica / Sin enfermedad —</option>
                            <option value="AJ">AJ · ENFER. COMÚN (casa)</option>
                            <option value="AK">AK · ENFER. OCUPACIONAL</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            AL · DÍAS DE REPOSO - JORNADAS PERDIDAS (Enfermedad)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={reposoEnf}
                            onChange={(e) => setReposoEnf(e.target.value)}
                            placeholder="Vacío o número de días (ej. 2)"
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white tabular-nums"
                          />
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 p-4 space-y-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                            AM–AN · ACCIDENTE / INCIDENTE
                          </label>
                          <select
                            value={accidentValue}
                            onChange={(e) => {
                              const val = e.target.value;
                              setAccTrabajo(val === 'AM');
                              setIncPrimeros(val === 'AN');
                            }}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
                          >
                            <option value="">— No aplica / Sin evento —</option>
                            <option value="AM">AM · ACCIDENTE DE TRABAJO</option>
                            <option value="AN">AN · INCIDENTE - PRIMEROS AUXILIOS</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            AO · DÍAS DE REPOSO - JORNADAS PERDIDAS (Accidente)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={reposoAcc}
                            onChange={(e) => setReposoAcc(e.target.value)}
                            placeholder="Vacío o número de días (ej. 0)"
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Card 6: Patologías (AQ-BG) */}
          {(() => {
            const selectedPat = getSelectedGroupIndices('patologia');
            return (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleSection('patologia')}
                  className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      6. Patologías
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Columnas AQ a BG ·{' '}
                      {selectedPat.length > 0
                        ? selectedPat.map((p) => `${p.col} · ${p.label}`).join(', ')
                        : 'Selecciona la patología correspondiente'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedPat.length > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                        {selectedPat.length === 1
                          ? selectedPat[0].label
                          : `${selectedPat.length} seleccionadas`}
                      </span>
                    )}
                    {openSections.patologia ? (
                      <ChevronUp className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                </button>

                {openSections.patologia && (
                  <div className="px-5 sm:px-6 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                      <div className="flex-1">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          AQ–BG · Seleccionar Patología
                        </label>
                        <select
                          value={selectedPat.length === 1 ? String(selectedPat[0].idx) : ''}
                          onChange={(e) => {
                            if (selectedPat.length <= 1) {
                              setSingleGroupSelection('patologia', e.target.value);
                            } else {
                              addGroupFlag(e.target.value);
                            }
                          }}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white cursor-pointer"
                        >
                          <option value="">
                            {selectedPat.length > 1
                              ? '+ Agregar otra patología...'
                              : '— Ninguna / Seleccionar patología —'}
                          </option>
                          {patologiaOptions.map((item) => (
                            <option key={item.idx} value={item.idx}>
                              {item.col} · {item.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {selectedPat.length === 1 && (
                        <select
                          value=""
                          onChange={(e) => addGroupFlag(e.target.value)}
                          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-2.5 text-xs font-semibold text-blue-600 dark:text-blue-400 cursor-pointer shrink-0"
                          aria-label="Agregar otra patología"
                        >
                          <option value="">+ Agregar otra patología</option>
                          {patologiaOptions
                            .filter((o) => !checkedFlags.has(o.idx))
                            .map((item) => (
                              <option key={item.idx} value={item.idx}>
                                {item.col} · {item.label}
                              </option>
                            ))}
                        </select>
                      )}

                      {selectedPat.length > 0 && (
                        <button
                          type="button"
                          onClick={() => clearFlagGroup('patologia')}
                          className="px-3 py-2.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          Limpiar
                        </button>
                      )}
                    </div>

                    {selectedPat.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {selectedPat.map((item) => (
                          <span
                            key={item.idx}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
                          >
                            <span>
                              {item.col} · {item.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleFlag(item.idx)}
                              className="hover:text-rose-600 cursor-pointer"
                              aria-label={`Quitar ${item.label}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Form Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                clearForm();
                onNotify('Formulario limpiado.', 'info');
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Limpiar formulario</span>
            </button>

            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => void saveRecord(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-emerald-600 text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                <span>Guardar y Copiar Fila (Excel)</span>
              </button>

              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{editingId ? 'Actualizar Registro' : 'Agregar Registro'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Live TSV Preview, Exports & Monthly Records Table */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Vista Previa TSV — {activeMonthName} {activeYear} (Listo para Pegar en Excel)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {monthRecords.length > 0
                ? `Mostrando ${monthRecords.length} fila(s) de ${activeMonthName} ${activeYear} · 59 columnas (A–BG) separadas por tabulador`
                : `Sin registros guardados en ${activeMonthName} ${activeYear} · Vista previa en vivo de la fila actual (59 columnas A–BG)`}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => void handlePdfReport()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white transition cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Informe Estadístico PDF</span>
            </button>
            <button
              type="button"
              onClick={() => void handleAnnualPdfReport()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
            >
              PDF Anual {activeYear}
            </button>
            <button
              type="button"
              onClick={() => void handleExportXLSX()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Exportar .xlsx (Meses)</span>
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition cursor-pointer"
            >
              Exportar .csv (Mes)
            </button>
            <button
              type="button"
              onClick={handleBackupJSON}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition cursor-pointer"
            >
              Respaldar .json
            </button>
            <label className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Restaurar .json</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleRestoreJSON}
                className="hidden"
              />
            </label>
            {canEdit && (
              <button
                type="button"
                onClick={handleClearMonth}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpiar Mes</span>
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyDraftTSV()}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
            >
              Copiar Fila Actual del Formulario (TSV)
            </button>
            <button
              type="button"
              onClick={() => void handleCopyMonthTSV()}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer"
            >
              Copiar Mes Activo para Excel (TSV)
            </button>
            <button
              type="button"
              onClick={() => void handleCopyAllMonthsTSV()}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-emerald-600 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition cursor-pointer"
            >
              Copiar Todos los Meses (TSV)
            </button>
          </div>

          <textarea
            rows={3}
            readOnly
            value={tsvPreviewText}
            aria-label="Vista previa TSV para pegar en Excel"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/80 p-3 font-mono text-xs text-slate-800 dark:text-slate-200 focus:outline-none custom-scroll"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por nombre, cargo, CIE-10, fecha o área..."
            className="flex-1 max-w-md rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-white"
          />
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            Mostrando {filteredRows.length} de {monthRecords.length} registro(s) en{' '}
            {activeMonthName} {activeYear}
          </div>
        </div>

        <div className="custom-scroll overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-left text-xs sm:text-sm">
            <thead className="bg-slate-100/90 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 font-semibold">
              <tr>
                <th className="py-3 px-3 whitespace-nowrap">#</th>
                <th className="py-3 px-3 whitespace-nowrap">A · Fecha</th>
                <th className="py-3 px-3 whitespace-nowrap">B · Hora</th>
                <th className="py-3 px-3 whitespace-nowrap">O · Nombres y Apellidos</th>
                <th className="py-3 px-3 whitespace-nowrap">P · Cargo</th>
                <th className="py-3 px-3 whitespace-nowrap">Q/T–V · Edad</th>
                <th className="py-3 px-3 whitespace-nowrap">R/S · Sexo</th>
                <th className="py-3 px-3 whitespace-nowrap">C–N · Área</th>
                <th className="py-3 px-3 whitespace-nowrap">AA–AH · Motivo</th>
                <th className="py-3 px-3 whitespace-nowrap">AI · CIE-10</th>
                <th className="py-3 px-3 whitespace-nowrap">AL+AO · Reposo</th>
                <th className="py-3 px-3 whitespace-nowrap text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 bg-white dark:bg-slate-900">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={12}
                    className="py-8 px-4 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400"
                  >
                    {monthRecords.length === 0
                      ? `Aún no hay registros guardados en ${activeMonthName} ${activeYear}. Completa el formulario superior y haz clic en "Agregar Registro".`
                      : 'No se encontraron registros que coincidan con la búsqueda en este mes.'}
                  </td>
                </tr>
              ) : (
                filteredRows.map(({ rec, index }) => {
                  const areas = getActiveLabelsInRange(rec, 2, 13);
                  const motivos = getActiveLabelsInRange(rec, 26, 33);
                  const ageGroupLabels = getActiveLabelsInRange(rec, 19, 21);
                  const reposoSum =
                    (Number(rec.reposoEnf) || 0) + (Number(rec.reposoAcc) || 0);

                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition"
                    >
                      <td className="py-2.5 px-3 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        {index + 1}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs whitespace-nowrap tabular-nums">
                        {rec.fecha}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs whitespace-nowrap tabular-nums">
                        {rec.hora}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {rec.nombres || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {rec.cargo || '—'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap tabular-nums">
                        <span className="font-semibold">
                          {rec.edad === '' ? '—' : String(rec.edad)}
                        </span>
                        {ageGroupLabels.length > 0 && (
                          <span className="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            ({ageGroupLabels.join(', ')})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs font-bold whitespace-nowrap">
                        {rec.sexo || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                        {areas.length > 0 ? (
                          <span className="font-medium text-blue-700 dark:text-blue-300">
                            {areas.join(', ')}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                        {motivos.length > 0 ? (
                          <span className="font-medium text-indigo-700 dark:text-indigo-300">
                            {motivos.join(', ')}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td
                        className="py-2.5 px-3 text-xs text-slate-700 dark:text-slate-300 max-w-[200px] truncate"
                        title={rec.cie10}
                      >
                        {rec.cie10 || '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono text-xs font-semibold whitespace-nowrap tabular-nums ${
                          reposoSum > 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {reposoSum}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await copyToClipboard(
                                buildRowCells(rec).join('\t')
                              );
                              onNotify(
                                ok
                                  ? `Fila de "${rec.nombres || 'registro'}" copiada para Excel.`
                                  : 'Error al copiar fila.',
                                ok ? 'success' : 'error'
                              );
                            }}
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer"
                          >
                            Copiar Fila
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleEditRow(rec)}
                                className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition cursor-pointer"
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(rec)}
                                className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-rose-200 dark:border-rose-900/70 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 transition cursor-pointer"
                              >
                                Eliminar
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
