import { BriefcaseMedical, Droplets, Tent, UtensilsCrossed } from 'lucide-react';
import { SegmentedTabs } from './SegmentedTabs';
import { BotiquinesView } from './BotiquinesView';
import { WaterDispensersView } from './WaterDispensersView';
import { ComplianceInspectionView } from './ComplianceInspectionView';
import type { ReplenishLineRequest } from './BotiquinReplenishModal';
import type {
  BotiquinCatalogItem,
  BotiquinInspection,
  ComplianceCatalogItem,
  ComplianceInspectionRecord,
  InventoryItem,
  ToastItem,
  UserAccount,
  WaterDispenserCatalogItem,
  WaterDispenserInspection,
} from '../types/sso';

export type InspectionsSubTab =
  | 'botiquines'
  | 'water-dispensers'
  | 'kitchen'
  | 'camp';

interface InspectionsHubViewProps {
  activeSubTab: InspectionsSubTab;
  onChangeSubTab: (next: InspectionsSubTab) => void;
  // Botiquines props
  botiquinInspections: BotiquinInspection[];
  botiquinLocations: string[];
  botiquinResponsables: string[];
  botiquinCatalog: BotiquinCatalogItem[];
  currentUser: UserAccount;
  canEdit: boolean;
  isDark: boolean;
  onSaveBotiquines: (
    nextInspections: BotiquinInspection[],
    nextLocations: string[],
    nextResponsables: string[],
    nextCatalog?: BotiquinCatalogItem[]
  ) => Promise<void> | void;
  onReplenishFromInventory?: (
    inspection: BotiquinInspection,
    requests: ReplenishLineRequest[],
    markAsOk: boolean
  ) => Promise<void> | void;
  inventoryItems?: InventoryItem[];
  initialBotiquinFilter?: string;
  // Water dispensers props
  waterDispenserInspections: WaterDispenserInspection[];
  waterDispenserCatalog: WaterDispenserCatalogItem[];
  operationalAreas?: string[];
  onSaveWaterDispensers: (
    nextInspections: WaterDispenserInspection[],
    nextCatalog: WaterDispenserCatalogItem[]
  ) => Promise<void> | void;
  // Kitchen & Dining (PECS-RE-SSA-28)
  kitchenInspections: ComplianceInspectionRecord[];
  kitchenCatalog: ComplianceCatalogItem[];
  onSaveKitchen: (
    nextInspections: ComplianceInspectionRecord[],
    nextCatalog: ComplianceCatalogItem[]
  ) => Promise<void> | void;
  // Camp (PECS-RE-SSA-27)
  campInspections: ComplianceInspectionRecord[];
  campCatalog: ComplianceCatalogItem[];
  onSaveCamp: (
    nextInspections: ComplianceInspectionRecord[],
    nextCatalog: ComplianceCatalogItem[]
  ) => Promise<void> | void;
  // Shared callbacks
  onRequestConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  onNotify: (message: string, type?: ToastItem['type']) => void;
}

const SUBTAB_CAPTIONS: Record<InspectionsSubTab, string> = {
  botiquines: 'PECS-RE-SSA-09 A (Fijos) · 09 B (Proyectos / Móviles)',
  'water-dispensers': 'PECS-SSA-DM-10 (Dispensadores de agua)',
  kitchen: 'PECS-RE-SSA-28 (Cocina y comedor · Rev. 02)',
  camp: 'PECS-RE-SSA-27 (Campamento · Rev. 04)',
};

export function InspectionsHubView({
  activeSubTab,
  onChangeSubTab,
  botiquinInspections,
  botiquinLocations,
  botiquinResponsables,
  botiquinCatalog,
  currentUser,
  canEdit,
  isDark,
  onSaveBotiquines,
  onReplenishFromInventory,
  inventoryItems,
  initialBotiquinFilter,
  waterDispenserInspections,
  waterDispenserCatalog,
  operationalAreas,
  onSaveWaterDispensers,
  kitchenInspections,
  kitchenCatalog,
  onSaveKitchen,
  campInspections,
  campCatalog,
  onSaveCamp,
  onRequestConfirm,
  onNotify,
}: InspectionsHubViewProps) {
  return (
    <div className="space-y-4">
      {/* Selector de tipo de inspección dentro de la sección Inspecciones */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-2 space-y-1.5 no-print">
        <SegmentedTabs
          ariaLabel="Módulos de Inspecciones"
          value={activeSubTab}
          onChange={onChangeSubTab}
          gridClassName="grid-cols-2 lg:grid-cols-4"
          className="w-full"
          items={[
            {
              id: 'botiquines',
              label: 'Botiquines',
              count: botiquinInspections.length,
              icon: <BriefcaseMedical className="w-4 h-4" />,
            },
            {
              id: 'water-dispensers',
              label: 'Dispensadores',
              count: waterDispenserInspections.length,
              icon: <Droplets className="w-4 h-4" />,
            },
            {
              id: 'kitchen',
              label: 'Cocina y Comedor',
              count: kitchenInspections.length,
              icon: <UtensilsCrossed className="w-4 h-4" />,
            },
            {
              id: 'camp',
              label: 'Campamento',
              count: campInspections.length,
              icon: <Tent className="w-4 h-4" />,
            },
          ]}
        />
        <div className="flex items-center justify-end px-2">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Formato activo: {SUBTAB_CAPTIONS[activeSubTab]}
          </span>
        </div>
      </div>

      {activeSubTab === 'botiquines' && (
        <BotiquinesView
          inspections={botiquinInspections}
          locations={botiquinLocations}
          responsables={botiquinResponsables}
          kitCatalog={botiquinCatalog}
          currentUser={currentUser}
          canEdit={canEdit}
          isDark={isDark}
          onSaveBotiquines={onSaveBotiquines}
          onRequestConfirm={onRequestConfirm}
          onNotify={onNotify}
          inventoryItems={inventoryItems}
          onReplenishFromInventory={onReplenishFromInventory}
          initialBotiquinFilter={initialBotiquinFilter}
        />
      )}

      {activeSubTab === 'water-dispensers' && (
        <WaterDispensersView
          inspections={waterDispenserInspections}
          catalog={waterDispenserCatalog}
          operationalAreas={operationalAreas}
          canEdit={canEdit}
          onSave={onSaveWaterDispensers}
          onRequestConfirm={onRequestConfirm}
          onNotify={onNotify}
        />
      )}

      {activeSubTab === 'kitchen' && (
        <ComplianceInspectionView
          formCode="PECS-RE-SSA-28"
          inspections={kitchenInspections}
          catalog={kitchenCatalog}
          operationalAreas={operationalAreas}
          canEdit={canEdit}
          onSave={onSaveKitchen}
          onRequestConfirm={onRequestConfirm}
          onNotify={onNotify}
        />
      )}

      {activeSubTab === 'camp' && (
        <ComplianceInspectionView
          formCode="PECS-RE-SSA-27"
          inspections={campInspections}
          catalog={campCatalog}
          operationalAreas={operationalAreas}
          canEdit={canEdit}
          onSave={onSaveCamp}
          onRequestConfirm={onRequestConfirm}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}

