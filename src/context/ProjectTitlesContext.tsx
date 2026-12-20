import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_BRAND_CONFIG,
  replaceBrandCodes,
  type BrandConfig,
} from '../utils/brandingConfig';

export interface ProjectTitleDefinition {
  id: string;
  category: string;
  kind: 'title' | 'subtitle';
  label: string;
  defaultText: string;
}

export const PROJECT_TITLE_DEFINITIONS: ProjectTitleDefinition[] = [
  // General y Acceso
  {
    id: 'app.shortName',
    category: 'General y Acceso',
    kind: 'title',
    label: 'Nombre corto de plataforma (barra y menú)',
    defaultText: 'SDSO',
  },
  {
    id: 'app.companyName',
    category: 'General y Acceso',
    kind: 'subtitle',
    label: 'Subtítulo institucional en menú lateral',
    defaultText: 'PECKSAMBIENTE S.A.',
  },
  {
    id: 'sidebar.modulesTitle',
    category: 'General y Acceso',
    kind: 'subtitle',
    label: 'Encabezado de lista de módulos',
    defaultText: 'Módulos',
  },
  {
    id: 'login.title',
    category: 'General y Acceso',
    kind: 'title',
    label: 'Título de pantalla de inicio de sesión',
    defaultText: 'Sistema Documental de Salud Ocupacional',
  },
  {
    id: 'login.subtitle',
    category: 'General y Acceso',
    kind: 'subtitle',
    label: 'Subtítulo de pantalla de inicio de sesión (opcional)',
    defaultText: '',
  },
  {
    id: 'loading.title',
    category: 'General y Acceso',
    kind: 'subtitle',
    label: 'Mensaje de pantalla de carga inicial',
    defaultText: 'Cargando Sistema Documental en Salud Ocupacional...',
  },

  // Dashboard y Estadística Total
  {
    id: 'dashboard.execTitle',
    category: 'Dashboard y Estadística Total',
    kind: 'title',
    label: 'Título ejecutivo del Dashboard SSO',
    defaultText: 'Resumen Ejecutivo de Salud Ocupacional',
  },
  {
    id: 'dashboard.execSubtitle',
    category: 'Dashboard y Estadística Total',
    kind: 'subtitle',
    label: 'Subtítulo ejecutivo del Dashboard SSO',
    defaultText:
      'Vigilancia médica, grupos prioritarios, certificados de alto riesgo, control de inmunizaciones, morbilidad diaria y pendientes',
  },
  {
    id: 'totalStats.title',
    category: 'Dashboard y Estadística Total',
    kind: 'title',
    label: 'Título principal de Estadística Total',
    defaultText: 'Estadística Total Integral del Sistema SSO',
  },
  {
    id: 'totalStats.subtitle',
    category: 'Dashboard y Estadística Total',
    kind: 'subtitle',
    label: 'Subtítulo de Estadística Total',
    defaultText:
      'Consolidado global en tiempo real de nómina, EMO PECS-SSA-DM-18, morbilidad MD-19, inmunizaciones, grupos prioritarios, certificados, botiquines, inventario y pendientes.',
  },

  // Certificados Alto Riesgo
  {
    id: 'certForm.step1Title',
    category: 'Certificados de Alto Riesgo',
    kind: 'title',
    label: 'Certificados · Paso 1',
    defaultText: '1. Seleccione Trabajos de Alto Riesgo',
  },
  {
    id: 'certForm.step2Title',
    category: 'Certificados de Alto Riesgo',
    kind: 'title',
    label: 'Certificados · Paso 2',
    defaultText: '2. Identificación del Trabajador y Evaluación',
  },
  {
    id: 'certForm.step3Title',
    category: 'Certificados de Alto Riesgo',
    kind: 'title',
    label: 'Certificados · Paso 3',
    defaultText: '3. Signos Vitales',
  },
  {
    id: 'certForm.step4Title',
    category: 'Certificados de Alto Riesgo',
    kind: 'title',
    label: 'Certificados · Paso 4',
    defaultText: '4. Evaluaciones Médicas (Apto / No Apto)',
  },
  {
    id: 'certForm.step5Title',
    category: 'Certificados de Alto Riesgo',
    kind: 'title',
    label: 'Certificados · Paso 5',
    defaultText: '5. Concepto de Aptitud Médica y Firmas',
  },

  // Morbilidad, Inmunizaciones y Grupos Prioritarios
  {
    id: 'morbidity.title',
    category: 'Morbilidad, Inmunizaciones y Prioritarios',
    kind: 'title',
    label: 'Título de Morbilidad MD-19',
    defaultText: 'Registro de Morbilidad e Inmunizaciones',
  },
  {
    id: 'morbidity.subtitle',
    category: 'Morbilidad, Inmunizaciones y Prioritarios',
    kind: 'subtitle',
    label: 'Código / subtítulo de Morbilidad MD-19',
    defaultText: 'PECS-SSA-MD-19',
  },
  {
    id: 'immunizations.title',
    category: 'Morbilidad, Inmunizaciones y Prioritarios',
    kind: 'title',
    label: 'Título de Inmunizaciones',
    defaultText: 'Control de Inmunizaciones SSO',
  },
  {
    id: 'immunizations.subtitle',
    category: 'Morbilidad, Inmunizaciones y Prioritarios',
    kind: 'subtitle',
    label: 'Código / subtítulo de Inmunizaciones',
    defaultText: 'PECS-SSA-DM-16',
  },
  {
    id: 'priority.title',
    category: 'Morbilidad, Inmunizaciones y Prioritarios',
    kind: 'title',
    label: 'Título de Grupos Prioritarios',
    defaultText: 'Control de Personal en Grupos Prioritarios',
  },
  {
    id: 'priority.subtitle',
    category: 'Morbilidad, Inmunizaciones y Prioritarios',
    kind: 'subtitle',
    label: 'Código / subtítulo de Grupos Prioritarios',
    defaultText: 'PECS-SSA-DM-07 · REV 01',
  },

  // Pendientes, Botiquines e Inventario
  {
    id: 'pending.title',
    category: 'Pendientes, Botiquines e Inventario',
    kind: 'title',
    label: 'Título principal de Pendientes',
    defaultText: 'Pendientes — ProgresoHub SSO',
  },
  {
    id: 'pending.subtitle',
    category: 'Pendientes, Botiquines e Inventario',
    kind: 'subtitle',
    label: 'Subtítulo de Pendientes',
    defaultText: 'Control Jerárquico, Citas Médicas y Próximas Vacunas',
  },
  {
    id: 'pending.alertsTitle',
    category: 'Pendientes, Botiquines e Inventario',
    kind: 'title',
    label: 'Subtítulo de sección Alertas Clínicas',
    defaultText: 'Centro Unificado de Alertas Clínicas, EMO y Suministros',
  },
  {
    id: 'botiquines.title',
    category: 'Pendientes, Botiquines e Inventario',
    kind: 'title',
    label: 'Título principal de Botiquines',
    defaultText: 'Gestión e Inspección de Botiquines',
  },
  {
    id: 'botiquines.subtitle',
    category: 'Pendientes, Botiquines e Inventario',
    kind: 'subtitle',
    label: 'Subtítulo de Botiquines',
    defaultText: 'PECKSAMBIENTE S.A. · Fijos, Shelter, Proyectos y Vehiculares · Rev. 04',
  },
  {
    id: 'inventory.title',
    category: 'Pendientes, Botiquines e Inventario',
    kind: 'title',
    label: 'Título principal de Inventario',
    defaultText: 'Inventario de Insumos',
  },
  {
    id: 'inventory.subtitle',
    category: 'Pendientes, Botiquines e Inventario',
    kind: 'subtitle',
    label: 'Subtítulo personalizado de Inventario (opcional)',
    defaultText: '',
  },

  // Directorio, Historia Clínica y PECS-SSA-DM-18
  {
    id: 'workers.title',
    category: 'Directorio, Historia Clínica y DM-18',
    kind: 'title',
    label: 'Título de Directorio Trabajadores',
    defaultText: 'Directorio Maestro de Trabajadores (Sincronizado con Firebase)',
  },
  {
    id: 'workers.subtitle',
    category: 'Directorio, Historia Clínica y DM-18',
    kind: 'subtitle',
    label: 'Subtítulo de Directorio Trabajadores',
    defaultText:
      'Fuente única de personal por empresa y área operativa. Registra, importa por lote o exporta la nómina a Excel y consulta su historia clínica individual.',
  },
  {
    id: 'clinicalHistory.emptyTitle',
    category: 'Directorio, Historia Clínica y DM-18',
    kind: 'title',
    label: 'Historia Clínica · Estado sin trabajadores',
    defaultText: 'No hay trabajadores en el Directorio',
  },
  {
    id: 'clinicalHistory.emptySubtitle',
    category: 'Directorio, Historia Clínica y DM-18',
    kind: 'subtitle',
    label: 'Historia Clínica · Subtítulo sin trabajadores',
    defaultText:
      'Registra personal en el Directorio de Trabajadores para visualizar su historia clínica individual y descargar su reporte PDF.',
  },
  {
    id: 'dm18.title',
    category: 'Directorio, Historia Clínica y Exámenes Ocupacionales',
    kind: 'title',
    label: 'Título de módulo Exámenes Ocupacionales',
    defaultText: 'Exámenes Ocupacionales',
  },
  {
    id: 'dm18.subtitle',
    category: 'Directorio, Historia Clínica y Exámenes Ocupacionales',
    kind: 'subtitle',
    label: 'Subtítulo de módulo Exámenes Ocupacionales',
    defaultText: '| Registro, matriz y estadísticas',
  },
  {
    id: 'dm18.modalCreateTitle',
    category: 'Directorio, Historia Clínica y Exámenes Ocupacionales',
    kind: 'title',
    label: 'Título de ficha Nuevo Examen Ocupacional',
    defaultText: 'Registrar Nuevo Examen Ocupacional',
  },

  // Áreas, Base de Datos y Usuarios
  {
    id: 'areas.title',
    category: 'Áreas, Base de Datos y Usuarios',
    kind: 'title',
    label: 'Título de Empresas y Áreas',
    defaultText: 'Empresas y Áreas Operativas Independientes',
  },
  {
    id: 'areas.subtitle',
    category: 'Áreas, Base de Datos y Usuarios',
    kind: 'subtitle',
    label: 'Subtítulo de Empresas y Áreas',
    defaultText:
      'Cada empresa (PECSAMBIENTE, PECSAGRO u otras) mantiene sus propias áreas operativas para el Directorio, Certificados, Vacunas y Morbilidad.',
  },
  {
    id: 'records.title',
    category: 'Áreas, Base de Datos y Usuarios',
    kind: 'title',
    label: 'Título de Base de Datos de Certificados',
    defaultText: 'Base de Datos de Certificados Evaluados',
  },
  {
    id: 'records.subtitle',
    category: 'Áreas, Base de Datos y Usuarios',
    kind: 'subtitle',
    label: 'Subtítulo personalizado de Base de Datos (opcional)',
    defaultText: '',
  },
  {
    id: 'users.title',
    category: 'Áreas, Base de Datos y Usuarios',
    kind: 'title',
    label: 'Título de Gestión de Usuarios',
    defaultText: 'Registro y Administración de Usuarios (Firebase Auth)',
  },
  {
    id: 'users.subtitle',
    category: 'Áreas, Base de Datos y Usuarios',
    kind: 'subtitle',
    label: 'Subtítulo de Gestión de Usuarios',
    defaultText:
      'Crea cuentas cifradas en Firebase Authentication con rol específico. Las contraseñas nunca se almacenan en texto visible.',
  },
];

