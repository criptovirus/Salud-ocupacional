import { FORM_EO_RISK_GROUPS, formEoRiskKey } from './formEo2025ClinicalHistory';

// =============================================================================
// PLANTILLAS Y PREFERENCIAS LOCALES PARA F.E.M.O. (0 lecturas/escrituras Firebase)
//   - Configuración de nombre de archivo base + sufijo + autoguardado en carpeta
//   - Opciones predeterminadas Sección G (Factores de riesgo: Obrero, Supervisor, etc.)
//   - Opciones predeterminadas Sección M (Recomendaciones y/o tratamiento)
//   - Catálogo local CIE-10 adicional (se combina con diagnosisCatalog del sistema)
// =============================================================================

export interface FemoFilenamePrefs {
  baseName: string;
  extraSuffix: string;
  autoSaveToFolder: boolean;
}

export interface FemoRiskPreset {
  id: string;
  name: string;
  marks: Record<string, boolean>;
  builtIn?: boolean;
}

export interface FemoRecommendationPreset {
  id: string;
  label: string;
  text: string;
  builtIn?: boolean;
}

export interface Cie10Entry {
  code: string;
  desc: string;
}

const KEY_FILENAME = 'pecs_femo_filename_prefs_v1';
const KEY_RISK_PRESETS = 'pecs_femo_risk_presets_v1';
const KEY_REC_PRESETS = 'pecs_femo_rec_presets_v1';
const KEY_CIE_CUSTOM = 'pecs_femo_cie10_custom_v1';

// Helper to match risk items by text so built-in presets stay accurate regardless of index changes
function buildMarksByLabels(
  specs: Array<{ catIncludes?: string; labelIncludes: string; cols?: number[] }>
): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  FORM_EO_RISK_GROUPS.forEach((group, gIdx) => {
    const gCat = (group.category || '').toUpperCase();
    group.items.forEach((item, iIdx) => {
      const lbl = (item.label || '').toLowerCase();
      specs.forEach((sp) => {
        if (sp.catIncludes && !gCat.includes(sp.catIncludes.toUpperCase())) return;
        if (lbl.includes(sp.labelIncludes.toLowerCase())) {
          (sp.cols || [1]).forEach((c) => {
            out[formEoRiskKey(gIdx, iIdx, c)] = true;
          });
        }
      });
    });
  });
  return out;
}

export function getDefaultFemoRiskPresets(): FemoRiskPreset[] {
  return [
    {
      id: 'preset_obrero',
      name: 'Obrero',
      builtIn: true,
      marks: buildMarksByLabels([
        { labelIncludes: 'temperaturas altas' },
        { labelIncludes: 'ruido' },
        { labelIncludes: 'vibración' },
        { labelIncludes: 'caída de objetos' },
        { labelIncludes: 'caídas al mismo nivel' },
        { labelIncludes: 'caídas a diferente nivel' },
        { labelIncludes: 'cortes' },
        { labelIncludes: 'pinchazos' },
        { labelIncludes: 'polvos' },
        { labelIncludes: 'manejo manual de cargas' },
        { labelIncludes: 'movimiento repetitivos' },
        { labelIncludes: 'posturas forzadas' },
        { labelIncludes: 'exposición a vectores' },
      ]),
    },
    {
      id: 'preset_supervisor',
      name: 'Supervisor',
      builtIn: true,
      marks: buildMarksByLabels([
        { labelIncludes: 'temperaturas altas' },
        { labelIncludes: 'ruido' },
        { labelIncludes: 'caídas al mismo nivel' },
        { labelIncludes: 'atropellamientos' },
        { labelIncludes: 'choques' },
        { labelIncludes: 'trabajos con pvd' },
        { labelIncludes: 'alta responsabilidad' },
        { labelIncludes: 'sobrecarga laboral' },
        { labelIncludes: 'supervisión y estilos' },
        { labelIncludes: 'minuciosidad' },
        { labelIncludes: 'turnos rotativos' },
      ]),
    },
    {
      id: 'preset_admin',
      name: 'Administrativo',
      builtIn: true,
      marks: buildMarksByLabels([
        { labelIncludes: 'iluminación' },
        { labelIncludes: 'ventilación' },
        { labelIncludes: 'trabajos con pvd' },
        { labelIncludes: 'diseño inadecuado' },
        { labelIncludes: 'movimiento repetitivos' },
        { labelIncludes: 'monotonía' },
        { labelIncludes: 'sobrecarga laboral' },
        { labelIncludes: 'minuciosidad' },
      ]),
    },
    {
      id: 'preset_conductor',
      name: 'Conductor / Operador',
      builtIn: true,
      marks: buildMarksByLabels([
        { labelIncludes: 'ruido' },
        { labelIncludes: 'vibración' },
        { labelIncludes: 'choques' },
        { labelIncludes: 'atropellamientos' },
        { labelIncludes: 'posturas forzadas' },
        { labelIncludes: 'movimiento repetitivos' },
        { labelIncludes: 'turnos rotativos' },
        { labelIncludes: 'alta responsabilidad' },
        { labelIncludes: 'monotonía' },
      ]),
    },
  ];
}

