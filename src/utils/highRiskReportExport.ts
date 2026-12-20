import type { Border, Borders, Cell, Fill, Workbook, Worksheet } from 'exceljs';
import {
  BASE_PROTOCOLS,
  MONTHS,
  normalizeCedulaInput,
  type AptitudeStatus,
  type CertificateRecord,
  type WorkerProfile,
} from '../types/sso';
import {
  getBrandConfig,
  getCertReportCodeWithRev,
  getEffectiveLogoDataUrl,
  sanitizeFilenameToken,
} from './brandingConfig';
import {
  formatDateToDDMMYYYY,
  getNowHHMM,
  getTodayISO,
} from './morbidityHelpers';
import { renderChartToDataUrl } from './pdfChartRenderer';

export interface HighRiskReportPayload {
  records: CertificateRecord[];
  workers?: WorkerProfile[];
  filterLabel?: string;
  monthLabel?: string;
  areaLabel?: string;
  generatedBy?: string;
  documentCode?: string;
}

export interface HighRiskAreaRow {
  key: string;
  area: string;
  electrico: number;
  alturas: number;
  confinados: number;
  totalCerts: number;
  totalRisks: number;
  pct: number;
}

export interface HighRiskMonthRow {
  ym: string;
  label: string;
  byArea: Record<string, number>;
  electrico: number;
  alturas: number;
  confinados: number;
  totalCerts: number;
  totalRisks: number;
}

export interface HighRiskWorkerRow {
  key: string;
  workerId: string;
  workerName: string;
  workerRole: string;
  totalCerts: number;
  totalRiskTasks: number;
  electricoCount: number;
  alturasCount: number;
  confinadosCount: number;
  activities: string[];
  latestIssueDate: string;
  latestAptitude: AptitudeStatus;
}

export interface HighRiskCompanyRow {
  company: string;
  totalCerts: number;
  electrico: number;
  alturas: number;
  confinados: number;
  aptos: number;
  restricciones: number;
  noApto: number;
}

export interface HighRiskReportStats {
  totalCerts: number;
  totalRiskTasks: number;
  el: number;
  al: number;
  cf: number;
  aptos: number;
  aptosVigentes: number;
  aptosPct: number;
  restricciones: number;
  noApto: number;
  vigentes: number;
  porVencer: number;
  vencidos: number;
  areaRows: HighRiskAreaRow[];
  activeAreaColumns: string[];
  monthRows: HighRiskMonthRow[];
  workerRows: HighRiskWorkerRow[];
  companyRows: HighRiskCompanyRow[];
  topWorker: HighRiskWorkerRow | null;
  bottomWorker: HighRiskWorkerRow | null;
  avgCerts: string;
  workersWithoutCerts: number;
}

function safeStr(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, ' ')
    .trim();
}

function normalizeArea(raw?: string): string {
  const clean = String(raw || '').trim();
  return clean || 'Sin área asignada';
}

function formatYearMonth(ym: string): string {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || 'Sin fecha';
  const [year, monthCode] = ym.split('-');
  const found = MONTHS.find((m) => m.code === monthCode);
  return found ? `${found.name} ${year}` : ym;
}

function calcDaysUntil(expiryDate?: string): number {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return -999;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const exp = new Date(`${expiryDate}T00:00:00`);
  if (Number.isNaN(exp.getTime())) return -999;
  return Math.ceil((exp.getTime() - now.getTime()) / 86400000);
}

function getValidityLabel(expiryDate?: string): string {
  if (!expiryDate) return 'Sin fecha';
  const d = calcDaysUntil(expiryDate);
  if (d < 0) return `Vencido (${Math.abs(d)}d)`;
  if (d <= 30) return `Por vencer (${d}d)`;
  return `Vigente (${d}d)`;
}

function formatRisksShort(risks: string[] | undefined): string {
  if (!Array.isArray(risks) || risks.length === 0) return '—';
  return risks
    .map((rk) => BASE_PROTOCOLS[rk as keyof typeof BASE_PROTOCOLS]?.shortLabel || rk)
    .join(', ');
}

