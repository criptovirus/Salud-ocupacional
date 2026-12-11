import type jsPDF from 'jspdf';
import {
  calculateAgeFromBirthDate,
  getWorkAreaLabel,
  MD19_AREAS,
  MONTHS,
  normalizeBirthDateToISO,
  type CertificateRecord,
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
import { buildVaccineBreakdown } from './vaccineScheme';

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

export async function generateCertificatePdf(c: CertificateRecord): Promise<void> {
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
  doc.text(
    `${c.companyName || 'PECKSAMBIENTE S.A.'} — SISTEMA DOCUMENTAL EN SSO`,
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

  doc.save(`Certificado_${c.regNumber}_${c.workerName.replace(/\s+/g, '_')}.pdf`);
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
  doc.text(
    `PECKSAMBIENTE S.A.  |  Código: PECS-SSA-MD-19  |  Periodo: ${periodLabel}`,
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
      `PECS-SSA-MD-19 · Matriz Registro de Morbilidad e Inmunizaciones · Página ${i} de ${pageCount}`,
      14,
      290
    );
  }

  doc.save(`Informe_Estadistico_PECS-SSA-MD-19_${fileTag}.pdf`);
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
      ['Alergias Conocidas:', sanitizePdfText(worker.allergies || 'Ninguna reportada'), 'Teléfono / Emerg.:', sanitizePdfText(worker.phone || 'Sin registrar')],
    ],
  });

  // 2. Certificados de Alto Riesgo
  currentY = getLastAutoTableY(doc) + 7;
  if (currentY > 250) {
    doc.addPage();
    currentY = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 37, 69);
  doc.text(`2. Certificados Médicos de Alto Riesgo (${data.certificates.length})`, m, currentY);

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
  doc.text('3. Vigilancia en Grupos Prioritarios', m, currentY);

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
        ['Signos Base (Peso/Talla/IMC/PA):', sanitizePdfText(`${pr.peso || '—'} kg | ${pr.talla || '—'} cm | IMC ${pr.imc || '—'} | PA ${pr.pa || '—'}`)],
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
  doc.text('4. Registro de Inmunizaciones (Vacunación Ocupacional)', m, currentY);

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
            .map((s) =>
              s.status === 'scheduled'
                ? `${s.label}: Prog. ${s.displayDate}`
                : `${s.label}: ${s.displayDate}`
            )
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
  doc.text(`5. Historial de Atenciones Médicas MD-19 (${data.morbidityRecords.length})`, m, currentY);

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