export const DEFAULT_PROJECT_TITLES: Record<string, string> = Object.fromEntries(
  PROJECT_TITLE_DEFINITIONS.map((d) => [d.id, d.defaultText])
);

interface ProjectTitlesContextValue {
  isAdmin: boolean;
  titles: Record<string, string>;
  branding: BrandConfig;
  inlineEditMode: boolean;
  setInlineEditMode: (active: boolean) => void;
  editorModalOpen: boolean;
  setEditorModalOpen: (open: boolean) => void;
  brandingModalOpen: boolean;
  setBrandingModalOpen: (open: boolean) => void;
  getTitle: (id: string, fallback?: string) => string;
  updateTitle: (id: string, value: string) => Promise<void>;
  saveAllTitles: (next: Record<string, string>) => Promise<void>;
  resetAllTitles: () => Promise<void>;
  saveBranding: (next: BrandConfig, syncTitles?: boolean) => Promise<void>;
  resetBranding: (syncTitles?: boolean) => Promise<void>;
}

const ProjectTitlesContext = createContext<ProjectTitlesContextValue>({
  isAdmin: false,
  titles: DEFAULT_PROJECT_TITLES,
  branding: DEFAULT_BRAND_CONFIG,
  inlineEditMode: false,
  setInlineEditMode: () => undefined,
  editorModalOpen: false,
  setEditorModalOpen: () => undefined,
  brandingModalOpen: false,
  setBrandingModalOpen: () => undefined,
  getTitle: (id, fallback) =>
    DEFAULT_PROJECT_TITLES[id] ?? (fallback !== undefined ? fallback : ''),
  updateTitle: async () => undefined,
  saveAllTitles: async () => undefined,
  resetAllTitles: async () => undefined,
  saveBranding: async () => undefined,
  resetBranding: async () => undefined,
});

