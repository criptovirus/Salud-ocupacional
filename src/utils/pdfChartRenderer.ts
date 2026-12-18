import { Chart, registerables, type ChartConfiguration } from 'chart.js';

Chart.register(...registerables);

const pdfWhiteBackgroundPlugin = {
  id: 'pdfWhiteBackground',
  beforeDraw(chart: Chart) {
    const { ctx, width, height } = chart;
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  },
};

/**
 * Renderiza una configuración de Chart.js en un canvas fuera de pantalla con fondo blanco
 * y animaciones desactivadas para incrustarla con nitidez en reportes PDF.
 */
export function renderChartToDataUrl(
  config: ChartConfiguration,
  width = 880,
  height = 460
): string | null {
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  let chart: Chart | null = null;
  try {
    const mergedPlugins = [
      pdfWhiteBackgroundPlugin,
      ...(config.plugins || []),
    ];
    chart = new Chart(ctx, {
      ...config,
      plugins: mergedPlugins,
      options: {
        ...config.options,
        responsive: false,
        maintainAspectRatio: false,
        animation: false,
      },
    });
    chart.update('none');
    return canvas.toDataURL('image/png', 1.0);
  } catch (err) {
    console.error('Error rendering chart for PDF:', err);
    return null;
  } finally {
    if (chart) {
      chart.destroy();
    }
  }
}
