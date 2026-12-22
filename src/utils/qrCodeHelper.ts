import QRCode from 'qrcode';
import { getBrandConfig, getEffectiveLogoDataUrl } from './brandingConfig';
import { formatDateToDDMMYYYY, getTodayISO } from './morbidityHelpers';
import type {
  BotiquinCatalogItem,
  BotiquinInspection,
  CertificateRecord,
} from '../types/sso';

export async function generateQrDataUrl(text: string, width = 280): Promise<string> {
  return QRCode.toDataURL(text, {
    width,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0B2545',
      light: '#FFFFFF',
    },
  });
}

function getAppBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}`;
}

export function buildPublicCertKey(certOrToken: CertificateRecord | string): string {
  const raw =
    typeof certOrToken === 'string'
      ? certOrToken
      : certOrToken.regNumber || certOrToken.id || '';
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
}

export function buildCertificateQrUrl(cert: CertificateRecord): string {
  const base = getAppBaseUrl();
  const token = encodeURIComponent(buildPublicCertKey(cert));
  return `${base}#verify-cert=${token}`;
}

export function normalizeBotiquinQrKey(label: string): string {
  return String(label || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

export function buildPublicBotiquinKey(label: string): string {
  return normalizeBotiquinQrKey(label)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
}

export function buildBotiquinQrUrl(botiquinLabel: string): string {
  const base = getAppBaseUrl();
  const normalizedKey = normalizeBotiquinQrKey(botiquinLabel);
  return `${base}#botiquin=${encodeURIComponent(normalizedKey)}`;
}

export interface PublicBotiquinMirror {
  qrKey: string;
  label: string;
  clasificacion: BotiquinInspection['clasificacion'];
  ubicacionActual: string;
  responsable: string;
  companyName: string;
  latestInspection: BotiquinInspection | null;
  inspectionCount: number;
  updatedAt: string;
}

export function buildPublicBotiquinMirrors(
  inspections: BotiquinInspection[],
  catalog: BotiquinCatalogItem[] = [],
  companyName = ''
): PublicBotiquinMirror[] {
  const grouped = new Map<
    string,
    {
      label: string;
      clasificacion: BotiquinInspection['clasificacion'];
      ubicacionActual: string;
      responsable: string;
      inspections: BotiquinInspection[];
    }
  >();

  // Sort newest first so latestInspection is always index 0
  const sorted = [...inspections].sort(
    (a, b) =>
      (b.fecha || '').localeCompare(a.fecha || '') ||
      (b.updatedAt || '').localeCompare(a.updatedAt || '')
  );

  sorted.forEach((ins) => {
    const rawLabel = (ins.registroPlaca || ins.ubicacion || ins.id || '').trim();
    const key = buildPublicBotiquinKey(rawLabel);
    if (!key) return;
    const existing = grouped.get(key);
    if (existing) {
      existing.inspections.push(ins);
    } else {
      grouped.set(key, {
        label: rawLabel,
        clasificacion: ins.clasificacion,
        ubicacionActual: (ins.ubicacion || '').trim(),
        responsable: (ins.responsable || '').trim(),
        inspections: [ins],
      });
    }
  });

  // Include catalog-only kits (registered but not yet inspected)
  catalog.forEach((kit) => {
    const rawLabel = (kit.registroPlaca || kit.ubicacion || kit.id || '').trim();
    const key = buildPublicBotiquinKey(rawLabel);
    if (!key || grouped.has(key)) return;
    grouped.set(key, {
      label: rawLabel,
      clasificacion: kit.clasificacion,
      ubicacionActual: (kit.ubicacion || '').trim(),
      responsable: (kit.responsable || '').trim(),
      inspections: [],
    });
  });

  const resolvedCompany = companyName || getBrandConfig().companyName || 'SISTEMA SSO';

  return Array.from(grouped.entries()).map(([qrKey, entry]) => {
    const latest = entry.inspections[0] || null;
    const cleanLatest: BotiquinInspection | null = latest
      ? {
          id: latest.id,
          fecha: latest.fecha || '',
          clasificacion: latest.clasificacion,
          ubicacion: latest.ubicacion || entry.ubicacionActual,
          registroPlaca: latest.registroPlaca || entry.label,
          responsable: latest.responsable || entry.responsable,
          mantenimiento: latest.mantenimiento || 'NO',
          obsGenerales: latest.obsGenerales || '',
          revisadoPor: latest.revisadoPor || '',
          items: Array.isArray(latest.items)
            ? latest.items.map((it) => ({
                row: it.row,
                isExtra: Boolean(it.isExtra),
                minQty: it.minQty,
                name: it.name,
                actualQty: it.actualQty,
                status: it.status,
                expiryDate: it.expiryDate || '',
                observation: it.observation || '',
              }))
            : [],
          firmaDataUrl:
            latest.firmaDataUrl && latest.firmaDataUrl.length < 40000
              ? latest.firmaDataUrl
              : '',
          updatedAt: latest.updatedAt || '',
        }
      : null;

    return {
      qrKey,
      label: entry.label,
      clasificacion: latest?.clasificacion || entry.clasificacion,
      ubicacionActual: latest?.ubicacion || entry.ubicacionActual,
      responsable: latest?.responsable || entry.responsable,
      companyName: resolvedCompany,
      latestInspection: cleanLatest,
      inspectionCount: entry.inspections.length,
      updatedAt: latest?.updatedAt || new Date().toISOString(),
    };
  });
}

export function buildBotiquinInspectionSummaryText(
  botiquinLabel: string,
  latest?: BotiquinInspection | null
): string {
  const lines = [`BOTIQUÍN: ${botiquinLabel}`];
  if (latest) {
    lines.push(`Última insp.: ${formatDateToDDMMYYYY(latest.fecha)}`);
    if (latest.responsable) lines.push(`Resp.: ${latest.responsable}`);
    const total = latest.items?.length || 0;
    const ok = latest.items?.filter((i) => i.status === 'OK').length || 0;
    if (total > 0) lines.push(`Estado: ${ok}/${total} OK`);
  }
  return lines.join(' | ');
}

export interface QrLabelItem {
  title: string;
  subtitle: string;
  code: string;
  qrValue: string;
  footer?: string;
}

export async function downloadQrLabelsPdf(
  labels: QrLabelItem[],
  filenamePrefix = 'Etiquetas_QR_SSO'
): Promise<void> {
  if (labels.length === 0) return;
  const [{ default: JsPDF }] = await Promise.all([import('jspdf')]);
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  const brand = getBrandConfig();
  const logoUrl = getEffectiveLogoDataUrl(brand, true);
  const logoFmt =
    logoUrl.startsWith('data:image/jpeg') || logoUrl.startsWith('data:image/jpg')
      ? 'JPEG'
      : 'PNG';

  const cols = labels.length === 1 ? 1 : 2;
  const rowsPerPage = labels.length === 1 ? 1 : 4;
  const marginX = labels.length === 1 ? 45 : 12;
  const marginY = labels.length === 1 ? 40 : 14;
  const gapX = 8;
  const gapY = 8;
  const cardW = (pageW - marginX * 2 - gapX * (cols - 1)) / cols;
  const cardH = labels.length === 1 ? 92 : (pageH - marginY * 2 - gapY * (rowsPerPage - 1)) / rowsPerPage;

  for (let i = 0; i < labels.length; i++) {
    const perPage = cols * rowsPerPage;
    if (i > 0 && i % perPage === 0) doc.addPage();
    const pos = i % perPage;
    const col = pos % cols;
    const row = Math.floor(pos / cols);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);
    const item = labels[i];

    // Cut-out border
    doc.setDrawColor(11, 37, 69);
    doc.setLineWidth(0.45);
    doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5, 'S');

    // Top navy band
    const bandH = labels.length === 1 ? 13 : 9.5;
    doc.setFillColor(11, 37, 69);
    doc.roundedRect(x, y, cardW, bandH, 2.5, 2.5, 'F');
    doc.rect(x, y + bandH - 3, cardW, 3, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(labels.length === 1 ? 10 : 7.8);
    doc.setTextColor(255, 255, 255);
    doc.text(brand.companyName || 'SISTEMA SSO', x + 4, y + bandH * 0.66, {
      maxWidth: cardW - 8,
    });

    // QR Code on left
    const qrSize = labels.length === 1 ? 48 : 34;
    const qrDataUrl = await generateQrDataUrl(item.qrValue, 360);
    const qrX = x + 5;
    const qrY = y + bandH + (cardH - bandH - qrSize) / 2;
    doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);

    // Info on right
    const infoX = qrX + qrSize + 5;
    const infoW = x + cardW - infoX - 4;
    let infoY = y + bandH + (labels.length === 1 ? 12 : 8);

    if (logoUrl && labels.length === 1) {
      try {
        doc.addImage(logoUrl, logoFmt, infoX, infoY - 4, Math.min(34, infoW), 10);
        infoY += 12;
      } catch {
        // skip logo
      }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(labels.length === 1 ? 11.5 : 8.5);
    doc.setTextColor(11, 37, 69);
    const titleLines = doc.splitTextToSize(item.title, infoW) as string[];
    doc.text(titleLines.slice(0, 2), infoX, infoY);
    infoY += titleLines.slice(0, 2).length * (labels.length === 1 ? 5.2 : 3.8) + 2;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(labels.length === 1 ? 9 : 7);
    doc.setTextColor(51, 65, 85);
    const subLines = doc.splitTextToSize(item.subtitle, infoW) as string[];
    doc.text(subLines.slice(0, 3), infoX, infoY);
    infoY += subLines.slice(0, 3).length * (labels.length === 1 ? 4.2 : 3.1) + 2.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(labels.length === 1 ? 8.5 : 6.8);
    doc.setTextColor(6, 95, 70);
    doc.text(item.code, infoX, infoY, { maxWidth: infoW });

    if (item.footer) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(labels.length === 1 ? 7.5 : 6);
      doc.setTextColor(100, 116, 139);
      doc.text(item.footer, infoX, y + cardH - 5, { maxWidth: infoW });
    }
  }

  doc.save(`${filenamePrefix}_${getTodayISO()}.pdf`);
}

