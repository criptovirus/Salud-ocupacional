import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ClipboardList,
  Download,
  Edit2,
  FileDown,
  FileSpreadsheet,
  FileText,
  Filter,
  FolderOpen,
  FolderPlus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { EditableText } from './EditableText';
import {
  BLOOD_TYPES,
  calculateAgeFromBirthDate,
  findWorkAreaByLabel,
  getWorkAreaLabel,
  isValidCedula10,
  normalizeBirthDateToISO,
  normalizeCedulaInput,
  sanitizeCedulaDigits,
  type CompanyAreasItem,
  type WorkerProfile,
} from '../types/sso';
import { normalizeCompanyName } from '../utils/clinicalCloudSync';
import { AutocompleteInput } from './AutocompleteInput';
import {
  loadFieldHistory,
  mergeUniquePhrases,
  recordFieldPhrase,
  removeFieldPhrase,
} from '../utils/fieldSuggestions';
import {
  WORKER_SUBFOLDERS,
  clearSavedBaseDirectoryHandle,
  createWorkerFolderStructure,
  ensureDirectoryWritePermission,
  getDirectoryPermissionState,
  isFileSystemAccessSupported,
  loadSavedBaseDirectoryHandle,
  pickBaseDirectory,
} from '../utils/workerLocalFolders';