export function getDefaultFemoRecommendationPresets(): FemoRecommendationPreset[] {
  return [
    {
      id: 'rec_epp',
      label: 'Uso de EPP',
      builtIn: true,
      text: 'Uso permanente y adecuado del Equipo de Protección Personal (EPP) asignado según riesgo.',
    },
    {
      id: 'rec_pausas',
      label: 'Pausas activas',
      builtIn: true,
      text: 'Realizar pausas activas y estiramientos musculares cada 2 horas de jornada laboral.',
    },
    {
      id: 'rec_ergonomia',
      label: 'Higiene postural / Cargas',
      builtIn: true,
      text: 'Aplicar técnicas de levantamiento seguro de cargas y mantener higiene postural ergonómica.',
    },
    {
      id: 'rec_hidratacion',
      label: 'Hidratación y protección solar',
      builtIn: true,
      text: 'Mantener adecuada hidratación durante la jornada y uso de protector solar cada 2–3 horas.',
    },
    {
      id: 'rec_dieta',
      label: 'Dieta y actividad física',
      builtIn: true,
      text: 'Adoptar alimentación balanceada baja en azúcares/grasas y realizar actividad física regular (150 min/semana).',
    },
    {
      id: 'rec_control_anual',
      label: 'Control ocupacional anual',
      builtIn: true,
      text: 'Continuar en programa de vigilancia de la salud ocupacional y control médico periódico anual.',
    },
    {
      id: 'rec_oftalmo',
      label: 'Valoración oftalmológica',
      builtIn: true,
      text: 'Se recomienda control y valoración por oftalmología / optometría para actualización de lentes.',
    },
    {
      id: 'rec_nutri',
      label: 'Seguimiento nutricional',
      builtIn: true,
      text: 'Control de peso y seguimiento con nutrición para reducción de riesgo cardiometabólico.',
    },
  ];
}

export const BUILTIN_CIE10_CATALOG: readonly Cie10Entry[] = [
  { code: 'Z00.0', desc: 'Examen médico general' },
  { code: 'Z02.1', desc: 'Examen preempleo' },
  { code: 'Z02.7', desc: 'Extensión de certificado médico' },
  { code: 'Z10.0', desc: 'Examen de salud ocupacional' },
  { code: 'Z73.6', desc: 'Limitación de actividades debido a discapacidad' },
  { code: 'Z34.8', desc: 'Supervisión de otros embarazos normales' },
  { code: 'I10', desc: 'Hipertensión esencial (primaria)' },
  { code: 'E11.9', desc: 'Diabetes mellitus tipo 2 sin complicaciones' },
  { code: 'E66.0', desc: 'Obesidad debida a exceso de calorías' },
  { code: 'E66.9', desc: 'Obesidad, no especificada' },
  { code: 'E78.0', desc: 'Hipercolesterolemia pura' },
  { code: 'E78.5', desc: 'Hiperlipidemia, no especificada' },
  { code: 'M54.5', desc: 'Lumbago no especificado' },
  { code: 'M54.2', desc: 'Cervicalgia' },
  { code: 'M75.1', desc: 'Síndrome del manguito rotador' },
  { code: 'M77.1', desc: 'Epicondilitis lateral' },
  { code: 'G56.0', desc: 'Síndrome del túnel carpiano' },
  { code: 'G47.3', desc: 'Trastornos del sueño / Fatiga laboral' },
  { code: 'H52.1', desc: 'Miopía / Defecto de refracción' },
  { code: 'H52.4', desc: 'Presbicia' },
  { code: 'H90.3', desc: 'Hipoacusia neurosensorial bilateral' },
  { code: 'J00', desc: 'Rinofaringitis aguda (resfriado común)' },
  { code: 'J02.9', desc: 'Faringitis aguda, no especificada' },
  { code: 'J30.4', desc: 'Rinitis alérgica, no especificada' },
  { code: 'K29.7', desc: 'Gastritis, no especificada' },
  { code: 'K58.9', desc: 'Síndrome del intestino irritable sin diarrea' },
  { code: 'R51', desc: 'Cefalea tensional' },
  { code: 'L23.9', desc: 'Dermatitis alérgica de contacto' },
  { code: 'K02.9', desc: 'Caries dental, no especificada' },
  { code: 'I83.9', desc: 'Venas varicosas de los miembros inferiores sin úlcera ni inflamación' },
  { code: 'R73.0', desc: 'Anormalidad de la prueba de tolerancia a la glucosa' },
  { code: 'D50.9', desc: 'Anemia por deficiencia de hierro sin otra especificación' },
  { code: 'N39.0', desc: 'Infección de vías urinarias, sitio no especificado' },
  { code: 'F41.9', desc: 'Trastorno de ansiedad, no especificado' },
  { code: 'T14.9', desc: 'Traumatismo, no especificado' },
];

