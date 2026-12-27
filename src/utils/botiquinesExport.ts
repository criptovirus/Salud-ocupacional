import type { BotiquinInspection } from '../types/sso';
import {
  generateBotiquinExactExcel,
  generateBotiquinExactPdf,
} from './botiquinesExactForms';
import {
  getBrandConfig,
  getEffectiveLogoDataUrl,
  sanitizeFilenameToken,
} from './brandingConfig';

function detectImageExt(dataUrl: string): { ext: 'png' | 'jpeg'; jsPdfFmt: 'PNG' | 'JPEG' } {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) {
    return { ext: 'jpeg', jsPdfFmt: 'JPEG' };
  }
  return { ext: 'png', jsPdfFmt: 'PNG' };
}

export type ExpiryStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED';

export function formatBotiquinDateDMY(dateStr?: string): string {
  const clean = String(dateStr || '').trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return clean;
}

export function evaluateBotiquinExpiry(
  expiryDate?: string,
  refDateStr?: string
): ExpiryStatus {
  if (!expiryDate) return 'VALID';
  const ref = refDateStr
    ? new Date(`${refDateStr}T00:00:00`)
    : new Date();
  const exp = new Date(`${expiryDate}T00:00:00`);
  if (Number.isNaN(exp.getTime()) || Number.isNaN(ref.getTime())) return 'VALID';
  const diffDays = Math.ceil((exp.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'EXPIRED';
  if (diffDays <= 30) return 'EXPIRING_SOON';
  return 'VALID';
}

export function buildBotiquinTSV(record: BotiquinInspection): string {
  return record.items
    .slice(0, 22)
    .map((item) => {
      const hasPhysicalNote = /f[ií]sico:/i.test(item.observation || '');
      const qtyNote =
        item.actualQty !== item.minQty && !hasPhysicalNote
          ? `[Físico:${item.actualQty}] `
          : '';
      const cleanObs = `${qtyNote}${item.observation || ''}`
        .replace(/[\r\n\t]+/g, ' ')
        .trim();
      return [
        item.minQty,
        item.name,
        item.status,
        item.expiryDate || '',
        cleanObs,
      ].join('\t');
    })
    .join('\n');
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportBotiquinInspectionExcel(
  record: BotiquinInspection
): Promise<void> {
  await generateBotiquinExactExcel(record);
}

export async function exportAllConsolidatedBotiquinesExcel(
  inspections: BotiquinInspection[]
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default || ExcelJSModule;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Consolidado Botiquines');

  ws.columns = [
    { header: 'Fecha', key: 'fecha', width: 14 },
    { header: 'Clasificación', key: 'clasificacion', width: 20 },
    { header: 'N° Registro/Placa', key: 'registroPlaca', width: 20 },
    { header: 'Ubicación Botiquín', key: 'ubicacion', width: 28 },
    { header: 'Responsable', key: 'responsable', width: 24 },
    { header: 'Ítems OK', key: 'ok', width: 12 },
    { header: 'Total Ítems', key: 'total', width: 12 },
    { header: '% Cumplimiento', key: 'pct', width: 16 },
    { header: 'Requiere Mantenimiento', key: 'mant', width: 22 },
    { header: 'Revisado Por', key: 'rev', width: 24 },
    { header: 'Observaciones Generales', key: 'obs', width: 36 },
  ];
  ws.getRow(1).font = { bold: true };

  inspections.forEach((ins) => {
    const ok = ins.items.filter((i) => i.status === 'OK').length;
    const total = ins.items.length || 1;
    ws.addRow({
      fecha: ins.fecha,
      clasificacion: ins.clasificacion || 'BOTIQUINES FIJOS',
      registroPlaca: ins.registroPlaca || '-',
      ubicacion: ins.ubicacion,
      responsable: ins.responsable,
      ok,
      total: ins.items.length,
      pct: `${Math.round((ok / total) * 100)}%`,
      mant: ins.mantenimiento,
      rev: ins.revisadoPor,
      obs: (ins.obsGenerales || '').replace(/\n/g, ' '),
    });
  });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(
    blob,
    `Consolidado_Botiquines_PECS_${new Date().toISOString().split('T')[0]}.xlsx`
  );
}

export async function generateBotiquinOfficialPdf(
  record: BotiquinInspection
): Promise<void> {
  await generateBotiquinExactPdf(record);
}

export interface BotiquinAlertRecord {
  type: 'CADUCADO' | 'PRÓXIMO A VENCER' | 'REPOSICIÓN' | 'SIN NOVEDAD';
  clasificacion?: string;
  placa: string;
  ubicacion: string;
  responsable: string;
  fechaInspeccion: string;
  item: string;
  minQty: number;
  actualQty: number;
  missingQty: number;
  expiryDate: string;
  detail: string;
  observation: string;
}

export interface BotiquinAlertGroup {
  kitKey: string;
  clasificacion: string;
  placa: string;
  ubicacion: string;
  responsable: string;
  fechaInspeccion: string;
  alerts: BotiquinAlertRecord[];
  expiredCount: number;
  expiringCount: number;
  restockCount: number;
  totalMissingUnits: number;
}

const ALERT_TYPE_ORDER: Record<BotiquinAlertRecord['type'], number> = {
  CADUCADO: 0,
  REPOSICIÓN: 1,
  'PRÓXIMO A VENCER': 2,
  'SIN NOVEDAD': 3,
};

export function groupAlertsByBotiquin(
  alerts: BotiquinAlertRecord[]
): BotiquinAlertGroup[] {
  const map = new Map<string, BotiquinAlertGroup>();

  alerts.forEach((a) => {
    const clasificacion = (a.clasificacion || '').trim();
    const placa = (a.placa || '').trim();
    const ubicacion = (a.ubicacion || '').trim();
    const kitKey = `${clasificacion.toLowerCase()}__${placa.toLowerCase()}__${ubicacion.toLowerCase()}`;
    const existing = map.get(kitKey) || {
      kitKey,
      clasificacion: clasificacion || 'BOTIQUINES FIJOS',
      placa: placa || 'Sin placa',
      ubicacion: ubicacion || '-',
      responsable: a.responsable || '-',
      fechaInspeccion: a.fechaInspeccion || '',
      alerts: [],
      expiredCount: 0,
      expiringCount: 0,
      restockCount: 0,
      totalMissingUnits: 0,
    };

    existing.alerts.push(a);
    if (a.type === 'CADUCADO') existing.expiredCount += 1;
    if (a.type === 'PRÓXIMO A VENCER') existing.expiringCount += 1;
    if (a.type === 'REPOSICIÓN') {
      existing.restockCount += 1;
      existing.totalMissingUnits += Math.max(0, a.missingQty);
    }
    if (!existing.responsable || existing.responsable === '-') {
      existing.responsable = a.responsable || '-';
    }
    if (!existing.fechaInspeccion && a.fechaInspeccion) {
      existing.fechaInspeccion = a.fechaInspeccion;
    }

    map.set(kitKey, existing);
  });

  return Array.from(map.values())
    .map((g) => ({
      ...g,
      alerts: [...g.alerts].sort(
        (a, b) =>
          ALERT_TYPE_ORDER[a.type] - ALERT_TYPE_ORDER[b.type] ||
          a.item.localeCompare(b.item, undefined, {
            numeric: true,
            sensitivity: 'base',
          })
      ),
    }))
    .sort((a, b) => {
      const aHasIssues =
        a.expiredCount + a.expiringCount + a.restockCount > 0 ? 0 : 1;
      const bHasIssues =
        b.expiredCount + b.expiringCount + b.restockCount > 0 ? 0 : 1;
      if (aHasIssues !== bHasIssues) return aHasIssues - bHasIssues;
      return `${a.placa} ${a.ubicacion}`.localeCompare(
        `${b.placa} ${b.ubicacion}`,
        undefined,
        { numeric: true, sensitivity: 'base' }
      );
    });
}

interface ConsolidatedRestockRow {
  item: string;
  totalMissing: number;
  expiredCount: number;
  expiringCount: number;
  restockCount: number;
  kits: string;
}

function buildConsolidatedRestockSummary(
  alerts: BotiquinAlertRecord[]
): ConsolidatedRestockRow[] {
  const map = new Map<
    string,
    {
      item: string;
      totalMissing: number;
      expiredCount: number;
      expiringCount: number;
      restockCount: number;
      kits: Set<string>;
    }
  >();

  alerts.forEach((a) => {
    if (a.type === 'SIN NOVEDAD') return;
    const key = a.item.trim().toLowerCase();
    const cur = map.get(key) || {
      item: a.item,
      totalMissing: 0,
      expiredCount: 0,
      expiringCount: 0,
      restockCount: 0,
      kits: new Set<string>(),
    };
    if (a.type === 'CADUCADO') cur.expiredCount += 1;
    if (a.type === 'PRÓXIMO A VENCER') cur.expiringCount += 1;
    if (a.type === 'REPOSICIÓN') {
      cur.restockCount += 1;
      cur.totalMissing += Math.max(0, a.missingQty);
    }
    const kitLabel = a.placa ? `${a.placa} (${a.ubicacion})` : a.ubicacion;
    if (kitLabel) cur.kits.add(kitLabel);
    map.set(key, cur);
  });

  return Array.from(map.values())
    .map((entry) => ({
      item: entry.item,
      totalMissing: entry.totalMissing,
      expiredCount: entry.expiredCount,
      expiringCount: entry.expiringCount,
      restockCount: entry.restockCount,
      kits: Array.from(entry.kits).join(', '),
    }))
    .sort(
      (a, b) =>
        b.expiredCount +
        b.restockCount +
        b.expiringCount -
        (a.expiredCount + a.restockCount + a.expiringCount)
    );
}

export async function exportBotiquinAlertsExcel(
  alerts: BotiquinAlertRecord[],
  meta?: { filterLabel?: string }
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default || ExcelJSModule;
  const wb = new ExcelJS.Workbook();

  const grouped = groupAlertsByBotiquin(alerts);
  const thin = { style: 'thin' as const, color: { argb: 'FFCBD5E1' } };
  const todayStr = formatBotiquinDateDMY(new Date().toISOString().split('T')[0]);
  const issueAlerts = alerts.filter((a) => a.type !== 'SIN NOVEDAD');
  const expiredTotal = issueAlerts.filter((a) => a.type === 'CADUCADO').length;
  const expiringTotal = issueAlerts.filter((a) => a.type === 'PRÓXIMO A VENCER').length;
  const restockTotal = issueAlerts.filter((a) => a.type === 'REPOSICIÓN').length;
  const kitsWithAlertsCount = grouped.filter(
    (g) => g.expiredCount + g.expiringCount + g.restockCount > 0
  ).length;
  const cleanKitsCount = grouped.length - kitsWithAlertsCount;

  // Sheet 1: Detalle Agrupado por Botiquín
  const ws = wb.addWorksheet('Alertas por Botiquín', {
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1 },
  });

  ws.mergeCells('A1:I1');
  ws.getRow(1).height = 26;
  ws.getCell('A1').value =
    `${getBrandConfig().companyName} · REPOSICIONES, CADUCIDADES Y ESTADO GENERAL POR BOTIQUÍN`;
  ws.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  ws.getCell('A1').alignment = { vertical: 'middle', horizontal: 'center' };

  ws.mergeCells('A2:I2');
  ws.getRow(2).height = 20;
  ws.getCell('A2').value = `Fecha reporte: ${todayStr}   |   Filtro: ${meta?.filterLabel || 'Todos los botiquines'}   |   Con novedad: ${kitsWithAlertsCount}   |   Sin novedad: ${cleanKitsCount}   |   Total alertas: ${issueAlerts.length} (Caducados: ${expiredTotal}, Reposición: ${restockTotal}, Próx. vencer ≤30d: ${expiringTotal})`;
  ws.getCell('A2').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E293B' } };
  ws.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  ws.getCell('A2').alignment = { vertical: 'middle', horizontal: 'left' };

  ws.columns = [
    { width: 6 },
    { width: 20 },
    { width: 34 },
    { width: 11 },
    { width: 11 },
    { width: 12 },
    { width: 16 },
    { width: 36 },
    { width: 28 },
  ];

  let curRow = 4;
  const itemHeaders = [
    '#',
    'Tipo de Alerta',
    'Insumo / Medicamento',
    'Cant. Mín.',
    'Cant. Física',
    'A Reponer',
    'Fecha Venc.',
    'Detalle / Acción Requerida',
    'Observación',
  ];

  grouped.forEach((g) => {
    const isCleanKit =
      g.expiredCount + g.expiringCount + g.restockCount === 0;
    ws.mergeCells(`A${curRow}:I${curRow}`);
    const grpRow = ws.getRow(curRow);
    grpRow.height = 22;
    const grpCell = ws.getCell(`A${curRow}`);
    grpCell.value = isCleanKit
      ? `[${g.clasificacion}] BOTIQUÍN: ${g.placa}   |   Ubicación: ${g.ubicacion}   |   Responsable: ${g.responsable}   |   F. Insp.: ${formatBotiquinDateDMY(g.fechaInspeccion) || '-'}   |   Estado: SIN NOVEDAD`
      : `[${g.clasificacion}] BOTIQUÍN: ${g.placa}   |   Ubicación: ${g.ubicacion}   |   Responsable: ${g.responsable}   |   F. Insp.: ${formatBotiquinDateDMY(g.fechaInspeccion) || '-'}   |   Novedades: ${g.alerts.length} (Faltan ${g.totalMissingUnits} unid.)`;
    grpCell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    grpCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isCleanKit ? 'FF065F46' : 'FF1E293B' },
    };
    grpCell.alignment = { vertical: 'middle', horizontal: 'left' };
    curRow += 1;

    const hdrRow = ws.getRow(curRow);
    hdrRow.height = 20;
    itemHeaders.forEach((h, i) => {
      const c = hdrRow.getCell(i + 1);
      c.value = h;
      c.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      c.border = { top: thin, bottom: thin, left: thin, right: thin };
    });
    curRow += 1;

    g.alerts.forEach((a, idx) => {
      const row = ws.getRow(curRow);
      row.height = 20;
      const isCleanRow = a.type === 'SIN NOVEDAD';
      const toRestock =
        isCleanRow
          ? 0
          : a.missingQty > 0
            ? a.missingQty
            : a.type === 'CADUCADO'
              ? a.minQty
              : 0;
      const vals = [
        idx + 1,
        a.type,
        isCleanRow ? 'Revisión general completa' : a.item,
        isCleanRow ? '-' : a.minQty,
        isCleanRow ? '-' : a.actualQty,
        toRestock,
        formatBotiquinDateDMY(a.expiryDate) || '-',
        a.detail,
        a.observation || '-',
      ];
      const typeFill =
        a.type === 'CADUCADO'
          ? 'FFFEE2E2'
          : a.type === 'REPOSICIÓN'
            ? 'FFFFEDD5'
            : a.type === 'SIN NOVEDAD'
              ? 'FFD1FAE5'
              : 'FFFEF3C7';
      const typeTextColor =
        a.type === 'CADUCADO'
          ? 'FF991B1B'
          : a.type === 'REPOSICIÓN'
            ? 'FF9A3412'
            : a.type === 'SIN NOVEDAD'
              ? 'FF065F46'
              : 'FF92400E';

      vals.forEach((v, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        cell.value = v;
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: cIdx === 1 || cIdx === 2 || cIdx === 5,
          color: { argb: cIdx === 1 ? typeTextColor : 'FF0F172A' },
        };
        if (cIdx === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: typeFill } };
        }
        cell.alignment = {
          vertical: 'middle',
          horizontal:
            cIdx === 0 || cIdx === 1 || (cIdx >= 3 && cIdx <= 6)
              ? 'center'
              : 'left',
          wrapText: true,
        };
        cell.border = { top: thin, bottom: thin, left: thin, right: thin };
      });
      curRow += 1;
    });

    ws.getRow(curRow).height = 8;
    curRow += 1;
  });

  // Sheet 2: Resumen Conjunto por Botiquín (1 fila por botiquín con todo lo que le falta)
  const wsByKit = wb.addWorksheet('Resumen por Botiquín');
  wsByKit.mergeCells('A1:G1');
  wsByKit.getRow(1).height = 24;
  wsByKit.getCell('A1').value =
    'RESUMEN EN CONJUNTO POR BOTIQUÍN: QUÉ LE FALTA Y DETALLES';
  wsByKit.getCell('A1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  wsByKit.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  wsByKit.getCell('A1').alignment = { vertical: 'middle', horizontal: 'center' };

  wsByKit.columns = [
    { width: 22 },
    { width: 26 },
    { width: 22 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 62 },
  ];
  const kitHdr = wsByKit.getRow(3);
  kitHdr.height = 22;
  [
    'Botiquín / Placa',
    'Ubicación',
    'Responsable',
    'F. Inspección',
    'Novedades',
    'Unid. Faltantes',
    'Todo lo que le falta y detalles',
  ].forEach((h, i) => {
    const c = kitHdr.getCell(i + 1);
    c.value = h;
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = { top: thin, bottom: thin, left: thin, right: thin };
  });

  grouped.forEach((g, idx) => {
    const r = wsByKit.getRow(4 + idx);
    const issueRows = g.alerts.filter((a) => a.type !== 'SIN NOVEDAD');
    const isCleanKit = issueRows.length === 0;
    const detailsList = isCleanKit
      ? `Sin novedad · ${g.alerts[0]?.detail || 'Botiquín completo y vigente'}${g.alerts[0]?.observation ? ` (Obs: ${g.alerts[0].observation})` : ''}`
      : issueRows
          .map(
            (a) =>
              `• [${a.type}] ${a.item}: ${a.detail}${a.observation ? ` (Obs: ${a.observation})` : ''}`
          )
          .join('\n');
    r.height = Math.max(24, Math.max(1, issueRows.length) * 15);
    [
      g.placa,
      g.ubicacion,
      g.responsable,
      formatBotiquinDateDMY(g.fechaInspeccion) || '-',
      issueRows.length,
      g.totalMissingUnits,
      detailsList,
    ].forEach((val, i) => {
      const cell = r.getCell(i + 1);
      cell.value = val;
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: i === 0 || i === 5,
        color: { argb: isCleanKit && i === 6 ? 'FF065F46' : 'FF0F172A' },
      };
      if (isCleanKit && (i === 4 || i === 6)) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
      }
      cell.alignment = {
        vertical: 'top',
        horizontal: i >= 3 && i <= 5 ? 'center' : 'left',
        wrapText: true,
      };
      cell.border = { top: thin, bottom: thin, left: thin, right: thin };
    });
  });

  // Sheet 3: Consolidated Purchasing / Restock Summary
  const wsSum = wb.addWorksheet('Resumen Compra Total');
  wsSum.mergeCells('A1:F1');
  wsSum.getRow(1).height = 24;
  wsSum.getCell('A1').value = 'RESUMEN CONSOLIDADO PARA REPOSICIÓN Y COMPRA DE INSUMOS';
  wsSum.getCell('A1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  wsSum.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  wsSum.getCell('A1').alignment = { vertical: 'middle', horizontal: 'center' };

  wsSum.columns = [
    { width: 34 },
    { width: 20 },
    { width: 18 },
    { width: 20 },
    { width: 20 },
    { width: 44 },
  ];
  const sumHdr = wsSum.getRow(3);
  sumHdr.height = 22;
  [
    'Insumo / Medicamento',
    'Unidades Faltantes',
    'Alertas Caducado',
    'Alertas Próx. Vencer',
    'Alertas Reposición',
    'Botiquines Afectados (Placa / Ubicación)',
  ].forEach((h, i) => {
    const c = sumHdr.getCell(i + 1);
    c.value = h;
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = { top: thin, bottom: thin, left: thin, right: thin };
  });

  const summaryRows = buildConsolidatedRestockSummary(alerts);
  summaryRows.forEach((s, idx) => {
    const r = wsSum.getRow(4 + idx);
    r.height = 20;
    [
      s.item,
      s.totalMissing,
      s.expiredCount,
      s.expiringCount,
      s.restockCount,
      s.kits,
    ].forEach((val, i) => {
      const cell = r.getCell(i + 1);
      cell.value = val;
      cell.font = { name: 'Calibri', size: 10, bold: i === 0 || i === 1 };
      cell.alignment = {
        vertical: 'middle',
        horizontal: i >= 1 && i <= 4 ? 'center' : 'left',
        wrapText: true,
      };
      cell.border = { top: thin, bottom: thin, left: thin, right: thin };
    });
  });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(
    blob,
    `Alertas_Botiquines_PECS_${new Date().toISOString().split('T')[0]}.xlsx`
  );
}

