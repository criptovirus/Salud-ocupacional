import type {
  BotiquinInspection,
  CertificateRecord,
  InventoryItem,
  Md19Record,
  PriorityWorkerRecord,
  VaccineWorkerRecord,
  WorkerProfile,
} from '../types/sso';
import { getBrandConfig, getEffectiveLogoDataUrl } from './brandingConfig';
import { formatDateToDDMMYYYY, getNowHHMM, getTodayISO } from './morbidityHelpers';
import {
  computeSafetyKpis,
  SAFETY_EVENT_LABELS,
  type SafetyIndicatorsData,
} from './safetyMetrics';

export interface ExecutiveReportPayload {
  monthKey: string; // YYYY-MM or 'ALL'
  generatedBy: string;
  workers: WorkerProfile[];
  certificates: CertificateRecord[];
  morbidityRecords: Md19Record[];
  immunizationWorkers: VaccineWorkerRecord[];
  priorityWorkers: PriorityWorkerRecord[];
  botiquinInspections: BotiquinInspection[];
  inventoryItems: InventoryItem[];
  safetyData: SafetyIndicatorsData;
}

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export function formatExecutivePeriodLabel(monthKey: string): string {
  if (!monthKey || monthKey === 'ALL') return 'Consolidado General';
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthKey;
  const idx = parseInt(match[2], 10) - 1;
  return `${MONTH_NAMES[idx] || match[2]} ${match[1]}`;
}

function safeStr(raw: string): string {
  return String(raw || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, ' ')
    .trim();
}