function getCertValidityMeta(expiryDate?: string): {
  label: string;
  bg: string;
  border: string;
  text: string;
  dot: string;
} {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
    return {
      label: 'VIGENCIA POR VERIFICAR',
      bg: '#F1F5F9',
      border: '#CBD5E1',
      text: '#334155',
      dot: '#64748B',
    };
  }
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const exp = new Date(`${expiryDate}T00:00:00`);
  const diffDays = Math.ceil((exp.getTime() - now.getTime()) / 86400000);
  if (diffDays < 0) {
    return {
      label: `CERTIFICADO VENCIDO (${Math.abs(diffDays)}d)`,
      bg: '#FEF2F2',
      border: '#FCA5A5',
      text: '#B91C1C',
      dot: '#DC2626',
    };
  }
  if (diffDays <= 30) {
    return {
      label: `POR VENCER (${diffDays} días)`,
      bg: '#FFFBEB',
      border: '#FCD34D',
      text: '#B45309',
      dot: '#D97706',
    };
  }
  return {
    label: 'CERTIFICADO VIGENTE',
    bg: '#ECFDF5',
    border: '#6EE7B7',
    text: '#065F46',
    dot: '#10B981',
  };
}

function formatRisksLabels(risks?: string[]): string {
  if (!Array.isArray(risks) || risks.length === 0) return 'No especificado';
  const map: Record<string, string> = {
    electrico: 'Riesgo Eléctrico',
    alturas: 'Trabajo en Alturas',
    confinados: 'Espacios Confinados',
  };
  return risks.map((r) => map[r] || r).join(' · ');
}