export async function generateBotiquinAlertsPdf(
  alerts: BotiquinAlertRecord[],
  meta?: { filterLabel?: string }
): Promise<void> {
  const { default: jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 297;
  const pageH = 210;
  const margin = 10;
  const usableW = pageW - margin * 2; // 277mm

  const grouped = groupAlertsByBotiquin(alerts);
  const todayStr = formatBotiquinDateDMY(new Date().toISOString().split('T')[0]);
  const issueAlerts = alerts.filter((a) => a.type !== 'SIN NOVEDAD');
  const expiredTotal = issueAlerts.filter((a) => a.type === 'CADUCADO').length;
  const expiringTotal = issueAlerts.filter((a) => a.type === 'PRÓXIMO A VENCER').length;
  const restockTotal = issueAlerts.filter((a) => a.type === 'REPOSICIÓN').length;
  const kitsWithAlertsCount = grouped.filter(
    (g) => g.expiredCount + g.expiringCount + g.restockCount > 0
  ).length;
  const cleanKitsCount = grouped.length - kitsWithAlertsCount;

  const drawHeader = () => {
    doc.setDrawColor(15, 118, 110);
    doc.setFillColor(15, 118, 110);
    doc.rect(margin, 10, usableW, 16, 'F');

    const alertBrand = getBrandConfig();
    const alertLogoUrl = getEffectiveLogoDataUrl(alertBrand, true);
    if (alertLogoUrl) {
      try {
        const { jsPdfFmt } = detectImageExt(alertLogoUrl);
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(margin + 2, 11.5, 36, 13, 1.5, 1.5, 'F');
        doc.addImage(
          alertLogoUrl,
          jsPdfFmt,
          margin + 3.5,
          12.3,
          33,
          11.4
        );
      } catch {
        // ignore logo failure
      }
    }

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(
      'CENTRO DE ALERTAS: REPOSICIONES, CADUCIDADES Y ESTADO POR BOTIQUÍN',
      margin + (alertLogoUrl ? 44 : 4),
      17
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.text(
      `${alertBrand.companyName} · ${alertBrand.codes.botiquines}   |   Generado: ${todayStr}   |   Filtro: ${meta?.filterLabel || 'Todos'}`,
      margin + (alertLogoUrl ? 44 : 4),
      22.5
    );

    // KPI Summary strip
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, 28, usableW, 9, 'FD');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.1);
    doc.text(`Con novedad: ${kitsWithAlertsCount}`, margin + 4, 33.8);
    doc.setTextColor(6, 95, 70);
    doc.text(`Sin novedad: ${cleanKitsCount}`, margin + 44, 33.8);
    doc.setTextColor(15, 23, 42);
    doc.text(`Alertas: ${issueAlerts.length}`, margin + 84, 33.8);
    doc.setTextColor(185, 28, 28);
    doc.text(`Caducados: ${expiredTotal}`, margin + 118, 33.8);
    doc.setTextColor(194, 65, 12);
    doc.text(`Reposición: ${restockTotal}`, margin + 160, 33.8);
    doc.setTextColor(180, 83, 9);
    doc.text(`Próx. a Vencer (≤30d): ${expiringTotal}`, margin + 206, 33.8);
    doc.setTextColor(15, 23, 42);
  };

  // Columns sum to 277mm (grouped under each Botiquín header)
  const colWidths = [9, 32, 74, 18, 18, 22, 24, 80];
  const colHeaders = [
    '#',
    'Tipo Alerta',
    'Insumo / Medicamento',
    'Mín.',
    'Físico',
    'A Reponer',
    'Vencimiento',
    'Detalle / Observación',
  ];
  const colX: number[] = [margin];
  for (let i = 0; i < colWidths.length; i++) {
    colX.push(colX[i] + colWidths[i]);
  }

  const drawGroupTableHeader = (yPos: number) => {
    doc.setFillColor(226, 232, 240);
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, yPos, usableW, 6.4, 'FD');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    colHeaders.forEach((h, i) => {
      const alignCenter = i === 0 || i === 1 || (i >= 3 && i <= 6);
      doc.text(
        h,
        alignCenter ? colX[i] + colWidths[i] / 2 : colX[i] + 1.5,
        yPos + 4.4,
        alignCenter ? { align: 'center' } : undefined
      );
    });
    return yPos + 6.4;
  };

  const drawKitBanner = (g: BotiquinAlertGroup, yPos: number) => {
    const isCleanKit =
      g.expiredCount + g.expiringCount + g.restockCount === 0;
    if (isCleanKit) {
      doc.setFillColor(6, 95, 70);
      doc.setDrawColor(6, 95, 70);
    } else {
      doc.setFillColor(30, 41, 59);
      doc.setDrawColor(30, 41, 59);
    }
    doc.rect(margin, yPos, usableW, 7.6, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    const leftText = `[${g.clasificacion}] ${g.placa}   |   Ubicación: ${g.ubicacion}   |   Resp.: ${g.responsable}   |   Insp.: ${formatBotiquinDateDMY(g.fechaInspeccion) || '-'}`;
    doc.text(leftText, margin + 2.5, yPos + 5.1);

    doc.setFontSize(7.6);
    const rightSummary = isCleanKit
      ? 'Sin novedad · Operativo'
      : `${g.alerts.length} novedad(es) · Faltan ${g.totalMissingUnits} unid.`;
    doc.text(rightSummary, margin + usableW - 2.5, yPos + 5.1, { align: 'right' });
    doc.setTextColor(15, 23, 42);
    return yPos + 7.6;
  };

  drawHeader();
  let y = 40;

  grouped.forEach((g) => {
    // Ensure banner + header + at least 1 row fits cleanly
    if (y + 22 > pageH - 12) {
      doc.addPage();
      drawHeader();
      y = 40;
    }

    y = drawKitBanner(g, y);
    y = drawGroupTableHeader(y);

    g.alerts.forEach((a, idx) => {
      const isCleanRow = a.type === 'SIN NOVEDAD';
      const itemText = isCleanRow ? 'Revisión general completa' : (a.item || '');
      const itemLines = doc.splitTextToSize(itemText, colWidths[2] - 3);
      const detailText = [
        a.detail,
        a.observation ? `Obs: ${a.observation}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const detailLines = doc.splitTextToSize(detailText, colWidths[7] - 3);
      const lineCount = Math.max(1, itemLines.length, detailLines.length);
      const rowH = Math.max(6.4, lineCount * 3.6 + 2.4);

      if (y + rowH > pageH - 12) {
        doc.addPage();
        drawHeader();
        y = drawKitBanner(g, 40);
        y = drawGroupTableHeader(y);
      }

      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, usableW, rowH, 'FD');
      } else {
        doc.rect(margin, y, usableW, rowH);
      }

      if (a.type === 'CADUCADO') {
        doc.setFillColor(254, 226, 226);
        doc.setTextColor(153, 27, 27);
      } else if (a.type === 'REPOSICIÓN') {
        doc.setFillColor(255, 237, 213);
        doc.setTextColor(154, 52, 18);
      } else if (isCleanRow) {
        doc.setFillColor(209, 250, 229);
        doc.setTextColor(6, 95, 70);
      } else {
        doc.setFillColor(254, 243, 199);
        doc.setTextColor(146, 64, 14);
      }
      doc.rect(colX[1], y, colWidths[1], rowH, 'FD');

      for (let c = 1; c < colWidths.length; c++) {
        doc.line(colX[c], y, colX[c], y + rowH);
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.text(a.type, colX[1] + colWidths[1] / 2, y + 4.2, { align: 'center' });

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      doc.text(String(idx + 1), colX[0] + colWidths[0] / 2, y + 4.2, {
        align: 'center',
      });

      doc.setFont('helvetica', 'bold');
      doc.text(itemLines.slice(0, 2), colX[2] + 1.5, y + 4.2);

      doc.setFont('helvetica', 'normal');
      doc.text(isCleanRow ? '-' : String(a.minQty), colX[3] + colWidths[3] / 2, y + 4.2, {
        align: 'center',
      });
      doc.text(isCleanRow ? '-' : String(a.actualQty), colX[4] + colWidths[4] / 2, y + 4.2, {
        align: 'center',
      });
      const toRestock =
        isCleanRow
          ? 0
          : a.missingQty > 0
            ? a.missingQty
            : a.type === 'CADUCADO'
              ? a.minQty
              : 0;
      doc.setFont('helvetica', 'bold');
      doc.text(String(toRestock), colX[5] + colWidths[5] / 2, y + 4.2, {
        align: 'center',
      });

      doc.setFont('helvetica', 'normal');
      doc.text(
        formatBotiquinDateDMY(a.expiryDate) || '-',
        colX[6] + colWidths[6] / 2,
        y + 4.2,
        { align: 'center' }
      );
      doc.text(detailLines.slice(0, 3), colX[7] + 1.5, y + 4.2);

      y += rowH;
    });

    y += 4;
  });

  // Consolidated Summary block
  const summaryRows = buildConsolidatedRestockSummary(alerts);
  if (summaryRows.length > 0) {
    y += 3;
    if (y + 24 > pageH - 12) {
      doc.addPage();
      drawHeader();
      y = 40;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 118, 110);
    doc.text('RESUMEN CONSOLIDADO PARA COMPRA Y REPOSICIÓN', margin, y + 4);
    y += 7;

    const sumWidths = [70, 28, 26, 28, 28, 97];
    const sumX: number[] = [margin];
    for (let i = 0; i < sumWidths.length; i++) {
      sumX.push(sumX[i] + sumWidths[i]);
    }

    const drawSumHdr = (sy: number) => {
      doc.setFillColor(15, 118, 110);
      doc.rect(margin, sy, usableW, 7, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      [
        'Insumo / Medicamento',
        'Unid. Faltantes',
        'Caducados',
        'Próx. Vencer',
        'Reposiciones',
        'Botiquines Afectados',
      ].forEach((h, i) => {
        const center = i >= 1 && i <= 4;
        doc.text(
          h,
          center ? sumX[i] + sumWidths[i] / 2 : sumX[i] + 1.5,
          sy + 4.8,
          center ? { align: 'center' } : undefined
        );
      });
      doc.setTextColor(15, 23, 42);
      return sy + 7;
    };

    y = drawSumHdr(y);
    summaryRows.forEach((s) => {
      const kitLines = doc.splitTextToSize(s.kits, sumWidths[5] - 3);
      const itemLines = doc.splitTextToSize(s.item, sumWidths[0] - 3);
      const rh = Math.max(6.4, Math.max(kitLines.length, itemLines.length) * 3.6 + 2.4);
      if (y + rh > pageH - 12) {
        doc.addPage();
        drawHeader();
        y = drawSumHdr(40);
      }
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin, y, usableW, rh);
      for (let c = 1; c < sumWidths.length; c++) {
        doc.line(sumX[c], y, sumX[c], y + rh);
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.text(itemLines.slice(0, 2), sumX[0] + 1.5, y + 4.2);
      doc.text(String(s.totalMissing), sumX[1] + sumWidths[1] / 2, y + 4.2, {
        align: 'center',
      });
      doc.setFont('helvetica', 'normal');
      doc.text(String(s.expiredCount), sumX[2] + sumWidths[2] / 2, y + 4.2, {
        align: 'center',
      });
      doc.text(String(s.expiringCount), sumX[3] + sumWidths[3] / 2, y + 4.2, {
        align: 'center',
      });
      doc.text(String(s.restockCount), sumX[4] + sumWidths[4] / 2, y + 4.2, {
        align: 'center',
      });
      doc.text(kitLines.slice(0, 2), sumX[5] + 1.5, y + 4.2);
      y += rh;
    });
  }

  doc.save(
    `Alertas_Botiquines_PECS_${new Date().toISOString().split('T')[0]}.pdf`
  );
}