interface WorkersDirectoryViewProps {
  workers: WorkerProfile[];
  companyAreas: CompanyAreasItem[];
  operationalAreas: string[];
  canEdit: boolean;
  isAdmin?: boolean;
  onUpsertWorker: (
    worker: WorkerProfile,
    silent?: boolean,
    previousWorkerId?: string | null
  ) => Promise<void>;
  onBatchUpsertWorkers?: (workers: WorkerProfile[]) => Promise<void>;
  onDeleteWorker: (workerId: string) => Promise<void>;
  onClearAllWorkers?: () => void;
  onEvaluateWorker: (worker: WorkerProfile) => void;
  onViewClinicalHistory?: (worker: WorkerProfile) => void;
  onDownloadWorkerPdf?: (worker: WorkerProfile) => void;
  onRequestConfirm?: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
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
  companyAreas,
  operationalAreas,
  canEdit,
  isAdmin,
  onUpsertWorker,
  onBatchUpsertWorkers,
  onDeleteWorker,
  onClearAllWorkers,
  onEvaluateWorker,
  onViewClinicalHistory,
  onDownloadWorkerPdf,
  onRequestConfirm,
  onNotify,
}: WorkersDirectoryViewProps) {
  const defaultCompany = companyAreas[0]?.name || 'PECSAMBIENTE';

  const [editingOriginalId, setEditingOriginalId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [id, setId] = useState('');
  const [company, setCompany] = useState(defaultCompany);
  const [birthDate, setBirthDate] = useState('');
  const [age, setAge] = useState('');
  const [sexo, setSexo] = useState<'M' | 'F' | ''>('');
  const [bloodType, setBloodType] = useState('');
  const [role, setRole] = useState('');
  const [workArea, setWorkArea] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [allergies, setAllergies] = useState('');
  const [phone, setPhone] = useState('');
  const [estado, setEstado] = useState<'Activo' | 'Retirado'>('Activo');
  const [fechaRetiro, setFechaRetiro] = useState('');

  const [search, setSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [areaFilter, setAreaFilter] = useState('ALL');
  const [bloodFilter, setBloodFilter] = useState('ALL');
  const [birthFilter, setBirthFilter] = useState<'ALL' | 'WITH' | 'WITHOUT'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Activo' | 'Retirado'>('ALL');
  const [importDefaultCompany, setImportDefaultCompany] = useState(defaultCompany);
  const [fieldHistory, setFieldHistory] = useState<Record<string, string[]>>(() =>
    loadFieldHistory()
  );

  // Local PC folder creation (File System Access API — Chrome / Edge)
  const fsSupported = useMemo(() => isFileSystemAccessSupported(), []);
  const [baseDirHandle, setBaseDirHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [dirPermission, setDirPermission] = useState<'granted' | 'prompt' | 'denied'>('prompt');
  const [autoCreateFolder, setAutoCreateFolder] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('sdso_auto_create_worker_folder_v1');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!fsSupported) return;
    let active = true;
    void loadSavedBaseDirectoryHandle().then(async (handle) => {
      if (!active || !handle) return;
      const perm = await getDirectoryPermissionState(handle);
      if (!active) return;
      setBaseDirHandle(handle);
      setDirPermission(perm);
    });
    return () => {
      active = false;
    };
  }, [fsSupported]);

  const handleToggleAutoCreateFolder = (checked: boolean) => {
    setAutoCreateFolder(checked);
    try {
      localStorage.setItem('sdso_auto_create_worker_folder_v1', String(checked));
    } catch {
      // ignore storage errors
    }
  };

  const handlePickBaseFolder = async () => {
    try {
      const handle = await pickBaseDirectory();
      const perm = await getDirectoryPermissionState(handle);
      setBaseDirHandle(handle);
      setDirPermission(perm);
      onNotify(
        `Carpeta destino seleccionada: "${handle.name}". Se creará una carpeta con 3 subcarpetas al registrar nuevos trabajadores.`,
        'success'
      );
    } catch (err) {
      const domName = (err as { name?: string })?.name;
      if (domName === 'AbortError') return;
      if (domName === 'SecurityError') {
        onNotify(
          'El navegador bloqueó el selector dentro de esta vista integrada. Abre la app en una pestaña propia de Chrome o Edge.',
          'info'
        );
        return;
      }
      onNotify(
        err instanceof Error
          ? err.message
          : 'No se pudo seleccionar la carpeta local.',
        'error'
      );
    }
  };

  const handleActivateFolderPermission = async () => {
    if (!baseDirHandle) return;
    const granted = await ensureDirectoryWritePermission(baseDirHandle);
    setDirPermission(granted ? 'granted' : 'denied');
    onNotify(
      granted
        ? `Permiso activo en "${baseDirHandle.name}".`
        : 'Permiso no concedido. Vuelve a intentar o elige otra carpeta.',
      granted ? 'success' : 'info'
    );
  };

  const handleClearBaseFolder = async () => {
    await clearSavedBaseDirectoryHandle();
    setBaseDirHandle(null);
    setDirPermission('prompt');
    onNotify('Carpeta destino desvinculada.', 'info');
  };

  const companyOptions = useMemo(() => {
    const list = companyAreas.map((c) => c.name);
    const set = new Set<string>(list);
    workers.forEach((w) => {
      const comp = normalizeCompanyName(w.company);
      if (comp) set.add(comp);
    });
    return Array.from(set);
  }, [companyAreas, workers]);

  // Áreas operativas dinámicas según la empresa seleccionada en el formulario
  const formAreaOptions = useMemo(() => {
    const found = companyAreas.find(
      (c) => normalizeCompanyName(c.name) === normalizeCompanyName(company)
    );
    const base = found ? found.areas : operationalAreas;
    const set = new Set<string>(base);
    if (workArea.trim()) set.add(workArea.trim().toUpperCase());
    return Array.from(set);
  }, [companyAreas, company, operationalAreas, workArea]);

  // Áreas para el filtro superior (de la empresa filtrada o unión de todas)
  const filterAreaOptions = useMemo(() => {
    const set = new Set<string>();
    if (companyFilter !== 'ALL') {
      const found = companyAreas.find(
        (c) => normalizeCompanyName(c.name) === normalizeCompanyName(companyFilter)
      );
      (found ? found.areas : operationalAreas).forEach((a) => set.add(a));
    } else {
      operationalAreas.forEach((a) => set.add(a));
    }
    workers.forEach((w) => {
      if (
        companyFilter !== 'ALL' &&
        (normalizeCompanyName(w.company) || 'PECSAMBIENTE') !== companyFilter
      ) {
        return;
      }
      const lbl = getWorkAreaLabel(w).toUpperCase();
      if (lbl) set.add(lbl);
    });
    return Array.from(set);
  }, [companyFilter, companyAreas, operationalAreas, workers]);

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

  const hasActiveFilters = Boolean(
    search.trim() ||
      companyFilter !== 'ALL' ||
      areaFilter !== 'ALL' ||
      bloodFilter !== 'ALL' ||
      birthFilter !== 'ALL' ||
      statusFilter !== 'ALL'
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return workers.filter((w) => {
      const wCompany = normalizeCompanyName(w.company) || 'PECSAMBIENTE';
      const areaLabel = getWorkAreaLabel(w).toUpperCase();
      const normBirth = normalizeBirthDateToISO(w.birthDate);
      const wStatus = w.estado || 'Activo';

      if (companyFilter !== 'ALL' && wCompany !== companyFilter) {
        return false;
      }

      if (areaFilter !== 'ALL') {
        if (areaFilter === 'SIN_AREA') {
          if (areaLabel) return false;
        } else if (areaLabel !== areaFilter) {
          return false;
        }
      }

      if (bloodFilter !== 'ALL') {
        if (bloodFilter === 'SIN_REGISTRO') {
          if (w.bloodType) return false;
        } else if ((w.bloodType || '').toUpperCase() !== bloodFilter) {
          return false;
        }
      }

      if (birthFilter === 'WITH' && !normBirth) return false;
      if (birthFilter === 'WITHOUT' && normBirth) return false;
      if (statusFilter !== 'ALL' && wStatus !== statusFilter) return false;

      if (!q) return true;
      return (
        (w.workerName || '').toLowerCase().includes(q) ||
        (w.workerId || '').toLowerCase().includes(q) ||
        (w.workerRole || '').toLowerCase().includes(q) ||
        (w.bloodType || '').toLowerCase().includes(q) ||
        wCompany.toLowerCase().includes(q) ||
        areaLabel.toLowerCase().includes(q) ||
        (w.allergies || '').toLowerCase().includes(q) ||
        (w.phone || '').toLowerCase().includes(q) ||
        normBirth.includes(q)
      );
    });
  }, [
    workers,
    search,
    companyFilter,
    areaFilter,
    bloodFilter,
    birthFilter,
    statusFilter,
  ]);

  const handleResetFilters = () => {
    setSearch('');
    setCompanyFilter('ALL');
    setAreaFilter('ALL');
    setBloodFilter('ALL');
    setBirthFilter('ALL');
    setStatusFilter('ALL');
  };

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
    const nextEstado: 'Activo' | 'Retirado' =
      w.estado === 'Retirado' ? 'Retirado' : 'Activo';
    setEditingOriginalId(w.workerId);
    setName(w.workerName || '');
    setId(normalizeCedulaInput(w.workerId));
    setCompany(normalizeCompanyName(w.company) || defaultCompany);
    setBirthDate(normBirth);
    setAge(dynamicAge);
    setSexo(w.sexo || '');
    setBloodType(w.bloodType || '');
    setRole(w.workerRole || '');
    setWorkArea(getWorkAreaLabel(w));
    setFechaInicio(normalizeBirthDateToISO(w.fechaInicio));
    setAllergies(w.allergies || '');
    setPhone(w.phone || '');
    setEstado(nextEstado);
    setFechaRetiro(
      nextEstado === 'Retirado' ? w.fechaRetiro || todayISO : ''
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleResetForm = () => {
    setEditingOriginalId(null);
    setName('');
    setId('');
    setCompany(defaultCompany);
    setBirthDate('');
    setAge('');
    setSexo('');
    setBloodType('');
    setRole('');
    setWorkArea('');
    setFechaInicio('');
    setAllergies('');
    setPhone('');
    setEstado('Activo');
    setFechaRetiro('');
  };

  const handleToggleWorkerStatus = (w: WorkerProfile) => {
    if (!canEdit) return;
    const isRet = w.estado === 'Retirado';
    const nextEstado: 'Activo' | 'Retirado' = isRet ? 'Activo' : 'Retirado';
    const nextRetiro = nextEstado === 'Retirado' ? todayISO : '';

    const runToggle = async () => {
      await onUpsertWorker(
        {
          ...w,
          estado: nextEstado,
          fechaRetiro: nextRetiro,
          updatedAt: new Date().toISOString(),
        },
        true
      );
      onNotify(
        nextEstado === 'Retirado'
          ? `${w.workerName} marcado como Retirado y sincronizado con Inmunizaciones y Grupos Prioritarios.`
          : `${w.workerName} reactivado como Activo y sincronizado en el sistema.`,
        'info'
      );
    };

    if (onRequestConfirm) {
      onRequestConfirm(
        nextEstado === 'Retirado' ? 'Retirar Personal' : 'Reactivar Personal',
        nextEstado === 'Retirado'
          ? `¿Marcar a ${w.workerName} (${w.workerId}) como RETIRADO? Se actualizará automáticamente en Inmunizaciones y Grupos Prioritarios.`
          : `¿Reactivar a ${w.workerName} (${w.workerId}) como ACTIVO en el Directorio, Inmunizaciones y Grupos Prioritarios?`,
        () => {
          void runToggle();
        },
        nextEstado === 'Retirado' ? 'Retirar Personal' : 'Reactivar'
      );
    } else {
      void runToggle();
    }
  };

  const handleInlineCompanyAreaChange = async (
    w: WorkerProfile,
    nextCompanyRaw: string,
    nextAreaRaw: string
  ) => {
    if (!canEdit) return;
    const nextCompany = normalizeCompanyName(nextCompanyRaw) || defaultCompany;
    const allowedAreas =
      companyAreas.find(
        (c) => normalizeCompanyName(c.name) === nextCompany
      )?.areas || operationalAreas;
    const areaMatch = findWorkAreaByLabel(nextAreaRaw, allowedAreas);

    await onUpsertWorker(
      {
        ...w,
        company: nextCompany,
        workArea: areaMatch.label,
        areaIdx: areaMatch.idx,
        updatedAt: new Date().toISOString(),
      },
      true
    );
    onNotify(
      `${w.workerName}: asignado a ${nextCompany}${areaMatch.label ? ` · ${areaMatch.label}` : ''}.`,
      'success'
    );
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const normBirth = normalizeBirthDateToISO(birthDate);
    const computedAge = normBirth
      ? calculateAgeFromBirthDate(normBirth) || age.trim()
      : age.trim();
    const cleanCedula = normalizeCedulaInput(id);
    const cleanName = name.trim();
    const cleanCompany = normalizeCompanyName(company) || defaultCompany;

    if (!cleanName || !cleanCedula || !computedAge || !role.trim()) {
      onNotify('Completa los campos obligatorios del trabajador.', 'error');
      return;
    }
    if (!isValidCedula10(cleanCedula)) {
      onNotify('La cédula debe tener exactamente 10 dígitos numéricos sin guiones (-).', 'error');
      return;
    }

    // Validación contra duplicados accidentales al crear o al cambiar cédula
    const conflictingById = workers.find(
      (w) =>
        w.workerId.trim() === cleanCedula &&
        (!editingOriginalId || w.workerId.trim() !== editingOriginalId.trim())
    );

    const allowedCompanyAreas =
      companyAreas.find((c) => normalizeCompanyName(c.name) === cleanCompany)
        ?.areas || operationalAreas;
    const areaMatch = findWorkAreaByLabel(workArea, allowedCompanyAreas);
    const finalEstado: 'Activo' | 'Retirado' =
      estado === 'Retirado' ? 'Retirado' : 'Activo';
    const finalRetiro =
      finalEstado === 'Retirado' ? fechaRetiro.trim() || todayISO : '';
    const normIngreso = normalizeBirthDateToISO(fechaInicio);

    const existingEdited = editingOriginalId
      ? workers.find((w) => w.workerId.trim() === editingOriginalId.trim())
      : undefined;

    const payload: WorkerProfile = {
      workerName: cleanName,
      workerId: cleanCedula,
      company: cleanCompany,
      birthDate: normBirth,
      workerAge: computedAge,
      sexo,
      bloodType: bloodType.trim(),
      workerRole: role.trim(),
      workArea: areaMatch.label,
      areaIdx: areaMatch.idx,
      fechaInicio: normIngreso,
      allergies: allergies.trim(),
      phone: phone.trim(),
      estado: finalEstado,
      fechaRetiro: finalRetiro,
      ...(existingEdited?.peso !== undefined && existingEdited.peso !== ''
        ? { peso: existingEdited.peso }
        : {}),
      ...(existingEdited?.talla !== undefined && existingEdited.talla !== ''
        ? { talla: existingEdited.talla }
        : {}),
      ...(existingEdited?.cintura !== undefined && existingEdited.cintura !== ''
        ? { cintura: existingEdited.cintura }
        : {}),
      updatedAt: new Date().toISOString(),
    };

    if (conflictingById) {
      if (editingOriginalId && editingOriginalId.trim() !== cleanCedula) {
        onNotify(
          `La cédula ${cleanCedula} ya pertenece a "${conflictingById.workerName}". No puedes duplicar cédulas.`,
          'error'
        );
        return;
      }
      if (onRequestConfirm) {
        onRequestConfirm(
          'Cédula ya registrada en el Directorio',
          `La cédula ${cleanCedula} ya pertenece a "${conflictingById.workerName}". ¿Deseas actualizar sus datos con la información ingresada?`,
          async () => {
            await onUpsertWorker(payload, false, editingOriginalId);
            setFieldHistory(recordFieldPhrase('workers.role', role.trim()));
            handleResetForm();
          },
          'Actualizar Ficha'
        );
        return;
      }
    }

    const isNewWorker = !editingOriginalId && !conflictingById;
    await onUpsertWorker(payload, false, editingOriginalId);
    setFieldHistory(recordFieldPhrase('workers.role', role.trim()));

    if (isNewWorker && autoCreateFolder && baseDirHandle) {
      const folderRes = await createWorkerFolderStructure(baseDirHandle, cleanName);
      if (folderRes.ok) {
        setDirPermission('granted');
        onNotify(
          `Carpetas creadas en "${baseDirHandle.name}/${folderRes.folderName}" con las 3 subcarpetas.`,
          'success'
        );
      } else if (folderRes.reason === 'permission') {
        setDirPermission('prompt');
        onNotify(
          `Trabajador guardado, pero falta activar permiso en "${baseDirHandle.name}" para crear sus carpetas.`,
          'info'
        );
      } else {
        onNotify(
          `Trabajador guardado. No se pudo crear la carpeta local: ${folderRes.message || 'error desconocido'}.`,
          'info'
        );
      }
    }

    handleResetForm();
  };

  const handleDownloadTemplate = async () => {
    const XLSX = await import('xlsx');
    const templateRows = [
      {
        Empresa: 'PECSAMBIENTE',
        Apellidos_y_Nombres: 'Zambrano Morales Carlos Andrés',
        Cedula: '0914589621',
        Fecha_Nacimiento: '1992-05-14',
        Edad: 34,
        Sexo: 'M',
        Tipo_Sangre: 'O+',
        Cargo: 'Técnico Electricista',
        Area_Trabajo: 'MANTENIMIENTO',
        Fecha_Ingreso: '2022-03-01',
        Estado: 'Activo',
        Fecha_Retiro: '',
        Alergias: 'Ninguna',
        Telefono: '0991234567',
      },
      {
        Empresa: 'PECSAGRO',
        Apellidos_y_Nombres: 'Grefa Shiguango María Elena',
        Cedula: '2200398412',
        Fecha_Nacimiento: '1997-08-22',
        Edad: 29,
        Sexo: 'F',
        Tipo_Sangre: 'A+',
        Cargo: 'Supervisora Agrícola',
        Area_Trabajo: 'OPERACIONES',
        Fecha_Ingreso: '2023-07-15',
        Estado: 'Activo',
        Fecha_Retiro: '',
        Alergias: 'Penicilina',
        Telefono: '0987654321',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(templateRows);
    // Forzar formato texto en columna Cedula (col C) para preservar cero inicial
    for (let r = 1; r <= templateRows.length; r++) {
      const cellRef = XLSX.utils.encode_cell({ r, c: 2 });
      if (ws[cellRef]) {
        ws[cellRef].t = 's';
        ws[cellRef].z = '@';
      }
    }
    ws['!cols'] = [
      { wch: 16 },
      { wch: 36 },
      { wch: 15 },
      { wch: 16 },
      { wch: 8 },
      { wch: 8 },
      { wch: 13 },
      { wch: 28 },
      { wch: 24 },
      { wch: 15 },
      { wch: 12 },
      { wch: 15 },
      { wch: 22 },
      { wch: 18 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Plantilla_Trabajadores');
    XLSX.writeFile(wb, 'Plantilla_Trabajadores_SSO.xlsx');
    onNotify(
      'Plantilla Excel descargada con columnas completas (incluyendo Empresa, Sexo, Alergias y Contacto).',
      'success'
    );
  };

  const handleExportDirectoryExcel = async () => {
    const sourceList = filtered;
    if (sourceList.length === 0) {
      onNotify('No hay trabajadores en la vista actual para exportar.', 'error');
      return;
    }
    const XLSX = await import('xlsx');
    const exportRows = sourceList.map((w, idx) => ({
      Nro: idx + 1,
      Empresa: normalizeCompanyName(w.company) || 'PECSAMBIENTE',
      Apellidos_y_Nombres: w.workerName,
      Cedula: normalizeCedulaInput(w.workerId),
      Fecha_Nacimiento: normalizeBirthDateToISO(w.birthDate),
      Edad: calculateAgeFromBirthDate(w.birthDate) || w.workerAge || '',
      Sexo: w.sexo || '',
      Tipo_Sangre: w.bloodType || '',
      Cargo: w.workerRole || '',
      Area_Trabajo: getWorkAreaLabel(w),
      Fecha_Ingreso: normalizeBirthDateToISO(w.fechaInicio),
      Estado: w.estado || 'Activo',
      Fecha_Retiro: w.estado === 'Retirado' ? w.fechaRetiro || '' : '',
      Alergias: w.allergies || '',
      Telefono_Emergencia: w.phone || '',
    }));

    const ws = XLSX.utils.json_to_sheet(exportRows);
    // Preservar cero inicial en Cédula (col D -> índice 3)
    for (let r = 1; r <= exportRows.length; r++) {
      const cellRef = XLSX.utils.encode_cell({ r, c: 3 });
      if (ws[cellRef]) {
        ws[cellRef].t = 's';
        ws[cellRef].z = '@';
      }
    }
    ws['!cols'] = [
      { wch: 6 },
      { wch: 16 },
      { wch: 36 },
      { wch: 15 },
      { wch: 16 },
      { wch: 8 },
      { wch: 8 },
      { wch: 12 },
      { wch: 28 },
      { wch: 24 },
      { wch: 15 },
      { wch: 12 },
      { wch: 15 },
      { wch: 24 },
      { wch: 20 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Directorio_Trabajadores');
    const suffix = hasActiveFilters ? 'Filtrado' : 'Completo';
    XLSX.writeFile(wb, `Directorio_Trabajadores_${suffix}_${todayISO}.xlsx`);
    onNotify(
      `${exportRows.length} trabajador(es) exportados a Excel preservando ceros iniciales.`,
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
          raw: false,
        });

        const parsedEntries: WorkerProfile[] = [];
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
          const workerId = normalizeCedulaInput(
            normalized['cedula'] ||
              normalized['ci'] ||
              normalized['identificacion'] ||
              normalized['documento'] ||
              ''
          );
          if (!workerName || !workerId) continue;

          const rawCompany =
            normalized['empresa'] || normalized['compania'] || normalized['razon_social'] || '';
          const parsedCompany =
            normalizeCompanyName(rawCompany) ||
            normalizeCompanyName(importDefaultCompany) ||
            defaultCompany;

          const rawBirth =
            normalized['fecha_nacimiento'] ||
            normalized['fecha nacimiento'] ||
            normalized['fecha de nacimiento'] ||
            normalized['nacimiento'] ||
            normalized['f_nacimiento'] ||
            '';
          const normBirth = normalizeBirthDateToISO(rawBirth as string | number);
          const rawAge = String(normalized['edad'] || '').trim();
          const workerAge =
            calculateAgeFromBirthDate(normBirth) || rawAge || '30';

          const rawSex = String(
            normalized['sexo'] || normalized['genero'] || ''
          )
            .trim()
            .toUpperCase();
          const parsedSex: 'M' | 'F' | '' =
            rawSex === 'F' || rawSex.startsWith('FEM') || rawSex.startsWith('MUJ')
              ? 'F'
              : rawSex === 'M' || rawSex.startsWith('MAS') || rawSex.startsWith('HOM')
                ? 'M'
                : '';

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
              normalized['area operativa'] ||
              normalized['area_operativa'] ||
              normalized['area'] ||
              normalized['departamento'] ||
              ''
          ).trim();

          const compAreas =
            companyAreas.find((c) => normalizeCompanyName(c.name) === parsedCompany)
              ?.areas || operationalAreas;
          const areaMatch = findWorkAreaByLabel(rawArea, compAreas);

          const rawIngreso =
            normalized['fecha_ingreso'] ||
            normalized['fecha ingreso'] ||
            normalized['fecha_inicio'] ||
            normalized['fecha inicio'] ||
            '';
          const normIngreso = normalizeBirthDateToISO(rawIngreso as string | number);

          const rawStatus = String(
            normalized['estado'] || normalized['estado_laboral'] || ''
          )
            .trim()
            .toLowerCase();
          const parsedEstado: 'Activo' | 'Retirado' = rawStatus.includes('retir')
            ? 'Retirado'
            : 'Activo';

          const rawRetiro =
            normalized['fecha_retiro'] || normalized['fecha retiro'] || '';
          const normRetiro =
            parsedEstado === 'Retirado'
              ? normalizeBirthDateToISO(rawRetiro as string | number) || todayISO
              : '';

          const rawAllergies = String(
            normalized['alergias'] || normalized['alergia'] || ''
          ).trim();
          const rawPhone = String(
            normalized['telefono'] ||
              normalized['telefono_emergencia'] ||
              normalized['celular'] ||
              normalized['contacto'] ||
              normalized['contacto_emergencia'] ||
              ''
          ).trim();

          parsedEntries.push({
            workerName,
            workerId,
            company: parsedCompany,
            birthDate: normBirth,
            workerAge,
            sexo: parsedSex,
            bloodType: rawBlood,
            workerRole: workerRole || 'Operativo',
            workArea: areaMatch.label,
            areaIdx: areaMatch.idx,
            fechaInicio: normIngreso,
            allergies: rawAllergies,
            phone: rawPhone,
            estado: parsedEstado,
            fechaRetiro: normRetiro,
            updatedAt: new Date().toISOString(),
          });
        }

        if (parsedEntries.length > 0) {
          if (onBatchUpsertWorkers) {
            await onBatchUpsertWorkers(parsedEntries);
          } else {
            for (const entry of parsedEntries) {
              await onUpsertWorker(entry, true);
            }
          }
          onNotify(
            `${parsedEntries.length} trabajador(es) procesados por lote y sincronizados correctamente.`,
            'success'
          );
        } else {
          onNotify(
            'No se encontraron filas válidas. Usa las columnas: Apellidos_y_Nombres, Cedula, Empresa, Fecha_Nacimiento, Edad, Sexo, Tipo_Sangre, Cargo, Area_Trabajo.',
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
          <EditableText
            id="workers.title"
            defaultText="Directorio Maestro de Trabajadores (Sincronizado con Firebase)"
            as="h2"
            className="text-base font-extrabold text-navy-900 dark:text-white"
          />
          <EditableText
            id="workers.subtitle"
            defaultText="Fuente única de personal por empresa y área operativa. Registra, importa por lote o exporta la nómina a Excel y consulta su historia clínica individual."
            as="p"
            className="text-xs text-slate-500 dark:text-slate-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportDirectoryExcel()}
            className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Exportar Nómina Excel</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadTemplate()}
            className="px-3.5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <FileDown className="w-4 h-4 text-amber-400" />
            <span>Plantilla Excel</span>
          </button>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-1">
              <select
                value={importDefaultCompany}
                onChange={(e) => setImportDefaultCompany(e.target.value)}
                title="Empresa por defecto si el Excel no trae columna Empresa"
                aria-label="Empresa por defecto para Excel"
                className="px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[11px] font-bold text-slate-800 dark:text-slate-100"
              >
                {companyOptions.map((c) => (
                  <option key={c} value={c}>
                    Excel → {c}
                  </option>
                ))}
              </select>
              <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition">
                <FileSpreadsheet className="w-4 h-4" />
                <span>Cargar Excel por Lote</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleImportExcel}
                  className="hidden"
                />
              </label>
            </div>
          )}
          {isAdmin && onClearAllWorkers && workers.length > 0 && (
            <button
              type="button"
              onClick={onClearAllWorkers}
              className="px-3.5 py-2 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              title="Eliminar todos los registros del Directorio de Trabajadores (solo Administrador)"
            >
              <Trash2 className="w-4 h-4" />
              <span>Vaciar Directorio</span>
            </button>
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
              <span>
                {editingOriginalId
                  ? `Editando Ficha del Trabajador (Cédula original: ${editingOriginalId})`
                  : 'Agregar / Actualizar Trabajador Manualmente'}
              </span>
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Las áreas operativas se filtran automáticamente según la Empresa elegida
            </span>
          </div>

          {/* Configuración de carpeta local automática al registrar nuevo trabajador */}
          {!editingOriginalId && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/80 px-3.5 py-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                  <FolderPlus className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Crear carpeta del trabajador
                    </span>
                    {fsSupported && baseDirHandle && (
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          dirPermission === 'granted'
                            ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {dirPermission === 'granted' ? 'Lista' : 'Requiere permiso'}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {!fsSupported
                      ? 'Función disponible en Google Chrome o Microsoft Edge (abriendo la app en su propia pestaña).'
                      : baseDirHandle
                        ? `Destino: "${baseDirHandle.name}" → Nombre del trabajador (${WORKER_SUBFOLDERS.join(' · ')})`
                        : `Elige dónde guardar la carpeta del trabajador con: ${WORKER_SUBFOLDERS.join(' · ')}`}
                  </p>
                </div>
              </div>

              {fsSupported && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {baseDirHandle && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer mr-1">
                      <input
                        type="checkbox"
                        checked={autoCreateFolder}
                        onChange={(e) => handleToggleAutoCreateFolder(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <span>Crear al registrar</span>
                    </label>
                  )}
                  {baseDirHandle && dirPermission !== 'granted' && (
                    <button
                      type="button"
                      onClick={() => void handleActivateFolderPermission()}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-white text-[11px] font-bold cursor-pointer transition"
                    >
                      Activar permiso
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handlePickBaseFolder()}
                    className="px-3 py-1.5 rounded-lg bg-navy-900 dark:bg-emerald-600 hover:opacity-90 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{baseDirHandle ? 'Cambiar carpeta' : 'Elegir carpeta'}</span>
                  </button>
                  {baseDirHandle && (
                    <button
                      type="button"
                      onClick={() => void handleClearBaseFolder()}
                      title="Quitar carpeta destino"
                      aria-label="Quitar carpeta destino"
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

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
                inputMode="numeric"
                maxLength={10}
                pattern="\d{10}"
                required
                value={id}
                onChange={(e) => setId(sanitizeCedulaDigits(e.target.value))}
                placeholder="Ej. 0914589621 (10 dígitos)"
                title="10 dígitos numéricos sin guiones (-)"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-mono tabular-nums"
              />
              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                10 dígitos sin guiones (-) · {id.length}/10
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Empresa *
              </label>
              <select
                value={company}
                onChange={(e) => {
                  const nextComp = e.target.value;
                  setCompany(nextComp);
                  const foundComp = companyAreas.find(
                    (c) => normalizeCompanyName(c.name) === normalizeCompanyName(nextComp)
                  );
                  if (
                    foundComp &&
                    workArea &&
                    !foundComp.areas.includes(workArea.toUpperCase())
                  ) {
                    setWorkArea('');
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold"
              >
                {companyOptions.map((compName) => (
                  <option key={compName} value={compName}>
                    {compName}
                  </option>
                ))}
              </select>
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

            <div className="sm:col-span-1 lg:col-span-2">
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

            <div className="sm:col-span-1 lg:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Área Operativa ({company})
              </label>
              <select
                value={workArea}
                onChange={(e) => setWorkArea(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-semibold"
              >
                <option value="">— Seleccionar área operativa —</option>
                {formAreaOptions.map((area) => (
                  <option key={area} value={area}>
                    {area}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Sexo
              </label>
              <select
                value={sexo}
                onChange={(e) => setSexo((e.target.value as 'M' | 'F' | '') || '')}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-semibold"
              >
                <option value="">— Sin especificar —</option>
                <option value="M">Masculino (M)</option>
                <option value="F">Femenino (F)</option>
              </select>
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

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Fecha de Ingreso
              </label>
              <input
                type="date"
                max={todayISO}
                value={fechaInicio}
                onChange={(e) => setFechaInicio(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl tabular-nums"
              />
            </div>

            <div className="sm:col-span-1 lg:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Alergias Conocidas
              </label>
              <input
                type="text"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                placeholder="Ej. Penicilina, AINES, Ninguna..."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Teléfono / Emergencia
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Ej. 0991234567"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Estado Laboral
              </label>
              <select
                value={estado}
                onChange={(e) => {
                  const nextVal = e.target.value === 'Retirado' ? 'Retirado' : 'Activo';
                  setEstado(nextVal);
                  setFechaRetiro(
                    nextVal === 'Retirado' ? fechaRetiro || todayISO : ''
                  );
                }}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-semibold"
              >
                <option value="Activo">Activo</option>
                <option value="Retirado">Retirado</option>
              </select>
            </div>

            {estado === 'Retirado' && (
              <div>
                <label className="block text-xs font-semibold text-rose-600 dark:text-rose-400 mb-1">
                  Fecha de Retiro
                </label>
                <input
                  type="date"
                  value={fechaRetiro}
                  onChange={(e) => setFechaRetiro(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-rose-50/70 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-700 text-slate-900 dark:text-white rounded-xl tabular-nums"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            {(editingOriginalId ||
              name ||
              id ||
              birthDate ||
              age ||
              role ||
              workArea ||
              allergies ||
              phone ||
              fechaInicio ||
              estado === 'Retirado') && (
              <button
                type="button"
                onClick={handleResetForm}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition cursor-pointer"
              >
                {editingOriginalId ? 'Cancelar Edición' : 'Limpiar'}
              </button>
            )}
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Save className="w-4 h-4 text-emerald-400" />
              <span>
                {editingOriginalId
                  ? 'Actualizar Trabajador'
                  : 'Guardar Trabajador en Directorio'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* BARRA DE FILTROS DEL DIRECTORIO */}
      <div className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Filtros del Directorio de Trabajadores</span>
          </span>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              Mostrando {filtered.length} de {workers.length} trabajador(es)
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Limpiar filtros</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nombre, cédula, cargo, alergia..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
            />
          </div>

          <select
            value={companyFilter}
            onChange={(e) => {
              setCompanyFilter(e.target.value);
              setAreaFilter('ALL');
            }}
            aria-label="Filtrar por Empresa"
            className="px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-semibold"
          >
            <option value="ALL">Todas las Empresas</option>
            {companyOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            aria-label="Filtrar por Área Operativa"
            className="px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-medium"
          >
            <option value="ALL">Todas las Áreas Operativas</option>
            {filterAreaOptions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
            <option value="SIN_AREA">Sin Área asignada</option>
          </select>

          <select
            value={bloodFilter}
            onChange={(e) => setBloodFilter(e.target.value)}
            aria-label="Filtrar por Tipo de Sangre"
            className="px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-medium"
          >
            <option value="ALL">Tipo de sangre</option>
            {BLOOD_TYPES.map((bt) => (
              <option key={bt} value={bt}>
                Sangre {bt}
              </option>
            ))}
            <option value="SIN_REGISTRO">Sin Tipo de Sangre</option>
          </select>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={birthFilter}
              onChange={(e) =>
                setBirthFilter(e.target.value as 'ALL' | 'WITH' | 'WITHOUT')
              }
              aria-label="Filtrar por Fecha de Nacimiento"
              className="px-2.5 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-medium"
            >
              <option value="ALL">F. Nac: Todas</option>
              <option value="WITH">Con F. Nac.</option>
              <option value="WITHOUT">Sin F. Nac.</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | 'Activo' | 'Retirado')
              }
              aria-label="Filtrar por Estado"
              className="px-2.5 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-medium"
            >
              <option value="ALL">Estado: Todos</option>
              <option value="Activo">Activos</option>
              <option value="Retirado">Retirados</option>
            </select>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 text-xs">
              <th className="py-3 px-4 font-bold">Apellidos y Nombres</th>
              <th className="py-3 px-4 font-bold">Cédula</th>
              <th className="py-3 px-4 font-bold">Empresa / Área</th>
              <th className="py-3 px-4 font-bold">Fecha Nac. / Edad</th>
              <th className="py-3 px-4 font-bold">Tipo de Sangre</th>
              <th className="py-3 px-4 font-bold">Cargo y Contacto</th>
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
                  {workers.length === 0
                    ? 'Aún no hay trabajadores guardados en el directorio. Agrégalos manualmente arriba o carga la plantilla Excel.'
                    : 'No se encontraron trabajadores con los filtros aplicados.'}
                </td>
              </tr>
            ) : (
              filtered.map((w) => {
                const liveAge =
                  calculateAgeFromBirthDate(w.birthDate) || w.workerAge;
                const birthDisplay = formatBirthDateDisplay(w.birthDate);
                const areaLabel = getWorkAreaLabel(w);
                const wCompany = normalizeCompanyName(w.company) || 'PECSAMBIENTE';
                return (
                  <tr
                    key={w.workerId}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                  >
                    <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                      <div>{w.workerName}</div>
                      <div className="flex flex-wrap items-center gap-1 mt-0.5">
                        {w.estado === 'Retirado' ? (
                          <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                            Retirado{w.fechaRetiro ? ` (${w.fechaRetiro})` : ''}
                          </span>
                        ) : (
                          <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                            Activo
                          </span>
                        )}
                        {w.allergies && w.allergies.toLowerCase() !== 'ninguna' && (
                          <span
                            className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300"
                            title={`Alergias: ${w.allergies}`}
                          >
                            ⚠ Alergia: {w.allergies}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-xs tabular-nums text-slate-900 dark:text-white">
                      {w.workerId}
                    </td>
                    <td className="py-3 px-4 text-xs space-y-1.5 min-w-[180px]">
                      {canEdit ? (
                        <>
                          <select
                            value={wCompany}
                            onChange={(e) => {
                              const nextComp = e.target.value;
                              const nextCompAreas =
                                companyAreas.find(
                                  (c) =>
                                    normalizeCompanyName(c.name) ===
                                    normalizeCompanyName(nextComp)
                                )?.areas || operationalAreas;
                              const keepArea = nextCompAreas.includes(
                                areaLabel.toUpperCase()
                              )
                                ? areaLabel
                                : '';
                              void handleInlineCompanyAreaChange(
                                w,
                                nextComp,
                                keepArea
                              );
                            }}
                            aria-label={`Empresa de ${w.workerName}`}
                            className="w-full px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-bold border border-slate-300 dark:border-slate-700 text-[11px] cursor-pointer"
                          >
                            {companyOptions.map((compName) => (
                              <option key={compName} value={compName}>
                                {compName}
                              </option>
                            ))}
                          </select>
                          <select
                            value={areaLabel}
                            onChange={(e) =>
                              void handleInlineCompanyAreaChange(
                                w,
                                wCompany,
                                e.target.value
                              )
                            }
                            aria-label={`Área operativa de ${w.workerName}`}
                            className="w-full px-2 py-1 rounded-lg bg-blue-50/80 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200 font-bold border border-blue-200 dark:border-blue-800 text-[11px] cursor-pointer"
                          >
                            <option value="">— Sin área operativa —</option>
                            {Array.from(
                              new Set([
                                ...(companyAreas.find(
                                  (c) =>
                                    normalizeCompanyName(c.name) === wCompany
                                )?.areas || operationalAreas),
                                ...(areaLabel ? [areaLabel] : []),
                              ])
                            ).map((a) => (
                              <option key={a} value={a}>
                                {a}
                              </option>
                            ))}
                          </select>
                        </>
                      ) : (
                        <>
                          <div>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold border border-slate-200 dark:border-slate-700">
                              {wCompany}
                            </span>
                          </div>
                          {areaLabel ? (
                            <div>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-bold">
                                {areaLabel}
                              </span>
                            </div>
                          ) : (
                            <div className="text-slate-400 font-bold">Sin área</div>
                          )}
                        </>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums whitespace-nowrap">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {liveAge} años
                      </div>
                      {birthDisplay ? (
                        <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          {birthDisplay}
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-400 italic">
                          F. Nac. s/r
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono font-bold whitespace-nowrap">
                      {w.bloodType ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-bold">
                          {w.bloodType}
                        </span>
                      ) : (
                        <span className="text-slate-400 font-sans font-normal">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {w.workerRole}
                      </div>
                      {w.phone && (
                        <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300 font-mono">
                          Tel: {w.phone}
                        </div>
                      )}
                      {w.fechaInicio && (
                        <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400 tabular-nums">
                          Ing: {formatBirthDateDisplay(w.fechaInicio)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                      {onViewClinicalHistory && (
                        <button
                          type="button"
                          onClick={() => onViewClinicalHistory(w)}
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-600/15 hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 hover:text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition"
                          title="Ver resumen e historia clínica individual"
                        >
                          <ClipboardList className="w-3.5 h-3.5" />
                          <span>Historia</span>
                        </button>
                      )}
                      {onDownloadWorkerPdf && (
                        <button
                          type="button"
                          onClick={() => onDownloadWorkerPdf(w)}
                          className="px-2.5 py-1.5 rounded-lg bg-sky-600/15 hover:bg-sky-600 text-sky-700 dark:text-sky-300 hover:text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition"
                          title="Descargar ficha e historia clínica en PDF"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                      )}
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEvaluateWorker(w)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                          >
                            Evaluar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleWorkerStatus(w)}
                            className={`px-2 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                              w.estado === 'Retirado'
                                ? 'bg-blue-600/15 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white'
                                : 'bg-rose-600/15 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white'
                            }`}
                            title={
                              w.estado === 'Retirado'
                                ? 'Reactivar trabajador en Directorio e Inmunizaciones'
                                : 'Retirar trabajador en Directorio, Inmunizaciones y Grupos Prioritarios'
                            }
                          >
                            {w.estado === 'Retirado' ? '↩ Reactivar' : '🚪 Retirar'}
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