function computeExecutiveMetrics(payload: ExecutiveReportPayload) {
  const isAll = !payload.monthKey || payload.monthKey === 'ALL';
  const activeWorkers = payload.workers.filter((w) => w.estado !== 'Retirado');
  const retiredWorkers = payload.workers.filter((w) => w.estado === 'Retirado');

  // EMOs
  const todayIso = getTodayISO();
  let emoValid = 0;
  let emoExpired = 0;
  let emoMissing = 0;
  activeWorkers.forEach((w) => {
    const emos = Array.isArray(w.emoRecords) ? w.emoRecords : [];
    if (emos.length === 0) {
      emoMissing += 1;
      return;
    }
    const latest = [...emos].sort((a, b) =>
      (b.examDate || '').localeCompare(a.examDate || '')
    )[0];
    if (!latest?.examDate) {
      emoMissing += 1;
      return;
    }
    const d = new Date(`${latest.examDate}T00:00:00`);
    d.setFullYear(d.getFullYear() + 1);
    const expIso = d.toISOString().slice(0, 10);
    if (expIso < todayIso) emoExpired += 1;
    else emoValid += 1;
  });

  // Certificates in period
  const periodCerts = isAll
    ? payload.certificates
    : payload.certificates.filter((c) => (c.issueDate || '').startsWith(payload.monthKey));
  const certApto = periodCerts.filter((c) => c.aptitude === 'APTO').length;
  const certRestr = periodCerts.filter((c) => c.aptitude === 'APTO CON RESTRICCIONES').length;
  const certNoApto = periodCerts.filter((c) => c.aptitude.startsWith('NO APTO')).length;

  // Morbidity in period
  const periodMorb = isAll
    ? payload.morbidityRecords
    : payload.morbidityRecords.filter((m) => (m.fecha || '').startsWith(payload.monthKey));
  const diagCounts = new Map<string, number>();
  periodMorb.forEach((m) => {
    const dx = (m.dx || '').trim();
    if (!dx) return;
    diagCounts.set(dx, (diagCounts.get(dx) || 0) + 1);
  });
  const topDiagnoses = Array.from(diagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  // Immunizations
  const activeCedulas = new Set(activeWorkers.map((w) => String(w.workerId || '').trim()));
  const activeImm = payload.immunizationWorkers.filter((iw) =>
    activeCedulas.size === 0 ? true : activeCedulas.has(String(iw.cedula || '').trim())
  );
  const withAnyVaccine = activeImm.filter(
    (iw) =>
      (iw.hep || []).some(Boolean) ||
      (iw.tet || []).some(Boolean) ||
      (iw.tif || []).some(Boolean) ||
      (iw.fa || []).some(Boolean) ||
      (iw.cov || []).some(Boolean) ||
      Boolean(iw.inf) ||
      Boolean(iw.sar)
  ).length;
  const vaccineCoveragePct =
    activeWorkers.length > 0 ? Math.round((withAnyVaccine / activeWorkers.length) * 100) : 0;

  // Botiquines in period
  const periodBotiquines = isAll
    ? payload.botiquinInspections
    : payload.botiquinInspections.filter((b) => (b.fecha || '').startsWith(payload.monthKey));
  let botiquinFindings = 0;
  periodBotiquines.forEach((b) => {
    (b.items || []).forEach((it) => {
      if (it.status && it.status !== 'OK' && it.status !== 'N/A') botiquinFindings += 1;
    });
  });

  // Inventory
  const invCritical = payload.inventoryItems.filter(
    (it) => it.stock <= 0 || (it.minStock > 0 && it.stock <= it.minStock)
  );
  const invExpired = payload.inventoryItems.filter(
    (it) => it.expiryDate && it.expiryDate < todayIso
  );

  // Safety KPIs
  const safetyKpis = computeSafetyKpis(
    payload.safetyData,
    activeWorkers.length,
    payload.monthKey
  );

  // Breakdown by company
  const compMap = new Map<string, { workers: number; certs: number; morb: number; accidents: number }>();
  const ensureComp = (name: string) => {
    const key = (name || 'Sin empresa').trim();
    if (!compMap.has(key)) compMap.set(key, { workers: 0, certs: 0, morb: 0, accidents: 0 });
    return compMap.get(key)!;
  };
  const workerCompanyByName = new Map<string, string>();
  activeWorkers.forEach((w) => {
    const cName = w.company || 'Sin empresa';
    ensureComp(cName).workers += 1;
    if (w.workerName) workerCompanyByName.set(w.workerName.trim().toLowerCase(), cName);
  });
  periodCerts.forEach((c) => {
    ensureComp(c.companyName || 'Sin empresa').certs += 1;
  });
  periodMorb.forEach((m) => {
    const compName =
      workerCompanyByName.get((m.nombre || '').trim().toLowerCase()) ||
      m.area ||
      'Sin empresa';
    ensureComp(compName).morb += 1;
  });
  const periodAcc = isAll
    ? payload.safetyData.accidents
    : payload.safetyData.accidents.filter((a) => (a.date || '').startsWith(payload.monthKey));
  periodAcc.forEach((a) => {
    ensureComp(a.company || 'Sin empresa').accidents += 1;
  });
  const companyRows = Array.from(compMap.entries()).sort((a, b) => b[1].workers - a[1].workers);

  // Auto-generated Action Plan based on real data
  const actionPlan: Array<[string, string, string]> = [];
  if (emoExpired > 0 || emoMissing > 0) {
    actionPlan.push([
      'Vigilancia Médica (EMO)',
      `Agendar exámenes para ${emoExpired} trabajador(es) con EMO vencido y ${emoMissing} sin registro.`,
      'Alta',
    ]);
  }
  if (vaccineCoveragePct < 90 && activeWorkers.length > 0) {
    actionPlan.push([
      'Inmunizaciones',
      `Elevar cobertura de vacunación (actual ${vaccineCoveragePct}%). Convocar al personal con dosis faltantes o próximas.`,
      'Media',
    ]);
  }
  if (botiquinFindings > 0) {
    actionPlan.push([
      'Botiquines',
      `Reponer o reemplazar ${botiquinFindings} hallazgo(s) detectado(s) en inspecciones de botiquines.`,
      'Alta',
    ]);
  }
  if (invCritical.length > 0 || invExpired.length > 0) {
    actionPlan.push([
      'Inventario Médico',
      `Gestionar compra/reposición de ${invCritical.length} insumo(s) crítico(s) y retiro de ${invExpired.length} caducado(s).`,
      'Alta',
    ]);
  }
  if (safetyKpis.accidentsWithLoss > 0) {
    actionPlan.push([
      'Seguridad Industrial',
      `Ejecutar investigación y cierre de acciones correctivas por ${safetyKpis.accidentsWithLoss} accidente(s) con baja en el periodo.`,
      'Crítica',
    ]);
  }
  if (actionPlan.length === 0) {
    actionPlan.push([
      'Seguimiento Preventivo',
      'Mantener cronograma mensual de inspecciones, capacitaciones y vigilancia médica sin novedades críticas.',
      'Normal',
    ]);
  }

  return {
    activeWorkersCount: activeWorkers.length,
    retiredWorkersCount: retiredWorkers.length,
    emoValid,
    emoExpired,
    emoMissing,
    periodCertsCount: periodCerts.length,
    certApto,
    certRestr,
    certNoApto,
    periodMorbCount: periodMorb.length,
    topDiagnoses,
    priorityCount: payload.priorityWorkers.length,
    vaccineCoveragePct,
    withAnyVaccine,
    periodBotiquinesCount: periodBotiquines.length,
    botiquinFindings,
    invCriticalCount: invCritical.length,
    invExpiredCount: invExpired.length,
    safetyKpis,
    periodAcc,
    companyRows,
    actionPlan,
  };
}

export async function generateExecutiveReportPdf(
  payload: ExecutiveReportPayload
): Promise<void> {
  const [{ default: JsPDF }, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableMod.default;
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  const m = 12;
  const todayIso = getTodayISO();
  const brand = getBrandConfig();
  const logoUrl = getEffectiveLogoDataUrl(brand, true);
  const periodLabel = formatExecutivePeriodLabel(payload.monthKey);
  const metrics = computeExecutiveMetrics(payload);

  // Header Banner (white logo box + navy panel)
  const bannerH = 24;
  const logoBoxW = logoUrl ? 48 : 0;
  if (logoUrl) {
    doc.setFillColor(255, 255, 255);
    doc.rect(m, 10, logoBoxW, bannerH, 'F');
    doc.setFillColor(11, 37, 69);
    doc.rect(m + logoBoxW, 10, w - m * 2 - logoBoxW, bannerH, 'F');
    doc.setDrawColor(11, 37, 69);
    doc.setLineWidth(0.35);
    doc.rect(m, 10, w - m * 2, bannerH, 'S');
    doc.line(m + logoBoxW, 10, m + logoBoxW, 10 + bannerH);
    try {
      const fmt =
        logoUrl.startsWith('data:image/jpeg') || logoUrl.startsWith('data:image/jpg')
          ? 'JPEG'
          : 'PNG';
      doc.addImage(logoUrl, fmt, m + 3.5, 16, logoBoxW - 7, (logoBoxW - 7) / 3.4);
    } catch {
      // ignore
    }
  } else {
    doc.setFillColor(11, 37, 69);
    doc.roundedRect(m, 10, w - m * 2, bannerH, 2, 2, 'F');
  }

  const textX = m + logoBoxW + 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text('INFORME EJECUTIVO MENSUAL SSO', textX, 18.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(167, 243, 208);
  doc.text(
    safeStr(
      `${brand.companyName}  |  Periodo: ${periodLabel}  |  Emisión: ${formatDateToDDMMYYYY(todayIso)} ${getNowHHMM()}`
    ),
    textX,
    24.5,
    { maxWidth: w - m * 2 - logoBoxW - 8 }
  );
  doc.setFontSize(7.5);
  doc.setTextColor(226, 232, 240);
  doc.text(safeStr(`Elaborado por: ${payload.generatedBy}`), textX, 30);

  let y = 40;
  const lastY = () =>
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y);

  // 1. KPI Summary Grid
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 37, 69);
  doc.text('1. Resumen Ejecutivo de Indicadores', m, y);
  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2.5, halign: 'center', textColor: [15, 23, 42] },
    headStyles: { fillColor: [241, 245, 249], textColor: [51, 65, 85], fontSize: 7.4 },
    head: [['Personal Activo', 'EMO Vigentes', 'EMO Vencidos / S/D', 'Vacunación', 'Cert. Periodo']],
    body: [
      [
        `${metrics.activeWorkersCount}`,
        `${metrics.emoValid}`,
        `${metrics.emoExpired} / ${metrics.emoMissing}`,
        `${metrics.vaccineCoveragePct}%`,
        `${metrics.periodCertsCount}`,
      ],
    ],
  });
  y = lastY() + 3;
  autoTable(doc, {
    startY: y,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2.5, halign: 'center', textColor: [15, 23, 42] },
    headStyles: { fillColor: [241, 245, 249], textColor: [51, 65, 85], fontSize: 7.4 },
    head: [['Morbilidad Periodo', 'Grupos Prioritarios', 'Botiquines Insp.', 'Stock Crítico', 'Días sin Acc.']],
    body: [
      [
        `${metrics.periodMorbCount}`,
        `${metrics.priorityCount}`,
        `${metrics.periodBotiquinesCount} (${metrics.botiquinFindings} nov.)`,
        `${metrics.invCriticalCount} (${metrics.invExpiredCount} cad.)`,
        metrics.safetyKpis.daysWithoutAccidents !== null
          ? `${metrics.safetyKpis.daysWithoutAccidents}`
          : 'Sin eventos',
      ],
    ],
  });

  // 2. Safety & Absenteeism Indicators
  y = lastY() + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 37, 69);
  doc.text('2. Indicadores de Accidentabilidad y Ausentismo', m, y);
  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2.3, halign: 'center', textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 7.6 },
    head: [['Índice Frecuencia (IF)', 'Índice Gravedad (IG)', 'Tasa Ausentismo', 'Días Perdidos', 'Horas-Hombre']],
    body: [
      [
        metrics.safetyKpis.frequencyIndex.toFixed(2),
        metrics.safetyKpis.severityIndex.toFixed(2),
        `${metrics.safetyKpis.absenteeismRate.toFixed(2)}%`,
        `${metrics.safetyKpis.lostDaysAccidents + metrics.safetyKpis.totalAbsenceDays}`,
        `${Math.round(metrics.safetyKpis.hoursWorked).toLocaleString('es-ES')}`,
      ],
    ],
  });

  // 3. Company breakdown
  y = lastY() + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 37, 69);
  doc.text('3. Consolidado por Empresa', m, y);
  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 7.8, cellPadding: 2.1, textColor: [15, 23, 42] },
    headStyles: { fillColor: [11, 37, 69], textColor: 255, fontSize: 7.6 },
    columnStyles: {
      1: { halign: 'center', cellWidth: 26 },
      2: { halign: 'center', cellWidth: 28 },
      3: { halign: 'center', cellWidth: 28 },
      4: { halign: 'center', cellWidth: 26 },
    },
    head: [['Empresa', 'Activos', 'Certificados', 'Atenciones', 'Eventos']],
    body:
      metrics.companyRows.length > 0
        ? metrics.companyRows.map(([name, c]) => [
            safeStr(name),
            String(c.workers),
            String(c.certs),
            String(c.morb),
            String(c.accidents),
          ])
        : [['Sin registros', '0', '0', '0', '0']],
  });

  // 4. Top Diagnoses & Certificates status
  y = lastY() + 7;
  if (y > h - 65) {
    doc.addPage();
    y = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 37, 69);
  doc.text('4. Principales Diagnósticos y Aptitud en Certificados', m, y);
  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 7.8, cellPadding: 2.1, textColor: [15, 23, 42] },
    headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 7.6 },
    head: [['Top Diagnósticos (Morbilidad)', 'Casos']],
    body:
      metrics.topDiagnoses.length > 0
        ? metrics.topDiagnoses.map(([dx, count]) => [safeStr(dx), String(count)])
        : [['Sin atenciones registradas en el periodo', '0']],
  });

  y = lastY() + 3;
  autoTable(doc, {
    startY: y,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 7.8, cellPadding: 2.1, halign: 'center', textColor: [15, 23, 42] },
    headStyles: { fillColor: [241, 245, 249], textColor: [11, 37, 69], fontSize: 7.5 },
    head: [['Cert. APTOS', 'APTO c/ Restricciones', 'NO APTO / Temporal']],
    body: [[String(metrics.certApto), String(metrics.certRestr), String(metrics.certNoApto)]],
  });

  // 5. Action Plan
  y = lastY() + 7;
  if (y > h - 55) {
    doc.addPage();
    y = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 37, 69);
  doc.text('5. Plan de Acción Recomendado del Periodo', m, y);
  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 7.9, cellPadding: 2.3, textColor: [15, 23, 42] },
    headStyles: { fillColor: [180, 83, 9], textColor: 255, fontSize: 7.6 },
    columnStyles: {
      0: { cellWidth: 42, fontStyle: 'bold' },
      2: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
    },
    head: [['Frente SSO', 'Acción Sugerida', 'Prioridad']],
    body: metrics.actionPlan.map(([a, b, c]) => [safeStr(a), safeStr(b), safeStr(c)]),
  });

  // Footers
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      safeStr(`${brand.companyName} · Informe Ejecutivo SSO · ${periodLabel} · Página ${i} de ${pages}`),
      m,
      h - 7
    );
  }

  const fileTag = payload.monthKey === 'ALL' ? 'Consolidado' : payload.monthKey;
  doc.save(`Informe_Ejecutivo_SSO_${fileTag}_${todayIso}.pdf`);
}