export function buildCertificateWhatsAppMessage(cert: CertificateRecord): string {
  const brand = getBrandConfig();
  const company = cert.companyName || brand.companyName || 'SISTEMA SSO';
  const url = buildCertificateQrUrl(cert);
  const risksText = formatRisksLabels(cert.risks);
  const issueFmt = formatDateToDDMMYYYY(cert.issueDate || '');
  const expFmt = formatDateToDDMMYYYY(cert.expiryDate || '');
  const validity = getCertValidityMeta(cert.expiryDate);

  return [
    `*${company.toUpperCase()}*`,
    `Certificado de Aptitud Médica — Trabajos de Alto Riesgo`,
    ``,
    `*N.° Registro:* ${cert.regNumber}`,
    `*Trabajador:* ${cert.workerName}`,
    `*Cédula:* ${cert.workerId}`,
    `*Cargo:* ${cert.workerRole || '—'}`,
    `*Trabajos autorizados:* ${risksText}`,
    `*Dictamen:* ${cert.aptitude}`,
    `*Vigencia:* ${issueFmt} al ${expFmt}`,
    `*Estado:* ${validity.label}`,
    ``,
    `Ver y descargar PDF oficial (sin iniciar sesión):`,
    `${url}`,
    ``,
    `_Documento verificado digitalmente · Sistema Documental SSO_`,
  ].join('\n');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['—'];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let clipped = rest;
        while (clipped.length > 3 && ctx.measureText(clipped).width > maxWidth) {
          clipped = `${clipped.slice(0, -4)}...`;
        }
        lines.push(clipped);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function generateCertificateQrCardDataUrl(
  cert: CertificateRecord
): Promise<{ dataUrl: string; blob: Blob }> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo inicializar el lienzo de la tarjeta QR.');

  const brand = getBrandConfig();
  const company = (cert.companyName || brand.companyName || 'SISTEMA SSO').toUpperCase();
  const logoUrl = getEffectiveLogoDataUrl(brand, true);
  const qrUrl = buildCertificateQrUrl(cert);
  const qrDataUrl = await generateQrDataUrl(qrUrl, 520);
  const validity = getCertValidityMeta(cert.expiryDate);

  // Subtle background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#E2E8F0');
  bgGrad.addColorStop(0.5, '#F1F5F9');
  bgGrad.addColorStop(1, '#CBD5E1');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative top corner accent
  ctx.fillStyle = 'rgba(11, 37, 69, 0.05)';
  ctx.beginPath();
  ctx.arc(W - 80, 40, 260, 0, Math.PI * 2);
  ctx.fill();

  // Elevated corporate white card
  const cx = 56;
  const cy = 52;
  const cw = W - cx * 2;
  const ch = H - cy * 2;

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 14;
  drawRoundedRect(ctx, cx, cy, cw, ch, 34);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  // Clip inside card
  ctx.save();
  drawRoundedRect(ctx, cx, cy, cw, ch, 34);
  ctx.clip();

  // Top Navy Header
  const headerH = 196;
  const headerGrad = ctx.createLinearGradient(cx, cy, cx + cw, cy + headerH);
  headerGrad.addColorStop(0, '#0B2545');
  headerGrad.addColorStop(1, '#133B6E');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(cx, cy, cw, headerH);

  // Emerald accent bar below header
  ctx.fillStyle = '#10B981';
  ctx.fillRect(cx, cy + headerH, cw, 10);

  // Logo box inside header
  let titleStartX = cx + 44;
  if (logoUrl) {
    const logoImg = await loadImage(logoUrl);
    if (logoImg) {
      const boxX = cx + 42;
      const boxY = cy + 44;
      const boxW = 196;
      const boxH = 104;
      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 16);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();

      const ratio = Math.min(
        (boxW - 22) / (logoImg.naturalWidth || 200),
        (boxH - 18) / (logoImg.naturalHeight || 80)
      );
      const iw = (logoImg.naturalWidth || 200) * ratio;
      const ih = (logoImg.naturalHeight || 80) * ratio;
      ctx.drawImage(logoImg, boxX + (boxW - iw) / 2, boxY + (boxH - ih) / 2, iw, ih);
      titleStartX = boxX + boxW + 28;
    }
  }

  // Company name & subtitle
  const headerTextMaxW = cx + cw - titleStartX - 36;
  ctx.fillStyle = '#A7F3D0';
  ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
  ctx.fillText('VERIFICACIÓN DIGITAL · ALTO RIESGO', titleStartX, cy + 72, headerTextMaxW);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 32px "Segoe UI", Arial, sans-serif';
  const companyLines = wrapCanvasText(ctx, company, headerTextMaxW, 1);
  ctx.fillText(companyLines[0], titleStartX, cy + 114, headerTextMaxW);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 22px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`Registro N.° ${cert.regNumber}`, titleStartX, cy + 150, headerTextMaxW);

  // Status + Aptitude Banner
  const stripY = cy + headerH + 32;
  const stripX = cx + 44;
  const stripW = cw - 88;
  const stripH = 66;
  drawRoundedRect(ctx, stripX, stripY, stripW, stripH, 16);
  ctx.fillStyle = validity.bg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = validity.border;
  ctx.stroke();

  // Status dot
  ctx.fillStyle = validity.dot;
  ctx.beginPath();
  ctx.arc(stripX + 30, stripY + stripH / 2, 9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = validity.text;
  ctx.font = '800 24px "Segoe UI", Arial, sans-serif';
  ctx.fillText(validity.label, stripX + 52, stripY + 41);

  // Right-side Aptitude text
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 22px "Segoe UI", Arial, sans-serif';
  ctx.fillText(cert.aptitude, stripX + stripW - 24, stripY + 41, 360);
  ctx.textAlign = 'left';

  // Centered QR Card Frame
  const qrImg = await loadImage(qrDataUrl);
  const qrFrameSize = 408;
  const qrFrameX = cx + (cw - qrFrameSize) / 2;
  const qrFrameY = stripY + stripH + 34;

  ctx.save();
  ctx.shadowColor = 'rgba(11, 37, 69, 0.10)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, qrFrameX, qrFrameY, qrFrameSize, qrFrameSize, 26);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, qrFrameX, qrFrameY, qrFrameSize, qrFrameSize, 26);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#0B2545';
  ctx.stroke();

  // Corner emerald ticks on QR frame
  ctx.strokeStyle = '#10B981';
  ctx.lineWidth = 6;
  const cornerLen = 36;
  const corners = [
    [qrFrameX + 18, qrFrameY + 18, 1, 1],
    [qrFrameX + qrFrameSize - 18, qrFrameY + 18, -1, 1],
    [qrFrameX + 18, qrFrameY + qrFrameSize - 18, 1, -1],
    [qrFrameX + qrFrameSize - 18, qrFrameY + qrFrameSize - 18, -1, -1],
  ];
  corners.forEach(([x0, y0, dx, dy]) => {
    ctx.beginPath();
    ctx.moveTo(x0, y0 + dy * cornerLen);
    ctx.lineTo(x0, y0);
    ctx.lineTo(x0 + dx * cornerLen, y0);
    ctx.stroke();
  });

  if (qrImg) {
    const pad = 34;
    ctx.drawImage(qrImg, qrFrameX + pad, qrFrameY + pad, qrFrameSize - pad * 2, qrFrameSize - pad * 2);
  }

  // Instruction text below QR
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0B2545';
  ctx.font = '800 22px "Segoe UI", Arial, sans-serif';
  ctx.fillText(
    'ESCANEE ESTE CÓDIGO QR',
    cx + cw / 2,
    qrFrameY + qrFrameSize + 38
  );
  ctx.fillStyle = '#475569';
  ctx.font = '500 20px "Segoe UI", Arial, sans-serif';
  ctx.fillText(
    'Visualice y descargue el certificado oficial en PDF (sin iniciar sesión)',
    cx + cw / 2,
    qrFrameY + qrFrameSize + 68
  );
  ctx.textAlign = 'left';

  // Details Grid Box
  const infoY = qrFrameY + qrFrameSize + 94;
  const infoX = cx + 44;
  const infoW = cw - 88;
  const infoH = 284;
  drawRoundedRect(ctx, infoX, infoY, infoW, infoH, 20);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  const drawField = (
    fx: number,
    fy: number,
    fw: number,
    label: string,
    value: string,
    highlight = false
  ) => {
    ctx.fillStyle = '#64748B';
    ctx.font = '700 16px "Segoe UI", Arial, sans-serif';
    ctx.fillText(label.toUpperCase(), fx, fy);
    ctx.fillStyle = highlight ? '#0B2545' : '#0F172A';
    ctx.font = `${highlight ? '800' : '700'} 23px "Segoe UI", Arial, sans-serif`;
    const lines = wrapCanvasText(ctx, value, fw, 1);
    ctx.fillText(lines[0], fx, fy + 30, fw);
  };

  const colPad = 30;
  const halfW = (infoW - colPad * 3) / 2;

  // Row 1: Worker Name (full width)
  drawField(infoX + colPad, infoY + 36, infoW - colPad * 2, 'Trabajador Evaluado', cert.workerName, true);

  // Horizontal divider 1
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(infoX + colPad, infoY + 92);
  ctx.lineTo(infoX + infoW - colPad, infoY + 92);
  ctx.stroke();

  // Row 2: Cédula / Cargo
  drawField(infoX + colPad, infoY + 126, halfW, 'Cédula de Identidad', cert.workerId || '—');
  drawField(
    infoX + colPad * 2 + halfW,
    infoY + 126,
    halfW,
    'Cargo',
    cert.workerRole || '—'
  );

  // Horizontal divider 2
  ctx.beginPath();
  ctx.moveTo(infoX + colPad, infoY + 182);
  ctx.lineTo(infoX + infoW - colPad, infoY + 182);
  ctx.stroke();

  // Row 3: Trabajos Autorizados / Vigencia
  drawField(
    infoX + colPad,
    infoY + 216,
    halfW,
    'Trabajos de Alto Riesgo',
    formatRisksLabels(cert.risks)
  );
  drawField(
    infoX + colPad * 2 + halfW,
    infoY + 216,
    halfW,
    'Vigencia del Certificado',
    `${formatDateToDDMMYYYY(cert.issueDate || '')} al ${formatDateToDDMMYYYY(cert.expiryDate || '')}`
  );

  // Bottom Corporate Footer
  const footerH = 104;
  const footerY = cy + ch - footerH;
  ctx.fillStyle = '#0B2545';
  ctx.fillRect(cx, footerY, cw, footerH);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 19px "Segoe UI", Arial, sans-serif';
  ctx.fillText(
    `Médico Ocupacional: ${cert.doctorName || '—'}`,
    cx + 44,
    footerY + 46,
    cw - 320
  );
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 17px "Segoe UI", Arial, sans-serif';
  ctx.fillText(
    'Sistema Documental en SSO · Credencial Digital Verificable',
    cx + 44,
    footerY + 76,
    cw - 320
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#6EE7B7';
  ctx.font = '700 18px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`Emitido: ${formatDateToDDMMYYYY(getTodayISO())}`, cx + cw - 44, footerY + 46);
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 16px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Solo lectura · PDF A4', cx + cw - 44, footerY + 76);
  ctx.textAlign = 'left';

  ctx.restore();

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('No se pudo convertir la tarjeta QR a imagen PNG.'));
    }, 'image/png');
  });

  return { dataUrl, blob };
}
