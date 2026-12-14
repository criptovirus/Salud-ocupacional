import type { AppTab } from '../types/sso';

export interface InductionModuleStep {
  id: string;
  stepNumber: string;
  title: string;
  subtitle: string;
  targetTab?: AppTab;
  requiresEdit?: boolean;
  requiresAdmin?: boolean;
  summary: string;
  actions: string[];
  connections: string[];
  outputs: string[];
}

export const INDUCTION_ROLES_INFO: Array<{
  role: string;
  scope: string;
}> = [
  {
    role: 'Administrador General',
    scope:
      'Acceso total a todos los módulos, gestión de usuarios/roles, personalización de etiquetas del menú, protocolos médicos y vaciado/mantenimiento de registros.',
  },
  {
    role: 'Médico Ocupacional / Evaluador SSO',
    scope:
      'Puede crear, editar y sincronizar registros clínicos, certificados, atenciones MD-19, vacunas, grupos prioritarios, botiquines, inventario, historia clínica y áreas.',
  },
  {
    role: 'Solo Consulta (Supervisor)',
    scope:
      'Visualización completa de indicadores, expedientes, alertas y descarga de reportes PDF/Excel sin modificar datos ni emitir cambios.',
  },
];

export const INDUCTION_MODULES: InductionModuleStep[] = [
  {
    id: 'welcome',
    stepNumber: '00',
    title: 'Bienvenida, Roles y Navegación',
    subtitle: 'Cómo está organizado el Sistema Documental SSO',
    summary:
      'La plataforma centraliza la gestión de salud y seguridad ocupacional en la nube (Firebase) con respaldo local automático en tu navegador.',
    actions: [
      'Menú lateral izquierdo: navega entre los módulos clínicos, operativos y administrativos.',
      'Reordenar menú: usa el botón "Ordenar" o arrastra cualquier apartado en la barra lateral para adaptarlo a tu flujo de trabajo.',
      'Barra superior: ajusta el tamaño de letra global (12px–22px), alterna Modo Claro/Oscuro y verifica el estado de sincronización en la nube.',
      'Edición de etiquetas (Administrador): permite renombrar los apartados del menú izquierdo según la nomenclatura interna.',
    ],
    connections: [
      'Todos los cambios autorizados se guardan localmente y se sincronizan en tiempo real con Firebase para todo el equipo.',
      'Los trabajadores del directorio sirven como base común para certificados, atenciones, vacunas, grupos prioritarios e historia clínica.',
    ],
    outputs: [
      'Sincronización automática multi-dispositivo',
      'Control de acceso por rol (Administrador, Médico/SSO y Solo Consulta)',
    ],
  },
  {
    id: 'dashboard',
    stepNumber: '01',
    title: 'Dashboard SSO',
    subtitle: 'Resumen ejecutivo y vigencia de certificados',
    targetTab: 'dashboard',
    summary:
      'Panel principal para supervisar certificados de aptitud médica emitidos, estados de vigencia, alertas de vencimiento y accesos rápidos a edición o descarga.',
    actions: [
      'Filtra certificados por trabajador, cédula, tipo de riesgo, aptitud o estado (vigente, próximo a vencer o vencido).',
      'Visualiza métricas clave de cumplimiento y accede a vista previa o reemisión de certificados.',
      'Descarga directamente el certificado PDF individual o la base completa en Excel.',
    ],
    connections: [
      'Se alimenta directamente de los certificados emitidos en "Certificados Alto Riesgo".',
      'Muestra alertas preventivas antes del vencimiento de evaluaciones médicas.',
    ],
    outputs: [
      'Vista previa e impresión de certificados PDF',
      'Exportación tabular a Excel (.xlsx)',
    ],
  },
  {
    id: 'certificate-form',
    stepNumber: '02',
    title: 'Certificados de Alto Riesgo',
    subtitle: 'Evaluaciones médicas para Eléctrico, Alturas y Confinados',
    targetTab: 'certificate-form',
    requiresEdit: true,
    summary:
      'Emite certificados ocupacionales específicos por riesgo evaluado, con registro de signos vitales, protocolo de evaluación médica y dictamen de aptitud.',
    actions: [
      'Selecciona un trabajador existente del directorio para autocompletar cédula, cargo y área, o ingresa datos nuevos.',
      'Elige el tipo de riesgo (Eléctrico, Trabajos en Alturas >= 1.80 m, Espacios Confinados) y la vigencia (incluyendo vigencia de 1 día cuando aplique).',
      'Registra signos vitales (PA, FC, FR, SpO2, glucemia, peso), selecciona los ítems médicos del protocolo y define la aptitud con restricciones u observaciones.',
    ],
    connections: [
      'Actualiza o crea automáticamente la ficha del trabajador en el Directorio de Trabajadores.',
      'Si registras peso, el dato se incorpora al historial cronológico de antropometría en Historia Clínica.',
    ],
    outputs: [
      'Certificado PDF oficial PECS-AR con dictamen codificado por color',
      'Registro histórico auditable en Dashboard SSO',
    ],
  },
  {
    id: 'morbidity',
    stepNumber: '03',
    title: 'Morbilidad MD-19',
    subtitle: 'Registro diario y matriz mensual de atenciones médicas',
    targetTab: 'morbidity',
    summary:
      'Controla cada atención médica ocupacional, diagnósticos CIE-10, días de reposo, antropometría de consulta y vacunación aplicada durante la atención.',
    actions: [
      'Registra atenciones médicas vinculando fecha, trabajador, área operativa, tipo de contingencia, diagnóstico CIE-10, medicación y días de permiso/reposo.',
      'Ingresa opcionalmente peso, talla y cintura abdominal en la consulta; el sistema calcula el IMC e Índice Cintura/Talla.',
      'Marca vacunas aplicadas en consulta (con dosis, lote y responsable) y filtra la matriz mensual por mes, empresa o área.',
    ],
    connections: [
      'Las vacunas marcadas en MD-19 se sincronizan automáticamente con el módulo de Inmunizaciones.',
      'Los datos antropométricos ingresados actualizan el Registro Cronológico de Antropometría en Historia Clínica.',
    ],
    outputs: [
      'Matriz estadística mensual MD-19 en PDF y Excel',
      'Trazabilidad clínica vinculada al expediente del trabajador',
    ],
  },
  {
    id: 'immunizations',
    stepNumber: '04',
    title: 'Inmunizaciones',
    subtitle: 'Esquemas de vacunación, lotes y dosis próximas',
    targetTab: 'immunizations',
    summary:
      'Gestiona el esquema de vacunación del personal activo y retirado, controlando dosis aplicadas, fechas programadas, lotes, responsables e institución.',
    actions: [
      'Registra o actualiza fechas de cada dosis del esquema vacunal junto con su N° de lote, aplicador e institución.',
      'Configura el catálogo de vacunas y dosis del esquema según las campañas vigentes.',
      'Identifica rápidamente esquemas completos, incompletos o con dosis próximas/vencidas.',
    ],
    connections: [
      'Genera recordatorios automáticos en el módulo Pendientes cuando una dosis está próxima o vencida.',
      'Aparece integrado en la Historia Clínica Individual y ficha PDF de vacunación (PECS-SSA-DM-16).',
    ],
    outputs: [
      'Ficha Individual de Vacunación en PDF',
      'Matriz consolidada de cobertura vacunal en Excel',
    ],
  },
  {
    id: 'priority-groups',
    stepNumber: '05',
    title: 'Grupos Prioritarios',
    subtitle: 'Seguimiento clínico de personal vulnerable o crónico',
    targetTab: 'priority-groups',
    summary:
      'Lleva el control médico periódico de trabajadores pertenecientes a grupos prioritarios (embarazo, lactancia, discapacidad, patologías crónicas, adulto mayor, etc.).',
    actions: [
      'Asigna categoría prioritaria, diagnósticos, controles médicos periódicos, medicación, peso, talla y cintura abdominal.',
      'Programa la fecha del próximo control médico y registra observaciones clínicas de seguimiento.',
      'Personaliza el catálogo de grupos prioritarios y diagnósticos frecuentes.',
    ],
    connections: [
      'Los próximos controles programados crean alertas automáticas en Pendientes.',
      'Actualiza el registro de antropometría y se consolida en la Historia Clínica del trabajador.',
    ],
    outputs: [
      'Reportes filtrados de población prioritaria en Excel/PDF',
      'Alertas tempranas de controles médicos vencidos o por vencer',
    ],
  },
  {
    id: 'pending-tasks',
    stepNumber: '06',
    title: 'Pendientes y Centro de Alertas',
    subtitle: 'Actividades operativas, notas rápidas y vencimientos clínicos',
    targetTab: 'pending-tasks',
    summary:
      'Organiza tareas del departamento médico/SSO por secciones, subsecciones y responsables, integrando alertas automáticas de vacunas, controles y botiquines.',
    actions: [
      'Crea secciones, subsecciones y actividades con fecha límite, responsable del equipo y porcentaje de avance.',
      'Utiliza las Notas Rápidas para recordatorios breves del día a día.',
      'Consulta la pestaña de recordatorios clínicos y vencimientos para atender casos prioritarios sin salir del panel.',
    ],
    connections: [
      'Sincroniza automáticamente las novedades y reposiciones pendientes de Botiquines.',
      'Muestra el contador de alertas urgentes directamente en la insignia roja del menú lateral.',
    ],
    outputs: [
      'Tablero unificado de seguimiento SSO',
      'Lista priorizada de vencimientos médicos y operativos',
    ],
  },
  {
    id: 'botiquines',
    stepNumber: '07',
    title: 'Botiquines',
    subtitle: 'Inspecciones, caducidades y reposición inmediata',
    targetTab: 'botiquines',
    summary:
      'Administra el catálogo de botiquines fijos y vehiculares (placas/ubicaciones), ejecuta inspecciones de stock físico y controla caducidades.',
    actions: [
      'Selecciona un botiquín pendiente de inspección o edita una inspección ya realizada (sin duplicar inspecciones existentes).',
      'Ajusta la cantidad física encontrada de cada insumo del catálogo; las observaciones calculan automáticamente las unidades faltantes.',
      'Revisa el Centro de Alertas de Reposición Inmediata y Caducidades (incluyendo botiquines sin novedad para el reporte).',
    ],
    connections: [
      'Las novedades de faltantes o caducados se sincronizan automáticamente con la sección Botiquines en Pendientes.',
      'Sus ubicaciones y placas aparecen como destinos sugeridos en el módulo de Inventario.',
    ],
    outputs: [
      'Actas de inspección PECS-RE-SSA-09 en PDF',
      'Reporte de reposición inmediata y caducidades',
    ],
  },
  {
    id: 'inventory',
    stepNumber: '08',
    title: 'Inventario de Insumos',
    subtitle: 'Existencias, entradas, salidas y destinos de despacho',
    targetTab: 'inventory',
    summary:
      'Controla el almacén de insumos médicos y material de curación registrando cada entrada, salida, fecha/hora exacta y el lugar al que se dirige cada despacho.',
    actions: [
      'Crea insumos en el catálogo con stock inicial, stock mínimo, unidad, lote, caducidad y ubicación en bodega (o carga la base de botiquín con stock 0).',
      'Registra Entradas (reposición/compras) y Salidas indicando fecha, hora, cantidad, responsable y Lugar de Destino (áreas, botiquines o nuevos destinos).',
      'Consulta Existencias con alertas de stock bajo/caducidad, el historial cronológico en Entradas y Salidas y el resumen agrupado en Salidas por Lugar.',
    ],
    connections: [
      'Sugiere automáticamente lugares de destino desde Empresas y Áreas, Botiquines e historial previo.',
      'Permite anular movimientos erróneos revirtiendo automáticamente el stock disponible.',
    ],
    outputs: [
      'PDF individual por pestaña (Existencias, Entradas y Salidas, Salidas por Lugar) y PDF Completo',
      'Libro Excel de 3 hojas listo para auditoría',
    ],
  },
  {
    id: 'workers-history',
    stepNumber: '09',
    title: 'Directorio e Historia Clínica',
    subtitle: 'Expediente unificado, antropometría y documentos clínicos',
    targetTab: 'clinical-history',
    summary:
      'Centraliza la información de cada trabajador en un directorio maestro y su Historia Clínica integral con documentos adjuntos y evolución antropométrica.',
    actions: [
      'En Directorio de Trabajadores: gestiona datos personales, cédula, cargo, empresa, área, estado (activo/retirado) e importación masiva.',
      'En Historia Clínica: visualiza certificados, atenciones MD-19, vacunas, grupos prioritarios y el Registro Cronológico unificado de Antropometría (peso, talla, cintura abdominal e Índice Cintura/Talla con interpretación de riesgo cardiometabólico).',
      'Adjunta, previsualiza y descarga documentos clínicos asociados directamente al expediente del trabajador.',
    ],
    connections: [
      'Consolida automáticamente los datos antropométricos registrados desde Morbilidad MD-19, Grupos Prioritarios, Certificados o Historia Clínica sin duplicar información.',
      'Impide eliminar trabajadores que posean historial clínico activo, permitiendo marcarlos como "Retirado".',
    ],
    outputs: [
      'Historia Clínica Individual completa en PDF',
      'Previsualización y descarga directa de documentos adjuntos',
    ],
  },
  {
    id: 'areas-users',
    stepNumber: '10',
    title: 'Empresas, Áreas y Usuarios',
    subtitle: 'Estructura organizacional y administración de accesos',
    targetTab: 'operational-areas',
    summary:
      'Define las empresas y áreas operativas que alimentan los selectores de toda la aplicación, y administra los usuarios autorizados (exclusivo Administrador).',
    actions: [
      'En Empresas y Áreas: crea y organiza empresas y sus áreas operativas para mantener catálogos limpios y uniformes.',
      'En Gestión de Usuarios (solo Administrador): asigna roles (Administrador, Médico, Evaluador SSO, Solo Consulta) y habilita o deshabilita accesos.',
      'Usa el ícono de llave en la parte inferior izquierda para cambiar tu nombre visible o solicitar restablecimiento de contraseña.',
    ],
    connections: [
      'Las áreas configuradas actualizan los selectores en Directorio, MD-19, Certificados e Inventario.',
      'Los usuarios activos alimentan el directorio de responsables asignables en Pendientes.',
    ],
    outputs: [
      'Catálogo unificado de empresas y áreas',
      'Control seguro de permisos por usuario',
    ],
  },
];
