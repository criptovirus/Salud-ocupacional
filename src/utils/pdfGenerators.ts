import type jsPDF from 'jspdf';
import type { CellInput, RowInput } from 'jspdf-autotable';
import {
  calculateAgeFromBirthDate,
  getWorkAreaLabel,
  MD19_AREAS,
  MONTHS,
  normalizeBirthDateToISO,
  type CertificateRecord,
  type InventoryItem,
  type InventoryMovement,
  type Md19Record,
  type MorbidityRecord,
  type PriorityWorkerRecord,
  type RiskType,
  type VaccineCatalogItem,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from '../types/sso';
import {
  computeStatisticalSummary,
  formatDateToDDMMYYYY,
  getNowHHMM,
  getTodayISO,
} from './morbidityHelpers';
import {
  getBrandConfig,
  getEffectiveLogoDataUrl,
  getInventarioCodeWithRev,
  getMorbidityCodeWithRev,
  sanitizeFilenameToken,
} from './brandingConfig';
import {
  calculateBMIValue,
  calculateWaistToHeightRisk,
  normalizeHeightToCm,
  normalizeWaistToCm,
  parseMetricNumber,
} from './clinicalCloudSync';
import {
  buildVaccineBreakdown,
  DEFAULT_VACCINE_SCHEME,
  isBoosterDoseConfig,
  isBoosterDoseLabel,
} from './vaccineScheme';
import { INDUCTION_MODULES, INDUCTION_ROLES_INFO } from '../data/inductionData';

async function loadPdfLibs() {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  return { JsPDF, autoTable };
}

function getLastAutoTableY(doc: jsPDF): number {
  const d = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return d.lastAutoTable?.finalY ?? 60;
}

function sanitizePdfText(value: string): string {
  return String(value || '')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/₀/g, '0')
    .replace(/₁/g, '1')
    .replace(/₂/g, '2')
    .replace(/₃/g, '3')
    .replace(/₄/g, '4')
    .replace(/₅/g, '5')
    .replace(/₆/g, '6')
    .replace(/₇/g, '7')
    .replace(/₈/g, '8')
    .replace(/₉/g, '9')
    .replace(/→/g, '->')
    .replace(/←/g, '<-');
}

function buildDynamicCertificateTitle(risks: RiskType[]): string {
  const list = risks || [];
  if (list.length === 1) {
    if (list[0] === 'electrico') {
      return 'CERTIFICADO DE APTITUD MÉDICA PARA TRABAJO CON RIESGO ELÉCTRICO';
    }
    if (list[0] === 'alturas') {
      return 'CERTIFICADO DE APTITUD MÉDICA PARA TRABAJO EN ALTURAS (>= 1.80 M)';
    }
    if (list[0] === 'confinados') {
      return 'CERTIFICADO DE APTITUD MÉDICA PARA TRABAJO EN ESPACIOS CONFINADOS';
    }
  }
  const names = list.map((r) => {
    if (r === 'electrico') return 'RIESGO ELÉCTRICO';
    if (r === 'alturas') return 'TRABAJO EN ALTURAS';
    if (r === 'confinados') return 'ESPACIOS CONFINADOS';
    return String(r).toUpperCase();
  });
  return `CERTIFICADO DE APTITUD MÉDICA PARA ${names.join(' Y ')}`;
}

function getAptitudeTheme(aptitude: string) {
  const apt = String(aptitude || 'APTO').toUpperCase();
  if (apt === 'APTO') {
    return {
      bg: [236, 253, 245] as [number, number, number],
      border: [5, 150, 105] as [number, number, number],
      badgeBg: [5, 150, 105] as [number, number, number],
      titleColor: [6, 78, 59] as [number, number, number],
      subtitle:
        'HABILITADO SIN RESTRICCIONES MÉDICAS PARA LA EJECUCIÓN DE LA ACTIVIDAD EVALUADA.',
    };
  }
  if (apt === 'APTO CON RESTRICCIONES') {
    return {
      bg: [255, 251, 235] as [number, number, number],
      border: [217, 119, 6] as [number, number, number],
      badgeBg: [217, 119, 6] as [number, number, number],
      titleColor: [120, 53, 15] as [number, number, number],
      subtitle:
        'HABILITADO BAJO EL CUMPLIMIENTO ESTRICTO DE LAS RESTRICCIONES Y RECOMENDACIONES DETALLADAS.',
    };
  }
  if (apt === 'NO APTO TEMPORALMENTE') {
    return {
      bg: [255, 247, 237] as [number, number, number],
      border: [234, 88, 12] as [number, number, number],
      badgeBg: [234, 88, 12] as [number, number, number],
      titleColor: [124, 45, 18] as [number, number, number],
      subtitle:
        'SUSPENDIDO TEMPORALMENTE PARA LA ACTIVIDAD HASTA REEVALUACIÓN O ALTA MÉDICA.',
    };
  }
  return {
    bg: [255, 241, 242] as [number, number, number],
    border: [225, 29, 72] as [number, number, number],
    badgeBg: [225, 29, 72] as [number, number, number],
    titleColor: [136, 19, 55] as [number, number, number],
    subtitle:
      'NO HABILITADO — CONTRAINDICACIÓN MÉDICA PARA LA EJECUCIÓN DEL TRABAJO DE ALTO RIESGO.',
  };
}