export function computeHighRiskReportStats(
  records: CertificateRecord[],
  workers: WorkerProfile[] = []
): HighRiskReportStats {
  let el = 0;
  let al = 0;
  let cf = 0;
  let aptos = 0;
  let aptosVigentes = 0;
  let restricciones = 0;
  let noApto = 0;
  let vigentes = 0;
  let porVencer = 0;
  let vencidos = 0;

  const areaMap = new Map<string, Omit<HighRiskAreaRow, 'pct'>>();
  const monthMap = new Map<string, HighRiskMonthRow>();
  const workerMap = new Map<string, HighRiskWorkerRow>();
  const companyMap = new Map<string, HighRiskCompanyRow>();

  records.forEach((r) => {
    const rList = r.risks || [];
    const hasEl = rList.includes('electrico');
    const hasAl = rList.includes('alturas');
    const hasCf = rList.includes('confinados');
    const taskCount = (hasEl ? 1 : 0) + (hasAl ? 1 : 0) + (hasCf ? 1 : 0);

    if (hasEl) el += 1;
    if (hasAl) al += 1;
    if (hasCf) cf += 1;

    const d = calcDaysUntil(r.expiryDate);
    if (d < 0) vencidos += 1;
    else if (d <= 30) porVencer += 1;
    else vigentes += 1;

    if (r.aptitude === 'APTO') {
      aptos += 1;
      if (d >= 0) aptosVigentes += 1;
    } else if (r.aptitude === 'APTO CON RESTRICCIONES') {
      restricciones += 1;
    } else {
      noApto += 1;
    }

    // Area aggregation
    const areaLabel = normalizeArea(r.projectArea);
    const areaKey = areaLabel.toUpperCase();
    const aRow = areaMap.get(areaKey) || {
      key: areaKey,
      area: areaLabel,
      electrico: 0,
      alturas: 0,
      confinados: 0,
      totalCerts: 0,
      totalRisks: 0,
    };
    aRow.totalCerts += 1;
    if (hasEl) aRow.electrico += 1;
    if (hasAl) aRow.alturas += 1;
    if (hasCf) aRow.confinados += 1;
    aRow.totalRisks += taskCount;
    areaMap.set(areaKey, aRow);

    // Month aggregation
    const rawYm = (r.issueDate || '').slice(0, 7);
    const ym = /^\d{4}-\d{2}$/.test(rawYm) ? rawYm : 'SIN_FECHA';
    const mRow = monthMap.get(ym) || {
      ym,
      label: ym === 'SIN_FECHA' ? 'Sin fecha' : formatYearMonth(ym),
      byArea: {},
      electrico: 0,
      alturas: 0,
      confinados: 0,
      totalCerts: 0,
      totalRisks: 0,
    };
    mRow.totalCerts += 1;
    mRow.byArea[areaLabel] = (mRow.byArea[areaLabel] || 0) + 1;
    if (hasEl) mRow.electrico += 1;
    if (hasAl) mRow.alturas += 1;
    if (hasCf) mRow.confinados += 1;
    mRow.totalRisks += taskCount;
    monthMap.set(ym, mRow);

    // Worker aggregation
    const normId = normalizeCedulaInput(r.workerId);
    const cleanName = (r.workerName || 'SIN NOMBRE').trim();
    const wKey = normId || cleanName.toUpperCase();
    if (wKey) {
      const wRow = workerMap.get(wKey) || {
        key: wKey,
        workerId: normId || r.workerId || '—',
        workerName: cleanName,
        workerRole: r.workerRole || '—',
        totalCerts: 0,
        totalRiskTasks: 0,
        electricoCount: 0,
        alturasCount: 0,
        confinadosCount: 0,
        activities: [],
        latestIssueDate: '',
        latestAptitude: r.aptitude,
      };
      wRow.totalCerts += 1;
      wRow.totalRiskTasks += taskCount;
      if (hasEl) wRow.electricoCount += 1;
      if (hasAl) wRow.alturasCount += 1;
      if (hasCf) wRow.confinadosCount += 1;
      const act = (r.activityToPerform || '').trim();
      if (act && !wRow.activities.includes(act)) wRow.activities.push(act);
      if ((r.issueDate || '') >= wRow.latestIssueDate) {
        wRow.latestIssueDate = r.issueDate || '';
        wRow.latestAptitude = r.aptitude;
        if (r.workerRole) wRow.workerRole = r.workerRole;
      }
      workerMap.set(wKey, wRow);
    }

    // Company aggregation
    const companyName = (r.companyName || 'Sin empresa').trim();
    const cKey = companyName.toUpperCase();
    const cRow = companyMap.get(cKey) || {
      company: companyName,
      totalCerts: 0,
      electrico: 0,
      alturas: 0,
      confinados: 0,
      aptos: 0,
      restricciones: 0,
      noApto: 0,
    };
    cRow.totalCerts += 1;
    if (hasEl) cRow.electrico += 1;
    if (hasAl) cRow.alturas += 1;
    if (hasCf) cRow.confinados += 1;
    if (r.aptitude === 'APTO') cRow.aptos += 1;
    else if (r.aptitude === 'APTO CON RESTRICCIONES') cRow.restricciones += 1;
    else cRow.noApto += 1;
    companyMap.set(cKey, cRow);
  });

  const totalCerts = records.length;
  const areaRows: HighRiskAreaRow[] = Array.from(areaMap.values())
    .sort(
      (a, b) =>
        b.totalCerts - a.totalCerts ||
        b.totalRisks - a.totalRisks ||
        a.area.localeCompare(b.area)
    )
    .map((row) => ({
      ...row,
      pct: totalCerts > 0 ? Math.round((row.totalCerts / totalCerts) * 100) : 0,
    }));

  const activeAreaColumns = Array.from(
    new Set(records.map((r) => normalizeArea(r.projectArea)))
  ).sort((a, b) => a.localeCompare(b));

  const monthRows = Array.from(monthMap.values()).sort((a, b) =>
    b.ym.localeCompare(a.ym)
  );

  const workerRows = Array.from(workerMap.values()).sort(
    (a, b) =>
      b.totalCerts - a.totalCerts ||
      b.totalRiskTasks - a.totalRiskTasks ||
      a.workerName.localeCompare(b.workerName)
  );

  const companyRows = Array.from(companyMap.values()).sort(
    (a, b) => b.totalCerts - a.totalCerts || a.company.localeCompare(b.company)
  );

  const evaluatedKeys = new Set(workerRows.map((w) => w.key));
  const workersWithoutCerts = workers.filter((w) => {
    const k =
      normalizeCedulaInput(w.workerId) ||
      (w.workerName || '').trim().toUpperCase();
    return (w.estado || 'Activo') !== 'Retirado' && k && !evaluatedKeys.has(k);
  }).length;

  return {
    totalCerts,
    totalRiskTasks: el + al + cf,
    el,
    al,
    cf,
    aptos,
    aptosVigentes,
    aptosPct: totalCerts > 0 ? Math.round((aptosVigentes / totalCerts) * 100) : 0,
    restricciones,
    noApto,
    vigentes,
    porVencer,
    vencidos,
    areaRows,
    activeAreaColumns,
    monthRows,
    workerRows,
    companyRows,
    topWorker: workerRows[0] || null,
    bottomWorker: workerRows.length > 0 ? workerRows[workerRows.length - 1] : null,
    avgCerts:
      workerRows.length > 0
        ? (totalCerts / workerRows.length).toFixed(1)
        : '0.0',
    workersWithoutCerts,
  };
}

function resolveDocCode(payload: HighRiskReportPayload): string {
  const manual = (payload.documentCode || '').trim();
  if (manual) return manual;
  return getCertReportCodeWithRev(getBrandConfig());
}

function resolveScopeText(payload: HighRiskReportPayload): string {
  if (payload.filterLabel && payload.filterLabel.trim()) {
    return payload.filterLabel.trim();
  }
  const parts: string[] = [];
  if (payload.monthLabel) parts.push(`Mes: ${payload.monthLabel}`);
  if (payload.areaLabel) parts.push(`Área: ${payload.areaLabel}`);
  return parts.length > 0 ? parts.join('  |  ') : 'Todos los meses · Todas las áreas';
}

