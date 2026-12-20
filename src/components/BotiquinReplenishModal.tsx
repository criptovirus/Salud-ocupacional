import { useMemo, useState } from 'react';
import { ArrowRightLeft, CheckCircle2, Package, X } from 'lucide-react';
import type { BotiquinInspection, InventoryItem } from '../types/sso';

export interface ReplenishLineRequest {
  itemIndex: number;
  botiquinItemName: string;
  inventoryItemId: string;
  inventoryItemName: string;
  quantity: number;
}

interface BotiquinReplenishModalProps {
  open: boolean;
  inspection: BotiquinInspection | null;
  inventoryItems: InventoryItem[];
  onClose: () => void;
  onConfirm: (
    inspection: BotiquinInspection,
    requests: ReplenishLineRequest[],
    markAsOk: boolean
  ) => Promise<void> | void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findBestInventoryMatch(
  botiquinName: string,
  inventoryItems: InventoryItem[]
): InventoryItem | null {
  const target = normalizeName(botiquinName);
  if (!target) return null;
  const exact = inventoryItems.find((inv) => normalizeName(inv.name) === target);
  if (exact) return exact;

  const targetTokens = target.split(' ').filter((t) => t.length >= 3);
  let best: { item: InventoryItem; score: number } | null = null;
  inventoryItems.forEach((inv) => {
    const candidate = normalizeName(inv.name);
    if (!candidate) return;
    let score = 0;
    if (candidate.includes(target) || target.includes(candidate)) score += 3;
    targetTokens.forEach((tok) => {
      if (candidate.includes(tok)) score += 1;
    });
    if (score > 0 && (!best || score > best.score)) {
      best = { item: inv, score };
    }
  });
  return best && (best as { item: InventoryItem; score: number }).score >= 2
    ? (best as { item: InventoryItem; score: number }).item
    : null;
}

export function BotiquinReplenishModal({
  open,
  inspection,
  inventoryItems,
  onClose,
  onConfirm,
  onNotify,
}: BotiquinReplenishModalProps) {
  const [markAsOk, setMarkAsOk] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const candidateRows = useMemo(() => {
    if (!inspection) return [];
    return (inspection.items || [])
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        const status = (item.status || '').toUpperCase();
        const missingQty = Number(item.actualQty) < Number(item.minQty);
        return status === 'NO OK' || (status !== 'N/A' && missingQty);
      })
      .map(({ item, idx }) => {
        const match = findBestInventoryMatch(item.name, inventoryItems);
        const deficit = Math.max(0, (Number(item.minQty) || 0) - (Number(item.actualQty) || 0));
        const defaultQty = Math.max(1, deficit || Number(item.minQty) || 1);
        return {
          idx,
          nombre: item.name,
          estado:
            item.status === 'NO OK'
              ? deficit > 0
                ? `NO OK (faltan ${deficit})`
                : 'NO OK'
              : `Stock bajo (${item.actualQty}/${item.minQty})`,
          defaultQty,
          defaultInvId: match?.id || '',
        };
      });
  }, [inspection, inventoryItems]);

  const [selections, setSelections] = useState<
    Record<number, { checked: boolean; invId: string; qty: string }>
  >({});

  // Sync defaults whenever inspection changes
  const effectiveRowState = (row: (typeof candidateRows)[number]) => {
    if (selections[row.idx]) return selections[row.idx];
    return {
      checked: Boolean(row.defaultInvId),
      invId: row.defaultInvId,
      qty: String(row.defaultQty),
    };
  };

  if (!open || !inspection) return null;

  const botiquinLabel = [inspection.registroPlaca, inspection.ubicacion]
    .filter(Boolean)
    .join(' — ') || inspection.clasificacion || 'Botiquín';

  const handleSubmit = async () => {
    const requests: ReplenishLineRequest[] = [];
    for (const row of candidateRows) {
      const st = effectiveRowState(row);
      if (!st.checked) continue;
      if (!st.invId) {
        onNotify(`Selecciona un insumo de inventario para "${row.nombre}".`, 'error');
        return;
      }
      const invItem = inventoryItems.find((i) => i.id === st.invId);
      if (!invItem) continue;
      const qty = Math.max(1, Number(st.qty) || 1);
      if (qty > invItem.stock) {
        onNotify(
          `Stock insuficiente de "${invItem.name}" (disponible: ${invItem.stock}, solicitado: ${qty}).`,
          'error'
        );
        return;
      }
      requests.push({
        itemIndex: row.idx,
        botiquinItemName: row.nombre,
        inventoryItemId: invItem.id,
        inventoryItemName: invItem.name,
        quantity: qty,
      });
    }

    if (requests.length === 0) {
      onNotify('Marca al menos un insumo vinculado al inventario para reponer.', 'info');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm(inspection, requests, markAsOk);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-3xl overflow-hidden my-auto">
        <div className="bg-navy-900 text-white px-5 py-3.5 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-emerald-400" />
              <span>Reponer Botiquín desde Inventario</span>
            </h3>
            <p className="text-[11px] text-slate-300">{botiquinLabel}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          {candidateRows.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Este botiquín no tiene insumos faltantes o con novedad.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Todos los ítems están marcados como OK o N/A.
              </p>
            </div>
          ) : (
            <>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Al confirmar, se registrará automáticamente la <strong>salida en Inventario</strong>{' '}
                hacia este botiquín y se descontará el stock disponible.
              </p>

              <div className="space-y-2.5">
                {candidateRows.map((row) => {
                  const st = effectiveRowState(row);
                  const selectedInv = inventoryItems.find((i) => i.id === st.invId);
                  return (
                    <div
                      key={row.idx}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 flex flex-col sm:flex-row sm:items-center gap-3"
                    >
                      <label className="flex items-start gap-2.5 flex-1 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={st.checked}
                          onChange={(e) =>
                            setSelections((prev) => ({
                              ...prev,
                              [row.idx]: { ...st, checked: e.target.checked },
                            }))
                          }
                          className="mt-0.5 rounded border-slate-300 text-emerald-600"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {row.nombre}
                          </div>
                          <div className="text-[11px] text-amber-700 dark:text-amber-400 font-semibold">
                            Estado en botiquín: {row.estado}
                          </div>
                        </div>
                      </label>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-center gap-1.5">
                          <Package className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
                          <select
                            value={st.invId}
                            onChange={(e) =>
                              setSelections((prev) => ({
                                ...prev,
                                [row.idx]: {
                                  ...st,
                                  invId: e.target.value,
                                  checked: Boolean(e.target.value),
                                },
                              }))
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs max-w-[200px]"
                          >
                            <option value="">Vincular insumo...</option>
                            {inventoryItems.map((inv) => (
                              <option key={inv.id} value={inv.id}>
                                {inv.name} (Stock: {inv.stock})
                              </option>
                            ))}
                          </select>
                        </div>

                        <input
                          type="number"
                          min={1}
                          max={selectedInv ? Math.max(1, selectedInv.stock) : 999}
                          value={st.qty}
                          onChange={(e) =>
                            setSelections((prev) => ({
                              ...prev,
                              [row.idx]: { ...st, qty: e.target.value },
                            }))
                          }
                          className="w-16 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs text-right font-bold tabular-nums"
                          title="Cantidad a descontar"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={markAsOk}
                  onChange={(e) => setMarkAsOk(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600"
                />
                <span>Marcar estos ítems como OK en la inspección del botiquín al reponer</span>
              </label>
            </>
          )}
        </div>

        <div className="bg-slate-50 dark:bg-slate-800 px-5 py-3 border-t border-slate-200 dark:border-slate-700 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 text-xs font-bold cursor-pointer"
          >
            Cancelar
          </button>
          {candidateRows.length > 0 && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
            >
              {submitting ? 'Procesando...' : 'Descontar y Reponer'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