export function loadFemoFilenamePrefs(): FemoFilenamePrefs {
  try {
    const raw = localStorage.getItem(KEY_FILENAME);
    if (raw) {
      const p = JSON.parse(raw) as Partial<FemoFilenamePrefs>;
      return {
        baseName: typeof p.baseName === 'string' && p.baseName.trim() ? p.baseName : 'F.E.M.O.',
        extraSuffix: typeof p.extraSuffix === 'string' ? p.extraSuffix : '',
        autoSaveToFolder: Boolean(p.autoSaveToFolder),
      };
    }
  } catch {
    // ignore
  }
  return { baseName: 'F.E.M.O.', extraSuffix: '', autoSaveToFolder: true };
}

export function saveFemoFilenamePrefs(prefs: FemoFilenamePrefs): void {
  try {
    localStorage.setItem(KEY_FILENAME, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function loadFemoRiskPresets(): FemoRiskPreset[] {
  try {
    const raw = localStorage.getItem(KEY_RISK_PRESETS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter(
          (p): p is FemoRiskPreset =>
            Boolean(p && typeof p.id === 'string' && typeof p.name === 'string' && p.marks)
        );
      }
    }
  } catch {
    // ignore
  }
  return getDefaultFemoRiskPresets();
}

export function saveFemoRiskPresets(list: FemoRiskPreset[]): void {
  try {
    localStorage.setItem(KEY_RISK_PRESETS, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function loadFemoRecommendationPresets(): FemoRecommendationPreset[] {
  try {
    const raw = localStorage.getItem(KEY_REC_PRESETS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter(
          (p): p is FemoRecommendationPreset =>
            Boolean(
              p &&
                typeof p.id === 'string' &&
                typeof p.label === 'string' &&
                typeof p.text === 'string'
            )
        );
      }
    }
  } catch {
    // ignore
  }
  return getDefaultFemoRecommendationPresets();
}

export function saveFemoRecommendationPresets(list: FemoRecommendationPreset[]): void {
  try {
    localStorage.setItem(KEY_REC_PRESETS, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function loadCustomCie10Entries(): Cie10Entry[] {
  try {
    const raw = localStorage.getItem(KEY_CIE_CUSTOM);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(
            (e): e is Cie10Entry =>
              Boolean(e && typeof e.code === 'string' && typeof e.desc === 'string')
          )
          .map((e) => ({ code: e.code.trim().toUpperCase(), desc: e.desc.trim() }));
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveCustomCie10Entries(list: Cie10Entry[]): void {
  try {
    localStorage.setItem(KEY_CIE_CUSTOM, JSON.stringify(list));
  } catch {
    // ignore
  }
}

/**
 * Parsea una cadena tipo "I10 Hipertensión esencial" o "M54.5 - Lumbago" a { code, desc }.
 */
export function parseCie10String(raw: string): Cie10Entry | null {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  const m = /^([A-Z]\d{2}(?:\.\d{1,2})?)\s*[-–:]?\s*(.+)$/i.exec(clean);
  if (m) {
    return { code: m[1].toUpperCase(), desc: m[2].trim() };
  }
  return null;
}

export function mergeCie10Catalog(
  systemDiagnosisStrings: string[] = [],
  customEntries: Cie10Entry[] = []
): Cie10Entry[] {
  const map = new Map<string, Cie10Entry>();
  const add = (entry: Cie10Entry | null) => {
    if (!entry) return;
    const code = entry.code.trim().toUpperCase();
    const desc = entry.desc.trim();
    if (!code && !desc) return;
    const key = code || desc.toLowerCase();
    if (!map.has(key)) map.set(key, { code, desc });
  };
  customEntries.forEach(add);
  systemDiagnosisStrings.forEach((s) => add(parseCie10String(s)));
  BUILTIN_CIE10_CATALOG.forEach(add);
  return Array.from(map.values());
}