export async function generateHighRiskReportPdf(
  payload: HighRiskReportPayload
): Promise<void> {
  const [{ default: JsPDF }, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableMod.default;
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const m = 12;
  const contentW = pageW - m * 2;
  const todayIso = getTodayISO();
  const brand = getBrandConfig();
  const logoUrl = getEffectiveLogoDataUrl(brand, true);
  const docCode = resolveDocCode(payload);
  const scopeText = resolveScopeText(payload);
  const stats = computeHighRiskReportStats(payload.records, payload.workers || []);

  // Header Banner (branded logo box + navy banner)
  const bannerH = 26;
  const logoBoxW = logoUrl ? 46 : 0;
  if (logoUrl) {
    doc.setFillColor(255, 255, 255);
    doc.rect(m, 10, logoBoxW, bannerH, 'F');
    doc.setFillColor(11, 37, 69);
    doc.rect(m + logoBoxW, 10, contentW - logoBoxW, bannerH, 'F');
    doc.setDrawColor(11, 37, 69);
    doc.setLineWidth(0.35);
    doc.rect(m, 10, contentW, bannerH, 'S');
    doc.line(m + logoBoxW, 10, m + logoBoxW, 10 + bannerH);
    try {
      const fmt =
        logoUrl.startsWith('data:image/jpeg') || logoUrl.startsWith('data:image/jpg')
          ? 'JPEG'
          : 'PNG';
      const maxImgW = logoBoxW - 6;
      const maxImgH = bannerH - 6;
      doc.addImage(logoUrl, fmt, m + 3, 13, maxImgW, maxImgH, undefined, 'FAST');
    } catch {
      // ignore logo rendering errors
    }
  } else {
    doc.setFillColor(11, 37, 69);
    doc.roundedRect(m, 10, contentW, bannerH, 2, 2, 'F');
  }

  const textX = m + logoBoxW + 5;
  const textMaxW = contentW - logoBoxW - 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.8);
  doc.setTextColor(255, 255, 255);
  doc.text('INFORME ESTADÍSTICO DE TRABAJOS DE ALTO RIESGO', textX, 17.5, {
    maxWidth: textMaxW,
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(167, 243, 208);
  const metaLine = [
    brand.companyName,
    `Emisión: ${formatDateToDDMMYYYY(todayIso)} ${getNowHHMM()}`,
    docCode ? `Código: ${docCode}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  doc.text(safeStr(metaLine), textX, 23.5, { maxWidth: textMaxW });
  doc.setFontSize(7.3);
  doc.setTextColor(226, 232, 240);
  doc.text(
    safeStr(
      `Alcance: ${scopeText}${payload.generatedBy ? `  |  Elaborado por: ${payload.generatedBy}` : ''}`
    ),
    textX,
    29.5,
    { maxWidth: textMaxW }
  );

  let y = 42;
  const getLastY = () =>
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 16) {
      doc.addPage();
      y = 14;
    }
  };

  // Section 1: Consolidado Mensual por Tipo de Riesgo (FIRST)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(11, 37, 69);
  doc.text('1. Consolidado Mensual por Tipo de Riesgo', m, y);
  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 7.8, cellPadding: 2, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255], fontSize: 7.4 },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'center' },
      3: { halign: 'center' },
      4: { halign: 'center', fontStyle: 'bold' },
      5: { halign: 'center' },
    },
    head: [['Mes', 'Eléctrico', 'Alturas', 'Confinados', 'Total Cert.', 'Total Riesgos']],
    body:
      stats.monthRows.length === 0
        ? [['Sin registros mensuales.', '', '', '', '', '']]
        : stats.monthRows.map((mr) => [
            safeStr(mr.label),
            `${mr.electrico}`,
            `${mr.alturas}`,
            `${mr.confinados}`,
            `${mr.totalCerts}`,
            `${mr.totalRisks}`,
          ]),
    foot:
      stats.monthRows.length > 0
        ? [
            [
              'TOTAL GENERAL',
              `${stats.el}`,
              `${stats.al}`,
              `${stats.cf}`,
              `${stats.totalCerts}`,
              `${stats.totalRiskTasks}`,
            ],
          ]
        : undefined,
    footStyles: { fillColor: [226, 232, 240], textColor: [15, 23, 42], fontStyle: 'bold' },
  });
  y = getLastY() + 6;

  // Section 2: KPIs
  ensureSpace(26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(11, 37, 69);
  doc.text('2. Resumen Ejecutivo e Indicadores', m, y);
  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2.6, halign: 'center', textColor: [15, 23, 42] },
    headStyles: { fillColor: [241, 245, 249], textColor: [51, 65, 85], fontSize: 7.2 },
    head: [
      [
        'Total Certificados',
        'Total Riesgos',
        'Aptos Vigentes',
        'Restr. / No Aptos',
        'Vig. / x Vencer / Venc.',
      ],
    ],
    body: [
      [
        `${stats.totalCerts}`,
        `${stats.totalRiskTasks} (${stats.el}E · ${stats.al}A · ${stats.cf}C)`,
        `${stats.aptosVigentes} (${stats.aptosPct}%)`,
        `${stats.restricciones} / ${stats.noApto}`,
        `${stats.vigentes} / ${stats.porVencer} / ${stats.vencidos}`,
      ],
    ],
  });
  y = getLastY() + 6;

  // Section 3: By Operational Area
  ensureSpace(34);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(11, 37, 69);
  doc.text('3. Trabajos de Alto Riesgo por Área Operativa', m, y);
  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 7.8, cellPadding: 2, textColor: [15, 23, 42] },
    headStyles: { fillColor: [11, 37, 69], textColor: [255, 255, 255], fontSize: 7.4 },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'center' },
      3: { halign: 'center' },
      4: { halign: 'center', fontStyle: 'bold' },
      5: { halign: 'center' },
      6: { halign: 'right' },
    },
    head: [['Área Operativa', 'Eléctrico', 'Alturas', 'Confinados', 'Certificados', 'Riesgos', '%']],
    body:
      stats.areaRows.length === 0
        ? [['Sin registros para el filtro seleccionado.', '', '', '', '', '', '']]
        : stats.areaRows.map((a) => [
            safeStr(a.area),
            `${a.electrico}`,
            `${a.alturas}`,
            `${a.confinados}`,
            `${a.totalCerts}`,
            `${a.totalRisks}`,
            `${a.pct}%`,
          ]),
    foot:
      stats.areaRows.length > 0
        ? [
            [
              'TOTAL GENERAL',
              `${stats.el}`,
              `${stats.al}`,
              `${stats.cf}`,
              `${stats.totalCerts}`,
              `${stats.totalRiskTasks}`,
              '100%',
            ],
          ]
        : undefined,
    footStyles: { fillColor: [226, 232, 240], textColor: [15, 23, 42], fontStyle: 'bold' },
  });
  y = getLastY() + 6;

  // Section 4: Worker Ranking & Coverage
  ensureSpace(34);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(11, 37, 69);
  doc.text('4. Estadística por Trabajador y Cobertura de Personal', m, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  const summaryLine = [
    `Trabajadores evaluados: ${stats.workerRows.length}`,
    `Promedio: ${stats.avgCerts} cert./trab.`,
    payload.workers && payload.workers.length > 0
      ? `Activos sin certificado: ${stats.workersWithoutCerts}`
      : '',
    stats.topWorker
      ? `Mayor actividad: ${stats.topWorker.workerName} (${stats.topWorker.totalCerts})`
      : '',
  ]
    .filter(Boolean)
    .join('  ·  ');
  doc.text(safeStr(summaryLine), m, y + 4.5, { maxWidth: contentW });
  autoTable(doc, {
    startY: y + 6.5,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 7.4, cellPadding: 1.8, textColor: [15, 23, 42] },
    headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontSize: 7.1 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      3: { halign: 'center', cellWidth: 14 },
      4: { halign: 'center', cellWidth: 12 },
      5: { halign: 'center', cellWidth: 12 },
      6: { halign: 'center', cellWidth: 12 },
    },
    head: [['#', 'Trabajador', 'Cédula / Cargo', 'Cert.', 'Eléc.', 'Alt.', 'Conf.', 'Últ. Aptitud']],
    body:
      stats.workerRows.length === 0
        ? [['', 'Sin trabajadores evaluados.', '', '', '', '', '', '']]
        : stats.workerRows.map((wr, idx) => [
            `${idx + 1}`,
            safeStr(wr.workerName),
            safeStr(`${wr.workerId} · ${wr.workerRole}`),
            `${wr.totalCerts}`,
            `${wr.electricoCount}`,
            `${wr.alturasCount}`,
            `${wr.confinadosCount}`,
            safeStr(wr.latestAptitude),
          ]),
  });
  y = getLastY() + 6;

  // Section 5: Detailed Certificates List
  ensureSpace(34);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(11, 37, 69);
  doc.text(
    `5. Detalle de Certificados Evaluados (${payload.records.length})`,
    m,
    y
  );
  const sortedRecords = [...payload.records].sort((a, b) =>
    (b.issueDate || '').localeCompare(a.issueDate || '')
  );
  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 6.7, cellPadding: 1.6, textColor: [15, 23, 42] },
    headStyles: { fillColor: [11, 37, 69], textColor: [255, 255, 255], fontSize: 6.7 },
    head: [
      [
        'Registro',
        'Emisión',
        'Vencimiento',
        'Trabajador',
        'Cédula',
        'Área Operativa',
        'Riesgos',
        'Aptitud',
        'Vigencia',
      ],
    ],
    body:
      sortedRecords.length === 0
        ? [['Sin certificados registrados.', '', '', '', '', '', '', '', '']]
        : sortedRecords.map((r) => [
            safeStr(r.regNumber),
            formatDateToDDMMYYYY(r.issueDate || ''),
            formatDateToDDMMYYYY(r.expiryDate || ''),
            safeStr(r.workerName),
            safeStr(r.workerId),
            safeStr(normalizeArea(r.projectArea)),
            safeStr(formatRisksShort(r.risks)),
            safeStr(r.aptitude),
            safeStr(getValidityLabel(r.expiryDate)),
          ]),
  });
  y = getLastY() + 6;

  // Section 6: Visual Charts (AT THE END)
  if (stats.totalCerts > 0) {
    ensureSpace(64);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(11, 37, 69);
    doc.text('6. Gráficos Estadísticos', m, y);
    y += 3;

    const riskChartUrl = renderChartToDataUrl(
      {
        type: 'bar',
        data: {
          labels: ['Riesgo Eléctrico', 'Trabajo en Alturas', 'Espacios Confinados'],
          datasets: [
            {
              label: 'Trabajos evaluados',
              data: [stats.el, stats.al, stats.cf],
              backgroundColor: ['#f59e0b', '#10b981', '#06b6d4'],
              borderRadius: 6,
            },
          ],
        },
        options: {
          plugins: {
            legend: { display: false },
            title: {
              display: true,
              text: 'Distribución por Tipo de Trabajo',
              color: '#0b2545',
              font: { size: 22, weight: 'bold' },
            },
          },
          scales: {
            x: { ticks: { color: '#334155', font: { size: 17 } } },
            y: {
              beginAtZero: true,
              ticks: { precision: 0, color: '#334155', font: { size: 17 } },
            },
          },
        },
      },
      760,
      400
    );

    const aptChartUrl = renderChartToDataUrl(
      {
        type: 'doughnut',
        data: {
          labels: [
            `Apto (${stats.aptos})`,
            `Con Restricc. (${stats.restricciones})`,
            `No Apto (${stats.noApto})`,
          ],
          datasets: [
            {
              data: [stats.aptos, stats.restricciones, stats.noApto],
              backgroundColor: ['#10b981', '#f59e0b', '#ef4444'],
            },
          ],
        },
        options: {
          plugins: {
            title: {
              display: true,
              text: 'Estado de Aptitud Médica',
              color: '#0b2545',
              font: { size: 22, weight: 'bold' },
            },
            legend: {
              position: 'bottom',
              labels: { color: '#334155', font: { size: 16 } },
            },
          },
        },
      },
      760,
      400
    );

    const chartW = (contentW - 6) / 2;
    const chartH = 49;
    if (riskChartUrl) {
      doc.setDrawColor(203, 213, 225);
      doc.rect(m, y, chartW, chartH);
      doc.addImage(riskChartUrl, 'PNG', m + 1, y + 1, chartW - 2, chartH - 2, undefined, 'FAST');
    }
    if (aptChartUrl) {
      doc.setDrawColor(203, 213, 225);
      doc.rect(m + chartW + 6, y, chartW, chartH);
      doc.addImage(
        aptChartUrl,
        'PNG',
        m + chartW + 7,
        y + 1,
        chartW - 2,
        chartH - 2,
        undefined,
        'FAST'
      );
    }
    y += chartH + 6;

    // Stacked top workers chart
    if (stats.workerRows.length > 0) {
      const topRows = stats.workerRows.slice(0, 8);
      const workerChartH = 54;
      ensureSpace(workerChartH + 8);
      const workerChartUrl = renderChartToDataUrl(
        {
          type: 'bar',
          data: {
            labels: topRows.map((wr) =>
              wr.workerName.length > 26
                ? `${wr.workerName.slice(0, 24)}...`
                : wr.workerName
            ),
            datasets: [
              {
                label: 'Eléctrico',
                data: topRows.map((wr) => wr.electricoCount),
                backgroundColor: '#f59e0b',
              },
              {
                label: 'Alturas',
                data: topRows.map((wr) => wr.alturasCount),
                backgroundColor: '#10b981',
              },
              {
                label: 'Confinados',
                data: topRows.map((wr) => wr.confinadosCount),
                backgroundColor: '#06b6d4',
              },
            ],
          },
          options: {
            indexAxis: 'y',
            plugins: {
              title: {
                display: true,
                text: 'Top Trabajadores por Tipo de Trabajo de Alto Riesgo',
                color: '#0b2545',
                font: { size: 22, weight: 'bold' },
              },
              legend: {
                position: 'bottom',
                labels: { color: '#334155', font: { size: 16 } },
              },
            },
            scales: {
              x: {
                stacked: true,
                beginAtZero: true,
                ticks: { precision: 0, color: '#334155', font: { size: 16 } },
              },
              y: {
                stacked: true,
                ticks: { color: '#334155', font: { size: 15 } },
              },
            },
          },
        },
        1180,
        420
      );
      if (workerChartUrl) {
        doc.setDrawColor(203, 213, 225);
        doc.rect(m, y, contentW, workerChartH);
        doc.addImage(
          workerChartUrl,
          'PNG',
          m + 1,
          y + 1,
          contentW - 2,
          workerChartH - 2,
          undefined,
          'FAST'
        );
        y += workerChartH + 7;
      }
    }
  }

  // Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    const footerParts = [
      brand.companyName,
      'Informe Estadístico de Trabajos de Alto Riesgo',
      docCode ? `Código: ${docCode}` : '',
      `Página ${i} de ${totalPages}`,
    ].filter(Boolean);
    doc.text(safeStr(footerParts.join('  ·  ')), pageW / 2, pageH - 6.5, {
      align: 'center',
    });
  }

  const fileTag = sanitizeFilenameToken(brand.companyName, 'SSO');
  doc.save(`Informe_Alto_Riesgo_${fileTag}_${todayIso}.pdf`);
}

// =========================================================================
// EXCEL (.xlsx) INFORME ESTADÍSTICO DE TRABAJOS DE ALTO RIESGO
// =========================================================================

const XL_COLORS = {
  navy: 'FF0B2545',
  teal: 'FF0F766E',
  slate: 'FF334155',
  white: 'FFFFFFFF',
  mintText: 'FFA7F3D0',
  subText: 'FFE2E8F0',
  labelBg: 'FFF1F5F9',
  zebraBg: 'FFF8FAFC',
  totalBg: 'FFE2E8F0',
  border: 'FFCBD5E1',
  okBg: 'FFECFDF5',
  okText: 'FF065F46',
  warnBg: 'FFFFFBEB',
  warnText: 'FFB45309',
  errBg: 'FFFEF2F2',
  errText: 'FFB91C1C',
} as const;

const THIN_SIDE: Partial<Border> = {
  style: 'thin',
  color: { argb: XL_COLORS.border },
};

const ALL_BORDERS: Partial<Borders> = {
  top: THIN_SIDE,
  left: THIN_SIDE,
  bottom: THIN_SIDE,
  right: THIN_SIDE,
};

function solidFill(argb: string): Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

function styleHeaderRow(row: ReturnType<Worksheet['getRow']>, bgArgb: string = XL_COLORS.navy) {
  row.eachCell((cell) => {
    cell.fill = solidFill(bgArgb);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: XL_COLORS.white } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = ALL_BORDERS;
  });
  row.height = 22;
}

function applyRowBorders(
  cell: Cell,
  opts?: { bold?: boolean; align?: 'left' | 'center' | 'right'; bg?: string; color?: string }
) {
  cell.border = ALL_BORDERS;
  cell.font = {
    name: 'Calibri',
    size: 10,
    bold: Boolean(opts?.bold),
    color: { argb: opts?.color || 'FF0F172A' },
  };
  cell.alignment = {
    vertical: 'middle',
    horizontal: opts?.align || 'left',
    wrapText: true,
  };
  if (opts?.bg) cell.fill = solidFill(opts.bg);
}

function addBannerToSheet(
  wb: Workbook,
  ws: Worksheet,
  colCount: number,
  subtitle: string,
  meta: string,
  logoInfo: { imageId: number; natW: number; natH: number } | null
) {
  const endCol = Math.max(2, colCount);
  ws.mergeCells(1, 1, 1, endCol);
  ws.mergeCells(2, 1, 2, endCol);
  ws.mergeCells(3, 1, 3, endCol);

  ws.getRow(1).height = 26;
  ws.getRow(2).height = 18;
  ws.getRow(3).height = 17;

  for (let r = 1; r <= 3; r++) {
    for (let c = 1; c <= endCol; c++) {
      ws.getCell(r, c).fill = solidFill(XL_COLORS.navy);
    }
  }

  const c1 = ws.getCell(1, 1);
  c1.value = 'INFORME ESTADÍSTICO DE CERTIFICADOS DE TRABAJOS DE ALTO RIESGO';
  c1.font = { name: 'Calibri', size: 14, bold: true, color: { argb: XL_COLORS.white } };
  c1.alignment = {
    vertical: 'middle',
    horizontal: logoInfo ? 'center' : 'left',
    indent: logoInfo ? 0 : 1,
  };

  const c2 = ws.getCell(2, 1);
  c2.value = subtitle;
  c2.font = { name: 'Calibri', size: 10, bold: true, color: { argb: XL_COLORS.mintText } };
  c2.alignment = { vertical: 'middle', horizontal: logoInfo ? 'center' : 'left', indent: logoInfo ? 0 : 1 };

  const c3 = ws.getCell(3, 1);
  c3.value = meta;
  c3.font = { name: 'Calibri', size: 9, color: { argb: XL_COLORS.subText } };
  c3.alignment = { vertical: 'middle', horizontal: logoInfo ? 'center' : 'left', indent: logoInfo ? 0 : 1 };

  if (logoInfo) {
    try {
      const boxH = 58;
      const aspect = logoInfo.natW > 0 && logoInfo.natH > 0 ? logoInfo.natW / logoInfo.natH : 3;
      const imgH = Math.min(46, boxH - 12);
      const imgW = Math.min(130, Math.round(imgH * aspect));
      ws.addImage(logoInfo.imageId, {
        tl: { col: 0.08, row: 0.15 },
        ext: { width: imgW, height: imgH },
      });
    } catch {
      // ignore excel image error
    }
    void wb;
  }
}

export async function generateHighRiskReportExcel(
  payload: HighRiskReportPayload
): Promise<void> {
  const ExcelJS = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const brand = getBrandConfig();
  const todayIso = getTodayISO();
  const docCode = resolveDocCode(payload);
  const scopeText = resolveScopeText(payload);
  const stats = computeHighRiskReportStats(payload.records, payload.workers || []);

  wb.creator = payload.generatedBy || brand.companyName;
  wb.created = new Date();

  let logoInfo: { imageId: number; natW: number; natH: number } | null = null;
  const logoUrl = getEffectiveLogoDataUrl(brand, true);
  if (logoUrl && logoUrl.startsWith('data:image/')) {
    try {
      const ext = logoUrl.startsWith('data:image/jpeg') || logoUrl.startsWith('data:image/jpg') ? 'jpeg' : 'png';
      const base64 = logoUrl.split(',')[1];
      if (base64) {
        const dims = await new Promise<{ w: number; h: number }>((resolve) => {
          const img = new Image();
          img.onload = () => resolve({ w: img.naturalWidth || 300, h: img.naturalHeight || 90 });
          img.onerror = () => resolve({ w: 300, h: 90 });
          img.src = logoUrl;
        });
        const imageId = wb.addImage({ base64, extension: ext });
        logoInfo = { imageId, natW: dims.w, natH: dims.h };
      }
    } catch {
      logoInfo = null;
    }
  }

  const bannerSubtitle = [
    brand.companyName,
    docCode ? `Código: ${docCode}` : '',
    `Emisión: ${formatDateToDDMMYYYY(todayIso)} ${getNowHHMM()}`,
  ]
    .filter(Boolean)
    .join('  |  ');
  const bannerMeta = `Alcance: ${scopeText}${payload.generatedBy ? `  |  Elaborado por: ${payload.generatedBy}` : ''}`;

  // -------------------------------------------------------------------------
  // Sheet 1: Consolidado Mensual (FIRST)
  // -------------------------------------------------------------------------
  const monthColsCount = Math.max(7, stats.activeAreaColumns.length + 3);
  const ws2 = wb.addWorksheet('Consolidado Mensual', {
    views: [{ showGridLines: true }],
  });
  ws2.columns = [
    { width: 28 },
    ...Array.from({ length: Math.max(6, stats.activeAreaColumns.length + 2) }, () => ({
      width: 15,
    })),
  ];
  addBannerToSheet(wb, ws2, monthColsCount, bannerSubtitle, bannerMeta, logoInfo);

  ws2.addRow([]);
  const sMes = ws2.addRow(['1. CONSOLIDADO MENSUAL POR ÁREA OPERATIVA']);
  const mesCols = Math.max(6, stats.activeAreaColumns.length + 3);
  ws2.mergeCells(sMes.number, 1, sMes.number, mesCols);
  sMes.getCell(1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: XL_COLORS.navy } };
  sMes.getCell(1).fill = solidFill(XL_COLORS.labelBg);
  sMes.getCell(1).border = ALL_BORDERS;

  const hMes = ws2.addRow([
    'Mes',
    ...stats.activeAreaColumns,
    'Total Cert.',
    'Total Riesgos',
  ]);
  styleHeaderRow(hMes, XL_COLORS.teal);

  stats.monthRows.forEach((mr, idx) => {
    const r = ws2.addRow([
      mr.label,
      ...stats.activeAreaColumns.map((area) => mr.byArea[area] || 0),
      mr.totalCerts,
      mr.totalRisks,
    ]);
    const bg = idx % 2 === 1 ? XL_COLORS.zebraBg : XL_COLORS.white;
    applyRowBorders(r.getCell(1), { bold: true, bg });
    for (let c = 2; c <= stats.activeAreaColumns.length + 3; c++) {
      applyRowBorders(r.getCell(c), {
        bold: c === stats.activeAreaColumns.length + 2,
        align: 'center',
        bg,
      });
    }
  });

  if (stats.monthRows.length > 0) {
    const totMes = ws2.addRow([
      'TOTAL GENERAL',
      ...stats.activeAreaColumns.map((area) =>
        stats.monthRows.reduce((acc, mr) => acc + (mr.byArea[area] || 0), 0)
      ),
      stats.totalCerts,
      stats.totalRiskTasks,
    ]);
    for (let c = 1; c <= stats.activeAreaColumns.length + 3; c++) {
      applyRowBorders(totMes.getCell(c), {
        bold: true,
        align: c === 1 ? 'left' : 'center',
        bg: XL_COLORS.totalBg,
      });
    }
  }

  ws2.addRow([]);
  const sArea = ws2.addRow(['2. TRABAJOS REALIZADOS POR ÁREA OPERATIVA']);
  ws2.mergeCells(sArea.number, 1, sArea.number, 7);
  sArea.getCell(1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: XL_COLORS.navy } };
  sArea.getCell(1).fill = solidFill(XL_COLORS.labelBg);
  sArea.getCell(1).border = ALL_BORDERS;

  const hArea = ws2.addRow([
    'Área Operativa',
    'Eléctrico',
    'Alturas',
    'Confinados',
    'Certificados',
    'Total Riesgos',
    '% del Total',
  ]);
  styleHeaderRow(hArea, XL_COLORS.navy);

  stats.areaRows.forEach((ar, idx) => {
    const r = ws2.addRow([
      ar.area,
      ar.electrico,
      ar.alturas,
      ar.confinados,
      ar.totalCerts,
      ar.totalRisks,
      `${ar.pct}%`,
    ]);
    const bg = idx % 2 === 1 ? XL_COLORS.zebraBg : XL_COLORS.white;
    applyRowBorders(r.getCell(1), { bold: true, bg });
    applyRowBorders(r.getCell(2), { align: 'center', bg });
    applyRowBorders(r.getCell(3), { align: 'center', bg });
    applyRowBorders(r.getCell(4), { align: 'center', bg });
    applyRowBorders(r.getCell(5), { bold: true, align: 'center', bg });
    applyRowBorders(r.getCell(6), { align: 'center', bg });
    applyRowBorders(r.getCell(7), { align: 'right', bg });
  });
  const totArea = ws2.addRow([
    'TOTAL GENERAL',
    stats.el,
    stats.al,
    stats.cf,
    stats.totalCerts,
    stats.totalRiskTasks,
    '100%',
  ]);
  for (let c = 1; c <= 7; c++) {
    applyRowBorders(totArea.getCell(c), {
      bold: true,
      align: c === 1 ? 'left' : c === 7 ? 'right' : 'center',
      bg: XL_COLORS.totalBg,
    });
  }

  // -------------------------------------------------------------------------
  // Sheet 2: Resumen e Indicadores
  // -------------------------------------------------------------------------
  const ws1 = wb.addWorksheet('Resumen e Indicadores', {
    views: [{ showGridLines: true }],
  });
  ws1.columns = [
    { width: 32 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
    { width: 22 },
  ];
  addBannerToSheet(wb, ws1, 6, bannerSubtitle, bannerMeta, logoInfo);

  ws1.addRow([]);
  const sec1 = ws1.addRow(['1. INDICADORES GENERALES']);
  ws1.mergeCells(sec1.number, 1, sec1.number, 6);
  sec1.getCell(1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: XL_COLORS.navy } };
  sec1.getCell(1).fill = solidFill(XL_COLORS.labelBg);
  sec1.getCell(1).border = ALL_BORDERS;

  const hKpi = ws1.addRow(['Indicador', 'Valor', 'Detalle / Porcentaje', '', '', '']);
  ws1.mergeCells(hKpi.number, 3, hKpi.number, 6);
  styleHeaderRow(hKpi, XL_COLORS.navy);

  const kpiRows: Array<[string, string | number, string]> = [
    ['Total de Certificados Emitidos', stats.totalCerts, `${stats.totalRiskTasks} trabajos de alto riesgo evaluados`],
    ['Riesgo Eléctrico', stats.el, stats.totalRiskTasks > 0 ? `${Math.round((stats.el / stats.totalRiskTasks) * 100)}% del total de riesgos` : '0%'],
    ['Trabajo en Alturas', stats.al, stats.totalRiskTasks > 0 ? `${Math.round((stats.al / stats.totalRiskTasks) * 100)}% del total de riesgos` : '0%'],
    ['Espacios Confinados', stats.cf, stats.totalRiskTasks > 0 ? `${Math.round((stats.cf / stats.totalRiskTasks) * 100)}% del total de riesgos` : '0%'],
    ['Aptos sin Restricción', stats.aptos, `${stats.aptosVigentes} vigentes (${stats.aptosPct}% del total)`],
    ['Aptos con Restricciones', stats.restricciones, stats.totalCerts > 0 ? `${Math.round((stats.restricciones / stats.totalCerts) * 100)}%` : '0%'],
    ['No Aptos', stats.noApto, stats.totalCerts > 0 ? `${Math.round((stats.noApto / stats.totalCerts) * 100)}%` : '0%'],
    ['Certificados Vigentes (> 30 días)', stats.vigentes, 'Habilitados dentro de plazo'],
    ['Próximos a Vencer (<= 30 días)', stats.porVencer, 'Requieren renovación pronta'],
    ['Certificados Vencidos', stats.vencidos, 'Requieren nueva evaluación'],
    ['Trabajadores Evaluados', stats.workerRows.length, `Promedio: ${stats.avgCerts} cert./trabajador`],
    ['Personal Activo sin Certificado', stats.workersWithoutCerts, payload.workers && payload.workers.length > 0 ? 'Según nómina activa actual' : 'Sin nómina comparativa'],
  ];

  kpiRows.forEach((kr, idx) => {
    const r = ws1.addRow([kr[0], kr[1], kr[2], '', '', '']);
    ws1.mergeCells(r.number, 3, r.number, 6);
    const bg = idx % 2 === 1 ? XL_COLORS.zebraBg : XL_COLORS.white;
    applyRowBorders(r.getCell(1), { bold: true, bg });
    applyRowBorders(r.getCell(2), { bold: true, align: 'center', bg });
    applyRowBorders(r.getCell(3), { bg });
  });

  if (stats.companyRows.length > 0) {
    ws1.addRow([]);
    const secComp = ws1.addRow(['2. RESUMEN POR EMPRESA']);
    ws1.mergeCells(secComp.number, 1, secComp.number, 6);
    secComp.getCell(1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: XL_COLORS.navy } };
    secComp.getCell(1).fill = solidFill(XL_COLORS.labelBg);
    secComp.getCell(1).border = ALL_BORDERS;

    const hComp = ws1.addRow([
      'Empresa',
      'Certificados',
      'Eléctrico',
      'Alturas',
      'Confinados',
      'Apto / Restr. / No Apto',
    ]);
    styleHeaderRow(hComp, XL_COLORS.teal);

    stats.companyRows.forEach((cr, idx) => {
      const r = ws1.addRow([
        cr.company,
        cr.totalCerts,
        cr.electrico,
        cr.alturas,
        cr.confinados,
        `${cr.aptos} / ${cr.restricciones} / ${cr.noApto}`,
      ]);
      const bg = idx % 2 === 1 ? XL_COLORS.zebraBg : XL_COLORS.white;
      applyRowBorders(r.getCell(1), { bold: true, bg });
      applyRowBorders(r.getCell(2), { bold: true, align: 'center', bg });
      applyRowBorders(r.getCell(3), { align: 'center', bg });
      applyRowBorders(r.getCell(4), { align: 'center', bg });
      applyRowBorders(r.getCell(5), { align: 'center', bg });
      applyRowBorders(r.getCell(6), { align: 'center', bg });
    });
  }

  // -------------------------------------------------------------------------
  // Sheet 3: Por Trabajador
  // -------------------------------------------------------------------------
  const ws3 = wb.addWorksheet('Por Trabajador', {
    views: [{ state: 'frozen', ySplit: 5, showGridLines: true }],
  });
  ws3.columns = [
    { width: 6 },
    { width: 32 },
    { width: 14 },
    { width: 24 },
    { width: 12 },
    { width: 11 },
    { width: 11 },
    { width: 12 },
    { width: 13 },
    { width: 36 },
    { width: 22 },
  ];
  addBannerToSheet(wb, ws3, 11, bannerSubtitle, bannerMeta, logoInfo);
  ws3.addRow([]);
  const hWrk = ws3.addRow([
    '#',
    'Trabajador',
    'Cédula',
    'Cargo',
    'Certificados',
    'Eléctrico',
    'Alturas',
    'Confinados',
    'Total Riesgos',
    'Actividades Evaluadas',
    'Última Aptitud',
  ]);
  styleHeaderRow(hWrk, XL_COLORS.navy);

  stats.workerRows.forEach((wr, idx) => {
    const r = ws3.addRow([
      idx + 1,
      wr.workerName,
      wr.workerId,
      wr.workerRole,
      wr.totalCerts,
      wr.electricoCount,
      wr.alturasCount,
      wr.confinadosCount,
      wr.totalRiskTasks,
      wr.activities.join(' · ') || '—',
      `${wr.latestAptitude}${wr.latestIssueDate ? ` (${formatDateToDDMMYYYY(wr.latestIssueDate)})` : ''}`,
    ]);
    const bg = idx % 2 === 1 ? XL_COLORS.zebraBg : XL_COLORS.white;
    applyRowBorders(r.getCell(1), { align: 'center', bg });
    applyRowBorders(r.getCell(2), { bold: true, bg });
    applyRowBorders(r.getCell(3), { align: 'center', bg });
    applyRowBorders(r.getCell(4), { bg });
    applyRowBorders(r.getCell(5), { bold: true, align: 'center', bg });
    applyRowBorders(r.getCell(6), { align: 'center', bg });
    applyRowBorders(r.getCell(7), { align: 'center', bg });
    applyRowBorders(r.getCell(8), { align: 'center', bg });
    applyRowBorders(r.getCell(9), { align: 'center', bg });
    applyRowBorders(r.getCell(10), { bg });
    applyRowBorders(r.getCell(11), { align: 'center', bg });
  });

  // -------------------------------------------------------------------------
  // Sheet 4: Detalle Certificados
  // -------------------------------------------------------------------------
  const ws4 = wb.addWorksheet('Detalle Certificados', {
    views: [{ state: 'frozen', ySplit: 5, showGridLines: true }],
  });
  ws4.columns = [
    { width: 17 },
    { width: 13 },
    { width: 13 },
    { width: 18 },
    { width: 30 },
    { width: 14 },
    { width: 22 },
    { width: 22 },
    { width: 28 },
    { width: 24 },
    { width: 22 },
    { width: 16 },
    { width: 22 },
  ];
  addBannerToSheet(wb, ws4, 13, bannerSubtitle, bannerMeta, logoInfo);
  ws4.addRow([]);
  const hDet = ws4.addRow([
    'N.° Registro',
    'Emisión',
    'Vencimiento',
    'Estado Vigencia',
    'Trabajador',
    'Cédula',
    'Cargo',
    'Área Operativa',
    'Actividad a Realizar',
    'Riesgos Autorizados',
    'Aptitud Médica',
    'Signos Vitales (PA/FC)',
    'Médico Evaluador',
  ]);
  styleHeaderRow(hDet, XL_COLORS.navy);

  const sortedRecords = [...payload.records].sort((a, b) =>
    (b.issueDate || '').localeCompare(a.issueDate || '')
  );
  sortedRecords.forEach((rec, idx) => {
    const valDays = calcDaysUntil(rec.expiryDate);
    const valText = getValidityLabel(rec.expiryDate);
    const r = ws4.addRow([
      rec.regNumber,
      formatDateToDDMMYYYY(rec.issueDate || ''),
      formatDateToDDMMYYYY(rec.expiryDate || ''),
      valText,
      rec.workerName,
      rec.workerId,
      rec.workerRole,
      normalizeArea(rec.projectArea),
      rec.activityToPerform || '—',
      formatRisksShort(rec.risks),
      rec.aptitude,
      rec.vitals?.sys && rec.vitals?.dia
        ? `${rec.vitals.sys}/${rec.vitals.dia}${rec.vitals.hr ? ` · ${rec.vitals.hr} lpm` : ''}`
        : '—',
      rec.doctorName || '—',
    ]);
    const bg = idx % 2 === 1 ? XL_COLORS.zebraBg : XL_COLORS.white;
    for (let c = 1; c <= 13; c++) {
      let cellBg: string = bg;
      let cellColor = 'FF0F172A';
      if (c === 4) {
        if (valDays < 0) {
          cellBg = XL_COLORS.errBg;
          cellColor = XL_COLORS.errText;
        } else if (valDays <= 30) {
          cellBg = XL_COLORS.warnBg;
          cellColor = XL_COLORS.warnText;
        } else {
          cellBg = XL_COLORS.okBg;
          cellColor = XL_COLORS.okText;
        }
      }
      applyRowBorders(r.getCell(c), {
        bold: c === 1 || c === 4 || c === 11,
        align: c <= 4 || c === 6 || c === 11 || c === 12 ? 'center' : 'left',
        bg: cellBg,
        color: cellColor,
      });
    }
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const fileTag = sanitizeFilenameToken(brand.companyName, 'SSO');
  a.href = url;
  a.download = `Informe_Alto_Riesgo_${fileTag}_${todayIso}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