interface ProjectTitlesProviderProps {
  isAdmin: boolean;
  titles: Record<string, string>;
  branding?: BrandConfig;
  onSaveTitles: (next: Record<string, string>) => Promise<void>;
  onResetTitles: () => Promise<void>;
  onSaveBranding?: (next: BrandConfig, syncTitles?: boolean) => Promise<void>;
  onResetBranding?: (syncTitles?: boolean) => Promise<void>;
  children: ReactNode;
}

export function ProjectTitlesProvider({
  isAdmin,
  titles,
  branding = DEFAULT_BRAND_CONFIG,
  onSaveTitles,
  onResetTitles,
  onSaveBranding,
  onResetBranding,
  children,
}: ProjectTitlesProviderProps) {
  const [inlineEditMode, setInlineEditModeState] = useState(false);
  const [editorModalOpen, setEditorModalOpenState] = useState(false);
  const [brandingModalOpen, setBrandingModalOpenState] = useState(false);

  const setInlineEditMode = useCallback(
    (active: boolean) => {
      if (!isAdmin) return;
      setInlineEditModeState(active);
    },
    [isAdmin]
  );

  const setEditorModalOpen = useCallback(
    (open: boolean) => {
      if (!isAdmin && open) return;
      setEditorModalOpenState(open);
    },
    [isAdmin]
  );

  const setBrandingModalOpen = useCallback(
    (open: boolean) => {
      if (!isAdmin && open) return;
      setBrandingModalOpenState(open);
    },
    [isAdmin]
  );

  const getTitle = useCallback(
    (id: string, fallback?: string) => {
      if (Object.prototype.hasOwnProperty.call(titles, id)) {
        const val = titles[id];
        if (
          Object.prototype.hasOwnProperty.call(DEFAULT_PROJECT_TITLES, id) &&
          val === DEFAULT_PROJECT_TITLES[id]
        ) {
          return replaceBrandCodes(val, branding);
        }
        return val;
      }
      if (Object.prototype.hasOwnProperty.call(DEFAULT_PROJECT_TITLES, id)) {
        return replaceBrandCodes(DEFAULT_PROJECT_TITLES[id], branding);
      }
      return replaceBrandCodes(fallback ?? '', branding);
    },
    [titles, branding]
  );

  const updateTitle = useCallback(
    async (id: string, value: string) => {
      if (!isAdmin) return;
      await onSaveTitles({
        ...titles,
        [id]: value,
      });
    },
    [isAdmin, onSaveTitles, titles]
  );

  const saveAllTitles = useCallback(
    async (next: Record<string, string>) => {
      if (!isAdmin) return;
      await onSaveTitles(next);
    },
    [isAdmin, onSaveTitles]
  );

  const resetAllTitles = useCallback(async () => {
    if (!isAdmin) return;
    await onResetTitles();
  }, [isAdmin, onResetTitles]);

  const saveBranding = useCallback(
    async (next: BrandConfig, syncTitles = true) => {
      if (!isAdmin || !onSaveBranding) return;
      await onSaveBranding(next, syncTitles);
    },
    [isAdmin, onSaveBranding]
  );

  const resetBranding = useCallback(
    async (syncTitles = true) => {
      if (!isAdmin || !onResetBranding) return;
      await onResetBranding(syncTitles);
    },
    [isAdmin, onResetBranding]
  );

  const value = useMemo<ProjectTitlesContextValue>(
    () => ({
      isAdmin,
      titles,
      branding,
      inlineEditMode: isAdmin ? inlineEditMode : false,
      setInlineEditMode,
      editorModalOpen: isAdmin ? editorModalOpen : false,
      setEditorModalOpen,
      brandingModalOpen: isAdmin ? brandingModalOpen : false,
      setBrandingModalOpen,
      getTitle,
      updateTitle,
      saveAllTitles,
      resetAllTitles,
      saveBranding,
      resetBranding,
    }),
    [
      isAdmin,
      titles,
      branding,
      inlineEditMode,
      setInlineEditMode,
      editorModalOpen,
      setEditorModalOpen,
      brandingModalOpen,
      setBrandingModalOpen,
      getTitle,
      updateTitle,
      saveAllTitles,
      resetAllTitles,
      saveBranding,
      resetBranding,
    ]
  );

  return (
    <ProjectTitlesContext.Provider value={value}>
      {children}
    </ProjectTitlesContext.Provider>
  );
}

export function useProjectTitles() {
  return useContext(ProjectTitlesContext);
}