export async function generateExecutiveReportExcel(
  payload: ExecutiveReportPayload
): Promise<void> {
  const ExcelJSMod = await import('exceljs');
  const ExcelJS =
    (ExcelJSMod as unknown as { default?: typeof ExcelJSMod }).default ?? ExcelJSMod;
  const wb = new ExcelJS.Workbook();
  const brand = getBrandConfig();
  const periodLabel = formatExecutivePeriodLabel(payload.monthKey);
  const metrics = computeExecutiveMetrics(payload);
  const todayIso = getTodayISO();

  const ws = wb.addWorksheet('Informe Ejecutivo');
  ws.columns = [
    { width: 28 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
  ];

  ws.mergeCells('A1:E1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `INFORME EJECUTIVO MENSUAL SSO — ${brand.companyName}`;
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B2545' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 28;

  ws.mergeCells('A2:E2');
  const subCell = ws.getCell('A2');
  subCell.value = `Periodo: ${periodLabel}  |  Emisión: ${formatDateToDDMMYYYY(todayIso)} ${getNowHHMM()}  |  Elaborado por: ${payload.generatedBy}`;
  subCell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FFA7F3D0' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B2545' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 20;

  let r = 4;
  const addSection = (title: string) => {
    ws.mergeCells(r, 1, r, 5);
    const c = ws.getCell(r, 1);
    c.value = title;
    c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0B2545' } };
    ws.getRow(r).height = 22;
    r += 1;
  };
  const border = {
    top: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  };
  const addHeader = (headers: string[], fillArgb: string) => {
    headers.forEach((h, i) => {
      const c = ws.getCell(r, i + 1);
      c.value = h;
      c.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
      c.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'center' };
      c.border = border;
    });
    ws.getRow(r).height = 22;
    r += 1;
  };
  const addRow = (vals: Array<string | number>) => {
    vals.forEach((v, i) => {
      const c = ws.getCell(r, i + 1);
      c.value = v;
      c.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
      c.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'center', wrapText: true };
      c.border = border;
    });
    ws.getRow(r).height = 20;
    r += 1;
  };

  addSection('1. Resumen Ejecutivo de Indicadores');
  addHeader(['Indicador', 'Valor', 'Referencia / Detalle', 'Estado', ''], 'FF0B2545');
  addRow(['Personal Activo', metrics.activeWorkersCount, `${metrics.retiredWorkersCount} retirados`, 'Activo', '']);
  addRow(['EMO Vigentes', metrics.emoValid, `${metrics.emoExpired} vencidos / ${metrics.emoMissing} sin EMO`, metrics.emoExpired > 0 ? 'Atención' : 'OK', '']);
  addRow(['Cobertura Vacunación', `${metrics.vaccineCoveragePct}%`, `${metrics.withAnyVaccine} trabajadores con dosis`, metrics.vaccineCoveragePct >= 90 ? 'Óptimo' : 'Seguimiento', '']);
  addRow(['Certificados del Periodo', metrics.periodCertsCount, `${metrics.certApto} aptos / ${metrics.certRestr} restr.`, 'Normal', '']);
  addRow(['Atenciones Morbilidad', metrics.periodMorbCount, `${metrics.priorityCount} en grupos prioritarios`, 'Normal', '']);
  addRow(['Botiquines Inspeccionados', metrics.periodBotiquinesCount, `${metrics.botiquinFindings} hallazgos`, metrics.botiquinFindings > 0 ? 'Atención' : 'OK', '']);
  addRow(['Inventario Crítico', metrics.invCriticalCount, `${metrics.invExpiredCount} caducados`, metrics.invCriticalCount > 0 ? 'Atención' : 'OK', '']);
  r += 1;

  addSection('2. Indicadores de Accidentabilidad y Ausentismo');
  addHeader(['Índice Frecuencia (IF)', 'Índice Gravedad (IG)', 'Ausentismo (%)', 'Días Perdidos', 'Horas-Hombre'], 'FF0F766E');
  addRow([
    metrics.safetyKpis.frequencyIndex,
    metrics.safetyKpis.severityIndex,
    metrics.safetyKpis.absenteeismRate,
    metrics.safetyKpis.lostDaysAccidents + metrics.safetyKpis.totalAbsenceDays,
    Math.round(metrics.safetyKpis.hoursWorked),
  ]);
  r += 1;

  addSection('3. Consolidado por Empresa');
  addHeader(['Empresa', 'Activos', 'Certificados', 'Morbilidad', 'Eventos'], 'FF0B2545');
  metrics.companyRows.forEach(([name, c]) => addRow([name, c.workers, c.certs, c.morb, c.accidents]));
  r += 1;

  if (metrics.periodAcc.length > 0) {
    addSection('4. Eventos de Seguridad del Periodo');
    addHeader(['Trabajador / Área', 'Fecha', 'Tipo', 'Días Perdidos', 'Estado'], 'FF334155');
    metrics.periodAcc.forEach((a) =>
      addRow([
        `${a.workerName || a.area || '—'}`,
        formatDateToDDMMYYYY(a.date),
        SAFETY_EVENT_LABELS[a.type] || a.type,
        a.lostDays,
        a.status === 'cerrado' ? 'Cerrado' : 'Abierto',
      ])
    );
    r += 1;
  }

  addSection('Plan de Acción Recomendado');
  addHeader(['Frente SSO', 'Acción Sugerida', 'Prioridad', '', ''], 'FFB45309');
  metrics.actionPlan.forEach(([front, action, prio]) => addRow([front, action, prio, '', '']));

  ws.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const fileTag = payload.monthKey === 'ALL' ? 'Consolidado' : payload.monthKey;
  a.href = url;
  a.download = `Informe_Ejecutivo_SSO_${fileTag}_${todayIso}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