async function buildCertificatePdfDoc(c: CertificateRecord) {
  const { JsPDF, autoTable } = await loadPdfLibs();
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const centerX = w / 2;
  const m = 14;
  let y = 14;

  const dynamicCertTitle = buildDynamicCertificateTitle(c.risks);
  const titleLines = doc.splitTextToSize(dynamicCertTitle, w - m * 2 - 12);
  const headerH = titleLines.length > 1 ? 26 : 22;

  doc.setFillColor(11, 37, 69);
  doc.rect(m, y, w - m * 2, headerH, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  const brand = getBrandConfig();
  doc.text(
    `${c.companyName || brand.companyName} — SISTEMA DOCUMENTAL EN SSO`,
    centerX,
    y + 6.5,
    { align: 'center' }
  );
  doc.setFontSize(9);
  doc.setTextColor(167, 243, 208);
  doc.text(titleLines, centerX, y + 12, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  const validityTag = c.validityType === '1_day' ? ' (Vigencia: 1 Día)' : '';
  doc.text(
    `Registro: ${c.regNumber}  |  Emisión: ${c.issueDate}  |  Vence: ${c.expiryDate}${validityTag}`,
    centerX,
    y + headerH - 3.5,
    { align: 'center' }
  );
  y += headerH + 4;

  autoTable(doc, {
    startY: y,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2.3, textColor: [15, 23, 42] },
    headStyles: { fillColor: [19, 49, 92], textColor: 255, fontStyle: 'bold' },
    head: [[{ content: '1. DATOS DEL TRABAJADOR Y EVALUACIÓN', colSpan: 4 }]],
    body: [
      [
        {
          content: 'Trabajador:',
          styles: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 28 },
        },
        { content: sanitizePdfText(c.workerName) || '—', styles: { cellWidth: 63 } },
        {
          content: 'Cédula / Edad:',
          styles: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 28 },
        },
        {
          content: `${sanitizePdfText(c.workerId) || '—'}  |  ${sanitizePdfText(c.workerAge) || '—'} años`,
          styles: { cellWidth: 63 },
        },
      ],
      [
        { content: 'Cargo:', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
        { content: sanitizePdfText(c.workerRole) || '—' },
        { content: 'Proyecto:', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
        { content: sanitizePdfText(c.projectArea) || '—' },
      ],
      [
        { content: 'Especificación:', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
        { content: sanitizePdfText(c.riskSpec) || 'Estándar operativo', colSpan: 3 },
      ],
      [
        { content: 'Medicamentos:', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
        { content: sanitizePdfText(c.workerMedications) || 'Ninguno', colSpan: 3 },
      ],
      [
        {
          content: 'Actividad a Realizar:',
          styles: { fontStyle: 'bold', fillColor: [248, 250, 252] },
        },
        { content: sanitizePdfText(c.activityToPerform) || 'No especificada', colSpan: 3 },
      ],
    ],
  });
  y = getLastAutoTableY(doc) + 5;

  const vitalHeaders = ['Presión Arterial', 'Frec. Cardíaca', 'Frec. Respiratoria', 'Saturación SpO2'];
  const vitalValues = [
    `${c.vitals?.sys || '--'}/${c.vitals?.dia || '--'} mmHg`,
    `${c.vitals?.hr || '--'} lpm`,
    `${c.vitals?.rpm || '--'} rpm`,
    `${c.vitals?.spo2 || '--'} %`,
  ];

  if (c.vitals?.glu && String(c.vitals.glu).trim() !== '') {
    vitalHeaders.push('Glucemia');
    vitalValues.push(`${c.vitals.glu} mg/dL`);
  }
  if (c.vitals?.weight && String(c.vitals.weight).trim() !== '') {
    vitalHeaders.push('Peso');
    vitalValues.push(`${c.vitals.weight} kg`);
  }
  if (c.vitals?.height && String(c.vitals.height).trim() !== '') {
    vitalHeaders.push('Talla');
    vitalValues.push(`${c.vitals.height} cm`);
  }
  if (c.vitals?.imc && String(c.vitals.imc).trim() !== '') {
    vitalHeaders.push('IMC');
    vitalValues.push(`${c.vitals.imc} kg/m²`);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2.2, halign: 'center', textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
    head: [
      [
        {
          content: '2. SIGNOS VITALES',
          colSpan: vitalHeaders.length,
          styles: { halign: 'left', fillColor: [19, 49, 92] },
        },
      ],
      vitalHeaders,
    ],
    body: [vitalValues],
  });
  y = getLastAutoTableY(doc) + 5;

  const cleanRiskLabels: Record<string, string> = {
    electrico: 'RIESGO ELÉCTRICO (BT / MT / AT)',
    alturas: 'TRABAJO EN ALTURAS (>= 1.80 M)',
    confinados: 'ESPACIOS CONFINADOS',
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: any[] = [];
  if (c.vestibular) {
    rows.push([
      {
        content: 'EVALUACIÓN VESTIBULAR ESPECÍFICA — TRABAJO EN ALTURAS',
        colSpan: 2,
        styles: {
          fillColor: [240, 253, 250],
          textColor: [15, 118, 110],
          fontStyle: 'bold',
          fontSize: 7.6,
        },
      },
    ]);
    rows.push(['Prueba de Romberg (Equilibrio Estático 30s)', c.vestibular.romberg]);
    rows.push([
      'Prueba de Unterberger / Fukuda (Equilibrio Dinámico)',
      `${c.vestibular.unterberger} (${c.vestibular.angle}°)`,
    ]);
  }

  if (c.customProtocols) {
    (c.risks || []).forEach((rk) => {
      const group = c.customProtocols?.[rk];
      if (!group || !group.med || group.med.length === 0) return;
      rows.push([
        {
          content: cleanRiskLabels[rk] || rk.toUpperCase(),
          colSpan: 2,
          styles: {
            fillColor: [241, 245, 249],
            textColor: [11, 37, 69],
            fontStyle: 'bold',
            fontSize: 7.6,
          },
        },
      ]);
      group.med.forEach((item) =>
        rows.push([sanitizePdfText(item.label), sanitizePdfText(item.result)])
      );
    });
  } else {
    Object.entries(c.checks || {}).forEach(([k, v]) => {
      if (k.includes('__sst__')) return;
      const cleanLabel = k.includes('__') ? k.split('__').pop() || k : k;
      rows.push([sanitizePdfText(cleanLabel), sanitizePdfText(v)]);
    });
  }

  autoTable(doc, {
    startY: y,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: {
      fontSize: 7.9,
      cellPadding: 2.3,
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: { fillColor: [11, 37, 69], textColor: 255, fontStyle: 'bold', fontSize: 8 },
    head: [
      [
        { content: '3. EVALUACIONES MÉDICAS OCUPACIONALES' },
        { content: 'CALIFICACIÓN', styles: { halign: 'center' } },
      ],
    ],
    columnStyles: {
      0: { cellWidth: 146, textColor: [15, 23, 42] },
      1: { cellWidth: 36, halign: 'center', fontStyle: 'bold' },
    },
    didParseCell(data) {
      if (
        data.section === 'body' &&
        data.column.index === 1 &&
        typeof data.cell.raw === 'string'
      ) {
        const val = data.cell.raw.toUpperCase();
        if (val.includes('NO APTO') || val.includes('POSITIVO')) {
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fillColor = [254, 242, 242];
        } else if (val.includes('APTO')) {
          data.cell.styles.textColor = [6, 95, 70];
          data.cell.styles.fillColor = [236, 253, 245];
        }
      }
    },
    body: rows,
  });
  y = getLastAutoTableY(doc) + 5;

  if (y > 218) {
    doc.addPage();
    y = 16;
  }

  const aptTheme = getAptitudeTheme(c.aptitude);
  const recText = sanitizePdfText(
    c.medicalNotes && c.medicalNotes.trim()
      ? c.medicalNotes.trim()
      : 'Sin restricciones adicionales. Mantener vigilancia médica periódica y controles preventivos de salud ocupacional.'
  );

  autoTable(doc, {
    startY: y,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2.8, lineColor: aptTheme.border, lineWidth: 0.35 },
    headStyles: {
      fillColor: [19, 49, 92],
      textColor: 255,
      fontStyle: 'bold',
      halign: 'left',
    },
    head: [[{ content: '4. CONCEPTO DE APTITUD MÉDICA OCUPACIONAL', colSpan: 2 }]],
    body: [
      [
        {
          content: `DICTAMEN:\n${String(c.aptitude || 'APTO').toUpperCase()}`,
          styles: {
            fillColor: aptTheme.badgeBg,
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 9,
            halign: 'center',
            valign: 'middle',
            cellWidth: 56,
          },
        },
        {
          content: `${aptTheme.subtitle}\n\nRecomendaciones / Restricciones: ${recText}`,
          styles: {
            fillColor: aptTheme.bg,
            textColor: aptTheme.titleColor,
            fontSize: 7.9,
            valign: 'middle',
          },
        },
      ],
    ],
  });
  y = getLastAutoTableY(doc) + 6;

  const showSso = Boolean(c.sigSso || c.includeSsoInPdf);
  const showDoctor = Boolean(c.sigDoctor || c.includeDoctorInPdf);

  if (showSso && showDoctor) {
    const boxW = (w - m * 2 - 6) / 2;
    doc.setDrawColor(203, 213, 225);
    doc.rect(m, y, boxW, 28);
    doc.rect(m + boxW + 6, y, boxW, 28);
    if (c.sigSso) {
      try {
        doc.addImage(c.sigSso, 'PNG', m + 15, y + 2, 42, 14);
      } catch {
        // ignore invalid image
      }
    }
    if (c.sigDoctor) {
      try {
        doc.addImage(c.sigDoctor, 'PNG', m + boxW + 21, y + 2, 42, 14);
      } catch {
        // ignore invalid image
      }
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(11, 37, 69);
    doc.text(c.ssoOfficer || 'Evaluador SSO', m + boxW / 2, y + 21, { align: 'center' });
    doc.text(c.doctorName || 'Dr. Andres Rivero', m + boxW + 6 + boxW / 2, y + 21, {
      align: 'center',
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text('Atención Prehospitalaria / SSO', m + boxW / 2, y + 25.5, { align: 'center' });
    doc.text('Médico Ocupacional Aprobador', m + boxW + 6 + boxW / 2, y + 25.5, {
      align: 'center',
    });
  } else if (showSso || showDoctor) {
    const singleW = 88;
    const startX = (w - singleW) / 2;
    doc.setDrawColor(203, 213, 225);
    doc.rect(startX, y, singleW, 28);
    if (showSso) {
      if (c.sigSso) {
        try {
          doc.addImage(c.sigSso, 'PNG', startX + 23, y + 2, 42, 14);
        } catch {
          // ignore
        }
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(11, 37, 69);
      doc.text(c.ssoOfficer || 'Evaluador SSO', startX + singleW / 2, y + 21, {
        align: 'center',
      });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.text('Atención Prehospitalaria / SSO', startX + singleW / 2, y + 25.5, {
        align: 'center',
      });
    } else {
      if (c.sigDoctor) {
        try {
          doc.addImage(c.sigDoctor, 'PNG', startX + 23, y + 2, 42, 14);
        } catch {
          // ignore
        }
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(11, 37, 69);
      doc.text(c.doctorName || 'Dr. Andres Rivero', startX + singleW / 2, y + 21, {
        align: 'center',
      });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.text('Médico Ocupacional Aprobador', startX + singleW / 2, y + 25.5, {
        align: 'center',
      });
    }
  }
  if (getBrandConfig().qrEnabled !== false) {
    try {
      const { buildCertificateQrUrl, generateQrDataUrl } = await import('./qrCodeHelper');
      const qrDataUrl = await generateQrDataUrl(buildCertificateQrUrl(c), 180);
      const pageH = doc.internal.pageSize.getHeight();
      const pageW = doc.internal.pageSize.getWidth();
      const qrSize = 18;
      const qrX = pageW - m - qrSize;
      const qrY = pageH - qrSize - 8;
      doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.8);
      doc.setTextColor(71, 85, 105);
      doc.text('Verificación QR', qrX + qrSize / 2, qrY + qrSize + 2.5, {
        align: 'center',
      });
    } catch {
      // Ignore QR generation issues so certificate download always succeeds
    }
  }

  return doc;
}

export async function generateCertificatePdf(c: CertificateRecord): Promise<void> {
  const doc = await buildCertificatePdfDoc(c);
  doc.save(`Certificado_${c.regNumber}_${c.workerName.replace(/\s+/g, '_')}.pdf`);
}

export async function generateCertificatePdfBlobUrl(
  c: CertificateRecord
): Promise<string> {
  const doc = await buildCertificatePdfDoc(c);
  const blob = doc.output('blob');
  return URL.createObjectURL(blob);
}

export async function generateMorbidityStatisticalPdf(
  targetRecords: MorbidityRecord[],
  periodLabel: string,
  fileTag: string,
  monthlyStore?: Record<string, MorbidityRecord[]>,
  activeYear?: string,
  isAnnual = false
): Promise<void> {
  const { JsPDF, autoTable } = await loadPdfLibs();
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const stats = computeStatisticalSummary(targetRecords);
  const generatedAt = `${formatDateToDDMMYYYY(getTodayISO())} ${getNowHHMM()}`;

  doc.setFillColor(29, 78, 216);
  doc.rect(14, 12, 182, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('INFORME ESTADÍSTICO DE MORBILIDAD E INMUNIZACIONES', 18, 21);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const brandMd = getBrandConfig();
  doc.text(
    `${brandMd.companyName}  |  Código: ${getMorbidityCodeWithRev(brandMd)}  |  Periodo: ${periodLabel}`,
    18,
    27.5
  );
  doc.setFontSize(8);
  doc.text(`Generado: ${generatedAt}`, 18, 32.5);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('1. Resumen Ejecutivo e Indicadores Generales', 14, 44);

  const totalConsultas = stats.motivos.slice(0, 3).reduce((acc, item) => acc + item.count, 0);
  const totalExamenes = stats.motivos.slice(3).reduce((acc, item) => acc + item.count, 0);
  const totalInmunizaciones = stats.inmunizaciones.reduce((acc, item) => acc + item.count, 0);

  autoTable(doc, {
    startY: 47,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    head: [['Indicador Clave', 'Valor', 'Detalle / Columnas Excel']],
    body: [
      ['Total de Atenciones Registradas', String(stats.total), 'Registros válidos en el periodo (A–BG)'],
      [
        'Consultas / Subsecuentes / Urgencias',
        String(totalConsultas),
        'Cols AA (Consulta), AB (Subsecuente), AC (Urgencia)',
      ],
      ['Exámenes Ocupacionales y Otros', String(totalExamenes), 'Cols AD–AG (Exámenes), AH (Otros)'],
      [
        'Dosis de Inmunización Aplicadas',
        String(totalInmunizaciones),
        'Cols W–Z (Hepatitis A/B, DT, Tifoidea, Influenza)',
      ],
      [
        'Enfermedad Común / Ocupacional',
        `${stats.eventos.enfComun} / ${stats.eventos.enfOcup}`,
        `Días de reposo enfermedad (Col AL): ${stats.eventos.diasReposoEnf}`,
      ],
      [
        'Accidente Trabajo / Incidente P.A.',
        `${stats.eventos.accTrabajo} / ${stats.eventos.incPrimeros}`,
        `Días de reposo accidente (Col AO): ${stats.eventos.diasReposoAcc}`,
      ],
      [
        'Total Jornadas Perdidas (AL + AO)',
        String(stats.eventos.diasReposoTotal),
        'Suma acumulada de días de reposo',
      ],
    ],
  });

  let currentY = getLastAutoTableY(doc) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('2. Distribución Demográfica (Sexo y Grupo de Edad)', 14, currentY);

  autoTable(doc, {
    startY: currentY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: { fillColor: [37, 99, 235], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    head: [['Col', 'Categoría Demográfica', 'Atenciones', '% del Total']],
    body: [
      ...stats.sexo.map((s) => [s.col, s.label, String(s.count), `${s.pct}%`]),
      ...stats.grupoEdad.map((g) => [g.col, `Grupo Etario: ${g.label}`, String(g.count), `${g.pct}%`]),
    ],
  });

  currentY = getLastAutoTableY(doc) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('3. Atenciones por Área de Trabajo (Columnas C – N)', 14, currentY);

  autoTable(doc, {
    startY: currentY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: { fillColor: [37, 99, 235], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
    head: [['Col', 'Área de Trabajo', 'Atenciones', '% del Total']],
    body: stats.areas.map((a) => [a.col, a.label, String(a.count), `${a.pct}%`]),
  });

  currentY = getLastAutoTableY(doc) + 8;
  if (currentY > 240) {
    doc.addPage();
    currentY = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('4. Motivo de Atención (AA – AH) e Inmunizaciones (W – Z)', 14, currentY);

  autoTable(doc, {
    startY: currentY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
    head: [['Col', 'Clasificación / Vacuna', 'Cantidad', '% del Total']],
    body: [
      ...stats.motivos.map((m) => [m.col, `Motivo: ${m.label}`, String(m.count), `${m.pct}%`]),
      ...stats.inmunizaciones.map((i) => [
        i.col,
        `Inmunización: ${i.label}`,
        String(i.count),
        `${i.pct}%`,
      ]),
    ],
  });

  currentY = getLastAutoTableY(doc) + 8;
  if (currentY > 235) {
    doc.addPage();
    currentY = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('5. Morbilidad por Grupo de Patologías (Columnas AQ – BG)', 14, currentY);

  autoTable(doc, {
    startY: currentY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: { fillColor: [225, 29, 72], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
    head: [['Col', 'Grupo de Patología', 'Casos', '% del Total']],
    body: stats.patologias.map((p) => [p.col, p.label, String(p.count), `${p.pct}%`]),
  });

  if (stats.topCie10.length > 0) {
    currentY = getLastAutoTableY(doc) + 8;
    if (currentY > 240) {
      doc.addPage();
      currentY = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('6. Principales Impresiones Diagnósticas CIE-10 (Columna AI)', 14, currentY);

    autoTable(doc, {
      startY: currentY + 3,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
      head: [['#', 'Impresión Diagnóstica CIE-10', 'Frecuencia', '% del Total']],
      body: stats.topCie10.map((item, idx) => [
        String(idx + 1),
        item.diag,
        String(item.count),
        `${item.pct}%`,
      ]),
    });
  }

  if (isAnnual && monthlyStore && activeYear) {
    currentY = getLastAutoTableY(doc) + 8;
    if (currentY > 235) {
      doc.addPage();
      currentY = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(`7. Evolución Mensual ${activeYear}`, 14, currentY);

    const monthlyRows = MONTHS.map((m) => {
      const mList = monthlyStore[`${activeYear}-${m.code}`] || [];
      const mStats = computeStatisticalSummary(mList);
      return [
        m.name,
        String(mStats.total),
        String(mStats.inmunizaciones.reduce((a, b) => a + b.count, 0)),
        String(mStats.eventos.enfComun + mStats.eventos.enfOcup),
        String(mStats.eventos.accTrabajo + mStats.eventos.incPrimeros),
        String(mStats.eventos.diasReposoTotal),
      ];
    });

    autoTable(doc, {
      startY: currentY + 3,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
      head: [['Mes', 'Atenciones', 'Inmuniz.', 'Enfermedades', 'Acc./Inc.', 'Días Reposo']],
      body: monthlyRows,
    });
  }

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${brandMd.codes.morbidity} · Matriz Registro de Morbilidad e Inmunizaciones · Página ${i} de ${pageCount}`,
      14,
      290
    );
  }

  doc.save(
    `Informe_Estadistico_${sanitizeFilenameToken(brandMd.codes.morbidity)}_${fileTag}.pdf`
  );
}

export async function generateWorkerClinicalHistoryPdf(
  worker: WorkerProfile,
  data: {
    certificates: CertificateRecord[];
    morbidityRecords: Md19Record[];
    immunizationRecord: VaccineWorkerRecord | null;
    priorityRecord: PriorityWorkerRecord | null;
    operationalAreas?: string[];
    vaccineScheme?: VaccineCatalogItem[];
  }
): Promise<void> {
  const { JsPDF, autoTable } = await loadPdfLibs();
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const m = 14;

  const companyLabel = (worker.company || 'PECSAMBIENTE').toUpperCase();
  const ageVal = calculateAgeFromBirthDate(worker.birthDate) || worker.workerAge || '—';
  const birthDisplay = formatDateToDDMMYYYY(normalizeBirthDateToISO(worker.birthDate)) || 'Sin registrar';
  const ingresoDisplay = formatDateToDDMMYYYY(normalizeBirthDateToISO(worker.fechaInicio)) || 'Sin registrar';
  const areaLabel = getWorkAreaLabel(worker) || 'Sin área asignada';
  const sexoLabel =
    worker.sexo === 'F' ? 'Femenino' : worker.sexo === 'M' ? 'Masculino' : 'Sin especificar';

  // Banner Header
  doc.setFillColor(11, 37, 69);
  doc.roundedRect(m, 12, w - m * 2, 23, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text('HISTORIA CLÍNICA OCUPACIONAL E HISTORIAL MÉDICO INDIVIDUAL', m + 5, 20.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    sanitizePdfText(
      `Empresa: ${companyLabel}   |   Emisión: ${formatDateToDDMMYYYY(getTodayISO())} ${getNowHHMM()}`
    ),
    m + 5,
    27
  );
  doc.text(
    sanitizePdfText(`Trabajador: ${worker.workerName}   |   C.I.: ${worker.workerId}`),
    m + 5,
    31.5
  );

  // 1. Datos Maestros del Trabajador
  let currentY = 41;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 37, 69);
  doc.text('1. Datos Personales y Ficha Ocupacional', m, currentY);

  const latestCertVitals = data.certificates[0]?.vitals;
  const effPeso =
    parseMetricNumber(worker.peso) ??
    parseMetricNumber(data.priorityRecord?.peso) ??
    parseMetricNumber(latestCertVitals?.weight);
  const effTallaCm =
    normalizeHeightToCm(worker.talla) ??
    normalizeHeightToCm(data.priorityRecord?.talla) ??
    normalizeHeightToCm(latestCertVitals?.height);
  const effCinturaCm =
    normalizeWaistToCm(worker.cintura) ??
    normalizeWaistToCm(data.priorityRecord?.cintura) ??
    normalizeWaistToCm(latestCertVitals?.waist);
  const bmi = calculateBMIValue(effPeso, effTallaCm);
  const cardioRisk = calculateWaistToHeightRisk(effCinturaCm, effTallaCm);

  autoTable(doc, {
    startY: currentY + 2.5,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2.2 },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 38 },
      1: { cellWidth: 53 },
      2: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 38 },
      3: { cellWidth: 'auto' },
    },
    body: [
      ['Apellidos y Nombres:', sanitizePdfText(worker.workerName), 'Cédula / ID:', worker.workerId],
      ['Empresa:', sanitizePdfText(companyLabel), 'Área Operativa:', sanitizePdfText(areaLabel)],
      ['Cargo:', sanitizePdfText(worker.workerRole || '—'), 'Estado Laboral:', worker.estado === 'Retirado' ? `RETIRADO (${worker.fechaRetiro || ''})` : 'ACTIVO'],
      ['Fecha Nacimiento:', `${birthDisplay} (${ageVal} años)`, 'Sexo:', sexoLabel],
      ['Tipo de Sangre:', worker.bloodType || 'Sin registrar', 'Fecha de Ingreso:', ingresoDisplay],
      ['Peso / Talla / IMC:', `${effPeso !== null ? `${effPeso} kg` : '—'} | ${effTallaCm !== null ? `${effTallaCm} cm` : '—'}${bmi.label ? ` | IMC ${bmi.label}` : ''}`, 'Cintura Abdominal:', effCinturaCm !== null ? `${effCinturaCm} cm` : 'Sin registrar'],
      ['Índice Cintura/Talla:', cardioRisk.ratio !== null ? cardioRisk.ratioLabel : '—', 'Riesgo Cardiometabólico:', sanitizePdfText(cardioRisk.title)],
      ['Alergias Conocidas:', sanitizePdfText(worker.allergies || 'Ninguna reportada'), 'Teléfono / Emerg.:', sanitizePdfText(worker.phone || 'Sin registrar')],
    ],
  });

  // 2. Exámenes Médicos Ocupacionales (EMO)
  currentY = getLastAutoTableY(doc) + 7;
  if (currentY > 250) {
    doc.addPage();
    currentY = 16;
  }
  const workerEmos = Array.isArray(worker.emoRecords)
    ? [...worker.emoRecords].sort((a, b) =>
        (b.examDate || '').localeCompare(a.examDate || '')
      )
    : [];
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 37, 69);
  doc.text(
    `2. Exámenes Médicos Ocupacionales — EMO (${workerEmos.length})`,
    m,
    currentY
  );

  if (workerEmos.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Sin exámenes médicos ocupacionales registrados.', m, currentY + 5);
    currentY += 8;
  } else {
    autoTable(doc, {
      startY: currentY + 2.5,
      margin: { left: m, right: m },
      theme: 'grid',
      headStyles: { fillColor: [67, 56, 202], textColor: 255, fontSize: 7.8 },
      bodyStyles: { fontSize: 7.5 },
      head: [['Tipo EMO', 'Fecha', 'Próx. EMO', 'Entidad / Médico', 'Aptitud', 'Hallazgos / Restricciones']],
      body: workerEmos.map((emo) => {
        const notes = [emo.findings, emo.restrictions].filter(Boolean).join(' | ');
        return [
          sanitizePdfText(emo.examType),
          formatDateToDDMMYYYY(emo.examDate) || emo.examDate || '—',
          emo.nextExamDate
            ? formatDateToDDMMYYYY(emo.nextExamDate) || emo.nextExamDate
            : '—',
          sanitizePdfText([emo.entity, emo.physician].filter(Boolean).join(' · ') || '—'),
          sanitizePdfText(emo.aptitude),
          sanitizePdfText(notes || '—'),
        ];
      }),
    });
    currentY = getLastAutoTableY(doc);
  }

  // 3. Certificados de Alto Riesgo
  currentY = currentY + 7;
  if (currentY > 250) {
    doc.addPage();
    currentY = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 37, 69);
  doc.text(`3. Certificados Médicos de Alto Riesgo (${data.certificates.length})`, m, currentY);

  if (data.certificates.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Sin certificados de alto riesgo emitidos.', m, currentY + 5);
    currentY += 8;
  } else {
    autoTable(doc, {
      startY: currentY + 2.5,
      margin: { left: m, right: m },
      theme: 'grid',
      headStyles: { fillColor: [11, 37, 69], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 7.8 },
      head: [['N° Reg.', 'Emisión', 'Vigencia', 'Riesgos Evaluados', 'Actividad', 'Aptitud']],
      body: data.certificates.map((c) => [
        c.regNumber || '—',
        formatDateToDDMMYYYY(c.issueDate) || c.issueDate,
        formatDateToDDMMYYYY(c.expiryDate) || c.expiryDate,
        sanitizePdfText((c.risks || []).map((r) => r.toUpperCase()).join(', ')),
        sanitizePdfText(c.activityToPerform || c.projectArea || '—'),
        c.aptitude,
      ]),
    });
    currentY = getLastAutoTableY(doc);
  }

  // 3. Grupos Prioritarios y Evoluciones
  currentY += 7;
  if (currentY > 245) {
    doc.addPage();
    currentY = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 37, 69);
  doc.text('4. Vigilancia en Grupos Prioritarios', m, currentY);

  if (!data.priorityRecord) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Trabajador no incluido en seguimiento de grupos prioritarios.', m, currentY + 5);
    currentY += 8;
  } else {
    const pr = data.priorityRecord;
    autoTable(doc, {
      startY: currentY + 2.5,
      margin: { left: m, right: m },
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2 },
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 42 },
      },
      body: [
        ['Grupos Prioritarios:', sanitizePdfText(pr.grupos.join(', ') || 'Sin asignar')],
        ['Nivel de Prioridad:', pr.prioridad],
        ['Signos Base (Peso/Talla/Cintura/IMC/PA):', sanitizePdfText(`${pr.peso || '—'} kg | ${normalizeHeightToCm(pr.talla) ?? (pr.talla || '—')} cm | Cint. ${normalizeWaistToCm(pr.cintura) ?? (pr.cintura || '—')} cm | IMC ${pr.imc || '—'} | PA ${pr.pa || '—'}`)],
        ['Antecedentes Personales:', sanitizePdfText(pr.antPersonales || 'Ninguno registrado')],
        ['Antecedentes Familiares:', sanitizePdfText(pr.antFamiliares || 'Ninguno registrado')],
        ['Medicación Habitual:', sanitizePdfText(pr.medicacion || worker.workerMedications || 'Ninguna')],
        ['Próxima Cita Médica:', sanitizePdfText(pr.proximaCita ? `${formatDateToDDMMYYYY(pr.proximaCita)}${pr.proximaCitaNota ? ' — ' + pr.proximaCitaNota : ''}` : 'Sin cita programada')],
      ],
    });
    currentY = getLastAutoTableY(doc);

    if (pr.evoluciones.length > 0) {
      currentY += 5;
      if (currentY > 245) {
        doc.addPage();
        currentY = 16;
      }
      autoTable(doc, {
        startY: currentY,
        margin: { left: m, right: m },
        theme: 'grid',
        headStyles: { fillColor: [180, 83, 9], textColor: 255, fontSize: 7.8 },
        bodyStyles: { fontSize: 7.5 },
        head: [['Fecha', 'Motivo', 'Diagnósticos', 'Tratamiento', 'Reposo', 'Próx. Cita']],
        body: [...pr.evoluciones]
          .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
          .map((ev) => [
            formatDateToDDMMYYYY(ev.fecha) || ev.fecha,
            sanitizePdfText(ev.motivo || '—'),
            sanitizePdfText(
              (ev.diagnosticos && ev.diagnosticos.length > 0
                ? ev.diagnosticos.join(' | ')
                : ev.diagnostico) || '—'
            ),
            sanitizePdfText(ev.tratamiento || '—'),
            `${ev.diasIncapacidad || 0}d`,
            ev.proximaCita ? formatDateToDDMMYYYY(ev.proximaCita) : '—',
          ]),
      });
      currentY = getLastAutoTableY(doc);
    }
  }

  // 4. Esquema de Inmunizaciones
  currentY += 7;
  if (currentY > 245) {
    doc.addPage();
    currentY = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 37, 69);
  doc.text('5. Registro de Inmunizaciones (Vacunación Ocupacional)', m, currentY);

  if (!data.immunizationRecord) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Sin ficha de vacunación registrada.', m, currentY + 5);
    currentY += 8;
  } else {
    const imm = data.immunizationRecord;
    const breakdown = buildVaccineBreakdown(imm, data.vaccineScheme);
    autoTable(doc, {
      startY: currentY + 2.5,
      margin: { left: m, right: m },
      theme: 'grid',
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 7.8 },
      bodyStyles: { fontSize: 7.3 },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 34 },
        1: { cellWidth: 32 },
      },
      head: [['Vacuna', 'Resumen', 'Dosis Aplicadas / Programadas', 'Dosis Faltantes']],
      body: [
        ...breakdown.map((vac) => {
          const registeredText = vac.slots
            .filter((s) => s.status !== 'missing')
            .map((s) => {
              const base =
                s.status === 'scheduled'
                  ? `${s.label}: Prog. ${s.displayDate}`
                  : `${s.label}: ${s.displayDate}`;
              const extraParts = [
                s.lote ? `Lote ${s.lote}` : '',
                s.aplicadoPor ? `Aplicó: ${s.aplicadoPor}` : '',
                s.institucion ? `Inst.: ${s.institucion}` : '',
              ].filter(Boolean);
              return extraParts.length > 0 ? `${base} (${extraParts.join(' · ')})` : base;
            })
            .join(' | ');
          const missingText = vac.slots
            .filter((s) => s.status === 'missing')
            .map((s) => s.label)
            .join(' | ');
          const summaryParts: string[] = [];
          summaryParts.push(`${vac.appliedCount} aplic.`);
          if (vac.scheduledCount > 0) summaryParts.push(`${vac.scheduledCount} prog.`);
          summaryParts.push(
            vac.missingCount > 0 ? `${vac.missingCount} falta(n)` : 'Completo'
          );
          return [
            sanitizePdfText(vac.name),
            sanitizePdfText(summaryParts.join(' · ')),
            sanitizePdfText(registeredText || 'Sin dosis registradas'),
            sanitizePdfText(missingText || 'Ninguna (Esquema completo)'),
          ];
        }),
        [
          'Estado Documental',
          sanitizePdfText(imm.estadoDoc || '—'),
          '',
          '',
        ],
      ],
    });
    currentY = getLastAutoTableY(doc);
  }

  // 5. Atenciones Médicas MD-19
  currentY += 7;
  if (currentY > 245) {
    doc.addPage();
    currentY = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 37, 69);
  doc.text(`6. Historial de Atenciones Médicas MD-19 (${data.morbidityRecords.length})`, m, currentY);

  if (data.morbidityRecords.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Sin atenciones médicas registradas en Morbilidad MD-19.', m, currentY + 5);
  } else {
    const areas = data.operationalAreas && data.operationalAreas.length > 0 ? data.operationalAreas : [...MD19_AREAS];
    const sortedMorb = [...data.morbidityRecords].sort((a, b) =>
      `${b.fecha || ''}${b.hora || ''}`.localeCompare(`${a.fecha || ''}${a.hora || ''}`)
    );
    autoTable(doc, {
      startY: currentY + 2.5,
      margin: { left: m, right: m },
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.8 },
      bodyStyles: { fontSize: 7.4 },
      head: [['Fecha', 'Mes', 'Área', 'Diagnóstico CIE-10', 'Reposo', 'Medicación']],
      body: sortedMorb.map((r) => {
        const areaStr = r.area || areas[r.areaIdx] || MD19_AREAS[r.areaIdx] || '—';
        const reposo = (r.enf?.[2] || 0) + (r.acc?.[2] || 0);
        return [
          formatDateToDDMMYYYY(r.fecha) || r.fecha || '—',
          r.mes || '—',
          sanitizePdfText(areaStr),
          sanitizePdfText(r.dx || '—'),
          reposo > 0 ? `${reposo}d` : '0d',
          sanitizePdfText(r.med || '—'),
        ];
      }),
    });
  }

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      sanitizePdfText(
        `${companyLabel} · Historia Clínica Individual: ${worker.workerName} (${worker.workerId}) · Página ${i} de ${pageCount}`
      ),
      m,
      290
    );
  }

  const safeFile = worker.workerName.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
  doc.save(`Historia_Clinica_${safeFile}_${worker.workerId}.pdf`);
}

function splitEcuadorianFullName(fullName: string): {
  apellido1: string;
  apellido2: string;
  nombre1: string;
  nombre2: string;
} {
  const parts = String(fullName || '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean);
  if (parts.length === 0) {
    return { apellido1: '', apellido2: '', nombre1: '', nombre2: '' };
  }
  if (parts.length === 1) {
    return { apellido1: parts[0], apellido2: '', nombre1: '', nombre2: '' };
  }
  if (parts.length === 2) {
    return { apellido1: parts[0], apellido2: '', nombre1: parts[1], nombre2: '' };
  }
  if (parts.length === 3) {
    return { apellido1: parts[0], apellido2: parts[1], nombre1: parts[2], nombre2: '' };
  }
  return {
    apellido1: parts[0],
    apellido2: parts[1],
    nombre1: parts[2],
    nombre2: parts.slice(3).join(' '),
  };
}

function formatIsoToYYYYMMDD(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  return iso.replace(/-/g, '/');
}

function formatExcelDoseLabel(label: string, index: number, isBooster: boolean): string {
  if (isBooster || isBoosterDoseLabel(label)) return 'refuerzo';
  const norm = String(label || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/\banual\b/.test(norm)) return 'anual';
  const numMatch = norm.match(/\b([1-9])\s*(?:ra|da|ta|ma|na|a|°|o)?\s*dosis\b/);
  if (numMatch) return `${numMatch[1]}°`;
  if (/\bunica\b/.test(norm)) return '1°';
  return `${index + 1}°`;
}

function getExtraColMatch(
  extraCols: Record<string, unknown> | undefined,
  patterns: RegExp[]
): string {
  if (!extraCols || typeof extraCols !== 'object') return '';
  for (const [k, v] of Object.entries(extraCols)) {
    const cleanKey = k
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
    if (patterns.some((re) => re.test(cleanKey))) {
      const val = String(v ?? '').trim();
      if (val) return val;
    }
  }
  return '';
}

const EXCEL_VACCINE_PRIORITY: Record<string, number> = {
  tet: 0,
  hep: 1,
  tif: 2,
  fa: 3,
  cov: 4,
  inf: 5,
  sar: 6,
};

const EXCEL_VACCINE_LABELS: Record<string, string> = {
  tet: 'Tétanos - Difteria',
  hep: 'Hepatitis A/B',
  tif: 'Fiebre Tifoidea',
  fa: 'Fiebre Amarilla',
  cov: 'COVID-19',
  inf: 'Influenza Estacional',
  sar: 'SAR / Otros',
};

export async function generateWorkerVaccinationPdf(
  workerImm: VaccineWorkerRecord,
  options?: {
    workerProfile?: WorkerProfile | null;
    vaccineScheme?: VaccineCatalogItem[];
  }
): Promise<void> {
  const { JsPDF, autoTable } = await loadPdfLibs();
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const m = 11;
  const contentW = pageW - m * 2; // 275mm

  const profile = options?.workerProfile || null;
  const brandImm = getBrandConfig();
  const isRetired = !workerImm.activo || workerImm.empresa === 'RETIRADOS';
  const companyLabel = (
    (!isRetired ? workerImm.empresa : workerImm.empresaOrigen) ||
    profile?.company ||
    brandImm.companyName ||
    ''
  ).toUpperCase();
  const rucLabel = brandImm.ruc || getExtraColMatch(workerImm.extraCols, [/\bruc\b/]) || '';
  const ciiuLabel = getExtraColMatch(workerImm.extraCols, [/\bciiu\b/]) || '';
  const healthFacilityLabel =
    getExtraColMatch(workerImm.extraCols, [/establecimiento.*salud/, /\bestablecimiento\b/]) ||
    '';
  const cedulaLabel = (workerImm.cedula || profile?.workerId || '').trim();
  const archivoLabel =
    getExtraColMatch(workerImm.extraCols, [/numero.*archivo/, /\barchivo\b/, /\bnro.*arch/]) ||
    '';
  const roleLabel = (workerImm.cargo || profile?.workerRole || '').toUpperCase();
  const sexoLabel = (profile?.sexo || '').toUpperCase();
  const nameParts = splitEcuadorianFullName(workerImm.nombre);

  // Paleta exacta del formato Excel MSP
  const COLOR_SECTION_BAR: [number, number, number] = [204, 204, 255]; // #CCCCFF
  const COLOR_HEADER_GREEN: [number, number, number] = [204, 255, 204]; // #CCFFCC
  const COLOR_VACCINE_CYAN: [number, number, number] = [204, 255, 255]; // #CCFFFF
  const BORDER_COLOR: [number, number, number] = [75, 85, 99];
  const TEXT_BLACK: [number, number, number] = [15, 23, 42];

  const drawSectionBar = (y: number, title: string, rightNote?: string, h = 5.8) => {
    doc.setFillColor(...COLOR_SECTION_BAR);
    doc.setDrawColor(...BORDER_COLOR);
    doc.setLineWidth(0.3);
    doc.rect(m, y, contentW, h, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(0, 0, 0);
    doc.text(sanitizePdfText(title), m + 2, y + h / 2 + 0.9);
    if (rightNote) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(30, 41, 59);
      doc.text(sanitizePdfText(rightNote), m + contentW - 2, y + h / 2 + 0.8, {
        align: 'right',
      });
    }
    return y + h;
  };

  // =========================================================================
  // SECCIÓN A. DATOS DEL ESTABLECIMIENTO - EMPRESA Y USUARIO
  // =========================================================================
  let currentY = 8;
  const retiredTag = isRetired
    ? `RETIRADO${workerImm.fechaRetiro ? ` (${formatDateToDDMMYYYY(workerImm.fechaRetiro) || workerImm.fechaRetiro})` : ''}`
    : undefined;
  currentY = drawSectionBar(
    currentY,
    'A. DATOS DEL ESTABLECIMIENTO - EMPRESA Y USUARIO',
    retiredTag
  );

  // Fila 1: Empresa, RUC, CIIU, Establecimiento de Salud, HCU, Archivo (total = 275mm)
  autoTable(doc, {
    startY: currentY,
    margin: { left: m, right: m },
    tableWidth: contentW,
    theme: 'grid',
    styles: {
      fontSize: 6.7,
      cellPadding: { top: 1.4, right: 1.6, bottom: 1.4, left: 1.6 },
      lineColor: BORDER_COLOR,
      lineWidth: 0.25,
      textColor: TEXT_BLACK,
      halign: 'center',
      valign: 'middle',
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { cellWidth: 74 },
      1: { cellWidth: 42 },
      2: { cellWidth: 30 },
      3: { cellWidth: 57 },
      4: { cellWidth: 39 },
      5: { cellWidth: 33 },
    },
    body: [
      [
        {
          content: 'INSTITUCIÓN DEL SISTEMA O NOMBRE DE LA\nEMPRESA',
          styles: { fillColor: COLOR_HEADER_GREEN, fontStyle: 'normal', minCellHeight: 8.2 },
        },
        {
          content: 'RUC',
          styles: { fillColor: COLOR_HEADER_GREEN, fontStyle: 'normal', minCellHeight: 8.2 },
        },
        {
          content: 'CIIU',
          styles: { fillColor: COLOR_HEADER_GREEN, fontStyle: 'normal', minCellHeight: 8.2 },
        },
        {
          content: 'ESTABLECIMIENTO DE SALUD',
          styles: { fillColor: COLOR_HEADER_GREEN, fontStyle: 'normal', minCellHeight: 8.2 },
        },
        {
          content: 'NÚMERO DE\nHISTORIA CLÍNICA',
          styles: { fillColor: COLOR_HEADER_GREEN, fontStyle: 'normal', minCellHeight: 8.2 },
        },
        {
          content: 'NÚMERO DE\nARCHIVO',
          styles: { fillColor: COLOR_HEADER_GREEN, fontStyle: 'normal', minCellHeight: 8.2 },
        },
      ],
      [
        {
          content: sanitizePdfText(companyLabel),
          styles: { fontStyle: 'bold', fontSize: 7.4, minCellHeight: 6.8, fillColor: [255, 255, 255] },
        },
        {
          content: sanitizePdfText(rucLabel),
          styles: { fontSize: 7.4, minCellHeight: 6.8, fillColor: [255, 255, 255] },
        },
        {
          content: sanitizePdfText(ciiuLabel),
          styles: { fontSize: 7.4, minCellHeight: 6.8, fillColor: [255, 255, 255] },
        },
        {
          content: sanitizePdfText(healthFacilityLabel),
          styles: { fontSize: 7.2, minCellHeight: 6.8, fillColor: [255, 255, 255] },
        },
        {
          content: sanitizePdfText(cedulaLabel),
          styles: { fontStyle: 'bold', fontSize: 7.6, minCellHeight: 6.8, fillColor: [255, 255, 255] },
        },
        {
          content: sanitizePdfText(archivoLabel),
          styles: { fontSize: 7.2, minCellHeight: 6.8, fillColor: [255, 255, 255] },
        },
      ],
    ],
  });

  // Fila 2: Apellidos, Nombres, Sexo, Cargo/Ocupación (total = 275mm)
  currentY = getLastAutoTableY(doc);
  autoTable(doc, {
    startY: currentY,
    margin: { left: m, right: m },
    tableWidth: contentW,
    theme: 'grid',
    styles: {
      fontSize: 6.7,
      cellPadding: { top: 1.4, right: 1.6, bottom: 1.4, left: 1.6 },
      lineColor: BORDER_COLOR,
      lineWidth: 0.25,
      textColor: TEXT_BLACK,
      halign: 'center',
      valign: 'middle',
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { cellWidth: 52 },
      1: { cellWidth: 52 },
      2: { cellWidth: 52 },
      3: { cellWidth: 52 },
      4: { cellWidth: 17 },
      5: { cellWidth: 50 },
    },
    body: [
      [
        { content: 'PRIMER APELLIDO', styles: { fillColor: COLOR_HEADER_GREEN, minCellHeight: 6.8 } },
        { content: 'SEGUNDO APELLIDO', styles: { fillColor: COLOR_HEADER_GREEN, minCellHeight: 6.8 } },
        { content: 'PRIMER NOMBRE', styles: { fillColor: COLOR_HEADER_GREEN, minCellHeight: 6.8 } },
        { content: 'SEGUNDO NOMBRE', styles: { fillColor: COLOR_HEADER_GREEN, minCellHeight: 6.8 } },
        { content: 'SEXO', styles: { fillColor: COLOR_HEADER_GREEN, minCellHeight: 6.8 } },
        { content: 'CARGO / OCUPACIÓN', styles: { fillColor: COLOR_HEADER_GREEN, minCellHeight: 6.8 } },
      ],
      [
        {
          content: sanitizePdfText(nameParts.apellido1.toUpperCase()),
          styles: { fontStyle: 'bold', fontSize: 7.4, minCellHeight: 6.8, fillColor: [255, 255, 255] },
        },
        {
          content: sanitizePdfText(nameParts.apellido2.toUpperCase()),
          styles: { fontStyle: 'bold', fontSize: 7.4, minCellHeight: 6.8, fillColor: [255, 255, 255] },
        },
        {
          content: sanitizePdfText(nameParts.nombre1.toUpperCase()),
          styles: { fontStyle: 'bold', fontSize: 7.4, minCellHeight: 6.8, fillColor: [255, 255, 255] },
        },
        {
          content: sanitizePdfText(nameParts.nombre2.toUpperCase()),
          styles: { fontStyle: 'bold', fontSize: 7.4, minCellHeight: 6.8, fillColor: [255, 255, 255] },
        },
        {
          content: sanitizePdfText(sexoLabel),
          styles: { fontStyle: 'bold', fontSize: 7.6, minCellHeight: 6.8, fillColor: [255, 255, 255] },
        },
        {
          content: sanitizePdfText(roleLabel),
          styles: { fontSize: 7, minCellHeight: 6.8, fillColor: [255, 255, 255] },
        },
      ],
    ],
  });

  // =========================================================================
  // SECCIÓN B. INMUNIZACIONES
  // =========================================================================
  currentY = getLastAutoTableY(doc) + 3.2;
  currentY = drawSectionBar(currentY, 'B. INMUNIZACIONES');

  const rawScheme =
    options?.vaccineScheme && options.vaccineScheme.length > 0
      ? options.vaccineScheme
      : DEFAULT_VACCINE_SCHEME;

  // Ordenar igual que el formato Excel: Tétanos-Difteria, Hepatitis A/B, Fiebre Tifoidea y luego las demás
  const orderedScheme = [...rawScheme].sort((a, b) => {
    const pa = EXCEL_VACCINE_PRIORITY[a.key] ?? 99;
    const pb = EXCEL_VACCINE_PRIORITY[b.key] ?? 99;
    if (pa !== pb) return pa - pb;
    return 0;
  });

  const breakdown = buildVaccineBreakdown(workerImm, orderedScheme);
  const schemeMap = new Map(orderedScheme.map((v) => [v.key, v]));

  const tableRows: RowInput[] = [];
  breakdown.forEach((vac) => {
    const vacConfig = schemeMap.get(vac.key);
    const displayVacName = EXCEL_VACCINE_LABELS[vac.key] || vac.name;
    const slotCount = vac.slots.length;

    // Determinar si el esquema primario (dosis no refuerzo) está completo
    const primaryIndices: number[] = [];
    const boosterFlags: boolean[] = [];
    vac.slots.forEach((slot, idx) => {
      const doseCfg = vacConfig?.doses[idx];
      const isBooster = isBoosterDoseConfig(doseCfg || { label: slot.label });
      boosterFlags.push(isBooster);
      if (!isBooster) primaryIndices.push(idx);
    });

    const primaryComplete =
      primaryIndices.length > 0 &&
      primaryIndices.every((idx) => vac.slots[idx]?.status === 'applied');
    const completionRowIdx = primaryComplete
      ? primaryIndices[primaryIndices.length - 1]
      : -1;

    vac.slots.forEach((slot, slotIdx) => {
      const isBooster = boosterFlags[slotIdx];
      const doseShort = formatExcelDoseLabel(slot.label, slotIdx, isBooster);

      // Fecha en formato aaaa/mm/dd únicamente para dosis aplicadas
      let fechaCell = '';
      if (slot.status === 'applied') {
        fechaCell = slot.isoDate
          ? formatIsoToYYYYMMDD(slot.isoDate)
          : slot.rawValue;
      }

      // Observaciones: si está programada a futuro, o si hay texto no-estándar en celda vacía
      let obsCell = '';
      if (slot.status === 'scheduled') {
        const progDate = slot.isoDate
          ? formatIsoToYYYYMMDD(slot.isoDate)
          : slot.rawValue;
        obsCell = progDate ? `Programada: ${progDate}` : 'Programada';
      } else if (slot.status === 'missing' && slot.rawValue) {
        const up = slot.rawValue.toUpperCase();
        if (up !== 'FALTA' && up !== 'PENDIENTE' && up !== 'SIN DOSIS' && up !== 'N/A' && up !== '-') {
          obsCell = slot.rawValue;
        }
      }

      const rowCells: CellInput[] = [
        {
          content: sanitizePdfText(doseShort),
          styles: {
            fillColor: COLOR_VACCINE_CYAN,
            halign: 'center',
            valign: 'middle',
            fontSize: 6.9,
          },
        },
        {
          content: sanitizePdfText(fechaCell),
          styles: { halign: 'center', valign: 'middle', fontSize: 6.9 },
        },
        {
          content: sanitizePdfText(slot.lote || ''),
          styles: { halign: 'center', valign: 'middle', fontSize: 6.8 },
        },
        {
          content: slotIdx === completionRowIdx ? 'X' : '',
          styles: {
            halign: 'center',
            valign: 'middle',
            fontStyle: 'bold',
            fontSize: 8.4,
          },
        },
        {
          content: sanitizePdfText(slot.aplicadoPor || ''),
          styles: { halign: 'left', valign: 'middle', fontSize: 6.7 },
        },
        {
          content: sanitizePdfText(slot.institucion || ''),
          styles: { halign: 'left', valign: 'middle', fontSize: 6.7 },
        },
        {
          content: sanitizePdfText(obsCell),
          styles: {
            halign: 'left',
            valign: 'middle',
            fontSize: 6.6,
            textColor: slot.status === 'scheduled' ? [71, 85, 105] : TEXT_BLACK,
          },
        },
      ];

      if (slotIdx === 0) {
        const vaccineCell: CellInput = {
          content: sanitizePdfText(displayVacName),
          rowSpan: slotCount,
          styles: {
            fillColor: COLOR_VACCINE_CYAN,
            halign: 'center',
            valign: 'middle',
            fontSize: 7.2,
            fontStyle: 'normal',
            textColor: TEXT_BLACK,
          },
        };
        tableRows.push([vaccineCell, ...rowCells]);
      } else {
        tableRows.push(rowCells);
      }
    });
  });

  // Calcular altura mínima de fila para aprovechar limpiamente la hoja A4 horizontal
  const totalDoseRows = tableRows.length;
  const headerEstH = 10.5;
  const footerReserveH = 10;
  const remainingH = Math.max(0, pageH - currentY - headerEstH - footerReserveH);
  const dynamicRowH =
    totalDoseRows > 0
      ? Math.max(4.7, Math.min(6.4, remainingH / totalDoseRows))
      : 5.8;

  autoTable(doc, {
    startY: currentY,
    margin: { left: m, right: m, bottom: footerReserveH },
    tableWidth: contentW,
    theme: 'grid',
    styles: {
      fontSize: 6.8,
      cellPadding: { top: 0.9, right: 1.4, bottom: 0.9, left: 1.4 },
      minCellHeight: dynamicRowH,
      lineColor: BORDER_COLOR,
      lineWidth: 0.25,
      valign: 'middle',
      overflow: 'linebreak',
      textColor: TEXT_BLACK,
      fillColor: [255, 255, 255],
    },
    headStyles: {
      fillColor: COLOR_HEADER_GREEN,
      textColor: TEXT_BLACK,
      fontStyle: 'normal',
      fontSize: 6.6,
      halign: 'center',
      valign: 'middle',
      lineColor: BORDER_COLOR,
      lineWidth: 0.25,
      cellPadding: { top: 1.4, right: 1.2, bottom: 1.4, left: 1.2 },
    },
    columnStyles: {
      0: { cellWidth: 42 }, // VACUNAS
      1: { cellWidth: 16 }, // DOSIS
      2: { cellWidth: 25 }, // FECHA (aaaa/mm/dd)
      3: { cellWidth: 26 }, // LOTE
      4: { cellWidth: 22 }, // ESQUEMA COMPLETO (marcar X)
      5: { cellWidth: 50 }, // NOMBRES COMPLETOS DEL RESPONSABLE
      6: { cellWidth: 44 }, // ESTABLECIMIENTO DONDE SE COLOCÓ
      7: { cellWidth: 50 }, // OBSERVACIONES
    },
    head: [
      [
        'VACUNAS',
        'DOSIS',
        'FECHA\n( aaaa/mm/dd )',
        'LOTE',
        'ESQUEMA\nCOMPLETO\n(marcar X)',
        'NOMBRES COMPLETOS DEL\nRESPONSABLE DE LA\nVACUNACIÓN',
        'ESTABLECIMIENTO DE\nSALUD DONDE SE\nCOLOCÓ LA VACUNA.',
        'OBSERVACIONES',
      ],
    ],
    body: tableRows,
  });

  // Pie de página discreto
  const pageCount = doc.getNumberOfPages();
  const emissionStr = `${formatIsoToYYYYMMDD(getTodayISO())} ${getNowHHMM()}`;
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(
      sanitizePdfText(
        `${brandImm.codes.dm16} · Ficha Individual de Inmunizaciones · ${workerImm.nombre}${cedulaLabel ? ` (C.I.: ${cedulaLabel})` : ''} · Emisión: ${emissionStr}`
      ),
      m,
      pageH - 4.5
    );
    doc.text(`Página ${i} de ${pageCount}`, pageW - m, pageH - 4.5, {
      align: 'right',
    });
  }

  const safeName = (workerImm.nombre || 'Paciente')
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_]/g, '');
  const safeId = (workerImm.cedula || 'SN').replace(/[^a-zA-Z0-9_-]/g, '');
  doc.save(`Ficha_Vacunacion_${safeName}_${safeId}.pdf`);
}

export type InventoryPdfSection = 'stock' | 'movements' | 'destinations' | 'all';

export interface InventoryDestinationGroupPdf {
  destination: string;
  dispatchCount: number;
  totalUnits: number;
  lastDate: string;
  items: Array<{
    itemName: string;
    unit: string;
    totalQty: number;
    lastDate: string;
  }>;
}

export interface GenerateInventoryPdfPayload {
  section: InventoryPdfSection;
  items: InventoryItem[];
  movements: InventoryMovement[];
  exitsByDestination: InventoryDestinationGroupPdf[];
  generatedBy?: string;
  filterNote?: string;
  documentCode?: string;
}

function getInventoryExpiryState(
  expiryDate?: string,
  refDate = getTodayISO()
): 'none' | 'ok' | 'soon' | 'expired' {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return 'none';
  const exp = new Date(`${expiryDate}T00:00:00`);
  const ref = new Date(`${refDate}T00:00:00`);
  if (Number.isNaN(exp.getTime()) || Number.isNaN(ref.getTime())) return 'none';
  const diffDays = Math.ceil((exp.getTime() - ref.getTime()) / 86400000);
  if (diffDays < 0) return 'expired';
  if (diffDays <= 45) return 'soon';
  return 'ok';
}

export async function generateInventoryPdf(
  payload: GenerateInventoryPdfPayload
): Promise<void> {
  const { JsPDF, autoTable } = await loadPdfLibs();
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  const m = 12;
  const todayIso = getTodayISO();

  const titleBySection: Record<InventoryPdfSection, string> = {
    stock: 'INFORME DE EXISTENCIAS DE INVENTARIO',
    movements: 'INFORME DE ENTRADAS Y SALIDAS DE INVENTARIO',
    destinations: 'INFORME DE SALIDAS POR LUGAR DE DESTINO',
    all: 'INFORME INTEGRAL DE INVENTARIO DE INSUMOS',
  };

  const titleText = titleBySection[payload.section];
  const hasFilter = Boolean(payload.filterNote && payload.filterNote.trim());
  const bannerHeight = hasFilter ? 25 : 22;
  const brand = getBrandConfig();
  const logoUrl = getEffectiveLogoDataUrl(brand, true);
  const resolvedDocCode = (payload.documentCode ?? getInventarioCodeWithRev(brand)).trim();
  const logoBoxW = logoUrl ? 56 : 0;
  const codeBoxW = resolvedDocCode ? 46 : 0;
  const innerW = w - m * 2;
  const centerX = m + logoBoxW;
  const centerW = innerW - logoBoxW - codeBoxW;
  const textX = centerX + 5;

  // Header Banner (white left logo box + dark navy center panel + optional right white code box)
  if (logoUrl || resolvedDocCode) {
    if (logoUrl) {
      doc.setFillColor(255, 255, 255);
      doc.rect(m, 10, logoBoxW, bannerHeight, 'F');
    }
    doc.setFillColor(11, 37, 69);
    doc.rect(centerX, 10, centerW, bannerHeight, 'F');
    if (resolvedDocCode) {
      doc.setFillColor(255, 255, 255);
      doc.rect(centerX + centerW, 10, codeBoxW, bannerHeight, 'F');
    }
    doc.setDrawColor(11, 37, 69);
    doc.setLineWidth(0.35);
    doc.rect(m, 10, innerW, bannerHeight, 'S');
    if (logoUrl) {
      doc.line(centerX, 10, centerX, 10 + bannerHeight);
    }
    if (resolvedDocCode) {
      doc.line(centerX + centerW, 10, centerX + centerW, 10 + bannerHeight);
    }

    if (logoUrl) {
      try {
        const imgFmt =
          logoUrl.startsWith('data:image/jpeg') || logoUrl.startsWith('data:image/jpg')
            ? 'JPEG'
            : 'PNG';
        const padX = 4;
        const padY = 3.5;
        const maxW = logoBoxW - padX * 2;
        const maxH = bannerHeight - padY * 2;
        // Preserve image aspect ratio (default PECS logo is 320x94)
        let natW = 320;
        let natH = 94;
        await new Promise<void>((resolve) => {
          const probe = new Image();
          probe.onload = () => {
            if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
              natW = probe.naturalWidth;
              natH = probe.naturalHeight;
            }
            resolve();
          };
          probe.onerror = () => resolve();
          probe.src = logoUrl;
        });
        const ratio = natW / natH;
        let drawW = maxW;
        let drawH = drawW / ratio;
        if (drawH > maxH) {
          drawH = maxH;
          drawW = drawH * ratio;
        }
        const imgX = m + (logoBoxW - drawW) / 2;
        const imgY = 10 + (bannerHeight - drawH) / 2;
        doc.addImage(logoUrl, imgFmt, imgX, imgY, drawW, drawH);
      } catch {
        // Ignore logo decode errors gracefully
      }
    }

    if (resolvedDocCode) {
      const boxCx = centerX + centerW + codeBoxW / 2;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.4);
      doc.setTextColor(100, 116, 139);
      doc.text('CÓDIGO', boxCx, 10 + bannerHeight * 0.34, { align: 'center' });

      const codeParts = resolvedDocCode
        .split('·')
        .map((p) => p.trim())
        .filter(Boolean);
      const codeLines = codeParts.flatMap((part) =>
        doc.splitTextToSize(sanitizePdfText(part), codeBoxW - 4) as string[]
      );
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(codeLines.length > 2 ? 7 : 8.2);
      doc.setTextColor(11, 37, 69);
      doc.text(codeLines, boxCx, 10 + bannerHeight * 0.56, {
        align: 'center',
        lineHeightFactor: 1.2,
        maxWidth: codeBoxW - 4,
      });
    }
  } else {
    doc.setFillColor(11, 37, 69);
    doc.roundedRect(m, 10, innerW, bannerHeight, 2, 2, 'F');
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(resolvedDocCode ? 11.2 : 12);
  doc.setTextColor(255, 255, 255);
  doc.text(titleText, textX, hasFilter ? 17.5 : 18, { maxWidth: centerW - 8 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(167, 243, 208);
  const metaParts = [
    'Sistema Documental SSO',
    `Emisión: ${formatDateToDDMMYYYY(todayIso)} ${getNowHHMM()}`,
    payload.generatedBy ? `Responsable: ${payload.generatedBy}` : '',
  ].filter(Boolean);
  doc.text(sanitizePdfText(metaParts.join('  |  ')), textX, hasFilter ? 23.5 : 24.5, {
    maxWidth: centerW - 8,
  });

  if (hasFilter) {
    doc.setFontSize(7.6);
    doc.setTextColor(226, 232, 240);
    doc.text(sanitizePdfText(`Filtros aplicados: ${payload.filterNote}`), textX, 29.5, {
      maxWidth: centerW - 8,
    });
  }

  let currentY = 10 + bannerHeight + 5;

  // KPI Strip tailored to selected section
  const totalUnitsStock = payload.items.reduce((acc, it) => acc + it.stock, 0);
  const criticalItemsCount = payload.items.filter(
    (it) => it.stock <= 0 || (it.minStock > 0 && it.stock <= it.minStock)
  ).length;
  const totalEntryUnits = payload.movements
    .filter((mv) => mv.type === 'entrada')
    .reduce((acc, mv) => acc + mv.quantity, 0);
  const totalExitUnits = payload.movements
    .filter((mv) => mv.type === 'salida')
    .reduce((acc, mv) => acc + mv.quantity, 0);
  const totalDestUnits = payload.exitsByDestination.reduce(
    (acc, d) => acc + d.totalUnits,
    0
  );
  const totalDestDispatches = payload.exitsByDestination.reduce(
    (acc, d) => acc + d.dispatchCount,
    0
  );

  const kpiHead: string[] = [];
  const kpiRow: string[] = [];

  if (payload.section === 'stock' || payload.section === 'all') {
    kpiHead.push('Insumos Listados', 'Unidades en Stock', 'Stock Crítico / Agotado');
    kpiRow.push(
      String(payload.items.length),
      String(totalUnitsStock),
      String(criticalItemsCount)
    );
  }
  if (payload.section === 'movements' || payload.section === 'all') {
    kpiHead.push('Movimientos', 'Total Entradas', 'Total Salidas');
    kpiRow.push(
      String(payload.movements.length),
      `+${totalEntryUnits}`,
      `-${totalExitUnits}`
    );
  }
  if (payload.section === 'destinations' || payload.section === 'all') {
    kpiHead.push('Lugares Atendidos', 'Despachos Realizados', 'Unidades Entregadas');
    kpiRow.push(
      String(payload.exitsByDestination.length),
      String(totalDestDispatches),
      String(totalDestUnits)
    );
  }

  autoTable(doc, {
    startY: currentY,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: {
      fontSize: 8.2,
      cellPadding: 2.2,
      halign: 'center',
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [51, 65, 85],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    head: [kpiHead],
    body: [kpiRow],
  });

  currentY = getLastAutoTableY(doc) + 6;
  let sectionCounter = 1;

  // SECTION: EXISTENCIAS
  if (payload.section === 'stock' || payload.section === 'all') {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(11, 37, 69);
    doc.text(
      `${sectionCounter}. Existencias Actuales de Insumos (${payload.items.length})`,
      m,
      currentY
    );
    sectionCounter += 1;

    if (payload.items.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text('No hay insumos registrados con los criterios seleccionados.', m, currentY + 5);
      currentY += 11;
    } else {
      const stockStatusList: string[] = [];
      const stockRows = payload.items.map((it) => {
        const isOut = it.stock <= 0;
        const isLow = !isOut && it.minStock > 0 && it.stock <= it.minStock;
        const statusText = isOut ? 'Agotado' : isLow ? 'Stock bajo' : 'Disponible';
        stockStatusList.push(statusText);

        const expState = getInventoryExpiryState(it.expiryDate, todayIso);
        const expText = it.expiryDate
          ? `${formatDateToDDMMYYYY(it.expiryDate)}${
              expState === 'expired'
                ? ' (Caducado)'
                : expState === 'soon'
                  ? ' (Por vencer)'
                  : ''
            }`
          : 'Sin fecha';

        return [
          sanitizePdfText(it.code || '—'),
          sanitizePdfText(it.name),
          sanitizePdfText(it.category),
          sanitizePdfText(it.unit),
          String(it.stock),
          String(it.minStock),
          statusText,
          sanitizePdfText(it.lote || '—'),
          sanitizePdfText(expText),
          sanitizePdfText(it.location || 'Almacén principal'),
        ];
      });

      autoTable(doc, {
        startY: currentY + 2.5,
        margin: { left: m, right: m },
        theme: 'grid',
        styles: {
          fontSize: 7.4,
          cellPadding: 2,
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
          valign: 'middle',
          overflow: 'linebreak',
          textColor: [15, 23, 42],
        },
        headStyles: {
          fillColor: [11, 37, 69],
          textColor: 255,
          fontStyle: 'bold',
          fontSize: 7.6,
        },
        columnStyles: {
          0: { cellWidth: 20 },
          1: { cellWidth: 52, fontStyle: 'bold' },
          2: { cellWidth: 34 },
          3: { cellWidth: 20 },
          4: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
          5: { cellWidth: 18, halign: 'right' },
          6: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
          7: { cellWidth: 24 },
          8: { cellWidth: 27 },
          9: { cellWidth: 36 },
        },
        head: [
          [
            'Código',
            'Insumo',
            'Categoría',
            'Unidad',
            'Stock',
            'Mínimo',
            'Estado',
            'Lote',
            'Caducidad',
            'Ubicación',
          ],
        ],
        body: stockRows,
        didParseCell(data) {
          if (data.section !== 'body') return;
          if (data.column.index === 6) {
            const st = stockStatusList[data.row.index];
            if (st === 'Agotado') {
              data.cell.styles.fillColor = [254, 242, 242];
              data.cell.styles.textColor = [185, 28, 28];
            } else if (st === 'Stock bajo') {
              data.cell.styles.fillColor = [255, 251, 235];
              data.cell.styles.textColor = [180, 83, 9];
            } else {
              data.cell.styles.fillColor = [236, 253, 245];
              data.cell.styles.textColor = [6, 95, 70];
            }
          }
        },
      });
      currentY = getLastAutoTableY(doc) + 8;
    }
  }

  // SECTION: ENTRADAS Y SALIDAS
  if (payload.section === 'movements' || payload.section === 'all') {
    if (payload.section === 'all' && currentY > h - 45) {
      doc.addPage();
      currentY = 14;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(11, 37, 69);
    doc.text(
      `${sectionCounter}. Registro Cronológico de Entradas y Salidas (${payload.movements.length})`,
      m,
      currentY
    );
    sectionCounter += 1;

    if (payload.movements.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text('No hay entradas ni salidas registradas con los criterios seleccionados.', m, currentY + 5);
      currentY += 11;
    } else {
      const movTypes: string[] = [];
      const movRows = payload.movements.map((mv) => {
        const isEntry = mv.type === 'entrada';
        movTypes.push(isEntry ? 'ENTRADA' : 'SALIDA');
        const dateTime = `${formatDateToDDMMYYYY(mv.fecha)}${mv.hora ? ` ${mv.hora}` : ''}`;
        const place = isEntry
          ? mv.originOrSupplier || 'Ingreso a bodega'
          : mv.destination || 'Destino no indicado';
        const respRef = [mv.responsible, mv.reference ? `Ref: ${mv.reference}` : '']
          .filter(Boolean)
          .join(' | ');

        return [
          sanitizePdfText(dateTime),
          isEntry ? 'ENTRADA' : 'SALIDA',
          sanitizePdfText(mv.itemName),
          sanitizePdfText(`${isEntry ? '+' : '-'}${mv.quantity} ${mv.unit}`),
          `${mv.stockBefore} -> ${mv.stockAfter}`,
          sanitizePdfText(place),
          sanitizePdfText(respRef || '—'),
          sanitizePdfText(mv.notes || '—'),
        ];
      });

      autoTable(doc, {
        startY: currentY + 2.5,
        margin: { left: m, right: m },
        theme: 'grid',
        styles: {
          fontSize: 7.3,
          cellPadding: 2,
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
          valign: 'middle',
          overflow: 'linebreak',
          textColor: [15, 23, 42],
        },
        headStyles: {
          fillColor: [15, 118, 110],
          textColor: 255,
          fontStyle: 'bold',
          fontSize: 7.5,
        },
        columnStyles: {
          0: { cellWidth: 27 },
          1: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
          2: { cellWidth: 47, fontStyle: 'bold' },
          3: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
          4: { cellWidth: 26, halign: 'right' },
          5: { cellWidth: 53 },
          6: { cellWidth: 42 },
          7: { cellWidth: 34 },
        },
        head: [
          [
            'Fecha / Hora',
            'Tipo',
            'Insumo',
            'Cantidad',
            'Antes -> Desp.',
            'Lugar de Destino / Origen',
            'Responsable / Ref.',
            'Observaciones',
          ],
        ],
        body: movRows,
        didParseCell(data) {
          if (data.section !== 'body') return;
          const t = movTypes[data.row.index];
          if (data.column.index === 1 || data.column.index === 3) {
            if (t === 'ENTRADA') {
              data.cell.styles.fillColor = [236, 253, 245];
              data.cell.styles.textColor = [6, 95, 70];
            } else {
              data.cell.styles.fillColor = [255, 251, 235];
              data.cell.styles.textColor = [180, 83, 9];
            }
          }
        },
      });
      currentY = getLastAutoTableY(doc) + 8;
    }
  }

  // SECTION: SALIDAS POR LUGAR DE DESTINO
  if (payload.section === 'destinations' || payload.section === 'all') {
    if (payload.section === 'all' && currentY > h - 45) {
      doc.addPage();
      currentY = 14;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(11, 37, 69);
    doc.text(
      `${sectionCounter}. Consolidado de Salidas por Lugar de Destino (${payload.exitsByDestination.length})`,
      m,
      currentY
    );

    if (payload.exitsByDestination.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text('Aún no se han registrado salidas de insumos hacia lugares de destino.', m, currentY + 5);
    } else {
      type DestRowKind = 'group' | 'item';
      const rowKinds: DestRowKind[] = [];
      const destRows: Array<Array<string | { content: string; colSpan?: number }>> = [];

      payload.exitsByDestination.forEach((dest) => {
        rowKinds.push('group');
        destRows.push([
          {
            content: sanitizePdfText(
              `DESTINO: ${dest.destination}  (${dest.dispatchCount} despacho(s) · ${dest.totalUnits} unidad(es) entregadas · Última salida: ${formatDateToDDMMYYYY(dest.lastDate)})`
            ),
            colSpan: 5,
          },
        ]);

        dest.items.forEach((it) => {
          rowKinds.push('item');
          destRows.push([
            sanitizePdfText(dest.destination),
            sanitizePdfText(it.itemName),
            String(it.totalQty),
            sanitizePdfText(it.unit),
            sanitizePdfText(formatDateToDDMMYYYY(it.lastDate)),
          ]);
        });
      });

      autoTable(doc, {
        startY: currentY + 2.5,
        margin: { left: m, right: m },
        theme: 'grid',
        styles: {
          fontSize: 7.6,
          cellPadding: 2.1,
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
          valign: 'middle',
          overflow: 'linebreak',
          textColor: [15, 23, 42],
        },
        headStyles: {
          fillColor: [180, 83, 9],
          textColor: 255,
          fontStyle: 'bold',
          fontSize: 7.8,
        },
        columnStyles: {
          0: { cellWidth: 74 },
          1: { cellWidth: 105, fontStyle: 'bold' },
          2: { cellWidth: 32, halign: 'right', fontStyle: 'bold' },
          3: { cellWidth: 30 },
          4: { cellWidth: 32, halign: 'center' },
        },
        head: [['Lugar de Destino', 'Insumo Entregado', 'Total Enviado', 'Unidad', 'Última Salida']],
        body: destRows as string[][],
        didParseCell(data) {
          if (data.section !== 'body') return;
          if (rowKinds[data.row.index] === 'group') {
            data.cell.styles.fillColor = [241, 245, 249];
            data.cell.styles.textColor = [11, 37, 69];
            data.cell.styles.fontStyle = 'bold';
            data.cell.styles.fontSize = 7.8;
          }
        },
      });
    }
  }

  // Page Footers
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(100, 116, 139);
    doc.text(
      sanitizePdfText(
        [
          'Sistema Documental SSO',
          resolvedDocCode,
          titleText,
          `Página ${i} de ${pageCount}`,
        ]
          .filter(Boolean)
          .join(' · ')
      ),
      m,
      h - 7
    );
  }

  const filePrefix: Record<InventoryPdfSection, string> = {
    stock: 'Inventario_Existencias_SSO',
    movements: 'Inventario_Entradas_Salidas_SSO',
    destinations: 'Inventario_Salidas_por_Lugar_SSO',
    all: 'Inventario_Completo_SSO',
  };
  doc.save(`${filePrefix[payload.section]}_${todayIso}.pdf`);
}

export async function generateAppInductionPdf(generatedBy?: string): Promise<void> {
  const { JsPDF, autoTable } = await loadPdfLibs();
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const m = 14;
  const todayIso = getTodayISO();

  // Header Banner
  doc.setFillColor(11, 37, 69);
  doc.roundedRect(m, 12, w - m * 2, 23, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(255, 255, 255);
  doc.text('GUÍA DE INDUCCIÓN — SISTEMA DOCUMENTAL SSO', m + 5, 20.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(167, 243, 208);
  const subParts = [
    'Manual Operativo de Módulos, Roles y Flujos Conectados',
    `Emisión: ${formatDateToDDMMYYYY(todayIso)} ${getNowHHMM()}`,
    generatedBy ? `Usuario: ${generatedBy}` : '',
  ].filter(Boolean);
  doc.text(sanitizePdfText(subParts.join('  |  ')), m + 5, 27);

  let currentY = 41;

  // 1. Roles y Permisos
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 37, 69);
  doc.text('1. Roles y Niveles de Acceso', m, currentY);

  autoTable(doc, {
    startY: currentY + 2.5,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: {
      fontSize: 7.8,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      overflow: 'linebreak',
    },
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 52, fontStyle: 'bold' },
      1: { cellWidth: 'auto' },
    },
    head: [['Rol en la Plataforma', 'Alcance y Permisos']],
    body: INDUCTION_ROLES_INFO.map((r) => [
      sanitizePdfText(r.role),
      sanitizePdfText(r.scope),
    ]),
  });

  currentY = getLastAutoTableY(doc) + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 37, 69);
  doc.text('2. Mapa Detallado de Módulos del Sistema', m, currentY);

  autoTable(doc, {
    startY: currentY + 2.5,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: {
      fontSize: 7.4,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'top',
      overflow: 'linebreak',
      textColor: [15, 23, 42],
    },
    headStyles: { fillColor: [11, 37, 69], textColor: 255, fontStyle: 'bold', fontSize: 7.6 },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 38, fontStyle: 'bold' },
      2: { cellWidth: 74 },
      3: { cellWidth: 58 },
    },
    head: [['Paso', 'Apartado / Módulo', 'Propósito y Acciones Clave', 'Conexiones y Reportes']],
    body: INDUCTION_MODULES.map((mod) => [
      mod.stepNumber,
      sanitizePdfText(`${mod.title}\n(${mod.subtitle})`),
      sanitizePdfText(
        `${mod.summary}\n• ${mod.actions.join('\n• ')}`
      ),
      sanitizePdfText(
        `Conexiones:\n- ${mod.connections.join('\n- ')}\n\nSalidas:\n✓ ${mod.outputs.join('\n✓ ')}`
      ),
    ]),
  });

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(100, 116, 139);
    doc.text(
      sanitizePdfText(
        `Sistema Documental SSO · Guía de Inducción · Página ${i} de ${pageCount}`
      ),
      m,
      290
    );
  }

  doc.save(`Induccion_Sistema_Documental_SSO_${todayIso}.pdf`);
}

